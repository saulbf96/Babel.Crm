using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.Infrastructure.Gestion;

/// <summary>Anular gestión en BABEL_UNIFICADA (script 67_anular_gestion.sql).</summary>
public sealed class RepositorioAnulacionGestion(IEjecutorProcedimientos ejecutor) : IRepositorioAnulacionGestion
{
    public async Task<int> AnularAsync(
        long idGestion, byte idCartera, long idCuenta, string motivo, string usuario, string? autorizo, CancellationToken cancelacion)
    {
        var filas = await ejecutor.ConsultarAsync(
            "BABEL_UNIFICADA.ope.USP_ANULA_GESTION",
            [
                new ParametroSp("@IdGestion", idGestion, DbType.Int64),
                new ParametroSp("@IdCartera", idCartera, DbType.Byte),
                new ParametroSp("@IdCuentaAbierta", idCuenta, DbType.Int64),
                new ParametroSp("@Motivo", motivo, DbType.String, 500),
                new ParametroSp("@Usuario", usuario, DbType.AnsiString, 50),
                new ParametroSp("@Autorizo", autorizo, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt32(r["PromesasCanceladas"]),
            cancelacion);
        return filas.Count > 0 ? filas[0] : 0;
    }
}
