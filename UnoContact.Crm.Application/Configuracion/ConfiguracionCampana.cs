using UnoContact.Crm.Application.Abstracciones;

namespace UnoContact.Crm.Application.Configuracion;

/// <summary>Campaña y qué lista usa. Propia = tiene su lista; si no, usa la general.</summary>
public sealed record ListaCampana(byte IdCartera, string Nombre, bool Propia);

/// <summary>Opciones de la lista general con las que empieza la lista propia.</summary>
public sealed record SolicitudListaCampana(IReadOnlyList<int>? Ids);

/// <summary>Minutos sin actividad para cerrar la sesión.</summary>
public sealed record MinutosSesion(int Minutos);

public interface IRepositorioConfiguracionCampana
{
    Task<IReadOnlyList<ListaCampana>> ConsultarListasAsync(string tipo, CancellationToken cancelacion = default);
    Task CrearListaAsync(string tipo, byte idCartera, string ids, string usuario, CancellationToken cancelacion = default);
    Task QuitarListaAsync(string tipo, byte idCartera, string usuario, CancellationToken cancelacion = default);
    Task<int> ConsultarMinutosAsync(byte? idCartera, CancellationToken cancelacion = default);
    Task GuardarInactividadAsync(int general, string campanas, string usuario, CancellationToken cancelacion = default);
}

public interface IServicioConfiguracionCampana
{
    Task<ListaCampana> ConsultarListaAsync(string? tipo, byte idCartera, CancellationToken cancelacion = default);
    Task<ListaCampana> CrearListaAsync(string? tipo, byte idCartera, SolicitudListaCampana solicitud, CancellationToken cancelacion = default);
    Task<ListaCampana> QuitarListaAsync(string? tipo, byte idCartera, CancellationToken cancelacion = default);

    /// <summary>Minutos de inactividad que le tocan a quien trabaja en esa campaña.</summary>
    Task<int> ConsultarMinutosAsync(int idCartera, CancellationToken cancelacion = default);
    Task<int> GuardarMinutosAsync(byte idCartera, int minutos, CancellationToken cancelacion = default);
}

/// <summary>
/// Configuración por campaña (03/12/2026): cada campaña usa la lista general o la suya (lugares de pago, razones
/// de mora, fuentes de ingreso, recesos) y puede tener su propio tiempo de cierre por inactividad.
/// </summary>
public sealed class ServicioConfiguracionCampana(IRepositorioConfiguracionCampana repositorio, IUsuarioActual usuario)
    : IServicioConfiguracionCampana
{
    public const string TipoReceso = "RECESO";
    public static readonly IReadOnlySet<int> MinutosPermitidos = new HashSet<int> { 15, 30, 45, 60 };

    public async Task<ListaCampana> ConsultarListaAsync(string? tipo, byte idCartera, CancellationToken cancelacion = default) =>
        (await repositorio.ConsultarListasAsync(TipoValido(tipo), cancelacion)).FirstOrDefault(c => c.IdCartera == idCartera)
            ?? throw new ArgumentException("La campaña no existe o está inactiva.", nameof(idCartera));

    public async Task<ListaCampana> CrearListaAsync(
        string? tipo, byte idCartera, SolicitudListaCampana solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var t = TipoValido(tipo);
        ValidarCampana(idCartera);
        var ids = (solicitud.Ids ?? []).Where(i => i > 0).Distinct().ToList();
        if (ids.Count == 0) throw new ArgumentException("Elige al menos una opción.", nameof(solicitud));
        await repositorio.CrearListaAsync(t, idCartera, string.Join(',', ids), usuario.Usuario, cancelacion);
        return await ConsultarListaAsync(t, idCartera, cancelacion);
    }

    public async Task<ListaCampana> QuitarListaAsync(string? tipo, byte idCartera, CancellationToken cancelacion = default)
    {
        var t = TipoValido(tipo);
        ValidarCampana(idCartera);
        await repositorio.QuitarListaAsync(t, idCartera, usuario.Usuario, cancelacion);
        return await ConsultarListaAsync(t, idCartera, cancelacion);
    }

    public Task<int> ConsultarMinutosAsync(int idCartera, CancellationToken cancelacion = default) =>
        repositorio.ConsultarMinutosAsync(idCartera is > 0 and <= 255 ? (byte)idCartera : null, cancelacion);

    /// <summary>Solo cambia el tiempo de esa campaña; el general se queda como está.</summary>
    public async Task<int> GuardarMinutosAsync(byte idCartera, int minutos, CancellationToken cancelacion = default)
    {
        ValidarCampana(idCartera);
        if (!MinutosPermitidos.Contains(minutos))
            throw new ArgumentException("El tiempo debe ser de 15, 30, 45 o 60 minutos.", nameof(minutos));
        var general = await repositorio.ConsultarMinutosAsync(null, cancelacion);
        await repositorio.GuardarInactividadAsync(general, $"{idCartera}:{minutos}", usuario.Usuario, cancelacion);
        return await repositorio.ConsultarMinutosAsync(idCartera, cancelacion);
    }

    private static string TipoValido(string? tipo)
    {
        var t = tipo?.Trim().ToUpperInvariant() ?? string.Empty;
        return t == TipoReceso || ServicioConfiguracion.TiposLista.Contains(t)
            ? t
            : throw new ArgumentException("El tipo de lista no es válido.", nameof(tipo));
    }

    private static void ValidarCampana(byte idCartera)
    {
        if (idCartera == 0) throw new ArgumentException("Selecciona una campaña.", nameof(idCartera));
    }
}
