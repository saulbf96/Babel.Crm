using System.Collections.Concurrent;
using Microsoft.Data.SqlClient;
using System.Security.Claims;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Adm;
using UnoContact.Crm.Infrastructure.Identidad;
using UnoContact.Crm.Infrastructure.Procedimientos;

namespace UnoContact.Crm.Server.Infraestructura;

/// <summary>
/// Cargas corriendo en el servidor, sin depender de la petición que las inició (02/12/2026).
/// Lo que está corriendo vive en memoria; el resultado (o por qué falló) queda en adm.CargaAsignacion.
/// Si el servidor se reinicia a la mitad: al leer queda con error; al aplicar es todo o nada, así que sigue sin confirmar.
/// </summary>
public sealed class EjecutorCargas(IServiceScopeFactory ambitos, IHttpContextAccessor accesoHttp, ILogger<EjecutorCargas> bitacora)
    : IEjecutorCargas, IHostedService, IDisposable
{
    private readonly ConcurrentDictionary<int, string> _pasos = new();
    private readonly ConcurrentDictionary<int, Task> _tareas = new();
    private static readonly TimeSpan CadaCuantoLimpia = TimeSpan.FromMinutes(10);
    private readonly CancellationTokenSource _detener = new();
    private Task _limpieza = Task.CompletedTask;

    public string? Paso(int idCarga) => _pasos.GetValueOrDefault(idCarga);

    public bool Iniciar(int idCarga, string paso, Func<IRepositorioCargas, CancellationToken, Task> trabajo)
    {
        if (_detener.IsCancellationRequested || !_pasos.TryAdd(idCarga, paso)) return false;
        // Auditoría: lo que haga la carga en segundo plano queda a nombre de quien la inició (con su IP y equipo).
        var http = accesoHttp.HttpContext;
        var quien = (Usuario: http?.User.Identity?.Name ?? "SISTEMA",
                     Ip: http?.Connection.RemoteIpAddress?.ToString(),
                     Equipo: http is null ? null : EjecutorProcedimientosSql.Equipo(http),
                     Campana: int.TryParse(http?.User.FindFirstValue(ClaimsBabel.IdCartera), out var c) ? c : (int?)null);
        _tareas[idCarga] = Task.Run(() => CorrerAsync(idCarga, paso, trabajo, quien));
        return true;
    }

    private async Task CorrerAsync(int idCarga, string paso, Func<IRepositorioCargas, CancellationToken, Task> trabajo,
        (string Usuario, string? Ip, string? Equipo, int? Campana) quien)
    {
        try
        {
            await using var ambito = ambitos.CreateAsyncScope();
            ambito.ServiceProvider.GetRequiredService<ContextoAuditoria>().Fijar(quien.Usuario, quien.Ip, quien.Equipo, quien.Campana);
            await trabajo(ambito.ServiceProvider.GetRequiredService<IRepositorioCargas>(), _detener.Token);
        }
        catch (Exception ex)
        {
            bitacora.LogError(ex, "La carga {IdCarga} falló en el paso {Paso}", idCarga, paso);
            await RegistrarFallaAsync(idCarga, Mensaje(ex, paso));
        }
        finally
        {
            // Al final: quien consulte sin paso corriendo ya encuentra en la base el resultado definitivo.
            _pasos.TryRemove(idCarga, out _);
        }
    }

    private async Task RegistrarFallaAsync(int idCarga, string mensaje)
    {
        try
        {
            // Conexión nueva: la del trabajo pudo quedar inservible.
            await using var ambito = ambitos.CreateAsyncScope();
            await ambito.ServiceProvider.GetRequiredService<IRepositorioCargas>()
                .RegistrarFallaAsync(idCarga, mensaje, CancellationToken.None);
        }
        catch (Exception ex)
        {
            bitacora.LogError(ex, "No se pudo guardar por qué falló la carga {IdCarga}", idCarga);
        }
    }

    /// <summary>Mismo criterio que <see cref="ManejadorErrores"/>: solo se muestran los mensajes escritos para el usuario.</summary>
    private string Mensaje(Exception ex, string paso)
    {
        var detalle = ex switch
        {
            _ when _detener.IsCancellationRequested => "El servidor se reinició.",
            SqlException sql when sql.Number >= 50000 => sql.Message,
            ArgumentException argumento => argumento.Message,
            _ => "Ocurrió un error inesperado.",
        };
        return paso == PasosCarga.Aplicando
            ? $"No se aplicó la carga y no se cambió ninguna cuenta: {detalle}"
            : $"No se pudo leer el archivo: {detalle} Vuelve a subirlo.";
    }

    public Task StartAsync(CancellationToken cancelacion)
    {
        _limpieza = Task.Run(LimpiarAsync, CancellationToken.None);
        return Task.CompletedTask;
    }

    /// <summary>Al arrancar y cada 10 min cierra las cargas abandonadas, para que no queden pendientes para siempre.</summary>
    private async Task LimpiarAsync()
    {
        using var reloj = new PeriodicTimer(CadaCuantoLimpia);
        try
        {
            do
            {
                try
                {
                    await using var ambito = ambitos.CreateAsyncScope();
                    await ambito.ServiceProvider.GetRequiredService<IRepositorioCargas>().LimpiarAbandonadasAsync(_detener.Token);
                }
                catch (Exception ex) when (!_detener.IsCancellationRequested)
                {
                    bitacora.LogWarning(ex, "No se pudieron limpiar las cargas abandonadas; se intenta en la siguiente vuelta");
                }
            } while (await reloj.WaitForNextTickAsync(_detener.Token));
        }
        catch (Exception) when (_detener.IsCancellationRequested) { /* el servidor se está apagando */ }
    }

    /// <summary>Al apagar el servidor: detiene lo que corre y espera a que quede registrado.</summary>
    public async Task StopAsync(CancellationToken cancelacion)
    {
        await _detener.CancelAsync();
        try { await Task.WhenAll([_limpieza, .. _tareas.Values]).WaitAsync(cancelacion); }
        catch (OperationCanceledException) { /* se acabó el tiempo para apagar */ }
    }

    public void Dispose() => _detener.Dispose();
}
