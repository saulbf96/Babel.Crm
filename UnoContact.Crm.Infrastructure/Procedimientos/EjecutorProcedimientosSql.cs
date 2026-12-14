using System.Data;
using System.Data.Common;
using System.Text.RegularExpressions;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Infrastructure.Persistencia;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.AspNetCore.Http;
using System.Security.Claims;
using UnoContact.Crm.Infrastructure.Identidad;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace UnoContact.Crm.Infrastructure.Procedimientos;

public sealed class OpcionesBaseDatos
{
    public const string Seccion = "BaseDatos";

    /// <summary>Tiempo máximo por comando en segundos. BABEL usaba 0 (infinito); aquí siempre hay límite.</summary>
    public int TiempoEsperaSegundos { get; set; } = 60;
}

/// <summary>
/// Ejecuta procedimientos almacenados con parámetros tipados (CommandType.StoredProcedure).
/// El nombre del procedimiento se valida contra una lista de caracteres permitidos y los valores
/// nunca se concatenan al texto SQL. 
/// </summary>
public sealed partial class EjecutorProcedimientosSql(
    UnoContactDbContext contexto,
    IOptions<OpcionesBaseDatos> opciones,
    ContextoAuditoria auditoria,
    IHttpContextAccessor accesoHttp,
    ILogger<EjecutorProcedimientosSql> bitacora) : IEjecutorProcedimientos
{
    /// <summary>Lo último que se le dijo a SQL Server en esta conexión (se repite solo si cambia o se reabre).</summary>
    private (string? Usuario, string? Ip, string? Equipo, int? Campana)? _enviado;
    private DbConnection? _conexionConContexto;

    // BASE.ESQUEMA.PROCEDIMIENTO, BASE..PROCEDIMIENTO, ESQUEMA.PROCEDIMIENTO o PROCEDIMIENTO
    [GeneratedRegex(@"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_]*){0,2}$")]
    private static partial Regex NombreValido();

    public async Task<IReadOnlyList<T>> ConsultarAsync<T>(
        string procedimiento,
        IEnumerable<ParametroSp> parametros,
        Func<IDataRecord, T> mapear,
        CancellationToken cancelacion = default)
    {
        await using var comando = await CrearComandoAsync(procedimiento, parametros, cancelacion);
        await using var lector = await comando.ExecuteReaderAsync(cancelacion);

        var resultado = new List<T>();
        while (await lector.ReadAsync(cancelacion))
        {
            resultado.Add(mapear(lector));
        }

        return resultado;
    }

    public async Task<int> EjecutarAsync(
        string procedimiento,
        IEnumerable<ParametroSp> parametros,
        CancellationToken cancelacion = default)
    {
        await using var comando = await CrearComandoAsync(procedimiento, parametros, cancelacion);
        return await comando.ExecuteNonQueryAsync(cancelacion);
    }

    public async Task<DbConnection> ConexionConAuditoriaAsync(CancellationToken cancelacion = default)
    {
        var conexion = contexto.Database.GetDbConnection();
        if (conexion.State != ConnectionState.Open) await contexto.Database.OpenConnectionAsync(cancelacion);
        await PonerContextoAuditoriaAsync(conexion, cancelacion);
        return conexion;
    }

    private async Task<DbCommand> CrearComandoAsync(
        string procedimiento,
        IEnumerable<ParametroSp> parametros,
        CancellationToken cancelacion)
    {
        if (string.IsNullOrWhiteSpace(procedimiento) || !NombreValido().IsMatch(procedimiento))
        {
            throw new ArgumentException("Nombre de procedimiento almacenado no válido.", nameof(procedimiento));
        }

        var conexion = contexto.Database.GetDbConnection();
        if (conexion.State != ConnectionState.Open)
        {
            await contexto.Database.OpenConnectionAsync(cancelacion);
        }

        await PonerContextoAuditoriaAsync(conexion, cancelacion);

        var comando = conexion.CreateCommand();
        comando.CommandText = procedimiento;
        comando.CommandType = CommandType.StoredProcedure;
        comando.CommandTimeout = opciones.Value.TiempoEsperaSegundos;
        comando.Transaction = contexto.Database.CurrentTransaction?.GetDbTransaction();

        foreach (var p in parametros)
        {
            var parametro = comando.CreateParameter();
            parametro.ParameterName = p.Nombre.StartsWith('@') ? p.Nombre : "@" + p.Nombre;
            parametro.Value = p.Valor ?? DBNull.Value;
            parametro.Direction = p.Direccion;
            if (p.Tipo is { } tipo) parametro.DbType = tipo;
            if (p.Tamano is { } tamano) parametro.Size = tamano;
            comando.Parameters.Add(parametro);
        }

        // Solo se registra el nombre del procedimiento: los valores pueden traer datos personales.
        LogEjecucion(bitacora, procedimiento);
        return comando;


    }

    /// <summary>
    /// Auditoría (10/12/2026): le dice a SQL Server quién está trabajando (SESSION_CONTEXT usuario/ip/equipo/campana).
    /// Los triggers de 0008_auditoria.sql lo guardan con cada alta, cambio o baja. Sin esto la auditoría diría
    /// "DIRECTO" (como un cambio hecho a mano en SQL). Al regresar la conexión al pool, SQL Server lo borra solo.
    /// </summary>
    private async Task PonerContextoAuditoriaAsync(DbConnection conexion, CancellationToken cancelacion)
    {
        var actual = Contexto();
        if (ReferenceEquals(_conexionConContexto, conexion) && conexion.State == ConnectionState.Open && _enviado == actual) return;

        await using var comando = conexion.CreateCommand();
        comando.Transaction = contexto.Database.CurrentTransaction?.GetDbTransaction();
        comando.CommandTimeout = opciones.Value.TiempoEsperaSegundos;
        // Como todo lo demás, por procedimiento almacenado (0003_seguridad.sql), sin SQL escrito aquí.
        comando.CommandText = "auditoria.USP_PON_CONTEXTO";
        comando.CommandType = CommandType.StoredProcedure;
        Agregar(comando, "@Usuario", actual.Usuario);
        Agregar(comando, "@Ip", actual.Ip);
        Agregar(comando, "@Equipo", actual.Equipo);
        Agregar(comando, "@IdCampana", actual.Campana);
        await comando.ExecuteNonQueryAsync(cancelacion);
        _conexionConContexto = conexion;
        _enviado = actual;

        static void Agregar(DbCommand c, string nombre, object? valor)
        {
            var p = c.CreateParameter();
            p.ParameterName = nombre;
            p.Value = valor ?? DBNull.Value;
            c.Parameters.Add(p);
        }
    }

    private (string? Usuario, string? Ip, string? Equipo, int? Campana) Contexto()
    {
        if (auditoria.Fijado) return (auditoria.Usuario, auditoria.Ip, auditoria.Equipo, auditoria.IdCampana);
        var http = accesoHttp.HttpContext;
        if (http is null) return ("SISTEMA", null, null, null);
        var usuario = http.User.Identity?.IsAuthenticated == true ? http.User.Identity.Name : "(sin sesión)";
        int? campana = int.TryParse(http.User.FindFirstValue(ClaimsBabel.IdCartera), out var c) ? c : null;
        return (usuario, http.Connection.RemoteIpAddress?.ToString(), Equipo(http), campana);
    }

    /// <summary>Navegador y sistema de la PC (lo único que se sabe del equipo desde el navegador).</summary>
    public static string? Equipo(HttpContext http)
    {
        var agente = http.Request.Headers.UserAgent.ToString();
        return string.IsNullOrWhiteSpace(agente) ? null : agente.Length > 200 ? agente[..200] : agente;
    }

    [LoggerMessage(Level = LogLevel.Debug, Message = "Ejecutando procedimiento {Procedimiento}")]
    private static partial void LogEjecucion(ILogger logger, string procedimiento);



    


}
