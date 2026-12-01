using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;

namespace UnoContact.Crm.Application.Rh;

/// <summary>
/// Consulta y alta de empleados. Normaliza los datos antes de ir al repositorio.
/// El alta usa la cartera activa de la sesión y exige apellido materno, igual que el .exe.
/// El departamento no se captura: el procedimiento lo deriva de la cartera.
/// </summary>
public sealed class ServicioEmpleados(
    IRepositorioEmpleados repositorio,
    IUsuarioActual usuario,
    IRepositorioPerfiles? perfiles = null,
    Carteras.IServicioCarteras? carteras = null) : IServicioEmpleados
{
    public Task<IReadOnlyList<EmpleadoResumen>> ConsultarAsync(FiltroEmpleados filtro, CancellationToken cancelacion = default)
    {
        var nombre = string.IsNullOrWhiteSpace(filtro.Nombre) ? null : filtro.Nombre.Trim();
        var normalizado = filtro with { Nombre = nombre };
        return repositorio.ConsultarAsync(normalizado, cancelacion);
    }

    public async Task<ResultadoAltaEmpleado> AltaAsync(SolicitudAltaEmpleado solicitud, CancellationToken cancelacion = default)
    {
        // Solo letras y espacios, en mayúsculas (ReglasNombre). BABEL aceptaba cualquier cosa.
        var normalizada = solicitud with
        {
            Nombre = ReglasNombre.Validar(solicitud.Nombre, "nombre"),
            Paterno = ReglasNombre.Validar(solicitud.Paterno, "apellido paterno"),
            Materno = ReglasNombre.Validar(solicitud.Materno, "apellido materno"),
        };

        normalizada = normalizada with { AplicaHorario = ValidarHorario(normalizada.HoraEntrada, normalizada.HoraSalida, normalizada.AplicaHorario) };

        // Multi-campaña: una principal (con la que entra) + las demás como acceso.
        var sesion = Cartera();
        var elegidas = (normalizada.Carteras is { Count: > 0 } c ? c : [sesion]).Distinct().ToList();
        var principal = normalizada.CarteraPrincipal ?? (elegidas.Contains(sesion) ? sesion : elegidas[0]);
        if (!elegidas.Contains(principal))
            throw new ArgumentException("La campaña principal debe ser una de las campañas elegidas.");
        // Se puede dar de alta en CUALQUIER campaña activa, aunque quien da de alta sea de otra
        // (decisión del usuario 28/11/2026). Solo se valida que exista y esté activa.
        if (carteras is not null)
        {
            var activas = (await carteras.ConsultarDestinosAsync(cancelacion)).Select(c => c.IdCartera).ToHashSet();
            if (elegidas.Any(id => !activas.Contains(id)))
                throw new ArgumentException("Una de las campañas elegidas no existe o está inactiva.");
        }
        normalizada = normalizada with { Carteras = elegidas, CarteraPrincipal = principal };
        var idCartera = principal;

        // BABEL da de alta otra vez a la misma persona por cartera o reingreso. Aquí, si ya
        // existe, NO se da de alta: se regresan las coincidencias para moverla, darle acceso
        // o reactivarla. Solo con ConfirmarHomonimo (otra persona, mismo nombre) se continúa.
        if (!normalizada.ConfirmarHomonimo)
        {
            var coincidencias = await repositorio.BuscarDuplicadosAsync(
                normalizada.Nombre, normalizada.Paterno, normalizada.Materno, idCartera, cancelacion);
            if (coincidencias.Count > 0)
            {
                return new ResultadoAltaEmpleado(
                    0,
                    "Ya existe un empleado con ese nombre. No se dio de alta.",
                    coincidencias);
            }
        }

        // Permisos: si el admin los ajustó, se guardan solo las diferencias contra el puesto.
        string? ajustes = null;
        if (normalizada.Permisos is { } deseados)
        {
            var baseDelPerfil = ReglasPermisos.Base(await PermisosDePerfilAsync(normalizada.IdPerfil, cancelacion), esRoot: false);
            baseDelPerfil.Add(ReglasPermisos.Inicio);
            // Persona nueva: todo lo que va a tener (perfil + ajustes) debe estar dentro de lo que tiene quien la da de alta.
            var error = ReglasPermisos.ValidarCambio(
                usuario.EsRoot, usuario.Permisos.ToHashSet(), usuario.IdUsuario, null, new HashSet<string> { ReglasPermisos.Inicio }, deseados);
            if (error is not null) throw new ArgumentException(error);
            ajustes = ReglasPermisos.Serializar(ReglasPermisos.Ajustes(baseDelPerfil, deseados));
        }
        else if (normalizada.IdPerfil is { } idPerfil && !usuario.EsRoot)
        {
            // Sin casillas: igual no puede dar un perfil con permisos que él no tiene.
            var delPerfil = ReglasPermisos.Base(await PermisosDePerfilAsync(idPerfil, cancelacion), esRoot: false);
            var ajenos = delPerfil.Where(c => c != ReglasPermisos.Inicio && !usuario.Permisos.Contains(c)).ToList();
            if (ajenos.Count > 0)
                throw new ArgumentException("No puedes dar un perfil con permisos que tú no tienes.");
        }

        return await repositorio.AltaAsync(normalizada, idCartera, usuario.Usuario, ajustes, cancelacion);
    }

    public Task DarAccesoCarteraAsync(int idEmpleado, CancellationToken cancelacion = default) =>
        repositorio.DarAccesoCarteraAsync(idEmpleado, Cartera(), usuario.Usuario, cancelacion);

    public const int RangoMaximoDias = 366;

    /// <summary>Lunes de la semana de la fecha dada.</summary>
    public static DateOnly LunesDe(DateOnly fecha) =>
        fecha.AddDays(-(((int)fecha.DayOfWeek + 6) % 7));

    public Task<IReadOnlyList<AltaRegistrada>> ConsultarAltasAsync(DateOnly? desde, DateOnly? hasta, CancellationToken cancelacion = default)
    {
        var hoy = DateOnly.FromDateTime(DateTime.Today);
        var h = hasta ?? hoy;
        var d = desde ?? LunesDe(hoy); // por defecto: la semana actual
        if (h > hoy || d > hoy)
            throw new ArgumentException("No se pueden consultar fechas futuras: usa hoy o días anteriores.");
        if (d > h)
            throw new ArgumentException("Revisa el rango: \"Desde\" no puede ser mayor que \"Hasta\".");
        if (h.DayNumber - d.DayNumber > RangoMaximoDias)
            throw new ArgumentException("El rango no puede ser mayor a un año.");
        // ROOT ve las altas de todas las campañas (null).
        return repositorio.ConsultarAltasAsync(usuario.EsRoot ? null : Cartera(), d, h, cancelacion);
    }

    public async Task EditarAsync(int idEmpleado, SolicitudEdicionEmpleado solicitud, CancellationToken cancelacion = default)
    {
        var s = solicitud with
        {
            Nombre = ReglasNombre.Validar(solicitud.Nombre, "nombre"),
            Paterno = ReglasNombre.Validar(solicitud.Paterno, "apellido paterno"),
            Materno = ReglasNombre.Validar(solicitud.Materno, "apellido materno"),
        };

        s = s with { AplicaHorario = ValidarHorario(s.HoraEntrada, s.HoraSalida, s.AplicaHorario) };

        string? ajustes = null;
        if (s.Permisos is { } deseados)
        {
            var destino = await repositorio.PermisosDeEmpleadoAsync(idEmpleado, cancelacion);
            if (destino is { } d)
            {
                var actual = ReglasPermisos.Efectivos(await PermisosDePerfilAsync(d.IdPerfil, cancelacion), d.EsRoot, d.Ajustes);
                var error = ReglasPermisos.ValidarCambio(
                    usuario.EsRoot, usuario.Permisos.ToHashSet(), usuario.IdUsuario, d.IdUsuario, actual, deseados);
                if (error is not null) throw new ArgumentException(error);
                var perfilNuevo = s.AsignaPerfil ? s.IdPerfil : d.IdPerfil;
                var baseNueva = ReglasPermisos.Base(await PermisosDePerfilAsync(perfilNuevo, cancelacion), d.EsRoot);
                baseNueva.Add(ReglasPermisos.Inicio);
                ajustes = ReglasPermisos.Serializar(ReglasPermisos.Ajustes(baseNueva, deseados));
            }
        }
        else if (s.AsignaPerfil)
        {
            // Cambio de perfil sin casillas: mismas reglas (puede dar permisos y no da lo que no tiene).
            var destino = await repositorio.PermisosDeEmpleadoAsync(idEmpleado, cancelacion);
            if (destino is { } d)
            {
                var actual = ReglasPermisos.Efectivos(await PermisosDePerfilAsync(d.IdPerfil, cancelacion), d.EsRoot, d.Ajustes);
                var nuevos = ReglasPermisos.Efectivos(await PermisosDePerfilAsync(s.IdPerfil, cancelacion), d.EsRoot, d.Ajustes);
                var error = ReglasPermisos.ValidarCambio(
                    usuario.EsRoot, usuario.Permisos.ToHashSet(), usuario.IdUsuario, d.IdUsuario, actual, nuevos);
                if (error is not null) throw new ArgumentException(error);
            }
        }

        // Campañas ADICIONALES (cualquier campaña activa). La principal no se cambia aquí: solo en
        // Asignación de cartera (decisión 28/11/2026). Quitar una con cuentas lo rechaza la base.
        // ROOT edita a cualquiera: se usa la campaña principal del empleado en lugar de la de la sesión.
        var sesion = usuario.EsRoot ? await PrincipalDeAsync(idEmpleado, cancelacion) : Cartera();
        IReadOnlyCollection<byte>? adicionales = null, alcance = null;
        if (s.CampanasAdicionales is { } pedidas)
        {
            if (carteras is null)
                throw new InvalidOperationException("No está disponible el servicio de campañas.");
            var visibles = (await carteras.ConsultarDestinosAsync(cancelacion)).Select(c => c.IdCartera).ToHashSet();
            var limpias = pedidas.Where(c => c != sesion).Distinct().ToList();
            if (limpias.Any(c => !visibles.Contains(c)))
                throw new ArgumentException("Una de las campañas elegidas no existe o está inactiva.");
            adicionales = limpias;
            alcance = visibles.Where(c => c != sesion).ToList();
        }

        await repositorio.EditarAsync(idEmpleado, sesion, s, usuario.Usuario, ajustes, cancelacion);
        if (adicionales is not null)
            await repositorio.GuardarCampanasAsync(idEmpleado, sesion, adicionales, alcance!, usuario.Usuario, cancelacion);
    }

    public Task<IReadOnlyList<CampanaEmpleado>> ConsultarCampanasAsync(int idEmpleado, CancellationToken cancelacion = default) =>
        repositorio.CampanasDeEmpleadoAsync(idEmpleado, cancelacion);

    public async Task<PermisosEmpleado> ConsultarPermisosAsync(int idEmpleado, CancellationToken cancelacion = default)
    {
        var destino = await repositorio.PermisosDeEmpleadoAsync(idEmpleado, cancelacion);
        if (destino is not { } d)
            return new PermisosEmpleado(false, false, false, false, "No tiene usuario.", []);

        var permisos = ReglasPermisos.Efectivos(await PermisosDePerfilAsync(d.IdPerfil, cancelacion), d.EsRoot, d.Ajustes)
            .Where(p => p != ReglasPermisos.Inicio).OrderBy(p => p).ToList();
        var esUstedMismo = d.IdUsuario == usuario.IdUsuario;
        string? motivo = null;
        if (!ReglasPermisos.PuedeAdministrar(usuario.Permisos, usuario.EsRoot))
            motivo = "No tienes permiso para cambiar permisos.";
        else if (esUstedMismo && !usuario.EsRoot)
            motivo = "No puedes cambiar tus propios permisos; pídelo a otro administrador.";
        return new PermisosEmpleado(true, d.EsRoot, esUstedMismo, motivo is null, motivo, permisos, d.IdPerfil);
    }

    /// <summary>Permisos base de un perfil (vacío si no tiene perfil o no hay repositorio).</summary>
    private async Task<IReadOnlySet<string>> PermisosDePerfilAsync(byte? idPerfil, CancellationToken cancelacion) =>
        idPerfil is { } id && perfiles is not null ? await perfiles.DePerfilAsync(id, cancelacion) : new HashSet<string>();

    public const int JornadaMinimaMinutos = 60;
    public const int JornadaMaximaMinutos = 12 * 60;

    /// <summary>
    /// Minutos de jornada. Si la salida es antes que la entrada, cruza la medianoche
    /// (ej. 22:00 a 06:00 = 8 h), como el turno nocturno.
    /// </summary>
    public static int MinutosJornada(TimeOnly entrada, TimeOnly salida)
    {
        var minutos = (int)(salida - entrada).TotalMinutes; // TimeOnly ya da la diferencia "hacia adelante"
        return minutos;
    }

    /// <summary>
    /// Reglas del horario (iguales a rh.USP_VALIDA_HORARIO). Regresa si aplica horario:
    /// sin las dos horas no aplica; con una sola es error; con las dos, jornada de 1 a 12 h.
    /// </summary>
    public static bool ValidarHorario(TimeOnly? entrada, TimeOnly? salida, bool aplicaHorario)
    {
        if (entrada is null && salida is null)
            return false;
        if (entrada is null || salida is null)
            throw new ArgumentException("Captura la hora de entrada y la hora de salida, o deja las dos vacías si no aplica horario.");

        var minutos = MinutosJornada(entrada.Value, salida.Value);
        if (minutos < JornadaMinimaMinutos || minutos > JornadaMaximaMinutos)
            throw new ArgumentException("La jornada debe durar entre 1 y 12 horas. Revisa la hora de entrada y de salida.");

        return aplicaHorario;
    }

    private async Task<byte> PrincipalDeAsync(int idEmpleado, CancellationToken cancelacion) =>
        (await repositorio.CampanasDeEmpleadoAsync(idEmpleado, cancelacion)).FirstOrDefault(c => c.EsPrincipal)?.IdCartera
        ?? throw new ArgumentException("El empleado no tiene campaña principal activa (puede estar dado de baja).");

    private byte Cartera() =>
        usuario.IdCartera is >= 1 and <= 255
            ? (byte)usuario.IdCartera
            : throw new InvalidOperationException("La sesión no tiene una cartera activa.");
}
