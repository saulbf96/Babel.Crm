using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Promesas;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>
/// Pantalla "Promesas y negociaciones" (07/12/2026): ver y cancelar promesas de la campaña activa.
/// Cancelar una promesa cancela también su negociación.
/// </summary>
[ApiController]
[Route("api/promesas")]
[Permiso("promesas")]
public sealed class PromesasController(IServicioPromesasAdmin servicio, ILogger<PromesasController> bitacora) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<PromesaAdmin>>> Consultar(
        [FromQuery] EstatusPromesa estatus = EstatusPromesa.Activas,
        [FromQuery] TipoRegistro tipo = TipoRegistro.Todo,
        [FromQuery] string? texto = null,
        CancellationToken cancelacion = default) =>
        Ok(await servicio.ConsultarAsync(estatus, tipo, texto, cancelacion));

    [HttpPost("{idPromesa:long}/cancelar")]
    public async Task<IActionResult> Cancelar(long idPromesa, SolicitudCancelarPromesa solicitud, CancellationToken cancelacion)
    {
        await servicio.CancelarAsync(idPromesa, solicitud, cancelacion);
        bitacora.LogInformation("Promesa {IdPromesa} cancelada por {Usuario}", idPromesa, User.Identity?.Name);
        return NoContent();
    }

    /// <summary>Negociaciones de BABEL sin promesa.</summary>
    [HttpPost("negociacion/{idNegociacion:long}/cancelar")]
    public async Task<IActionResult> CancelarNegociacion(long idNegociacion, SolicitudCancelarPromesa solicitud, CancellationToken cancelacion)
    {
        await servicio.CancelarNegociacionAsync(idNegociacion, solicitud, cancelacion);
        bitacora.LogInformation("Negociación {IdNegociacion} cancelada por {Usuario}", idNegociacion, User.Identity?.Name);
        return NoContent();
    }
}
