using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Campanas;

namespace UnoContact.Crm.Infrastructure.Campanas;

/// <summary>#7 Resultados por campaña (cart.ResultadoCampana, reglas en cart.Cartera).</summary>
public sealed class RepositorioResultadosCampana(IEjecutorProcedimientos ejecutor) : IRepositorioResultadosCampana
{
    private const string Cart = "BABEL_UNIFICADA.cart.";
    private const string Ope = "BABEL_UNIFICADA.ope.";

    public async Task<(bool Propios, int Dias, bool Tope)?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Ope + "USP_CONSULTA_REGLAS_CAMPANA",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => (Convert.ToBoolean(r["ResultadosPropios"]), Convert.ToInt32(r["PromesaDiasMaximo"]), Convert.ToBoolean(r["PromesaTopeSaldo"])),
            cancelacion);
        return filas.Count > 0 ? filas[0] : null;
    }

    public Task<IReadOnlyList<ResultadoDeCampana>> ConsultarResultadosAsync(byte idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cart + "USP_CONSULTA_RESULTADOS_CAMPANA",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new ResultadoDeCampana(
                Convert.ToByte(r["IdTipoGestion"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToString(r["Contacto"]) ?? string.Empty,
                Convert.ToString(r["Accion"]) ?? "COMENTARIO",
                r["IdCalificacion"] is DBNull ? null : Convert.ToByte(r["IdCalificacion"]),
                r["Calificacion"] is DBNull ? null : Convert.ToString(r["Calificacion"]),
                Convert.ToBoolean(r["EsPropio"]),
                Convert.ToBoolean(r["Incluido"]),
                r["Orden"] is DBNull ? 0 : Convert.ToInt32(r["Orden"])),
            cancelacion);

    public Task GuardarAsync(byte idCartera, bool propios, string lista, int dias, bool tope, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cart + "USP_GUARDA_RESULTADOS_CAMPANA",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("ResultadosPropios", propios, DbType.Boolean),
                new ParametroSp("Resultados", lista, DbType.AnsiString, 4000),
                new ParametroSp("PromesaDiasMaximo", (short)dias, DbType.Int16),
                new ParametroSp("PromesaTopeSaldo", tope, DbType.Boolean),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public async Task<long> GuardarPropioAsync(
        byte idCartera, byte? idTipoGestion, string nombre, string contacto, string accion, byte? idCalificacion,
        CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Cart + "USP_GUARDA_RESULTADO_PROPIO",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("IdTipoGestion", idTipoGestion, DbType.Byte),
                new ParametroSp("Nombre", nombre, DbType.AnsiString, 100),
                new ParametroSp("Contacto", contacto, DbType.AnsiString, 10),
                new ParametroSp("Accion", accion, DbType.AnsiString, 20),
                new ParametroSp("IdCalificacion", idCalificacion, DbType.Byte),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);
        return filas.Count > 0 ? filas[0] : throw new InvalidOperationException("El guardado del resultado no devolvió resultado.");
    }

    public Task<IReadOnlyList<CalificacionTelefonoDto>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cart + "USP_CONSULTA_CALIFICACIONES_TELEFONO",
            [],
            r => new CalificacionTelefonoDto(
                Convert.ToByte(r["IdCalificacion"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToString(r["Tipo"]) ?? string.Empty),
            cancelacion);
}
