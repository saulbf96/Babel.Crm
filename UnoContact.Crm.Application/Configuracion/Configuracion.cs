namespace UnoContact.Crm.Application.Configuracion;

/// <summary>Tipo de receso en la pantalla Configuración (incluye inactivos y cuántas veces se ha usado).</summary>
public sealed record TipoRecesoAdmin(byte IdTipoReceso, string Nombre, int MinutosMaximo, bool Activo, int Usos);

/// <summary>Alta (IdTipoReceso null) o edición de un tipo de receso. IdCartera null = lista general.</summary>
public sealed record SolicitudTipoReceso(byte? IdTipoReceso, string? Nombre, int MinutosMaximo, bool Activo = true, byte? IdCartera = null);

/// <summary>Opción de una lista de la captura (lugar de pago, razón de mora, fuente de ingreso). Usos = promesas que la tienen.</summary>
public sealed record OpcionGestionAdmin(int IdOpcion, string Nombre, bool Activo, int Usos);

/// <summary>Alta (IdOpcion null) o edición de una opción de lista. IdCartera null = lista general.</summary>
public sealed record SolicitudOpcionGestion(int? IdOpcion, string? Tipo, string? Nombre, bool Activo = true, byte? IdCartera = null);

/// <summary>Resultado de la lista GENERAL ("¿Qué pasó?"), la que usan las campañas sin lista propia.</summary>
public sealed record ResultadoGeneral(
    byte IdTipoGestion, string Nombre, string Contacto, string Accion, byte? IdCalificacion, string? Calificacion,
    bool Activo, int Orden, int CampanasQueLaUsan);

public sealed record SolicitudResultadoGeneral(
    byte? IdTipoGestion, string? Nombre, string? Contacto, string? Accion, byte? IdCalificacion, bool Activo = true);

public sealed record SolicitudOrdenResultados(string? Contacto, IReadOnlyList<byte>? Ids);

public sealed record CalificacionTelefonoConfig(byte IdCalificacion, string Nombre, string Tipo);

/// <summary>Puesto de la empresa (dato de RH; el acceso lo da el perfil).</summary>
public sealed record PuestoAdmin(byte IdPuesto, string Nombre, bool Activo, int Empleados);

public sealed record SolicitudPuesto(byte? IdPuesto, string? Nombre, bool Activo = true);

public interface IRepositorioConfiguracion
{
    Task<IReadOnlyList<PuestoAdmin>> ConsultarPuestosAsync(CancellationToken cancelacion = default);
    Task GuardarPuestoAsync(byte? idPuesto, string nombre, bool activo, string usuario, CancellationToken cancelacion = default);
    Task EliminarPuestoAsync(byte idPuesto, string usuario, CancellationToken cancelacion = default);
    Task<IReadOnlyList<ResultadoGeneral>> ConsultarResultadosGeneralesAsync(CancellationToken cancelacion = default);
    Task GuardarResultadoGeneralAsync(byte? id, string nombre, string contacto, string accion, byte? idCalificacion, bool activo, CancellationToken cancelacion = default);
    Task OrdenarResultadosGeneralesAsync(string contacto, string ids, CancellationToken cancelacion = default);
    Task<IReadOnlyList<CalificacionTelefonoConfig>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default);

    
    // idCartera null = lista general; con campaña, la lista que usa (la suya o, si no tiene, la general).
    Task<IReadOnlyList<OpcionGestionAdmin>> ConsultarOpcionesAsync(string tipo, byte? idCartera, CancellationToken cancelacion = default);
    Task<long> GuardarOpcionAsync(int? idOpcion, string tipo, string nombre, bool activo, byte? idCartera, CancellationToken cancelacion = default);
    Task EliminarOpcionAsync(int idOpcion, string tipo, byte? idCartera, CancellationToken cancelacion = default);
    Task EliminarTipoRecesoAsync(byte idTipoReceso, byte? idCartera, CancellationToken cancelacion = default);
    Task<IReadOnlyList<TipoRecesoAdmin>> ConsultarTiposRecesoAsync(byte? idCartera, CancellationToken cancelacion = default);
    Task<long> GuardarTipoRecesoAsync(byte? idTipoReceso, string nombre, int minutosMaximo, bool activo, byte? idCartera, CancellationToken cancelacion = default);
}

