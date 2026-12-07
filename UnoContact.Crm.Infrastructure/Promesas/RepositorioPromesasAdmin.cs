using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Promesas;

namespace UnoContact.Crm.Infrastructure.Promesas;

/// <summary>Promesas y negociaciones en BABEL_UNIFICADA (script 65_cancelar_promesas.sql).</summary>
public sealed class RepositorioPromesasAdmin(IEjecutorProcedimientos ejecutor) : IRepositorioPromesasAdmin
{
    private const string Base = "BABEL_UNIFICADA.ope.";

    public Task<IReadOnlyList<PromesaAdmin>> ConsultarAsync(byte? idCartera, EstatusPromesa estatus, TipoRegistro tipo, string? texto, CancellationToken cancelacion) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_PROMESAS_ADMIN",
            [
                new ParametroSp("@IdCartera", idCartera, DbType.Byte),
                new ParametroSp("@Estatus", estatus switch
                {
                    EstatusPromesa.Vencidas => "V",
                    EstatusPromesa.Canceladas => "C",
                    EstatusPromesa.Todas => "T",
                    _ => "A",
                }, DbType.AnsiStringFixedLength, 1),
                new ParametroSp("@Texto", texto, DbType.AnsiString, 100),
                new ParametroSp("@Tipo", tipo switch
                {
                    TipoRegistro.Promesas => "P",
                    TipoRegistro.Negociaciones => "N",
                    _ => "T",
                }, DbType.AnsiStringFixedLength, 1),
            ],
            r => new PromesaAdmin(
                IdPromesa: r["IdPromesa"] is DBNull ? null : Convert.ToInt64(r["IdPromesa"]),
                IdCuenta: Convert.ToInt64(r["IdCuenta"]),
                NumeroCuenta: Convert.ToString(r["NumeroCuenta"]) ?? string.Empty,
                NombreCliente: Texto(r["NombreCliente"]),
                Cartera: Convert.ToString(r["Cartera"]) ?? string.Empty,
                Gestor: Texto(r["Gestor"]),
                Monto: Convert.ToDecimal(r["Monto"]),
                FechaPromesa: DateOnly.FromDateTime(Convert.ToDateTime(r["FechaPromesa"])),
                TipoPromesa: Texto(r["TipoPromesa"]),
                Estatus: Convert.ToString(r["Estatus"]) ?? string.Empty,
                FechaRegistro: Convert.ToDateTime(r["FechaRegistro"]),
                IdNegociacion: r["IdNegociacion"] is DBNull ? null : Convert.ToInt64(r["IdNegociacion"]),
                NumeroPagos: r["NumeroPagos"] is DBNull ? null : Convert.ToInt32(r["NumeroPagos"]),
                MontoFinal: r["MontoFinal"] is DBNull ? null : Convert.ToDecimal(r["MontoFinal"]),
                DeBabel: Convert.ToBoolean(r["DeBabel"]),
                FechaCancelacion: r["FechaCancelacion"] is DBNull ? null : Convert.ToDateTime(r["FechaCancelacion"]),
                UsuarioCancelacion: Texto(r["UsuarioCancelacion"]),
                MotivoCancelacion: Texto(r["MotivoCancelacion"]),
                AutorizoCancelacion: Texto(r["AutorizoCancelacion"])),
            cancelacion);

    public Task CancelarAsync(long idPromesa, byte? idCartera, string motivo, string usuario, string? autorizo, long? idCuentaAbierta, CancellationToken cancelacion) =>
        ejecutor.EjecutarAsync(
            Base + "USP_CANCELA_PROMESA",
            [
                new ParametroSp("@IdPromesa", idPromesa, DbType.Int64),
                new ParametroSp("@IdCartera", idCartera, DbType.Byte),
                new ParametroSp("@Motivo", motivo, DbType.String, 500),
                new ParametroSp("@Usuario", usuario, DbType.AnsiString, 50),
                new ParametroSp("@Autorizo", autorizo, DbType.AnsiString, 50),
                new ParametroSp("@IdCuentaAbierta", idCuentaAbierta, DbType.Int64),
            ],
            cancelacion);

    public Task CancelarNegociacionAsync(long idNegociacion, byte? idCartera, string motivo, string usuario, CancellationToken cancelacion) =>
        ejecutor.EjecutarAsync(
            Base + "USP_CANCELA_NEGOCIACION",
            [
                new ParametroSp("@IdNegociacion", idNegociacion, DbType.Int64),
                new ParametroSp("@IdCartera", idCartera, DbType.Byte),
                new ParametroSp("@Motivo", motivo, DbType.String, 500),
                new ParametroSp("@Usuario", usuario, DbType.AnsiString, 50),
            ],
            cancelacion);

    private static string? Texto(object valor) => valor is DBNull ? null : Convert.ToString(valor);
}
