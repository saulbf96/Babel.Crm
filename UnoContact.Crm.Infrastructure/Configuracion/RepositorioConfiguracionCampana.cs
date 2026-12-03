using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Configuracion;

namespace UnoContact.Crm.Infrastructure.Configuracion;

/// <summary>Listas propias por campaña y cierre de sesión por inactividad.</summary>
public sealed class RepositorioConfiguracionCampana(IEjecutorProcedimientos ejecutor) : IRepositorioConfiguracionCampana
{
    private const string Cat = "BABEL_UNIFICADA.cat.";
    private const string Cart = "BABEL_UNIFICADA.cart.";

    public Task<IReadOnlyList<ListaCampana>> ConsultarListasAsync(string tipo, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cat + "USP_CONSULTA_LISTAS_CAMPANA",
            [new ParametroSp("Tipo", tipo, DbType.AnsiString, 20)],
            r => new ListaCampana(
                Convert.ToByte(r["IdCartera"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToBoolean(r["Propia"])),
            cancelacion);

    public Task CrearListaAsync(string tipo, byte idCartera, string ids, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cat + "USP_CREA_LISTA_CAMPANA",
            [
                new ParametroSp("Tipo", tipo, DbType.AnsiString, 20),
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("Ids", ids, DbType.AnsiString, 4000),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public Task QuitarListaAsync(string tipo, byte idCartera, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cat + "USP_QUITA_LISTA_CAMPANA",
            [
                new ParametroSp("Tipo", tipo, DbType.AnsiString, 20),
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public async Task<int> ConsultarMinutosAsync(byte? idCartera, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Cart + "USP_CONSULTA_INACTIVIDAD",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => Convert.ToInt32(r["Minutos"]),
            cancelacion);
        return filas[0];
    }

    public Task GuardarInactividadAsync(int general, string campanas, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cart + "USP_GUARDA_INACTIVIDAD",
            [
                new ParametroSp("General", (short)general, DbType.Int16),
                new ParametroSp("Campanas", campanas, DbType.AnsiString, 4000),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);
}
