using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.Infrastructure.Gestion;

/// <summary>Nota flotante por usuario (script 55_ope_nota_rapida.sql).</summary>
public sealed class RepositorioNotaRapida(IEjecutorProcedimientos ejecutor) : IRepositorioNotaRapida
{
    private const string Base = "BABEL_UNIFICADA.ope.";

    public async Task<NotaRapida?> ConsultarAsync(int idUsuario, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_NOTA_RAPIDA",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32)],
            r => new NotaRapida(
                Convert.ToString(r["Texto"]),
                Convert.ToString(r["Color"]),
                Convert.ToString(r["Estado"]),
                r["X"] is DBNull ? null : Convert.ToInt32(r["X"]),
                r["Y"] is DBNull ? null : Convert.ToInt32(r["Y"]),
                Convert.ToBoolean(r["Fantasma"])),
            cancelacion);
        return filas.Count > 0 ? filas[0] : null;
    }

    public Task GuardarAsync(int idUsuario, NotaRapida nota, CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            Base + "USP_GUARDA_NOTA_RAPIDA",
            [
                new ParametroSp("IdUsuario", idUsuario, DbType.Int32),
                new ParametroSp("Texto", nota.Texto, DbType.String, ServicioNotaRapida.LargoMaximo),
                new ParametroSp("Color", nota.Color, DbType.AnsiString, 10),
                new ParametroSp("Estado", nota.Estado, DbType.AnsiString, 10),
                new ParametroSp("X", nota.X, DbType.Int16),
                new ParametroSp("Y", nota.Y, DbType.Int16),
                new ParametroSp("Fantasma", nota.Fantasma, DbType.Boolean),
            ],
            cancelacion);
}
