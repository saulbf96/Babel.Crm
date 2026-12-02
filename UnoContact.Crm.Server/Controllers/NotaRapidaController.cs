using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Gestion;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>Nota flotante del usuario de la sesión (permiso "Notas" de su perfil).</summary>
[ApiController]
[Route("api/nota-rapida")]
[Permiso("herramientas-notas")]
public sealed class NotaRapidaController(IServicioNotaRapida servicio) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<NotaRapida>> Consultar(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarAsync(cancelacion));

    [HttpPut]
    public async Task<IActionResult> Guardar(NotaRapida nota, CancellationToken cancelacion)
    {
        await servicio.GuardarAsync(nota, cancelacion);
        return NoContent();
    }
}
