using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.Server.Controllers;

/// <summary>
/// Gestión de cartera. Equivale al flujo principal de FRM_GESTION_CARTERA:
/// localizar cuenta, ver teléfonos/demográficos/historial y registrar gestión o promesa.
/// La cartera siempre se toma de la sesión; nunca del cliente.
/// </summary>
[ApiController]
[Route("api/gestion")]
[Authorize(Policy = "Gestion")]
public sealed class GestionController(IServicioGestion servicio) : ControllerBase
{
    [HttpGet("tipos")]
    public async Task<ActionResult<IReadOnlyList<TipoGestionDto>>> Tipos(CancellationToken cancelacion)
    {
        var tipos = await servicio.ConsultarTiposAsync(cancelacion);
        return Ok(tipos);
    }

    /// <summary>Reglas de la promesa de la campaña activa (días máximos, tope = saldo, monto mínimo).</summary>
    [HttpGet("reglas")]
    public async Task<ActionResult<ReglasCampana>> Reglas(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarReglasAsync(cancelacion));

    /// <summary>Catálogos de la captura: lugar de pago, razón de mora y fuente de ingreso.</summary>
    [HttpGet("opciones")]
    public async Task<ActionResult<IReadOnlyList<OpcionGestion>>> Opciones(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarOpcionesAsync(cancelacion));

    /// <summary>Productividad de hoy del gestor de la sesión.</summary>
    /// <summary>"La tengo abierta" (latido) + quién más la tiene + qué gestionaron otros desde <c>desde</c>.</summary>
    [HttpPost("cuentas/{idCuenta:long}/presencia")]
    public async Task<ActionResult<PresenciaCuenta>> Presencia(long idCuenta, SolicitudPresencia solicitud, CancellationToken cancelacion) =>
        Ok(await servicio.PresenciaAsync(idCuenta, solicitud.Desde, cancelacion));

    /// <summary>Al cerrar o cambiar de cuenta.</summary>
    [HttpDelete("cuentas/{idCuenta:long}/presencia")]
    public async Task<IActionResult> Liberar(long idCuenta, CancellationToken cancelacion)
    {
        await servicio.LiberarAsync(idCuenta, cancelacion);
        return NoContent();
    }

    [HttpGet("productividad")]
    public async Task<ActionResult<ProductividadDia>> Productividad(CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarProductividadAsync(cancelacion));

    [HttpGet("cuentas")]
    public async Task<ActionResult<IReadOnlyList<CuentaResumen>>> ConsultarCuentas(
        [FromQuery] string? texto, CancellationToken cancelacion)
    {
        var cuentas = await servicio.ConsultarCuentasAsync(texto, cancelacion);
        return Ok(cuentas);
    }

    [HttpPost("cuentas")]
    public async Task<ActionResult<ResultadoCuenta>> CrearCuenta(
        SolicitudCuenta solicitud, CancellationToken cancelacion)
    {
        var resultado = await servicio.CrearCuentaAsync(solicitud, cancelacion);
        return Ok(resultado);
    }

    [HttpGet("cuentas/{idCuenta:long}")]
    public async Task<ActionResult<CuentaDetalle>> ConsultarCuenta(
        long idCuenta, CancellationToken cancelacion)
    {
        var cuenta = await servicio.ConsultarCuentaAsync(idCuenta, cancelacion);
        return cuenta is null ? NotFound() : Ok(cuenta);
    }

    [HttpGet("cuentas/{idCuenta:long}/telefonos")]
    public async Task<ActionResult<IReadOnlyList<TelefonoResumen>>> Telefonos(
        long idCuenta, CancellationToken cancelacion)
    {
        var telefonos = await servicio.ConsultarTelefonosAsync(idCuenta, cancelacion);
        return Ok(telefonos);
    }

    /// <summary>Carátula: datos de la campaña que el layout marca "Gestor", en su orden.</summary>
    [HttpGet("cuentas/{idCuenta:long}/datos-campana")]
    public async Task<ActionResult<IReadOnlyList<DatoCampana>>> DatosCampana(
        long idCuenta, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarDatosCampanaAsync(idCuenta, cancelacion));

    [HttpPost("cuentas/{idCuenta:long}/telefonos")]
    public async Task<ActionResult<ResultadoOperacion>> RegistrarTelefono(
        long idCuenta, SolicitudTelefono solicitud, CancellationToken cancelacion)
    {
        var resultado = await servicio.RegistrarTelefonoAsync(idCuenta, solicitud, cancelacion);
        return Ok(resultado);
    }

    /// <summary>De quién es el teléfono: titular, referido o sin dato.</summary>
    [HttpPut("cuentas/{idCuenta:long}/telefonos/{idTelefono:long}")]
    public async Task<ActionResult<ResultadoOperacion>> EditarTelefono(
        long idCuenta, long idTelefono, DeQuienTelefono deQuien, CancellationToken cancelacion) =>
        Ok(await servicio.EditarTelefonoAsync(idCuenta, idTelefono, deQuien, cancelacion));

    [HttpGet("cuentas/{idCuenta:long}/gestiones")]
    public async Task<ActionResult<IReadOnlyList<GestionResumen>>> Gestiones(
        long idCuenta, CancellationToken cancelacion)
    {
        var gestiones = await servicio.ConsultarGestionesAsync(idCuenta, cancelacion);
        return Ok(gestiones);
    }

    [HttpPost("cuentas/{idCuenta:long}/gestiones")]
    public async Task<ActionResult<ResultadoOperacion>> RegistrarGestion(
        long idCuenta, SolicitudGestion solicitud, CancellationToken cancelacion)
    {
        var resultado = await servicio.RegistrarGestionAsync(
            solicitud with { IdCuenta = idCuenta }, cancelacion);
        return Ok(resultado);
    }

    [HttpGet("cuentas/{idCuenta:long}/promesas")]
    public async Task<ActionResult<IReadOnlyList<PromesaResumen>>> Promesas(
        long idCuenta, CancellationToken cancelacion)
    {
        var promesas = await servicio.ConsultarPromesasAsync(idCuenta, cancelacion);
        return Ok(promesas);
    }

    [HttpPost("cuentas/{idCuenta:long}/promesas")]
    public async Task<ActionResult<ResultadoOperacion>> RegistrarPromesa(
        long idCuenta, SolicitudPromesa solicitud, CancellationToken cancelacion)
    {
        var resultado = await servicio.RegistrarPromesaAsync(
            solicitud with { IdCuenta = idCuenta }, cancelacion);
        return Ok(resultado);
    }

    [HttpGet("cuentas/{idCuenta:long}/pagos-reportados")]
    public async Task<ActionResult<IReadOnlyList<PagoReportadoResumen>>> PagosReportados(
        long idCuenta, CancellationToken cancelacion) =>
        Ok(await servicio.ConsultarPagosReportadosAsync(idCuenta, cancelacion));

    [HttpGet("cuentas/{idCuenta:long}/demograficos")]
    public async Task<ActionResult<IReadOnlyList<DemograficoResumen>>> Demograficos(
        long idCuenta, CancellationToken cancelacion)
    {
        var demograficos = await servicio.ConsultarDemograficosAsync(idCuenta, cancelacion);
        return Ok(demograficos);
    }
}
