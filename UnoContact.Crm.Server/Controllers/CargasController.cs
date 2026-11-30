using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Adm;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>
/// Carga de asignaciones tipo Cuadre con el layout de la campaña (30/11/2026):
/// preparar (archivo → temporal → vista previa) y luego aplicar o cancelar.
/// </summary>
[ApiController]
[Route("api/cargas")]
[Permiso("carga-asignaciones")]
public sealed class CargasController(IServicioCargas servicio) : ControllerBase
{
    /// <summary>Tope del archivo (los reales pesan ~6 MB con 70 mil filas).</summary>
    private const long MaximoArchivo = 100L * 1024 * 1024;

    [HttpGet("procesos")]
    public async Task<ActionResult<IReadOnlyList<ProcesoAsignacionDto>>> Procesos(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarProcesosAsync(cancelacion));

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CargaAsignacionResumen>>> Consultar([FromQuery] byte? idCartera, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarAsync(idCartera, cancelacion));

    /// <summary>Sube el archivo: lo valida contra el layout, lo pasa a la temporal y regresa la vista previa (no toca las cuentas).</summary>
    [HttpPost("preparar")]
    [RequestSizeLimit(MaximoArchivo)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaximoArchivo)]
    public async Task<ActionResult<ResumenCarga>> Preparar([FromForm] byte idCartera, IFormFile? archivo, CancellationToken cancelacion)
    {
        if (archivo is null || archivo.Length == 0) throw new ArgumentException("Selecciona el archivo.");
        await using var flujo = archivo.OpenReadStream();
        return Ok(await servicio.PrepararAsync(idCartera, flujo, archivo.FileName, cancelacion));
    }

    /// <summary>Confirma: pasa la temporal a las cuentas (todo o nada).</summary>
    [HttpPost("{idCarga:int}/aplicar")]
    public async Task<ActionResult<ResumenCarga>> Aplicar(int idCarga, SolicitudAplicarCarga solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.AplicarAsync(idCarga, solicitud.ConfirmaSalidaMasiva, cancelacion));

    [HttpPost("{idCarga:int}/cancelar")]
    public async Task<IActionResult> Cancelar(int idCarga, CancellationToken cancelacion)
    {
        await servicio.CancelarAsync(idCarga, cancelacion);
        return NoContent();
    }

    [HttpGet("{idCarga:int}/avisos")]
    public async Task<ActionResult<IReadOnlyList<AvisoCarga>>> Avisos(int idCarga, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarAvisosAsync(idCarga, cancelacion));
}
