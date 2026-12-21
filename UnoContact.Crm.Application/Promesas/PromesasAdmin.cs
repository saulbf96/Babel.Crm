using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Sesion;

namespace UnoContact.Crm.Application.Promesas;

/// <summary>A = activas (pendientes con fecha de hoy en adelante), V = vencidas, C = canceladas, T = todas.</summary>
public enum EstatusPromesa { Activas, Vencidas, Canceladas, Todas }

/// <summary>Todo, solo promesas (sin negociación) o solo negociaciones.</summary>
public enum TipoRegistro { Todo, Promesas, Negociaciones }

/// <summary>Renglón de la pantalla "Promesas y negociaciones": una promesa (con su negociación si tiene)
/// o una negociación SIN promesa (las de BABEL).</summary>
/// <param name="IdPromesa">null = negociación de BABEL sin promesa.</param>
/// <param name="Estatus">ACTIVA, VENCIDA, CANCELADA, CUMPLIDA o ROTA (calculado en la base).</param>
/// <param name="IdNegociacion">Si es (o tiene) negociación.</param>
/// <param name="DeBabel">Negociación de BABEL sin promesa ni detalle de pagos.</param>
public sealed record PromesaAdmin(
    long? IdPromesa,
    long IdCuenta,
    string NumeroCuenta,
    string? NombreCliente,
    string Cartera,
    string? Gestor,
    decimal Monto,
    DateOnly FechaPromesa,
    string? TipoPromesa,
    string Estatus,
    DateTime FechaRegistro,
    long? IdNegociacion,
    int? NumeroPagos,
    decimal? MontoFinal,
    bool DeBabel,
    DateTime? FechaCancelacion,
    string? UsuarioCancelacion,
    string? MotivoCancelacion,
    string? AutorizoCancelacion = null);

public sealed record SolicitudCancelarPromesa(string? Motivo);

/// <summary>Desde Gestión: si quien cancela no tiene el permiso, autoriza alguien que sí, con su usuario y contraseña.</summary>
public sealed record SolicitudCancelarDesdeGestion(string? Motivo, string? UsuarioAutoriza, string? ContrasenaAutoriza);

/// <summary>Quién autorizó (null = lo hizo alguien con el permiso, sin pedir clave).</summary>
public sealed record ResultadoCancelacion(string? Autorizo);

public interface IRepositorioPromesasAdmin
{
    Task<IReadOnlyList<PromesaAdmin>> ConsultarAsync(byte? idCartera, EstatusPromesa estatus, TipoRegistro tipo, string? texto, CancellationToken cancelacion);

    /// <param name="autorizo">Quién autorizó con su clave (desde Gestión); null = el mismo usuario.</param>
    /// <param name="idCuentaAbierta">Desde Gestión: la promesa debe ser de esa cuenta.</param>
    Task CancelarAsync(long idPromesa, byte? idCartera, string motivo, string usuario, string? autorizo, long? idCuentaAbierta, CancellationToken cancelacion);

    Task CancelarNegociacionAsync(long idNegociacion, byte? idCartera, string motivo, string usuario, CancellationToken cancelacion);
}

public interface IServicioPromesasAdmin
{
    Task<IReadOnlyList<PromesaAdmin>> ConsultarAsync(EstatusPromesa estatus, TipoRegistro tipo, string? texto, CancellationToken cancelacion = default);

    Task CancelarAsync(long idPromesa, SolicitudCancelarPromesa solicitud, CancellationToken cancelacion = default);

    /// <summary>Solo negociaciones SIN promesa (las de BABEL); las demás se cancelan desde su promesa.</summary>
    Task CancelarNegociacionAsync(long idNegociacion, SolicitudCancelarPromesa solicitud, CancellationToken cancelacion = default);

    /// <summary>Gestor desde Gestión: sin el permiso, pide usuario y contraseña de quien lo tenga.</summary>
    Task<ResultadoCancelacion> CancelarDesdeGestionAsync(long idCuenta, long idPromesa, SolicitudCancelarDesdeGestion solicitud, string ip, CancellationToken cancelacion = default);
}

