using System.Security.Claims;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Carteras;
using UnoContact.Crm.Application.Configuracion;
using UnoContact.Crm.Application.Sesion;
using UnoContact.Crm.Infrastructure.Identidad;
using UnoContact.Crm.Server.Infraestructura;
using Microsoft.AspNetCore.Mvc;

namespace UnoContact.Crm.Server.Controllers;

public sealed record CambiarCarteraRequest(byte IdCartera);

public sealed record CarteraSesionResponse(byte IdCartera, string Nombre);

/// <summary>
/// Sesión del usuario autenticado: perfiles, menú y cambio de cartera.
/// El .exe solo cambiaba MDL_INICIO.ID_BBDD; aquí se reemite la cookie con la nueva cartera.
/// </summary>
[ApiController]
[Route("api/sesion")]
public sealed class SesionController(
    IServicioSesion servicio,
    IServicioCarteras carteras,
    IServicioConfiguracionCampana configuracion,
    IRepositorioSesiones sesiones) : ControllerBase
{
    [HttpGet]
    public ActionResult<SesionDto> Get() => servicio.ObtenerSesion();

    /// <summary>Horario de acceso (de la base, al momento) y hora del servidor: la pantalla avisa y cierra al terminar.</summary>
    [HttpGet("horario")]
    public async Task<ActionResult<HorarioSesion>> Horario(CancellationToken cancelacion) =>
        int.TryParse(User.FindFirstValue(ClaimsBabel.IdUsuario), out var id)
            ? await sesiones.ConsultarHorarioAsync(id, cancelacion)
            : Unauthorized();

    [HttpPost("cartera")]
    public async Task<ActionResult<CarteraSesionResponse>> CambiarCartera(
        CambiarCarteraRequest solicitud,
        CancellationToken cancelacion)
    {
        var cartera = await carteras.ValidarAsync(solicitud.IdCartera, cancelacion);
        var antes = User.FindFirstValue(ClaimsBabel.Cartera);
        if (cartera is null)
        {
            await sesiones.RegistrarEventoAsync(User.Identity?.Name ?? string.Empty, "CAMBIO_CAMPANA_RECHAZADO",
                $"Quiso cambiarse a la campaña {solicitud.IdCartera} sin tener acceso (estaba en {antes}).",
                HttpContext.Connection.RemoteIpAddress?.ToString(),
                Infrastructure.Procedimientos.EjecutorProcedimientosSql.Equipo(HttpContext), cancelacion);
            return Problem(
                statusCode: StatusCodes.Status403Forbidden,
                title: "No tienes acceso a la cartera seleccionada.");
        }

        var claims = User.Claims
            .Where(c => c.Type is not ClaimsBabel.IdCartera and not ClaimsBabel.Cartera)
            .ToList();
        claims.Add(new Claim(ClaimsBabel.IdCartera, cartera.IdCartera.ToString()));
        claims.Add(new Claim(ClaimsBabel.Cartera, cartera.Nombre));

        // El cierre por inactividad es el de la campaña a la que se cambió.
        await CookieSesion.EmitirAsync(HttpContext, claims, await configuracion.ConsultarMinutosAsync(cartera.IdCartera, cancelacion));

        await sesiones.RegistrarEventoAsync(User.Identity?.Name ?? string.Empty, "CAMBIO_CAMPANA",
            $"De {antes} a {cartera.Nombre}.", HttpContext.Connection.RemoteIpAddress?.ToString(),
            Infrastructure.Procedimientos.EjecutorProcedimientosSql.Equipo(HttpContext), cancelacion);
        return Ok(new CarteraSesionResponse(cartera.IdCartera, cartera.Nombre));
    }
}
