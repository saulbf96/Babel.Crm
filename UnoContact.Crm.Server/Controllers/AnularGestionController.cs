using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using UnoContact.Crm.Application.Gestion;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>
/// Anular una gestión de hoy por error de captura (07/12/2026). Sin el permiso "gestion-anular", la autoriza
/// alguien que sí lo tenga, con su usuario y contraseña (los intentos fallidos cuentan para su bloqueo).
/// Mismo límite de peticiones que el inicio de sesión.
/// </summary>
[ApiController]
[Route("api/gestion/cuentas/{idCuenta:long}/gestiones/{idGestion:long}/anular")]
[Permiso("gestion-nueva")]
public sealed class AnularGestionController(
    IServicioAnulacionGestion servicio,
    ILogger<AnularGestionController> bitacora) : ControllerBase
{
    [HttpPost]
    [EnableRateLimiting(AccesoController.PoliticaLimiteAcceso)]
    public async Task<ActionResult<ResultadoAnulacion>> Anular(
        long idCuenta, long idGestion, SolicitudAnularGestion solicitud, CancellationToken cancelacion)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        try
        {
            var r = await servicio.AnularAsync(idCuenta, idGestion, solicitud, ip, cancelacion);
            // Nunca se registra la contraseña.
            bitacora.LogInformation("Gestión {IdGestion} (cuenta {IdCuenta}) anulada por {Usuario}; autorizó {Autorizo}",
                idGestion, idCuenta, User.Identity?.Name, r.Autorizo ?? "(él mismo)");
            return Ok(r);
        }
        catch (ArgumentException)
        {
            bitacora.LogWarning("Anulación de la gestión {IdGestion} rechazada para {Usuario}; quiso autorizar {Autoriza} desde {Ip}",
                idGestion, User.Identity?.Name, solicitud.UsuarioAutoriza?.Trim().ToUpperInvariant(), ip);
            throw;
        }
    }
}
