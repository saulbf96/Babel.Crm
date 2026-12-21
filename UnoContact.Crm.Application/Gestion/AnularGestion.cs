using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Sesion;

namespace UnoContact.Crm.Application.Gestion;

/// <summary>Anular una gestión por error de captura. Sin el permiso, con la clave de quien sí lo tenga.</summary>
public sealed record SolicitudAnularGestion(string? Motivo, string? UsuarioAutoriza, string? ContrasenaAutoriza);

/// <param name="Autorizo">Quién autorizó con su clave; null = lo hizo alguien con el permiso.</param>
/// <param name="PromesasCanceladas">Promesas pendientes de esa gestión que se cancelaron con ella.</param>
public sealed record ResultadoAnulacion(string? Autorizo, int PromesasCanceladas);

public interface IRepositorioAnulacionGestion
{
    /// <returns>Cuántas promesas pendientes se cancelaron con la gestión.</returns>
    Task<int> AnularAsync(long idGestion, byte idCartera, long idCuenta, string motivo, string usuario, string? autorizo, CancellationToken cancelacion);
}

public interface IServicioAnulacionGestion
{
    Task<ResultadoAnulacion> AnularAsync(long idCuenta, long idGestion, SolicitudAnularGestion solicitud, string ip, CancellationToken cancelacion = default);
}

/// <summary>
/// Anular gestión (07/12/2026, script 67): no se borra; queda tachada con quién, quién autorizó, cuándo y por qué,
/// y ya no cuenta en productividad ni en los intentos del teléfono. Su promesa pendiente se cancela con ella.
/// Solo gestiones registradas hoy (lo revisa la base). Sin el permiso "gestion-anular" autoriza alguien que lo tenga
/// con su usuario y contraseña (ServicioAutorizacion: mismas reglas que el login).
/// </summary>
public sealed class ServicioAnulacionGestion(
    IRepositorioAnulacionGestion repositorio,
    IUsuarioActual usuario,
    IServicioAutorizacion autorizacion) : IServicioAnulacionGestion
{
    public const int MotivoMinimo = 10;
    public const int MotivoMaximo = 500;

    public async Task<ResultadoAnulacion> AnularAsync(
        long idCuenta, long idGestion, SolicitudAnularGestion solicitud, string ip, CancellationToken cancelacion = default)
    {
        if (idCuenta <= 0 || idGestion <= 0)
            throw new ArgumentException("Elige la gestión que vas a anular.");
        // El motivo se revisa ANTES de la clave: un error de captura no gasta un intento del supervisor.
        var motivo = (solicitud.Motivo ?? string.Empty).Trim();
        if (motivo.Length < MotivoMinimo)
            throw new ArgumentException($"Escribe el motivo de la anulación (al menos {MotivoMinimo} caracteres).");
        if (motivo.Length > MotivoMaximo)
            throw new ArgumentException($"El motivo no puede pasar de {MotivoMaximo} caracteres.");
        var cartera = usuario.IdCartera is >= 1 and <= 255
            ? (byte)usuario.IdCartera
            : throw new InvalidOperationException("La sesión no tiene una cartera activa.");

        string? autorizo = null;
        if (!usuario.EsRoot && !usuario.Permisos.Contains(CatalogoMenu.AnularGestion))
            autorizo = await autorizacion.AutorizarAsync(
                solicitud.UsuarioAutoriza, solicitud.ContrasenaAutoriza, CatalogoMenu.AnularGestion, cartera, ip, cancelacion);

        var promesas = await repositorio.AnularAsync(idGestion, cartera, idCuenta, motivo, usuario.Usuario, autorizo, cancelacion);
        return new ResultadoAnulacion(autorizo, promesas);
    }
}
