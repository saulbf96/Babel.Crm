using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Campanas;
using UnoContact.Crm.Application.Configuracion;
using UnoContact.Crm.Application.Gestion;
using UnoContact.Crm.Application.Sesion;
using UnoContact.Crm.Server.Infraestructura;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>Administración → Configuración: catálogos generales (pestaña Recesos).</summary>
[ApiController]
[Route("api/configuracion")]
[Permiso("configuracion")]
public sealed class ConfiguracionController(
    IServicioConfiguracion servicio,
    IServicioConfiguracionCampana porCampana,
    IUsuarioActual usuario,
    IServicioArbolTipificacion arbol,
    IServicioPerfiles perfiles,
    IServicioRecesosProgramados recesosProgramados) : ControllerBase
{
    /// <summary>
    /// Solo se configura la campaña en la que se está (03/12/2026). La pantalla manda la que está mostrando:
    /// si se cambió de campaña en otra pestaña, no se guarda en la equivocada.
    /// </summary>
    private byte DeLaSesion(byte? idCartera) =>
        idCartera is > 0 && idCartera == usuario.IdCartera
            ? idCartera.Value
            : throw new ArgumentException($"Solo puedes configurar la campaña en la que estás ({usuario.Cartera}). Actualiza la página.");

    // ---------------- Recesos programados por campaña (solo los de la campaña en la que se está) ----------------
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

    // ---------------- Árbol de tipificación: el de la campaña en la que se está ----------------
    [HttpGet("campanas/{idCartera:int}/tipificacion")]
    public async Task<ActionResult<ConfiguracionArbol>> Tipificacion(byte idCartera, CancellationToken cancelacion) =>
        Ok(await arbol.ConsultarAsync(DeLaSesion(idCartera), cancelacion));

    [HttpPut("campanas/{idCartera:int}/tipificacion")]
    public async Task<ActionResult<ConfiguracionArbol>> GuardarTipificacion(byte idCartera, SolicitudArbol solicitud, CancellationToken cancelacion) =>
        Ok(await arbol.GuardarAsync(DeLaSesion(idCartera), solicitud, cancelacion));

    /// <summary>Crea la lista propia como copia de la general.</summary>
    [HttpPost("campanas/{idCartera:int}/tipificacion/propia")]
    public async Task<ActionResult<ConfiguracionArbol>> CrearTipificacionPropia(byte idCartera, CancellationToken cancelacion) =>
        Ok(await arbol.CambiarListaAsync(DeLaSesion(idCartera), true, cancelacion));

    /// <summary>Vuelve a la lista general.</summary>
    [HttpDelete("campanas/{idCartera:int}/tipificacion/propia")]
    public async Task<ActionResult<ConfiguracionArbol>> QuitarTipificacionPropia(byte idCartera, CancellationToken cancelacion) =>
        Ok(await arbol.CambiarListaAsync(DeLaSesion(idCartera), false, cancelacion));

    /// <summary>El general lo usan todas las campañas sin lista propia: lleva su propio permiso.</summary>
    [HttpGet("tipificacion-general")]
    [Permiso(CatalogoMenu.TipificacionGeneral)]
    public async Task<ActionResult<ConfiguracionArbol>> TipificacionGeneral(CancellationToken cancelacion) =>
        Ok(await arbol.ConsultarAsync(null, cancelacion));

    [HttpPut("tipificacion-general")]
    [Permiso(CatalogoMenu.TipificacionGeneral)]
    public async Task<ActionResult<ConfiguracionArbol>> GuardarTipificacionGeneral(SolicitudArbol solicitud, CancellationToken cancelacion) =>
        Ok(await arbol.GuardarAsync(null, solicitud, cancelacion));

    // ---------------- ¿La campaña usa la lista general o la suya? (LUGAR_PAGO, RAZON_MORA, FUENTE_INGRESO, RECESO) ----------------
    [HttpGet("listas/{tipo}/{idCartera:int}")]
    public async Task<ActionResult<ListaCampana>> Lista(string tipo, byte idCartera, CancellationToken cancelacion) =>
        Ok(await porCampana.ConsultarListaAsync(tipo, DeLaSesion(idCartera), cancelacion));

    /// <summary>Crea la lista propia con lo elegido de la general.</summary>
    [HttpPost("listas/{tipo}/{idCartera:int}")]
    public async Task<ActionResult<ListaCampana>> CrearLista(
        string tipo, byte idCartera, SolicitudListaCampana solicitud, CancellationToken cancelacion) =>
        Ok(await porCampana.CrearListaAsync(tipo, DeLaSesion(idCartera), solicitud, cancelacion));

    /// <summary>Vuelve a la lista general.</summary>
    [HttpDelete("listas/{tipo}/{idCartera:int}")]
    public async Task<ActionResult<ListaCampana>> QuitarLista(string tipo, byte idCartera, CancellationToken cancelacion) =>
        Ok(await porCampana.QuitarListaAsync(tipo, DeLaSesion(idCartera), cancelacion));

    // ---------------- Cierre de sesión por inactividad ----------------
    [HttpGet("inactividad/{idCartera:int}")]
    public async Task<ActionResult<MinutosSesion>> Inactividad(byte idCartera, CancellationToken cancelacion) =>
        Ok(new MinutosSesion(await porCampana.ConsultarMinutosAsync(DeLaSesion(idCartera), cancelacion)));

    [HttpPut("inactividad/{idCartera:int}")]
    public async Task<ActionResult<MinutosSesion>> GuardarInactividad(
        byte idCartera, MinutosSesion solicitud, CancellationToken cancelacion)
    {
        var minutos = await porCampana.GuardarMinutosAsync(DeLaSesion(idCartera), solicitud.Minutos, cancelacion);
        // A quien lo cambia le aplica en ese momento; a los demás, al volver a entrar o cambiar de campaña.
        await CookieSesion.EmitirAsync(HttpContext, User.Claims, minutos);
        return Ok(new MinutosSesion(minutos));
    }

    /// <summary>Lista de la captura: LUGAR_PAGO, RAZON_MORA o FUENTE_INGRESO. Con idCartera, la que usa esa campaña.</summary>
    [HttpGet("opciones/{tipo}")]
    public async Task<ActionResult<IReadOnlyList<OpcionGestionAdmin>>> Opciones(
        string tipo, [FromQuery] byte? idCartera, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarOpcionesAsync(tipo, DeLaSesion(idCartera), cancelacion));

    /// <summary>Alta o edición de una opción; regresa la lista actualizada.</summary>
    [HttpPost("opciones")]
    public async Task<ActionResult<IReadOnlyList<OpcionGestionAdmin>>> GuardarOpcion(
        SolicitudOpcionGestion solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.GuardarOpcionAsync(solicitud with { IdCartera = DeLaSesion(solicitud.IdCartera) }, cancelacion));

    /// <summary>Elimina una opción que nunca se usó; regresa la lista actualizada.</summary>
    [HttpDelete("opciones/{tipo}/{idOpcion:int}")]
    public async Task<ActionResult<IReadOnlyList<OpcionGestionAdmin>>> EliminarOpcion(
        string tipo, int idOpcion, [FromQuery] byte? idCartera, CancellationToken cancelacion) =>
        Ok(await servicio.EliminarOpcionAsync(tipo, idOpcion, DeLaSesion(idCartera), cancelacion));

    /// <summary>Elimina un tipo de receso que nunca se usó; regresa la lista actualizada.</summary>
    [HttpDelete("tipos-receso/{idTipoReceso:int}")]
    public async Task<ActionResult<IReadOnlyList<TipoRecesoAdmin>>> EliminarTipoReceso(
        byte idTipoReceso, [FromQuery] byte? idCartera, CancellationToken cancelacion) =>
        Ok(await servicio.EliminarTipoRecesoAsync(idTipoReceso, DeLaSesion(idCartera), cancelacion));

    [HttpGet("calificaciones-telefono")]
    public async Task<ActionResult<IReadOnlyList<CalificacionTelefonoConfig>>> Calificaciones(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarCalificacionesAsync(cancelacion));

    [HttpGet("tipos-receso")]
    public async Task<ActionResult<IReadOnlyList<TipoRecesoAdmin>>> TiposReceso([FromQuery] byte? idCartera, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarTiposRecesoAsync(DeLaSesion(idCartera), cancelacion));

    /// <summary>Alta o edición; regresa la lista actualizada.</summary>
    [HttpPost("tipos-receso")]
    public async Task<ActionResult<IReadOnlyList<TipoRecesoAdmin>>> GuardarTipoReceso(
        SolicitudTipoReceso solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.GuardarTipoRecesoAsync(solicitud with { IdCartera = DeLaSesion(solicitud.IdCartera) }, cancelacion));
}
