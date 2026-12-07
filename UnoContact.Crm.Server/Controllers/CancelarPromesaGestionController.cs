using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using UnoContact.Crm.Application.Promesas;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>
/// Cancelar una promesa (y su negociación) desde Gestión (07/12/2026). Si el gestor no tiene el permiso
/// "promesas", la autoriza alguien que sí, con su usuario y contraseña (mismas reglas que el login:
/// los intentos fallidos cuentan para el bloqueo). Lleva el mismo límite de peticiones que el inicio de sesión.
/// </summary>
[ApiController]
[Route("api/gestion/cuentas/{idCuenta:long}/promesas/{idPromesa:long}/cancelar")]
[Permiso("gestion-nueva")]
public sealed class CancelarPromesaGestionController(
    IServicioPromesasAdmin servicio,
    ILogger<CancelarPromesaGestionController> bitacora) : ControllerBase
{
    [HttpPost]
    [EnableRateLimiting(AccesoController.PoliticaLimiteAcceso)]
    public async Task<ActionResult<ResultadoCancelacion>> Cancelar(
        long idCuenta, long idPromesa, SolicitudCancelarDesdeGestion solicitud, CancellationToken cancelacion)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        try
        {
            var resultado = await servicio.CancelarDesdeGestionAsync(idCuenta, idPromesa, solicitud, ip, cancelacion);
            // Nunca se registra la contraseña.
            bitacora.LogInformation("Promesa {IdPromesa} (cuenta {IdCuenta}) cancelada desde Gestión por {Usuario}; autorizó {Autorizo}",
                idPromesa, idCuenta, User.Identity?.Name, resultado.Autorizo ?? "(él mismo)");
            return Ok(resultado);
        }
        catch (ArgumentException)
        {
            bitacora.LogWarning("Cancelación de promesa {IdPromesa} rechazada para {Usuario}; quiso autorizar {Autoriza} desde {Ip}",
                idPromesa, User.Identity?.Name, solicitud.UsuarioAutoriza?.Trim().ToUpperInvariant(), ip);
            throw;
        }
    }
}
