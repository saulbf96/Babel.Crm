using System.Security.Claims;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Configuracion;
using UnoContact.Crm.Infrastructure.Identidad;
using UnoContact.Crm.Server.Infraestructura;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Caching.Memory;

namespace UnoContact.Crm.Server.Controllers;

public sealed record IniciarSesionRequest(string Usuario, string Contrasena);

public sealed record IniciarSesionResponse(bool DebeCambiarContrasena, string? MotivoCambioContrasena);

public sealed record CambiarContrasenaRequest(string Nueva);

/// <summary>Inicio y cierre de sesión con usuario y contraseña de BABEL (reemplaza FRM_ACCESO).</summary>
[ApiController]
[Route("api/acceso")]
public sealed class AccesoController(
    IServicioAcceso servicio,
    IServicioCambioContrasena cambioContrasena,
    IServicioConfiguracionCampana configuracion,
    IUsuarioActual usuarioActual,
    IRepositorioSesiones sesiones,
    IMemoryCache cache,
    ContextoAuditoria auditoria,
    ILogger<AccesoController> bitacora) : ControllerBase
{
    public const string PoliticaLimiteAcceso = "acceso";

    [HttpPost("iniciar")]
    [AllowAnonymous]
    [EnableRateLimiting(PoliticaLimiteAcceso)]
    public async Task<IActionResult> Iniciar(IniciarSesionRequest request, CancellationToken cancelacion)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        var resultado = await servicio.IniciarSesionAsync(
            new SolicitudAcceso(request.Usuario, request.Contrasena, ip, "CRM-WEB"),
            cancelacion);

        var equipo = Infrastructure.Procedimientos.EjecutorProcedimientosSql.Equipo(HttpContext);
        if (!resultado.Exitoso || resultado.Usuario is not { } usuario)
        {
            // Auditoría de sesiones: quién lo intentó, desde dónde y por qué no entró. Nunca la contraseña.
            await sesiones.RegistrarEventoAsync(request.Usuario?.Trim().ToUpperInvariant() ?? string.Empty,
                resultado.Evento ?? "RECHAZADO", resultado.Mensaje, ip, equipo, cancelacion);
            // Nunca se registra la contraseña.
            bitacora.LogWarning("Acceso rechazado para {Usuario} desde {Ip}", request.Usuario?.Trim().ToUpperInvariant(), ip);
            var problema = ProblemDetailsFactory.CreateProblemDetails(HttpContext, StatusCodes.Status401Unauthorized, resultado.Mensaje);
            // La pantalla deshabilita contraseña y botón mientras siga con ese usuario.
            if (resultado.UsuarioBloqueado) problema.Extensions["bloqueado"] = true;
            return new ObjectResult(problema) { StatusCode = StatusCodes.Status401Unauthorized };
        }

        var claims = new List<Claim>
        {
            new(ClaimTypes.Name, usuario.Usuario),
            new(ClaimsBabel.IdUsuario, usuario.IdUsuario.ToString()),
            new(ClaimsBabel.IdEmpleado, usuario.IdEmpleado.ToString()),
            new(ClaimsBabel.IdPuesto, usuario.IdPuesto.ToString()),
            new(ClaimsBabel.IdArea, usuario.IdArea.ToString()),
            new(ClaimsBabel.IdCartera, usuario.IdCartera.ToString()),
            new(ClaimsBabel.Cartera, usuario.Cartera),
            new(ClaimsBabel.DebeCambiarContrasena, resultado.DebeCambiarContrasena ? "1" : "0"),
            new(ClaimsBabel.MotivoCambioContrasena, resultado.MotivoCambio.ToString()),
        };
        claims.AddRange((resultado.Perfiles ?? []).Select(p => new Claim(ClaimsBabel.Perfil, p)));
        claims.AddRange((resultado.Permisos ?? []).Select(p => new Claim(ClaimsBabel.Permiso, p)));
        claims.Add(new Claim(ClaimsBabel.Root, usuario.EsRoot ? "1" : "0"));
        // Una sola sesión: el sello nuevo deja sin servir la sesión de cualquier otra computadora.
        // Desde aquí lo que haga la base queda a su nombre (auditoría), no como "(sin sesión)".
        auditoria.Fijar(usuario.Usuario, ip, equipo, usuario.IdCartera);
        claims.Add(new Claim(ClaimsBabel.SelloSesion, (await sesiones.IniciarAsync(usuario.IdUsuario, ip, equipo, cancelacion)).ToString()));
        CookieSesion.Olvidar(cache, usuario.IdUsuario); // la sesión de la otra computadora deja de servir ya

        await CookieSesion.EmitirAsync(HttpContext, claims, await configuracion.ConsultarMinutosAsync(usuario.IdCartera, cancelacion));

        bitacora.LogInformation("Acceso correcto de {Usuario} (empleado {IdEmpleado}) desde {Ip}", usuario.Usuario, usuario.IdEmpleado, ip);
        return Ok(new IniciarSesionResponse(
            resultado.DebeCambiarContrasena,
            resultado.DebeCambiarContrasena ? resultado.MotivoCambio.ToString() : null));
    }

    /// <summary>Cambio de contraseña del usuario autenticado (equivale a FRM_CAMBIOPASS).</summary>
    [HttpPost("cambiar-contrasena")]
    [Authorize]
    public async Task<IActionResult> CambiarContrasena(CambiarContrasenaRequest request, CancellationToken cancelacion)
    {
        var idUsuario = int.TryParse(User.FindFirstValue(ClaimsBabel.IdUsuario), out var id) ? id : 0;
        if (idUsuario == 0)
        {
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Sesión no válida.");
        }

        // Regla de composición + no repetir la actual ni las últimas N: SIEMPRE en el servidor.
        var error = await cambioContrasena.CambiarAsync(idUsuario, request.Nueva, cancelacion);
        if (error is not null)
        {
            return Problem(statusCode: StatusCodes.Status400BadRequest, title: error);
        }

        // Reemitir la cookie con la bandera en 0 para que la sesión ya no exija el cambio.
        var claims = User.Claims
            .Where(c => c.Type != ClaimsBabel.DebeCambiarContrasena && c.Type != ClaimsBabel.MotivoCambioContrasena)
            .Append(new Claim(ClaimsBabel.DebeCambiarContrasena, "0"))
            .ToList();
        await CookieSesion.EmitirAsync(HttpContext, claims, usuarioActual.MinutosInactividad);

        bitacora.LogInformation("Contraseña cambiada por el usuario {Usuario}", User.Identity?.Name);
        return NoContent();
    }

    /// <summary>Salir. La pantalla dice por qué: botón (SALIO), inactividad, pantalla sin permiso o fin de horario.</summary>
    [HttpPost("cerrar")]
    public async Task<IActionResult> Cerrar([FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)] CerrarSesionRequest? request,
        CancellationToken cancelacion)
    {
        if (int.TryParse(User.FindFirstValue(ClaimsBabel.IdUsuario), out var idUsuario)
            && Guid.TryParse(User.FindFirstValue(ClaimsBabel.SelloSesion), out var sello))
        {
            await sesiones.CerrarAsync(idUsuario, sello, request?.Motivo ?? MotivosCierre.Salio, request?.Detalle, cancelacion);
            CookieSesion.Olvidar(cache, idUsuario);
        }

        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return NoContent();
    }
}

/// <summary>Por qué se cierra la sesión (SALIO, EXPIRO_INACTIVIDAD, SIN_PERMISO_URL, FIN_HORARIO) y detalle (p. ej. la pantalla).</summary>
public sealed record CerrarSesionRequest(string? Motivo, string? Detalle);
