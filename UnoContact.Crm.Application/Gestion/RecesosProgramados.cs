using System.Globalization;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.Application.Gestion;

/// <summary>Receso con sus horas completas (hora del servidor). Id = receso abierto o programado, según el caso.</summary>
public sealed record RecesoConHoras(long Id, string Nombre, DateTime Inicio, DateTime Fin);

/// <summary>Cómo va el gestor con los recesos programados de su campaña.</summary>
/// <param name="Aplica">false = a este usuario nunca se le activan (ROOT o sin empleado).</param>
/// <param name="Ahora">Hora del servidor: la pantalla cuenta con esta, no con la de la computadora.</param>
/// <param name="Receso">Su receso programado abierto, o null.</param>
/// <param name="Programas">Los de hoy para su perfil que faltan o están corriendo y todavía no toma.</param>
public sealed record EstadoRecesoProgramado(
    bool Aplica, DateTime Ahora, RecesoConHoras? Receso, IReadOnlyList<RecesoConHoras> Programas)
{
    /// <summary>Convierte las filas de ope.USP_CONSULTA_RECESO_PROGRAMADO (Tipo AHORA, RECESO o PROGRAMA).</summary>
    public static EstadoRecesoProgramado DeFilas(IReadOnlyList<(string Tipo, RecesoConHoras Dato)> filas) =>
        new(true,
            filas.First(f => f.Tipo == "AHORA").Dato.Inicio,
            filas.Where(f => f.Tipo == "RECESO").Select(f => f.Dato).FirstOrDefault(),
            filas.Where(f => f.Tipo == "PROGRAMA").Select(f => f.Dato).OrderBy(d => d.Inicio).ToList());
}

/// <summary>Renglón de Configuración → Recesos → Programados. Horas "HH:mm", fecha "yyyy-MM-dd".</summary>
public sealed record RecesoProgramadoAdmin(
    int IdProgramado, byte IdCartera, string Campana, byte IdTipoReceso, string TipoReceso,
    string HoraInicio, string HoraFin, string? Fecha, byte? Dias, bool Activo, string Usuario, string Estado, int Personas,
    bool Todos, IReadOnlyList<byte> Perfiles);

/// <summary>
/// Alta (IdProgramado null) o edición. Se manda Fecha (una vez) o Dias (cada semana; lunes 1 … domingo 64),
/// y a quién: Todos, o la lista de Perfiles.
/// </summary>
public sealed record SolicitudRecesoProgramado(
    int? IdProgramado, byte IdCartera, byte IdTipoReceso, string? HoraInicio, string? HoraFin, string? Fecha, byte? Dias, bool Activo = true,
    bool Todos = false, IReadOnlyList<byte>? Perfiles = null);

public sealed record PersonaEnReceso(long IdReceso, string Nombre, DateTime Inicio);

public interface IRepositorioRecesosProgramados
{
    Task<EstadoRecesoProgramado> ConsultarEstadoAsync(byte idCartera, int idEmpleado, CancellationToken cancelacion = default);
    Task IniciarAsync(byte idCartera, int idEmpleado, int idProgramado, CancellationToken cancelacion = default);
    Task<IReadOnlyList<RecesoProgramadoAdmin>> ConsultarAsync(CancellationToken cancelacion = default);
    Task GuardarAsync(SolicitudRecesoProgramado solicitud, string usuario, CancellationToken cancelacion = default);
    Task EliminarAsync(int idProgramado, string usuario, CancellationToken cancelacion = default);
    Task TerminarAsync(int idProgramado, long? idReceso, string usuario, CancellationToken cancelacion = default);
    Task<IReadOnlyList<PersonaEnReceso>> ConsultarPersonasAsync(int idProgramado, CancellationToken cancelacion = default);
}

public interface IServicioRecesosProgramados
{
    // ---- Gestor ----
    Task<EstadoRecesoProgramado> ConsultarEstadoAsync(CancellationToken cancelacion = default);

    /// <summary>Empieza el receso programado que está corriendo; regresa cómo quedó.</summary>
    Task<EstadoRecesoProgramado> IniciarAsync(int idProgramado, CancellationToken cancelacion = default);

    // ---- Administrador (solo sus campañas) ----
    Task<IReadOnlyList<RecesoProgramadoAdmin>> ConsultarAsync(CancellationToken cancelacion = default);
    Task<IReadOnlyList<RecesoProgramadoAdmin>> GuardarAsync(SolicitudRecesoProgramado solicitud, CancellationToken cancelacion = default);
    Task<IReadOnlyList<RecesoProgramadoAdmin>> EliminarAsync(int idProgramado, CancellationToken cancelacion = default);

    /// <summary>Terminar antes: para todos (idReceso null; solo esta vez) o para una persona.</summary>
    Task<IReadOnlyList<RecesoProgramadoAdmin>> TerminarAsync(int idProgramado, long? idReceso, CancellationToken cancelacion = default);
    Task<IReadOnlyList<PersonaEnReceso>> ConsultarPersonasAsync(int idProgramado, CancellationToken cancelacion = default);
}

