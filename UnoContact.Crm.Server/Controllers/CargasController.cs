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

    /// <summary>Cómo va una carga: la pantalla lo consulta mientras el servidor trabaja y al regresar.</summary>
    [HttpGet("{idCarga:int}")]
    public async Task<ActionResult<ResumenCarga>> ConsultarCarga(int idCarga, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarCargaAsync(idCarga, cancelacion));

    /// <summary>Sube el archivo y regresa en cuanto se valida contra el layout; el servidor lo sigue leyendo (no toca las cuentas).</summary>
    [HttpPost("preparar")]
    [RequestSizeLimit(MaximoArchivo)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaximoArchivo)]
    public async Task<ActionResult<ResumenCarga>> Preparar([FromForm] byte idCartera, IFormFile? archivo, CancellationToken cancelacion)
    {
        if (archivo is null || archivo.Length == 0) throw new ArgumentException("Selecciona el archivo.");

        // Copia propia: el archivo de la petición desaparece al contestar. Se borra sola al cerrarse (la cierra el servicio).
        var copia = new FileStream(
            Path.Combine(Path.GetTempPath(), $"carga-{Guid.NewGuid():N}.tmp"), FileMode.CreateNew, FileAccess.ReadWrite,
            FileShare.None, 81920, FileOptions.Asynchronous | FileOptions.DeleteOnClose);
        try
        {
            await archivo.CopyToAsync(copia, cancelacion);
            copia.Position = 0;
        }
        catch
        {
            await copia.DisposeAsync();
            throw;
        }
        return Ok(await servicio.PrepararAsync(idCartera, copia, archivo.FileName, cancelacion));
    }

    /// <summary>Confirma: el servidor pasa la temporal a las cuentas (todo o nada) aunque se cierre la pantalla.</summary>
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
