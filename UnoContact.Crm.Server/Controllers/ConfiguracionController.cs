using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Campanas;
using UnoContact.Crm.Application.Configuracion;
using UnoContact.Crm.Application.Gestion;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>Administración → Configuración: catálogos generales (pestaña Recesos).</summary>
[ApiController]
[Route("api/configuracion")]
[Permiso("configuracion")]
public sealed class ConfiguracionController(
    IServicioConfiguracion servicio,
    IServicioCampanas campanas,
    IServicioResultadosCampana resultadosCampana,
    IServicioPerfiles perfiles,
    IServicioRecesosProgramados recesosProgramados) : ControllerBase
{
    // ---------------- Recesos programados por campaña (solo las que ve el usuario) ----------------
    [HttpGet("recesos-programados")]
    public async Task<ActionResult<IReadOnlyList<RecesoProgramadoAdmin>>> RecesosProgramados(CancellationToken cancelacion) =>
        Ok(await recesosProgramados.ConsultarAsync(cancelacion));

    /// <summary>Alta o edición; si está corriendo, se ajusta a quien ya está en el receso. Regresa la lista actualizada.</summary>
    [HttpPost("recesos-programados")]
    public async Task<ActionResult<IReadOnlyList<RecesoProgramadoAdmin>>> GuardarRecesoProgramado(
        SolicitudRecesoProgramado solicitud, CancellationToken cancelacion) =>
        Ok(await recesosProgramados.GuardarAsync(solicitud, cancelacion));

    [HttpDelete("recesos-programados/{idProgramado:int}")]
    public async Task<ActionResult<IReadOnlyList<RecesoProgramadoAdmin>>> EliminarRecesoProgramado(
        int idProgramado, CancellationToken cancelacion) =>
        Ok(await recesosProgramados.EliminarAsync(idProgramado, cancelacion));

    /// <summary>Quién está en el receso en este momento.</summary>
    [HttpGet("recesos-programados/{idProgramado:int}/personas")]
    public async Task<ActionResult<IReadOnlyList<PersonaEnReceso>>> PersonasEnReceso(int idProgramado, CancellationToken cancelacion) =>
        Ok(await recesosProgramados.ConsultarPersonasAsync(idProgramado, cancelacion));

    /// <summary>Terminar antes: para todos (sin idReceso; solo esta vez) o para una persona.</summary>
    [HttpPost("recesos-programados/{idProgramado:int}/terminar")]
    public async Task<ActionResult<IReadOnlyList<RecesoProgramadoAdmin>>> TerminarRecesoProgramado(
        int idProgramado, [FromQuery] long? idReceso, CancellationToken cancelacion) =>
        Ok(await recesosProgramados.TerminarAsync(idProgramado, idReceso, cancelacion));

    // ---------------- Puestos (RH) ----------------
    [HttpGet("puestos")]
    public async Task<ActionResult<IReadOnlyList<PuestoAdmin>>> Puestos(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarPuestosAsync(cancelacion));

    [HttpPost("puestos")]
    public async Task<ActionResult<IReadOnlyList<PuestoAdmin>>> GuardarPuesto(SolicitudPuesto solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.GuardarPuestoAsync(solicitud, User.Identity?.Name ?? "SISTEMA", cancelacion));

    /// <summary>Sin uso se borra; si alguien lo tiene o tuvo, se oculta y se queda para reportes.</summary>
    [HttpDelete("puestos/{idPuesto:int}")]
    public async Task<ActionResult<IReadOnlyList<PuestoAdmin>>> EliminarPuesto(byte idPuesto, CancellationToken cancelacion) =>
        Ok(await servicio.EliminarPuestoAsync(idPuesto, User.Identity?.Name ?? "SISTEMA", cancelacion));

    // ---------------- Perfiles de acceso ----------------
    [HttpGet("perfiles")]
    public async Task<ActionResult<IReadOnlyList<PerfilAdmin>>> Perfiles(CancellationToken cancelacion) =>
        Ok(await perfiles.ConsultarAsync(cancelacion));

    /// <summary>Alta o edición (nombre, descripción, activo); regresa la lista actualizada.</summary>
    [HttpPost("perfiles")]
    public async Task<ActionResult<IReadOnlyList<PerfilAdmin>>> GuardarPerfil(SolicitudPerfil solicitud, CancellationToken cancelacion) =>
        Ok(await perfiles.GuardarAsync(solicitud, cancelacion));

    /// <summary>Permisos del perfil (lista completa de claves); regresa la lista actualizada.</summary>
    [HttpPut("perfiles/{idPerfil:int}/permisos")]
    public async Task<ActionResult<IReadOnlyList<PerfilAdmin>>> GuardarPermisosPerfil(
        byte idPerfil, SolicitudPermisosPerfil solicitud, CancellationToken cancelacion) =>
        Ok(await perfiles.GuardarPermisosAsync(idPerfil, solicitud, cancelacion));

    /// <summary>Elimina un perfil sin usuarios; regresa la lista actualizada.</summary>
    [HttpDelete("perfiles/{idPerfil:int}")]
    public async Task<ActionResult<IReadOnlyList<PerfilAdmin>>> EliminarPerfil(byte idPerfil, CancellationToken cancelacion) =>
        Ok(await perfiles.EliminarAsync(idPerfil, cancelacion));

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