public interface IServicioConfiguracion
{
    Task<IReadOnlyList<PuestoAdmin>> ConsultarPuestosAsync(CancellationToken cancelacion = default);
    Task<IReadOnlyList<PuestoAdmin>> GuardarPuestoAsync(SolicitudPuesto solicitud, string usuario, CancellationToken cancelacion = default);
    Task<IReadOnlyList<PuestoAdmin>> EliminarPuestoAsync(byte idPuesto, string usuario, CancellationToken cancelacion = default);
    Task<IReadOnlyList<ResultadoGeneral>> ConsultarResultadosGeneralesAsync(CancellationToken cancelacion = default);
    Task<IReadOnlyList<ResultadoGeneral>> GuardarResultadoGeneralAsync(SolicitudResultadoGeneral solicitud, CancellationToken cancelacion = default);
    Task<IReadOnlyList<ResultadoGeneral>> OrdenarResultadosGeneralesAsync(SolicitudOrdenResultados solicitud, CancellationToken cancelacion = default);
    Task<IReadOnlyList<CalificacionTelefonoConfig>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default);
    Task<IReadOnlyList<OpcionGestionAdmin>> ConsultarOpcionesAsync(string? tipo, byte? idCartera = null, CancellationToken cancelacion = default);
    Task<IReadOnlyList<OpcionGestionAdmin>> GuardarOpcionAsync(SolicitudOpcionGestion solicitud, CancellationToken cancelacion = default);
    Task<IReadOnlyList<OpcionGestionAdmin>> EliminarOpcionAsync(string? tipo, int idOpcion, byte? idCartera = null, CancellationToken cancelacion = default);
    Task<IReadOnlyList<TipoRecesoAdmin>> EliminarTipoRecesoAsync(byte idTipoReceso, byte? idCartera = null, CancellationToken cancelacion = default);
    Task<IReadOnlyList<TipoRecesoAdmin>> ConsultarTiposRecesoAsync(byte? idCartera = null, CancellationToken cancelacion = default);
    Task<IReadOnlyList<TipoRecesoAdmin>> GuardarTipoRecesoAsync(SolicitudTipoReceso solicitud, CancellationToken cancelacion = default);
}

/// <summary>
/// Pantalla Administración → Configuración (01/12/2026): catálogos generales en pestañas.
/// Pestañas: tipos de receso (nombre y minutos permitidos) y las listas de la captura de promesa
/// (lugares de pago, razones de mora, fuentes de ingreso), que en BABEL eran texto libre.
/// </summary>
public sealed class ServicioConfiguracion(IRepositorioConfiguracion repositorio) : IServicioConfiguracion
{
    public const int MinutosMinimos = 1;
    public const int MinutosMaximos = 240;

    /// <summary>Listas que se pueden editar aquí (cat.OpcionGestion.Tipo).</summary>
    public static readonly IReadOnlySet<string> TiposLista = new HashSet<string>(StringComparer.Ordinal)
    {
        "LUGAR_PAGO", "RAZON_MORA", "FUENTE_INGRESO",
    };

    public Task<IReadOnlyList<TipoRecesoAdmin>> ConsultarTiposRecesoAsync(byte? idCartera = null, CancellationToken cancelacion = default) =>
        repositorio.ConsultarTiposRecesoAsync(Lista(idCartera), cancelacion);

    public Task<IReadOnlyList<OpcionGestionAdmin>> ConsultarOpcionesAsync(
        string? tipo, byte? idCartera = null, CancellationToken cancelacion = default) =>
        repositorio.ConsultarOpcionesAsync(TipoValido(tipo), Lista(idCartera), cancelacion);

