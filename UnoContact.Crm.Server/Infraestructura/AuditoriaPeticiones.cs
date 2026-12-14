using System.Data;
using System.Diagnostics;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Infrastructure.Identidad;
using UnoContact.Crm.Infrastructure.Procedimientos;

namespace UnoContact.Crm.Server.Infraestructura;

/// <summary>
/// Auditoría de TODA petición a /api (10/12/2026, "que no se escape nada"): consultas, altas, cambios, bajas,
/// descargas, también las rechazadas (sin permiso, validación) y las que fallan. Queda en auditoria.Movimiento
/// (Origen API): quién, cuándo (servidor), IP, navegador, campaña, método, ruta, código de respuesta, duración y lo
/// que mandó (sin contraseñas). Va ANTES del manejador de errores para guardar el código real (400/403/500).
/// Si no se pudiera guardar, la petición no se cae: se anota en la bitácora del servidor.
/// </summary>
public sealed partial class AuditoriaPeticiones(RequestDelegate siguiente, ILogger<AuditoriaPeticiones> bitacora)
{
    private const int MaxCuerpo = 8_000;

    /// <summary>Campos que NUNCA se guardan (contraseñas del usuario, del supervisor que autoriza, nuevas…).</summary>
    private static readonly string[] Secretos = ["contrasena", "contraseña", "password", "clave", "nueva", "actual", "confirmar", "token"];

    [GeneratedRegex(@"/\d+(?=/|$)")]
    private static partial Regex Numeros();

    public async Task InvokeAsync(HttpContext http)
    {
        if (!http.Request.Path.StartsWithSegments("/api"))
        {
            await siguiente(http);
            return;
        }

        var reloj = Stopwatch.StartNew();
        var modifica = !HttpMethods.IsGet(http.Request.Method) && !HttpMethods.IsHead(http.Request.Method);
        if (modifica) http.Request.EnableBuffering();
        Exception? error = null;
        try
        {
            await siguiente(http);
        }
        catch (Exception ex)
        {
            error = ex;
            throw;
        }
        finally
        {
            reloj.Stop();
            await RegistrarAsync(http, modifica, reloj.ElapsedMilliseconds, error);
        }
    }

    private async Task RegistrarAsync(HttpContext http, bool modifica, long ms, Exception? error)
    {
        try
        {
            var codigo = error is null ? http.Response.StatusCode : 0;   // 0 = lo decide el manejador de errores (400/500)
            var detalle = new JsonObject();
            if (modifica) detalle["enviado"] = await CuerpoAsync(http.Request);
            if (http.Request.QueryString.HasValue) detalle["consulta"] = http.Request.QueryString.Value;
            var archivo = http.Response.Headers.ContentDisposition.ToString();
            if (!string.IsNullOrEmpty(archivo)) detalle["descarga"] = archivo;
            if (error is not null) detalle["error"] = error.Message.Length > 500 ? error.Message[..500] : error.Message;

            var usuario = http.User.Identity?.IsAuthenticated == true ? http.User.Identity.Name : "(sin sesión)";
            int? campana = int.TryParse(http.User.FindFirstValue(ClaimsBabel.IdCartera), out var c) ? c : null;
            var ruta = http.Request.Path.Value ?? string.Empty;
            var ejecutor = http.RequestServices.GetRequiredService<IEjecutorProcedimientos>();
            await ejecutor.EjecutarAsync("auditoria.USP_REGISTRA_PETICION",
            [
                new ParametroSp("Usuario", Corta(usuario, 128), DbType.String, 128),
                new ParametroSp("Metodo", http.Request.Method, DbType.String, 10),
                new ParametroSp("Accion", Corta($"{http.Request.Method} {Numeros().Replace(ruta, "/{n}")}", 100), DbType.String, 100),
                new ParametroSp("Ruta", Corta(ruta + http.Request.QueryString.Value, 400), DbType.String, 400),
                new ParametroSp("CodigoHttp", codigo, DbType.Int16),
                new ParametroSp("DuracionMs", (int)Math.Min(ms, int.MaxValue), DbType.Int32),
                new ParametroSp("Detalle", detalle.Count == 0 ? null : detalle.ToJsonString(), DbType.String, -1),
                new ParametroSp("Ip", http.Connection.RemoteIpAddress?.ToString(), DbType.String, 45),
                new ParametroSp("Equipo", EjecutorProcedimientosSql.Equipo(http), DbType.String, 200),
                new ParametroSp("IdCampana", campana, DbType.Int16),
            ], CancellationToken.None);
        }
        catch (Exception ex)
        {
            bitacora.LogError(ex, "No se pudo guardar la auditoría de {Metodo} {Ruta}", http.Request.Method, http.Request.Path);
        }
    }

    /// <summary>Lo que mandó la pantalla, sin contraseñas. Archivos: solo nombre y tamaño.</summary>
    private static async Task<JsonNode?> CuerpoAsync(HttpRequest peticion)
    {
        if (peticion.HasFormContentType)
        {
            var form = await peticion.ReadFormAsync();
            var o = new JsonObject();
            foreach (var (k, v) in form) o[k] = EsSecreto(k) ? "(oculto)" : (string?)v.ToString();
            if (form.Files.Count > 0)
                o["archivos"] = new JsonArray(form.Files.Select(f => (JsonNode)new JsonObject { ["nombre"] = f.FileName, ["bytes"] = f.Length }).ToArray());
            return o;
        }

        if (!peticion.Body.CanSeek) return null;
        peticion.Body.Position = 0;
        using var lector = new StreamReader(peticion.Body, Encoding.UTF8, leaveOpen: true);
        var texto = await lector.ReadToEndAsync();
        peticion.Body.Position = 0;
        if (string.IsNullOrWhiteSpace(texto)) return null;
        try
        {
            var nodo = JsonNode.Parse(texto);
            Ocultar(nodo);
            var json = nodo?.ToJsonString() ?? string.Empty;
            return json.Length <= MaxCuerpo ? nodo : JsonValue.Create(json[..MaxCuerpo] + "…(recortado)");
        }
        catch (JsonException)
        {
            return JsonValue.Create("(no es JSON, " + texto.Length + " caracteres)");
        }
    }

    private static void Ocultar(JsonNode? nodo)
    {
        switch (nodo)
        {
            case JsonObject o:
                foreach (var k in o.Select(p => p.Key).ToList())
                {
                    if (EsSecreto(k)) o[k] = "(oculto)";
                    else Ocultar(o[k]);
                }
                break;
            case JsonArray a:
                foreach (var x in a) Ocultar(x);
                break;
        }
    }

    private static bool EsSecreto(string clave) =>
        Secretos.Any(s => clave.Contains(s, StringComparison.OrdinalIgnoreCase));

    private static string? Corta(string? t, int n) => t is null ? null : t.Length > n ? t[..n] : t;
}
