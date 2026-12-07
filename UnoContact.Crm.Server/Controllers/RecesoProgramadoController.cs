using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>
/// Receso programado del usuario de la sesión. Basta con tener sesión (no pide permiso de gestión):
/// el administrador puede programarlo para cualquier perfil.
/// </summary>
[ApiController]
[Route("api/receso-programado")]
public sealed class RecesoProgramadoController(IServicioRecesosProgramados servicio) : ControllerBase
{
    /// <summary>El que tiene abierto y los que le tocan hoy.</summary>
    [HttpGet]
    public async Task<ActionResult<EstadoRecesoProgramado>> Consultar(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarEstadoAsync(cancelacion));

    /// <summary>Llegó la hora: empieza su receso.</summary>
    [HttpPost("{idProgramado:int}")]
    public async Task<ActionResult<EstadoRecesoProgramado>> Iniciar(int idProgramado, CancellationToken cancelacion) =>
        Ok(await servicio.IniciarAsync(idProgramado, cancelacion));
}
