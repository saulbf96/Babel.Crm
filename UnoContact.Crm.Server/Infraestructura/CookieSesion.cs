using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Caching.Memory;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Infrastructure.Identidad;

namespace UnoContact.Crm.Server.Infraestructura;

/// <summary>Emite la cookie de sesión con el tiempo de inactividad de la campaña en la que está la persona.</summary>
public static class CookieSesion
{
    /// <summary>
    /// La pantalla cierra justo a los minutos configurados; la cookie dura un poco más porque solo se renueva cuando
    /// la pantalla avisa (cada 2 minutos de actividad). Sin este margen se cerraría antes de tiempo.
    /// </summary>
    private const int MargenMinutos = 3;

    public static Task EmitirAsync(HttpContext contexto, IEnumerable<Claim> claims, int minutosInactividad)
    {
        var finales = claims
            .Where(c => c.Type != ClaimsBabel.MinutosInactividad)
            .Append(new Claim(ClaimsBabel.MinutosInactividad, minutosInactividad.ToString()));
        return contexto.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(new ClaimsIdentity(finales, CookieAuthenticationDefaults.AuthenticationScheme)),
            new AuthenticationProperties { ExpiresUtc = DateTimeOffset.UtcNow.AddMinutes(minutosInactividad + MargenMinutos) });
    }

    /// <summary>Cada cuánto se vuelve a preguntar a la base si la sesión sigue vigente (por usuario y sello).</summary>
    private static readonly TimeSpan CadaCuantoRevisar = TimeSpan.FromSeconds(10);

    /// <summary>
    /// Una sola sesión por usuario (10/12/2026): si el sello de la cookie ya no es el vigente (entró en otra
    /// computadora, lo dieron de baja, lo bloquearon a mano, le restablecieron la contraseña o le cambiaron el
    /// perfil) la cookie deja de servir: la API responde 401 y la pantalla manda al login con "Tu sesión expiró".
    /// Cookies sin sello (de antes de este cambio) también se rechazan.
    /// </summary>
    public static async Task AlValidarAsync(CookieValidatePrincipalContext contexto)
    {
        var principal = contexto.Principal;
        if (!int.TryParse(principal?.FindFirstValue(ClaimsBabel.IdUsuario), out var idUsuario)
            || !Guid.TryParse(principal?.FindFirstValue(ClaimsBabel.SelloSesion), out var sello))
        {
            contexto.RejectPrincipal();
            return;
        }

        var servicios = contexto.HttpContext.RequestServices;
        var cache = servicios.GetRequiredService<IMemoryCache>();
        var generacion = cache.Get<int>(ClaveGeneracion(idUsuario));
        var vigente = await cache.GetOrCreateAsync($"sesion:{idUsuario}:{generacion}:{sello:N}", entrada =>
        {
            entrada.AbsoluteExpirationRelativeToNow = CadaCuantoRevisar;
            return servicios.GetRequiredService<IRepositorioSesiones>()
                .EsVigenteAsync(idUsuario, sello, contexto.HttpContext.RequestAborted);
        });
        if (!vigente)
        {
            contexto.RejectPrincipal();
            // Auditoría: la PC que quedó fuera (otra entrada, baja, bloqueo…) intentó seguir. Una vez por sello.
            if (cache.TryGetValue($"sello-viejo:{sello:N}", out _)) return;
            cache.Set($"sello-viejo:{sello:N}", true, TimeSpan.FromHours(12));
            var http = contexto.HttpContext;
            await servicios.GetRequiredService<IRepositorioSesiones>().RegistrarEventoAsync(
                principal!.Identity?.Name ?? string.Empty, "RECHAZO_SELLO_VIEJO",
                $"Su sesión ya no era válida y quiso seguir: {http.Request.Method} {http.Request.Path}",
                http.Connection.RemoteIpAddress?.ToString(),
                UnoContact.Crm.Infrastructure.Procedimientos.EjecutorProcedimientosSql.Equipo(http), http.RequestAborted);
        }
    }

    private static string ClaveGeneracion(int idUsuario) => $"sesion-gen:{idUsuario}";

    /// <summary>
    /// Al entrar o cerrar sesión se olvida lo que se sabía de ese usuario: la sesión anterior deja de servir AL
    /// MOMENTO, sin esperar los segundos de <see cref="CadaCuantoRevisar"/>.
    /// </summary>
    public static void Olvidar(IMemoryCache cache, int idUsuario)
    {
        var clave = ClaveGeneracion(idUsuario);
        cache.Set(clave, cache.Get<int>(clave) + 1, TimeSpan.FromDays(1));
    }

    /// <summary>El aviso de "sigue ahí" (GET /api/sesion) siempre renueva; lo demás, pasada la mitad del tiempo.</summary>
    public static Task AlRevisarVigencia(CookieSlidingExpirationContext contexto)
    {
        if (HttpMethods.IsGet(contexto.Request.Method) && contexto.Request.Path.Equals("/api/sesion", StringComparison.OrdinalIgnoreCase))
        {
            contexto.ShouldRenew = true;
        }

        return Task.CompletedTask;
    }
}
