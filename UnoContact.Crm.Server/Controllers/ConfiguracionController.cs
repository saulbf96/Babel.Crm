using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Campanas;
using UnoContact.Crm.Application.Configuracion;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>Administración → Configuración: catálogos generales (pestaña Recesos).</summary>
[ApiController]
[Route("api/configuracion")]
[Permiso("configuracion")]
public sealed class ConfiguracionController(
    IServicioConfiguracion servicio,
    IServicioCampanas campanas,
    IServicioResultadosCampana resultadosCampana) : ControllerBase
{
    // ---------------- Resultados por campaña (#7): todo en la pestaña "Resultados de llamada" ----------------
    /// <summary>Campañas para elegir en la pestaña (nombre y si usa lista propia).</summary>
    [HttpGet("campanas")]
    public async Task<ActionResult<IEnumerable<object>>> Campanas(CancellationToken cancelacion) =>
        Ok((await campanas.ConsultarAsync(cancelacion))
            .Where(c => c.Activo)
            .OrderBy(c => c.Nombre, StringComparer.OrdinalIgnoreCase)
            .Select(c => new { c.IdCartera, c.Nombre, c.ResultadosPropios, c.ResultadosEnLista, c.PromesaDiasMaximo }));

    [HttpGet("campanas/{idCartera:int}/resultados")]
    public async Task<ActionResult<ConfiguracionResultados>> ResultadosCampana(byte idCartera, CancellationToken cancelacion) =>
        Ok(await resultadosCampana.ConsultarAsync(idCartera, cancelacion));

    [HttpPut("campanas/{idCartera:int}/resultados")]
    public async Task<ActionResult<ConfiguracionResultados>> GuardarResultadosCampana(
        byte idCartera, SolicitudResultados solicitud, CancellationToken cancelacion) =>
        Ok(await resultadosCampana.GuardarAsync(idCartera, solicitud, cancelacion));

    [HttpPost("campanas/{idCartera:int}/resultados/propios")]
    public async Task<ActionResult<ConfiguracionResultados>> GuardarResultadoPropio(
        byte idCartera, SolicitudResultadoPropio solicitud, CancellationToken cancelacion) =>
        Ok(await resultadosCampana.GuardarPropioAsync(idCartera, solicitud, cancelacion));

    /// <summary>Lista de la captura: LUGAR_PAGO, RAZON_MORA o FUENTE_INGRESO.</summary>
    [HttpGet("opciones/{tipo}")]
    public async Task<ActionResult<IReadOnlyList<OpcionGestionAdmin>>> Opciones(string tipo, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarOpcionesAsync(tipo, cancelacion));

    /// <summary>Alta o edición de una opción; regresa la lista actualizada.</summary>
    [HttpPost("opciones")]
    public async Task<ActionResult<IReadOnlyList<OpcionGestionAdmin>>> GuardarOpcion(
        SolicitudOpcionGestion solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.GuardarOpcionAsync(solicitud, cancelacion));

    /// <summary>Elimina una opción que nunca se usó; regresa la lista actualizada.</summary>
    [HttpDelete("opciones/{tipo}/{idOpcion:int}")]
    public async Task<ActionResult<IReadOnlyList<OpcionGestionAdmin>>> EliminarOpcion(
        string tipo, int idOpcion, CancellationToken cancelacion) =>
        Ok(await servicio.EliminarOpcionAsync(tipo, idOpcion, cancelacion));

    /// <summary>Elimina un tipo de receso que nunca se usó; regresa la lista actualizada.</summary>
    [HttpDelete("tipos-receso/{idTipoReceso:int}")]
    public async Task<ActionResult<IReadOnlyList<TipoRecesoAdmin>>> EliminarTipoReceso(
        byte idTipoReceso, CancellationToken cancelacion) =>
        Ok(await servicio.EliminarTipoRecesoAsync(idTipoReceso, cancelacion));

    // ---------------- Resultados de llamada (lista general, #7) ----------------
    [HttpGet("resultados")]
    public async Task<ActionResult<IReadOnlyList<ResultadoGeneral>>> Resultados(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarResultadosGeneralesAsync(cancelacion));

    /// <summary>Alta o edición de un resultado general; regresa la lista actualizada.</summary>
    [HttpPost("resultados")]
    public async Task<ActionResult<IReadOnlyList<ResultadoGeneral>>> GuardarResultado(
        SolicitudResultadoGeneral solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.GuardarResultadoGeneralAsync(solicitud, cancelacion));

    /// <summary>Orden de los resultados de una pregunta; regresa la lista actualizada.</summary>
    [HttpPut("resultados/orden")]
    public async Task<ActionResult<IReadOnlyList<ResultadoGeneral>>> OrdenarResultados(
        SolicitudOrdenResultados solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.OrdenarResultadosGeneralesAsync(solicitud, cancelacion));

    [HttpGet("calificaciones-telefono")]
    public async Task<ActionResult<IReadOnlyList<CalificacionTelefonoConfig>>> Calificaciones(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarCalificacionesAsync(cancelacion));

    [HttpGet("tipos-receso")]
    public async Task<ActionResult<IReadOnlyList<TipoRecesoAdmin>>> TiposReceso(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarTiposRecesoAsync(cancelacion));

    /// <summary>Alta o edición; regresa la lista actualizada.</summary>
    [HttpPost("tipos-receso")]
    public async Task<ActionResult<IReadOnlyList<TipoRecesoAdmin>>> GuardarTipoReceso(
        SolicitudTipoReceso solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.GuardarTipoRecesoAsync(solicitud, cancelacion));
}
