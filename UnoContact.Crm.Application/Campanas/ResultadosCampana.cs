namespace UnoContact.Crm.Application.Campanas;

/// <summary>Un resultado ("¿Qué pasó?") que puede usar la campaña. Incluido = está en su lista.</summary>
public sealed record ResultadoDeCampana(
    byte IdTipoGestion,
    string Nombre,
    string Contacto,
    string Accion,
    byte? IdCalificacion,
    string? Calificacion,
    bool EsPropio,
    bool Incluido,
    int Orden);

/// <summary>Configuración de resultados de una campaña: lista propia o la general, y reglas de la promesa.</summary>
public sealed record ConfiguracionResultados(
    bool ResultadosPropios,
    int PromesaDiasMaximo,
    bool PromesaTopeSaldo,
    IReadOnlyList<ResultadoDeCampana> Resultados);

/// <summary>Un resultado elegido y su orden dentro de su grupo.</summary>
public sealed record ResultadoElegido(byte IdTipoGestion, int Orden);

public sealed record SolicitudResultados(
    bool ResultadosPropios,
    int PromesaDiasMaximo,
    bool PromesaTopeSaldo,
    IReadOnlyList<ResultadoElegido>? Resultados);

/// <summary>Alta (IdTipoGestion null) o edición de un resultado propio de la campaña.</summary>
public sealed record SolicitudResultadoPropio(
    byte? IdTipoGestion,
    string? Nombre,
    string? Contacto,
    string? Accion,
    byte? IdCalificacion);

public sealed record CalificacionTelefonoDto(byte IdCalificacion, string Nombre, string Tipo);

public interface IRepositorioResultadosCampana
{
    Task<(bool Propios, int Dias, bool Tope)?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default);
    Task<IReadOnlyList<ResultadoDeCampana>> ConsultarResultadosAsync(byte idCartera, CancellationToken cancelacion = default);
    Task GuardarAsync(byte idCartera, bool propios, string lista, int dias, bool tope, string usuario, CancellationToken cancelacion = default);
    Task<long> GuardarPropioAsync(byte idCartera, byte? idTipoGestion, string nombre, string contacto, string accion, byte? idCalificacion, CancellationToken cancelacion = default);
    Task<IReadOnlyList<CalificacionTelefonoDto>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default);
}

public interface IServicioResultadosCampana
{
    Task<ConfiguracionResultados> ConsultarAsync(byte idCartera, CancellationToken cancelacion = default);
    Task<ConfiguracionResultados> GuardarAsync(byte idCartera, SolicitudResultados solicitud, CancellationToken cancelacion = default);
    Task<ConfiguracionResultados> GuardarPropioAsync(byte idCartera, SolicitudResultadoPropio solicitud, CancellationToken cancelacion = default);
    Task<IReadOnlyList<CalificacionTelefonoDto>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default);
}

/// <summary>
/// #7 Resultados por campaña (01/12/2026). En BABEL cada campaña tiene su lista de status y reglas
/// escritas en el código; aquí se configuran en Campañas → Resultados. Sin lista propia se usa la general.
/// </summary>
public sealed class ServicioResultadosCampana(IRepositorioResultadosCampana repositorio, Abstracciones.IUsuarioActual usuario)
    : IServicioResultadosCampana
{
    public const int DiasMinimos = 1;
    public const int DiasMaximos = 90;
    public static readonly IReadOnlySet<string> Grupos = new HashSet<string>(StringComparer.Ordinal) { "TITULAR", "TERCERO", "NO" };
    public static readonly IReadOnlySet<string> Acciones = new HashSet<string>(StringComparer.Ordinal) { "COMENTARIO", "PROMESA" };

    public async Task<ConfiguracionResultados> ConsultarAsync(byte idCartera, CancellationToken cancelacion = default)
    {
        ValidarCampana(idCartera);
        var reglas = await repositorio.ConsultarReglasAsync(idCartera, cancelacion)
            ?? throw new ArgumentException("La campaña no existe.", nameof(idCartera));
        var lista = await repositorio.ConsultarResultadosAsync(idCartera, cancelacion);
        return new ConfiguracionResultados(reglas.Propios, reglas.Dias, reglas.Tope, lista);
    }

    public async Task<ConfiguracionResultados> GuardarAsync(
        byte idCartera, SolicitudResultados solicitud, CancellationToken cancelacion = default)
    {
        ValidarCampana(idCartera);
        ArgumentNullException.ThrowIfNull(solicitud);
        if (solicitud.PromesaDiasMaximo < DiasMinimos || solicitud.PromesaDiasMaximo > DiasMaximos)
            throw new ArgumentException($"Los días máximos de la promesa deben ser de {DiasMinimos} a {DiasMaximos}.", nameof(solicitud));

        var lista = string.Empty;
        if (solicitud.ResultadosPropios)
        {
            var elegidos = (solicitud.Resultados ?? []).DistinctBy(r => r.IdTipoGestion).ToList();
            if (elegidos.Count == 0)
                throw new ArgumentException("Elige al menos un resultado para la lista de la campaña.", nameof(solicitud));
            lista = string.Join(',', elegidos.Select(r => $"{r.IdTipoGestion}:{Math.Clamp(r.Orden, 0, 999)}"));
        }

        await repositorio.GuardarAsync(
            idCartera, solicitud.ResultadosPropios, lista, solicitud.PromesaDiasMaximo, solicitud.PromesaTopeSaldo,
            usuario.Usuario, cancelacion);
        return await ConsultarAsync(idCartera, cancelacion);
    }

    public async Task<ConfiguracionResultados> GuardarPropioAsync(
        byte idCartera, SolicitudResultadoPropio solicitud, CancellationToken cancelacion = default)
    {
        ValidarCampana(idCartera);
        ArgumentNullException.ThrowIfNull(solicitud);
        var nombre = solicitud.Nombre?.Trim();
        if (string.IsNullOrEmpty(nombre))
            throw new ArgumentException("Escribe el nombre del resultado.", nameof(solicitud));
        if (nombre.Length > 100)
            throw new ArgumentException("El nombre es muy largo (máximo 100 letras).", nameof(solicitud));
        var contacto = solicitud.Contacto?.Trim().ToUpperInvariant() ?? string.Empty;
        if (!Grupos.Contains(contacto))
            throw new ArgumentException("Elige en qué pregunta aparece el resultado.", nameof(solicitud));
        var accion = solicitud.Accion?.Trim().ToUpperInvariant() ?? "COMENTARIO";
        if (!Acciones.Contains(accion))
            throw new ArgumentException("Elige qué hace el resultado.", nameof(solicitud));

        await repositorio.GuardarPropioAsync(idCartera, solicitud.IdTipoGestion, nombre, contacto, accion, solicitud.IdCalificacion, cancelacion);
        return await ConsultarAsync(idCartera, cancelacion);
    }

    public Task<IReadOnlyList<CalificacionTelefonoDto>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarCalificacionesAsync(cancelacion);

    private static void ValidarCampana(byte idCartera)
    {
        if (idCartera == 0) throw new ArgumentException("Selecciona una campaña.", nameof(idCartera));
    }
}