/// <summary>
/// Cancelar promesas y negociaciones (07/12/2026). Cancelar = Estatus CANCELADA con quién, cuándo y motivo; nunca se borra.
/// Una negociación se cancela con su promesa (la promesa es su primer pago). Al cancelar, la cuenta ya admite otra promesa.
/// Siempre dentro de la campaña activa de la sesión; ROOT ve y cancela en todas.
/// </summary>
public sealed class ServicioPromesasAdmin(
    IRepositorioPromesasAdmin repositorio,
    IUsuarioActual usuario,
    IServicioAutorizacion autorizacion) : IServicioPromesasAdmin
{
    public const int MotivoMinimo = 10;
    public const int MotivoMaximo = 500;

    public Task<IReadOnlyList<PromesaAdmin>> ConsultarAsync(EstatusPromesa estatus, TipoRegistro tipo, string? texto, CancellationToken cancelacion = default) =>
        repositorio.ConsultarAsync(Cartera(), estatus, tipo, string.IsNullOrWhiteSpace(texto) ? null : texto.Trim(), cancelacion);

    public Task CancelarAsync(long idPromesa, SolicitudCancelarPromesa solicitud, CancellationToken cancelacion = default)
    {
        if (idPromesa <= 0)
            throw new ArgumentException("Elige la promesa que vas a cancelar.");
        return repositorio.CancelarAsync(idPromesa, Cartera(), ValidarMotivo(solicitud.Motivo), usuario.Usuario, null, null, cancelacion);
    }

    public async Task<ResultadoCancelacion> CancelarDesdeGestionAsync(
        long idCuenta, long idPromesa, SolicitudCancelarDesdeGestion solicitud, string ip, CancellationToken cancelacion = default)
    {
        if (idCuenta <= 0 || idPromesa <= 0)
            throw new ArgumentException("Elige la promesa que vas a cancelar.");
        // El motivo se revisa ANTES de la clave: así un error de captura no gasta un intento del supervisor.
        var motivo = ValidarMotivo(solicitud.Motivo);
        var cartera = usuario.IdCartera is >= 1 and <= 255
            ? (byte)usuario.IdCartera
            : throw new InvalidOperationException("La sesión no tiene una cartera activa.");

        string? autorizo = null;
        if (!usuario.EsRoot && !usuario.Permisos.Contains(CatalogoMenu.Promesas))
            autorizo = await autorizacion.AutorizarAsync(
                solicitud.UsuarioAutoriza, solicitud.ContrasenaAutoriza, CatalogoMenu.Promesas, cartera, ip, cancelacion);

        await repositorio.CancelarAsync(idPromesa, cartera, motivo, usuario.Usuario, autorizo, idCuenta, cancelacion);
        return new ResultadoCancelacion(autorizo);
    }

    public Task CancelarNegociacionAsync(long idNegociacion, SolicitudCancelarPromesa solicitud, CancellationToken cancelacion = default)
    {
        if (idNegociacion <= 0)
            throw new ArgumentException("Elige la negociación que vas a cancelar.");
        return repositorio.CancelarNegociacionAsync(idNegociacion, Cartera(), ValidarMotivo(solicitud.Motivo), usuario.Usuario, cancelacion);
    }

    public static string ValidarMotivo(string? motivo)
    {
        var m = (motivo ?? string.Empty).Trim();
        if (m.Length < MotivoMinimo)
            throw new ArgumentException($"Escribe el motivo de la cancelación (al menos {MotivoMinimo} caracteres).");
        if (m.Length > MotivoMaximo)
            throw new ArgumentException($"El motivo no puede pasar de {MotivoMaximo} caracteres.");
        return m;
    }

    /// <summary>ROOT ve y opera todas (null); los demás, solo su campaña.</summary>
    private byte? Cartera() =>
        usuario.EsRoot ? null
        : usuario.IdCartera is >= 1 and <= 255
            ? (byte)usuario.IdCartera
            : throw new InvalidOperationException("La sesión no tiene una cartera activa.");
}
