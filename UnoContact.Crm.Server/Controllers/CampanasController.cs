using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Campanas;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>
/// Pantalla Campañas (30/11/2026): alta/edición de campañas y su layout de carga.
/// El layout se captura en pantalla o se lee de un archivo de ejemplo (analizar-archivo);
/// guardar siempre crea una versión nueva.
/// </summary>
[ApiController]
[Route("api/campanas")]
[Permiso("campanas")]
public sealed class CampanasController(IServicioCampanas servicio) : ControllerBase
{
    /// <summary>Tope del archivo de ejemplo (el de LEGAL pesa ~6 MB).</summary>
    private const long MaximoArchivo = 60L * 1024 * 1024;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CampanaAdmin>>> Consultar(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarAsync(cancelacion));

    [HttpPost]
    public async Task<ActionResult<ResultadoCampana>> Crear(SolicitudCampana solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.CrearAsync(solicitud, cancelacion));

    [HttpPut("{idCartera:int}")]
    public async Task<ActionResult<ResultadoCampana>> Editar(byte idCartera, SolicitudCampana solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.EditarAsync(idCartera, solicitud, cancelacion));

    /// <summary>Layout vigente (o una versión anterior con ?version=N). 204 si la campaña aún no tiene layout.</summary>
    [HttpGet("{idCartera:int}/layout")]
    public async Task<ActionResult<LayoutCampana>> Layout(byte idCartera, [FromQuery] int? version, CancellationToken cancelacion)
    {
        var layout = await servicio.ConsultarLayoutAsync(idCartera, version, cancelacion);
        return layout is null ? NoContent() : Ok(layout);
    }

    [HttpGet("{idCartera:int}/layout/versiones")]
    public async Task<ActionResult<IReadOnlyList<VersionLayout>>> Versiones(byte idCartera, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarVersionesAsync(idCartera, cancelacion));

    [HttpPut("{idCartera:int}/layout")]
    public async Task<ActionResult<ResultadoLayout>> GuardarLayout(byte idCartera, SolicitudLayout solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.GuardarLayoutAsync(idCartera, solicitud, cancelacion));

    /// <summary>
    /// Lee un archivo de ejemplo y propone columnas, tipos y destinos. No guarda nada:
    /// el archivo se lee en memoria y se descarta.
    /// </summary>
    [HttpPost("analizar-archivo")]
    [RequestSizeLimit(MaximoArchivo)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaximoArchivo)]
    public ActionResult<AnalisisArchivo> Analizar(IFormFile? archivo)
    {
        if (archivo is null || archivo.Length == 0)
            throw new ArgumentException("Selecciona un archivo.");

        using var flujo = archivo.OpenReadStream();
        return Ok(servicio.Analizar(flujo, archivo.FileName));
    }
}
