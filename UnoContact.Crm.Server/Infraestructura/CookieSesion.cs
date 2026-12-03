using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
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
