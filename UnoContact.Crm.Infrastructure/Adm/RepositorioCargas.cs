using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Adm;
using UnoContact.Crm.Infrastructure.Persistencia;

namespace UnoContact.Crm.Infrastructure.Adm;

/// <summary>
/// Carga de asignaciones (Cuadre) en BABEL_UNIFICADA (script 29_adm_carga_cuadre.sql).
/// Las filas pasan a la temporal con SqlBulkCopy (70 mil filas en segundos, no fila por fila).
/// </summary>
public sealed class RepositorioCargas(IEjecutorProcedimientos ejecutor, UnoContactDbContext contexto) : IRepositorioCargas
{
    private const string Base = "BABEL_UNIFICADA";

    /// <summary>Aplicar toca decenas de miles de cuentas y teléfonos: más tiempo que el límite general.</summary>
    private const int SegundosAplicar = 600;

    public Task<IReadOnlyList<ProcesoAsignacionDto>> ConsultarProcesosAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            $"{Base}.adm.USP_CONSULTA_PROCESOS",
            [],
            r => new ProcesoAsignacionDto(
                IdProceso: Convert.ToByte(r["IdProceso"]),
                Nombre: Convert.ToString(r["Nombre"]) ?? string.Empty,
                Descripcion: r["Descripcion"] is DBNull ? null : Convert.ToString(r["Descripcion"])),
            cancelacion);

    public Task<IReadOnlyList<CargaAsignacionResumen>> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            $"{Base}.adm.USP_CONSULTA_CARGAS",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new CargaAsignacionResumen(
                IdCarga: Convert.ToInt32(r["IdCarga"]),
                IdCartera: Convert.ToByte(r["IdCartera"]),
                Cartera: Convert.ToString(r["Cartera"]) ?? string.Empty,
                Proceso: Convert.ToByte(r["Proceso"]),
                ProcesoNombre: Convert.ToString(r["ProcesoNombre"]) ?? string.Empty,
                NombreArchivo: Convert.ToString(r["NombreArchivo"]) ?? string.Empty,
                Estatus: Convert.ToString(r["Estatus"]) ?? string.Empty,
                TotalRegistros: Convert.ToInt32(r["TotalRegistros"]),
                Procesados: Convert.ToInt32(r["Procesados"]),
                Errores: Convert.ToInt32(r["Errores"]),
                Mensaje: Texto(r["Mensaje"]),
                Usuario: Texto(r["Usuario"]),
                FechaInicio: Convert.ToDateTime(r["FechaInicio"]),
                FechaFin: r["FechaFin"] is DBNull ? null : Convert.ToDateTime(r["FechaFin"]),
                VersionLayout: r["VersionLayout"] is DBNull ? null : Convert.ToInt32(r["VersionLayout"]),
                Nuevas: Convert.ToInt32(r["Nuevas"]),
                Actualizadas: Convert.ToInt32(r["Actualizadas"]),
                Reactivadas: Convert.ToInt32(r["Reactivadas"]),
                Salen: Convert.ToInt32(r["Salen"]),
                UsuarioAplica: Texto(r["UsuarioAplica"]),
                FechaAplicacion: r["FechaAplicacion"] is DBNull ? null : Convert.ToDateTime(r["FechaAplicacion"])),
            cancelacion);


    public async Task<int> IniciarAsync(
        byte idCartera, int versionLayout, string nombreArchivo, int idUsuario, string usuario, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            $"{Base}.adm.USP_INICIA_CARGA",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("VersionLayout", versionLayout, DbType.Int32),
                new ParametroSp("NombreArchivo", nombreArchivo, DbType.String, 260),
                new ParametroSp("IdUsuario", idUsuario, DbType.Int32),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt32(r["IdCarga"]),
            cancelacion);
        return filas.Count > 0 ? filas[0] : throw new InvalidOperationException("La carga no devolvió identificador.");
    }

    public async Task GuardarFilasAsync(int idCarga, IReadOnlyList<FilaCarga> filas, CancellationToken cancelacion = default)
    {
        var tabla = new DataTable();
        tabla.Columns.Add("IdCarga", typeof(int));
        tabla.Columns.Add("Fila", typeof(int));
        tabla.Columns.Add("NumeroCuenta", typeof(string));
        tabla.Columns.Add("NombreCliente", typeof(string));
        tabla.Columns.Add("Saldo", typeof(decimal));
        tabla.Columns.Add("Telefonos", typeof(string));
        tabla.Columns.Add("Datos", typeof(string));
        tabla.Columns.Add("Estado", typeof(string));
        tabla.Columns.Add("Avisos", typeof(string));
        foreach (var f in filas)
        {
            tabla.Rows.Add(
                idCarga, f.Fila,
                (object?)f.NumeroCuenta ?? DBNull.Value,
                (object?)f.NombreCliente ?? DBNull.Value,
                (object?)f.Saldo ?? DBNull.Value,
                (object?)f.Telefonos ?? DBNull.Value,
                (object?)f.Datos ?? DBNull.Value,
                f.Estado.ToString(),
                (object?)f.Avisos ?? DBNull.Value);
        }

        var conexion = await ConexionAsync(cancelacion);
        using var copia = new SqlBulkCopy(conexion, SqlBulkCopyOptions.CheckConstraints, null)
        {
            DestinationTableName = $"{Base}.adm.CargaCuenta",
            BatchSize = 10_000,
            BulkCopyTimeout = SegundosAplicar,
        };
        foreach (DataColumn c in tabla.Columns) copia.ColumnMappings.Add(c.ColumnName, c.ColumnName);
        await copia.WriteToServerAsync(tabla, cancelacion);
    }

    public async Task<ResumenCarga> PrepararAsync(int idCarga, CancellationToken cancelacion = default) =>
        await UnResumenAsync("USP_PREPARA_CARGA", [new SqlParameter("@IdCarga", idCarga)], cancelacion)
        ?? throw new InvalidOperationException("La carga no devolvió resumen.");

    public Task<ResumenCarga?> ConsultarCargaAsync(int idCarga, CancellationToken cancelacion = default) =>
        UnResumenAsync("USP_CONSULTA_CARGA", [new SqlParameter("@IdCarga", idCarga)], cancelacion);

    public async Task<ResumenCarga> AplicarAsync(
        int idCarga, bool confirmaSalidaMasiva, int idUsuario, string usuario, CancellationToken cancelacion = default) =>
        await UnResumenAsync(
            "USP_APLICA_CARGA",
            [
                new SqlParameter("@IdCarga", idCarga),
                new SqlParameter("@ConfirmaSalidaMasiva", confirmaSalidaMasiva),
                new SqlParameter("@IdUsuario", idUsuario),
                new SqlParameter("@Usuario", SqlDbType.VarChar, 50) { Value = usuario },
            ],
            cancelacion)
        ?? throw new InvalidOperationException("La carga no devolvió resumen.");

    public Task CancelarAsync(int idCarga, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            $"{Base}.adm.USP_CANCELA_CARGA",
            [
                new ParametroSp("IdCarga", idCarga, DbType.Int32),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            cancelacion);

    public Task RegistrarFallaAsync(int idCarga, string mensaje, CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            $"{Base}.adm.USP_FALLA_CARGA",
            [
                new ParametroSp("IdCarga", idCarga, DbType.Int32),
                new ParametroSp("Mensaje", mensaje, DbType.String, 1000),
            ],
            cancelacion);

    public Task LimpiarAbandonadasAsync(CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync($"{Base}.adm.USP_LIMPIA_CARGAS", [], cancelacion);

    public Task<IReadOnlyList<AvisoCarga>> ConsultarAvisosAsync(int idCarga, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            $"{Base}.adm.USP_CONSULTA_AVISOS_CARGA",
            [new ParametroSp("IdCarga", idCarga, DbType.Int32)],
            r => new AvisoCarga(
                Fila: Convert.ToInt32(r["Fila"]),
                NumeroCuenta: Texto(r["NumeroCuenta"]),
                Estado: Convert.ToString(r["Estado"]) ?? string.Empty,
                Avisos: Texto(r["Avisos"])),
            cancelacion);

    /// <summary>SP que regresa un renglón de resumen (adm.USP_CONSULTA_CARGA), con tiempo de espera largo.</summary>
    private async Task<ResumenCarga?> UnResumenAsync(string procedimiento, SqlParameter[] parametros, CancellationToken cancelacion)
    {
        var conexion = await ConexionAsync(cancelacion);
        await using var comando = new SqlCommand($"{Base}.adm.{procedimiento}", conexion)
        {
            CommandType = CommandType.StoredProcedure,
            CommandTimeout = SegundosAplicar,
        };
        comando.Parameters.AddRange(parametros);
        await using var r = await comando.ExecuteReaderAsync(cancelacion);
        if (!await r.ReadAsync(cancelacion)) return null;

        return new ResumenCarga(
            IdCarga: Convert.ToInt32(r["IdCarga"]),
            IdCartera: Convert.ToByte(r["IdCartera"]),
            Cartera: Convert.ToString(r["Cartera"]) ?? string.Empty,
            NombreArchivo: Convert.ToString(r["NombreArchivo"]) ?? string.Empty,
            Estatus: Convert.ToString(r["Estatus"]) ?? string.Empty,
            VersionLayout: r["VersionLayout"] is DBNull ? null : Convert.ToInt32(r["VersionLayout"]),
            TotalRegistros: Convert.ToInt32(r["TotalRegistros"]),
            ActivasAntes: Convert.ToInt32(r["ActivasAntes"]),
            Nuevas: Convert.ToInt32(r["Nuevas"]),
            Actualizadas: Convert.ToInt32(r["Actualizadas"]),
            Reactivadas: Convert.ToInt32(r["Reactivadas"]),
            Salen: Convert.ToInt32(r["Salen"]),
            Repetidas: Convert.ToInt32(r["Repetidas"]),
            SinCuenta: Convert.ToInt32(r["SinCuenta"]),
            Rechazadas: Convert.ToInt32(r["Rechazadas"]),
            ConAvisos: Convert.ToInt32(r["ConAvisos"]),
            Mensaje: Texto(r["Mensaje"]),
            Usuario: Texto(r["Usuario"]),
            FechaInicio: Convert.ToDateTime(r["FechaInicio"]),
            UsuarioAplica: Texto(r["UsuarioAplica"]),
            FechaAplicacion: r["FechaAplicacion"] is DBNull ? null : Convert.ToDateTime(r["FechaAplicacion"]));
    }

    private async Task<SqlConnection> ConexionAsync(CancellationToken cancelacion)
    {
        var conexion = (SqlConnection)contexto.Database.GetDbConnection();
        if (conexion.State != ConnectionState.Open) await contexto.Database.OpenConnectionAsync(cancelacion);
        return conexion;
    }

    private static string? Texto(object valor) => valor is DBNull ? null : Convert.ToString(valor);
}