    /// <summary>0 o null = lista general.</summary>
    private static byte? Lista(byte? idCartera) => idCartera is 0 ? null : idCartera;

    public async Task<IReadOnlyList<OpcionGestionAdmin>> GuardarOpcionAsync(
        SolicitudOpcionGestion solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var tipo = TipoValido(solicitud.Tipo);
        var nombre = solicitud.Nombre?.Trim();
        if (string.IsNullOrEmpty(nombre))
            throw new ArgumentException("Escribe el nombre de la opción.", nameof(solicitud));
        if (nombre.Length > 100)
            throw new ArgumentException("El nombre es muy largo (máximo 100 letras).", nameof(solicitud));

        await repositorio.GuardarOpcionAsync(solicitud.IdOpcion, tipo, nombre, solicitud.Activo, Lista(solicitud.IdCartera), cancelacion);
        return await repositorio.ConsultarOpcionesAsync(tipo, Lista(solicitud.IdCartera), cancelacion);
    }

    /// <summary>Solo se elimina lo que nunca se usó (la base lo valida); lo usado se desactiva.</summary>
    public async Task<IReadOnlyList<OpcionGestionAdmin>> EliminarOpcionAsync(
        string? tipo, int idOpcion, byte? idCartera = null, CancellationToken cancelacion = default)
    {
        var t = TipoValido(tipo);
        if (idOpcion <= 0) throw new ArgumentException("La opción no es válida.", nameof(idOpcion));
        await repositorio.EliminarOpcionAsync(idOpcion, t, Lista(idCartera), cancelacion);
        return await repositorio.ConsultarOpcionesAsync(t, Lista(idCartera), cancelacion);
    }

    public async Task<IReadOnlyList<TipoRecesoAdmin>> EliminarTipoRecesoAsync(
        byte idTipoReceso, byte? idCartera = null, CancellationToken cancelacion = default)
    {
        if (idTipoReceso == 0) throw new ArgumentException("El receso no es válido.", nameof(idTipoReceso));
        await repositorio.EliminarTipoRecesoAsync(idTipoReceso, Lista(idCartera), cancelacion);
        return await repositorio.ConsultarTiposRecesoAsync(Lista(idCartera), cancelacion);
    }

    // ---------------- Resultados de llamada (lista general, #7) ----------------
    private static readonly IReadOnlySet<string> Preguntas = new HashSet<string>(StringComparer.Ordinal) { "TITULAR", "TERCERO", "NO" };
    private static readonly IReadOnlySet<string> Acciones = new HashSet<string>(StringComparer.Ordinal) { "COMENTARIO", "PROMESA" };

    public Task<IReadOnlyList<ResultadoGeneral>> ConsultarResultadosGeneralesAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarResultadosGeneralesAsync(cancelacion);

    public async Task<IReadOnlyList<ResultadoGeneral>> GuardarResultadoGeneralAsync(
        SolicitudResultadoGeneral solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var nombre = solicitud.Nombre?.Trim();
        if (string.IsNullOrEmpty(nombre))
            throw new ArgumentException("Escribe el nombre del resultado.", nameof(solicitud));
        if (nombre.Length > 100)
            throw new ArgumentException("El nombre es muy largo (máximo 100 letras).", nameof(solicitud));
        var contacto = solicitud.Contacto?.Trim().ToUpperInvariant() ?? string.Empty;
        if (!Preguntas.Contains(contacto))
            throw new ArgumentException("Elige en qué pregunta aparece el resultado.", nameof(solicitud));
        var accion = solicitud.Accion?.Trim().ToUpperInvariant() ?? "COMENTARIO";
        if (!Acciones.Contains(accion))
            throw new ArgumentException("Elige qué hace el resultado.", nameof(solicitud));

        await repositorio.GuardarResultadoGeneralAsync(solicitud.IdTipoGestion, nombre, contacto, accion, solicitud.IdCalificacion, solicitud.Activo, cancelacion);
        return await repositorio.ConsultarResultadosGeneralesAsync(cancelacion);
    }