/// <summary>
/// Recesos programados por campaña (02/12/2026): a la hora se activa a los perfiles elegidos (uno, varios o todos)
/// y no pueden regresar antes. El perfil lo toma la base del usuario, no de la sesión.
/// </summary>
public sealed class ServicioRecesosProgramados(
    IRepositorioRecesosProgramados repositorio, IRepositorioCatalogos catalogos, IUsuarioActual usuario) : IServicioRecesosProgramados
{
    /// <summary>ROOT no es empleado: siempre queda alguien que puede terminar un receso aunque sea para todos.</summary>
    private bool Aplica => !usuario.EsRoot && usuario.IdEmpleado > 0 && usuario.IdCartera is >= 1 and <= 255;

    private static readonly EstadoRecesoProgramado NoAplica = new(false, default, null, []);

    public async Task<EstadoRecesoProgramado> ConsultarEstadoAsync(CancellationToken cancelacion = default) =>
        Aplica ? await repositorio.ConsultarEstadoAsync((byte)usuario.IdCartera, usuario.IdEmpleado, cancelacion) : NoAplica;

    public async Task<EstadoRecesoProgramado> IniciarAsync(int idProgramado, CancellationToken cancelacion = default)
    {
        if (!Aplica) return NoAplica;
        await repositorio.IniciarAsync((byte)usuario.IdCartera, usuario.IdEmpleado, idProgramado, cancelacion);
        return await repositorio.ConsultarEstadoAsync((byte)usuario.IdCartera, usuario.IdEmpleado, cancelacion);
    }

    public async Task<IReadOnlyList<RecesoProgramadoAdmin>> ConsultarAsync(CancellationToken cancelacion = default)
    {
        var visibles = await CampanasAsync(cancelacion);
        return (await repositorio.ConsultarAsync(cancelacion)).Where(p => visibles.Contains(p.IdCartera)).ToList();
    }

    public async Task<IReadOnlyList<RecesoProgramadoAdmin>> GuardarAsync(
        SolicitudRecesoProgramado solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        if (!(await CampanasAsync(cancelacion)).Contains(solicitud.IdCartera))
            throw new ArgumentException("Selecciona una campaña válida.");
        if (solicitud.IdProgramado is { } id) await PropioAsync(id, cancelacion);
        if (solicitud.IdTipoReceso == 0) throw new ArgumentException("Elige el receso.");

        var inicio = Hora(solicitud.HoraInicio, "de inicio");
        var fin = Hora(solicitud.HoraFin, "de regreso");
        if (fin <= inicio) throw new ArgumentException("La hora de regreso debe ser después de la de inicio.");
        if ((fin - inicio).TotalMinutes is < 10 or > 240) throw new ArgumentException("El receso debe durar de 10 minutos a 4 horas.");

        var tieneFecha = !string.IsNullOrWhiteSpace(solicitud.Fecha);
        if (tieneFecha == (solicitud.Dias is > 0)) throw new ArgumentException("Elige una fecha o los días de la semana.");
        if (solicitud.Dias > 127) throw new ArgumentException("Los días de la semana no son válidos.");
        if (tieneFecha && !DateOnly.TryParseExact(solicitud.Fecha, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            throw new ArgumentException("La fecha no es válida.");

        var perfiles = solicitud.Todos ? [] : (solicitud.Perfiles ?? []).Where(p => p > 0).Distinct().ToList();
        if (!solicitud.Todos && perfiles.Count == 0)
            throw new ArgumentException("Elige a quién se le activa: al menos un perfil.");

        await repositorio.GuardarAsync(
            solicitud with { Perfiles = perfiles, Fecha = tieneFecha ? solicitud.Fecha : null, Dias = tieneFecha ? null : solicitud.Dias },
            usuario.Usuario, cancelacion);
        return await ConsultarAsync(cancelacion);
    }

    public async Task<IReadOnlyList<RecesoProgramadoAdmin>> EliminarAsync(int idProgramado, CancellationToken cancelacion = default)
    {
        await PropioAsync(idProgramado, cancelacion);
        await repositorio.EliminarAsync(idProgramado, usuario.Usuario, cancelacion);
        return await ConsultarAsync(cancelacion);
    }

    public async Task<IReadOnlyList<RecesoProgramadoAdmin>> TerminarAsync(
        int idProgramado, long? idReceso, CancellationToken cancelacion = default)
    {
        await PropioAsync(idProgramado, cancelacion);
        await repositorio.TerminarAsync(idProgramado, idReceso, usuario.Usuario, cancelacion);
        return await ConsultarAsync(cancelacion);
    }

    public async Task<IReadOnlyList<PersonaEnReceso>> ConsultarPersonasAsync(int idProgramado, CancellationToken cancelacion = default)
    {
        await PropioAsync(idProgramado, cancelacion);
        return await repositorio.ConsultarPersonasAsync(idProgramado, cancelacion);
    }

    /// <summary>Misma regla que Carga de asignaciones: ROOT o con permiso "Cambio de cartera" = todas; si no, las suyas.</summary>
    private async Task<HashSet<byte>> CampanasAsync(CancellationToken cancelacion)
    {
        var todas = usuario.EsRoot || usuario.Permisos.Contains(Carteras.ServicioCarteras.PermisoCambiaCartera);
        return (await catalogos.ConsultarCarterasAsync(todas ? null : usuario.IdUsuario, cancelacion)).Select(c => c.IdCartera).ToHashSet();
    }

    /// <summary>El programado existe y es de una de sus campañas.</summary>
    private async Task PropioAsync(int idProgramado, CancellationToken cancelacion)
    {
        if ((await ConsultarAsync(cancelacion)).All(p => p.IdProgramado != idProgramado))
            throw new ArgumentException("El receso programado no existe.");
    }

    private static TimeOnly Hora(string? texto, string cual) =>
        TimeOnly.TryParseExact(texto, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var hora)
            ? hora
            : throw new ArgumentException($"Captura la hora {cual}.");
}
