using UnoContact.Crm.Infrastructure.Identidad;
using UnoContact.Crm.Application.Sesion;
using System.Threading.RateLimiting;
using UnoContact.Crm.Application;
using UnoContact.Crm.Infrastructure;
using UnoContact.Crm.Server.Controllers;
using UnoContact.Crm.Server.Infraestructura;
using Microsoft.AspNetCore.Authentication.Cookies;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

// Bitácora (sección "Serilog" de appsettings).
builder.Host.UseSerilog((contexto, configuracion) => configuracion.ReadFrom.Configuration(contexto.Configuration));

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);

// Cargas de asignaciones en segundo plano: una sola instancia, que además se detiene en orden al apagar el servidor.
builder.Services.AddSingleton<EjecutorCargas>();
builder.Services.AddSingleton<UnoContact.Crm.Application.Adm.IEjecutorCargas>(s => s.GetRequiredService<EjecutorCargas>());
builder.Services.AddHostedService(s => s.GetRequiredService<EjecutorCargas>());

// Sesión con cookie segura después de validar usuario y contraseña de BABEL.
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(opciones =>
    {
        opciones.Cookie.Name = "__Host-UnoContactCrm";
        opciones.Cookie.Path = "/";   // __Host- exige Path=/ (publicada en carpeta, ASP.NET pondría /UnoContactCrm y el navegador la rechaza)
        opciones.Cookie.HttpOnly = true;
        opciones.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        opciones.Cookie.SameSite = SameSiteMode.Strict;
        opciones.ExpireTimeSpan = TimeSpan.FromMinutes(30); // cierre por inactividad; el de cada campaña lo pone CookieSesion
        opciones.SlidingExpiration = true;
        opciones.Events.OnCheckSlidingExpiration = CookieSesion.AlRevisarVigencia;
        opciones.Events.OnValidatePrincipal = CookieSesion.AlValidarAsync;   // una sola sesión por usuario (10/12)
        // Es una API: responde 401/403 en lugar de redirigir a una página de login.
        opciones.Events.OnRedirectToLogin = c => { c.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
        opciones.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
    });

// Por defecto todo exige sesión; cada pantalla pide su permiso ([Permiso("bajas")]); los perfiles viven en la base.
builder.Services.AddAuthorization(opciones =>
{
    opciones.FallbackPolicy = opciones.DefaultPolicy;

    // Una política por opción de menú: [Permiso("bajas")] = "permiso:bajas" (ReglasPermisos).
    foreach (var opcion in CatalogoMenu.Opciones)
    {
        opciones.AddPolicy($"permiso:{opcion.Clave}", p => p.RequireClaim(ClaimsBabel.Permiso, opcion.Clave));
    }

    // Gestión y Herramientas: basta con tener alguna de sus opciones.
    var clavesGestion = CatalogoMenu.Opciones
        .Where(o => o.Grupo is "Gestión" or "Herramientas")
        .Select(o => o.Clave)
        .ToHashSet();
    opciones.AddPolicy("Gestion", p => p.RequireAssertion(c =>
        c.User.FindAll(ClaimsBabel.Permiso).Any(x => clavesGestion.Contains(x.Value))));
});

// Máximo 10 intentos de inicio de sesión por minuto por IP.
builder.Services.AddRateLimiter(opciones =>
{
    opciones.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    // Auditoría de sesiones: demasiados intentos desde una PC (posible prueba de contraseñas).
    opciones.OnRejected = async (contexto, cancelacion) =>
    {
        var http = contexto.HttpContext;
        try
        {
            await http.RequestServices.GetRequiredService<UnoContact.Crm.Application.Acceso.IRepositorioSesiones>().RegistrarEventoAsync(
                "(límite)", "LIMITE_INTENTOS", $"Demasiados intentos desde esta PC: {http.Request.Method} {http.Request.Path}",
                http.Connection.RemoteIpAddress?.ToString(),
                UnoContact.Crm.Infrastructure.Procedimientos.EjecutorProcedimientosSql.Equipo(http), cancelacion);
        }
        catch (Exception ex)
        {
            http.RequestServices.GetRequiredService<ILogger<Program>>().LogError(ex, "No se pudo registrar el límite de intentos");
        }
    };
    opciones.AddPolicy(AccesoController.PoliticaLimiteAcceso, contexto =>
        RateLimitPartition.GetFixedWindowLimiter(
            contexto.Connection.RemoteIpAddress?.ToString() ?? "sin-ip",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));
});

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ManejadorErrores>();
builder.Services.AddControllers();
builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();

var app = builder.Build();

// La bitácora de peticiones va ANTES del manejador de errores: así registra la respuesta real (un rechazo
// controlado es 400) y no un 500 con todo el detalle por cada validación.
app.UseSerilogRequestLogging();
// Auditoría de TODA petición a /api (antes del manejador de errores: guarda el código real de la respuesta).
app.UseMiddleware<AuditoriaPeticiones>();
app.UseExceptionHandler();
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

// Encabezados de seguridad (OWASP / ASVS).
app.Use(async (contexto, siguiente) =>
{
    var h = contexto.Response.Headers;
    h.XContentTypeOptions = "nosniff";
    h.XFrameOptions = "DENY";
    h["Referrer-Policy"] = "no-referrer";
    h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
    await siguiente();
});

// Protección CSRF: toda petición que modifica datos en /api debe traer el encabezado que agrega Angular.
// Junto con la cookie SameSite=Strict impide que otro sitio dispare acciones con la sesión del usuario.
app.Use(async (contexto, siguiente) =>
{
    var metodo = contexto.Request.Method;
    var modifica = !(HttpMethods.IsGet(metodo) || HttpMethods.IsHead(metodo) || HttpMethods.IsOptions(metodo));
    if (modifica && contexto.Request.Path.StartsWithSegments("/api")
        && !contexto.Request.Headers.ContainsKey("X-UnoContact-Crm"))
    {
        contexto.Response.StatusCode = StatusCodes.Status400BadRequest;
        return;
    }

    await siguiente();
});

app.UseDefaultFiles();
app.MapStaticAssets().AllowAnonymous();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
}

app.UseHttpsRedirection();

// En desarrollo, Visual Studio abre la raíz del API; se redirige a Angular
// para que el navegador caiga directo en la pantalla de login del CRM.
if (app.Environment.IsDevelopment())
{
    var urlSpa = app.Configuration["SpaProxy:Url"] ?? "https://localhost:51276";
    app.Use(async (contexto, siguiente) =>
    {
        if (contexto.Request.Path == "/")
        {
            contexto.Response.Redirect(urlSpa);
            return;
        }


        await siguiente();
    });
}

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/api/salud").AllowAnonymous();
app.MapControllers();
app.MapFallbackToFile("/index.html").AllowAnonymous();

app.Run();

public partial class Program;