    public async Task<IReadOnlyList<ResultadoGeneral>> OrdenarResultadosGeneralesAsync(
        SolicitudOrdenResultados solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var contacto = solicitud.Contacto?.Trim().ToUpperInvariant() ?? string.Empty;
        if (!Preguntas.Contains(contacto))
            throw new ArgumentException("Elige en qué pregunta aparece el resultado.", nameof(solicitud));
        var ids = (solicitud.Ids ?? []).Distinct().ToList();
        if (ids.Count == 0)
            throw new ArgumentException("No hay resultados que ordenar.", nameof(solicitud));
        await repositorio.OrdenarResultadosGeneralesAsync(contacto, string.Join(',', ids), cancelacion);
        return await repositorio.ConsultarResultadosGeneralesAsync(cancelacion);
    }

    public Task<IReadOnlyList<CalificacionTelefonoConfig>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarCalificacionesAsync(cancelacion);

    // ---------------- Puestos (RH) ----------------
    public Task<IReadOnlyList<PuestoAdmin>> ConsultarPuestosAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarPuestosAsync(cancelacion);

    public async Task<IReadOnlyList<PuestoAdmin>> GuardarPuestoAsync(
        SolicitudPuesto solicitud, string usuario, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var nombre = solicitud.Nombre?.Trim();
        if (string.IsNullOrEmpty(nombre))
            throw new ArgumentException("Escribe el nombre del puesto.", nameof(solicitud));
        if (nombre.Length > 100)
            throw new ArgumentException("El nombre del puesto es muy largo (máximo 100 letras).", nameof(solicitud));
        await repositorio.GuardarPuestoAsync(solicitud.IdPuesto, nombre, solicitud.Activo, usuario, cancelacion);
        return await repositorio.ConsultarPuestosAsync(cancelacion);
    }

    public async Task<IReadOnlyList<PuestoAdmin>> EliminarPuestoAsync(byte idPuesto, string usuario, CancellationToken cancelacion = default)
    {
        if (idPuesto == 0) throw new ArgumentException("El puesto no es válido.", nameof(idPuesto));
        await repositorio.EliminarPuestoAsync(idPuesto, usuario, cancelacion);
        return await repositorio.ConsultarPuestosAsync(cancelacion);
    }

    private static string TipoValido(string? tipo)
    {
        var t = tipo?.Trim().ToUpperInvariant() ?? string.Empty;
        return TiposLista.Contains(t) ? t : throw new ArgumentException("El tipo de lista no es válido.", nameof(tipo));
    }

    public async Task<IReadOnlyList<TipoRecesoAdmin>> GuardarTipoRecesoAsync(
        SolicitudTipoReceso solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var nombre = solicitud.Nombre?.Trim();
        if (string.IsNullOrEmpty(nombre))
            throw new ArgumentException("Escribe el nombre del receso.", nameof(solicitud));
        if (nombre.Length > 50)
            throw new ArgumentException("El nombre del receso es muy largo (máximo 50 letras).", nameof(solicitud));
        if (solicitud.MinutosMaximo < MinutosMinimos || solicitud.MinutosMaximo > MinutosMaximos)
            throw new ArgumentException($"Los minutos permitidos deben ser de {MinutosMinimos} a {MinutosMaximos}.", nameof(solicitud));

        await repositorio.GuardarTipoRecesoAsync(solicitud.IdTipoReceso, nombre, solicitud.MinutosMaximo, solicitud.Activo, Lista(solicitud.IdCartera), cancelacion);
        return await repositorio.ConsultarTiposRecesoAsync(Lista(solicitud.IdCartera), cancelacion);
    }
}
