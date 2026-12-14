using UnoContact.Crm.Server.Infraestructura;
using UnoContact.Crm.Application.Carteras;
using UnoContact.Crm.Application.Catalogos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace UnoContact.Crm.Server.Controllers;

public sealed record AsignarPersonalRequest(IReadOnlyList<int>? IdsEmpleados);

/// <summary>
/// Carteras visibles y "Asignación de cartera" (cambio de campaña principal)
/// (equivalen a FRM_CONSULTA_BASE y FRM_ASIGNARPERSONAL).
/// </summary>
[ApiController]
[Route("api/carteras")]
[Authorize]
public sealed class CarterasController(IServicioCarteras servicio) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CarteraDto>>> Consultar(CancellationToken cancelacion)
    {
        var carteras = await servicio.ConsultarAsync(cancelacion);
        return Ok(carteras);
    }

    /// <summary>Empleados de la campaña de la sesión, con sus cuentas activas.</summary>
    [HttpGet("personal")]
    [Permiso("asignar-personal")]
    public async Task<ActionResult<IReadOnlyList<PersonalCartera>>> Personal(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarPersonalAsync(cancelacion));

    /// <summary>
    /// Todas las campañas activas: destino de Asignación de cartera y lista de campañas en Alta y Editar
    /// (cualquiera puede asignar a cualquier campaña). Solo requiere sesión.
    /// </summary>
    [HttpGet("destinos")]
    public async Task<ActionResult<IReadOnlyList<CarteraDto>>> Destinos(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarDestinosAsync(cancelacion));

    /// <summary>Cambia la campaña principal de los empleados a <paramref name="idCartera"/>.</summary>
    [HttpPost("{idCartera}/asignar")]
    [Permiso("asignar-personal")]
    public async Task<ActionResult<ResultadoAsignacion>> Asignar(
        byte idCartera,
        AsignarPersonalRequest solicitud,
        CancellationToken cancelacion) =>
        Ok(await servicio.AsignarAsync(new SolicitudAsignacionPersonal(solicitud.IdsEmpleados ?? [], idCartera), cancelacion));

    /// <summary>
    /// "Moverlo a &lt;mi campaña&gt;" (Alta de empleados): trae al empleado a la campaña de la sesión, si quien lo mueve
    /// también tiene acceso a la campaña donde está.
    /// </summary>
    [HttpPost("traer/{idEmpleado:int}")]
    [Permiso("asignar-personal")]
    public async Task<ActionResult<ResultadoAsignacion>> Traer(int idEmpleado, CancellationToken cancelacion) =>
        Ok(await servicio.TraerAsync(idEmpleado, cancelacion));
}
