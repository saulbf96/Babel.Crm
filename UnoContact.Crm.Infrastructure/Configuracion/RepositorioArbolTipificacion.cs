using System.Data;
using System.Text.Json;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Configuracion;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.Infrastructure.Configuracion;

/// <summary>Árbol de tipificación: cat.TipoGestion y las reglas de la promesa en cart.Cartera.</summary>
public sealed class RepositorioArbolTipificacion(IEjecutorProcedimientos ejecutor) : IRepositorioArbolTipificacion
{
    private const string Cart = "BABEL_UNIFICADA.cart.";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<ReglasArbol?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            "BABEL_UNIFICADA.ope.USP_CONSULTA_REGLAS_CAMPANA",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new ReglasArbol(
                Convert.ToBoolean(r["ResultadosPropios"]),
                Convert.ToInt32(r["PromesaDiasMaximo"]),
                Convert.ToBoolean(r["PromesaTopeSaldo"]),
                Convert.ToInt32(r["PromesasActivasMaximo"])),
            cancelacion);
        return filas.Count > 0 ? filas[0] : null;
    }

    public Task<IReadOnlyList<TipoGestionDto>> ConsultarNodosAsync(byte? idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "BABEL_UNIFICADA.ope.USP_CONSULTA_TIPOS_GESTION",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            LeerNodo,
            cancelacion);

    /// <summary>También lo usa la pantalla del gestor (RepositorioGestion).</summary>
    internal static TipoGestionDto LeerNodo(IDataRecord r) => new(
        Convert.ToInt32(r["IdTipoGestion"]),
        r["IdPadre"] is DBNull ? null : Convert.ToInt32(r["IdPadre"]),
        Convert.ToString(r["Nombre"]) ?? string.Empty,
        r["Contacto"] is DBNull ? null : Convert.ToString(r["Contacto"]),
        r["IdCalificacion"] is DBNull ? null : Convert.ToByte(r["IdCalificacion"]),
        r["Calificacion"] is DBNull ? null : Convert.ToString(r["Calificacion"]),
        Convert.ToString(r["Accion"]) ?? "COMENTARIO",
        r["Regla"] is string regla ? JsonSerializer.Deserialize<ReglaPromesa>(regla, Json) : null,
        r["Campos"] is string campos ? JsonSerializer.Deserialize<CampoGestion[]>(campos, Json) : null);

    public Task GuardarAsync(
        byte? idCartera, IReadOnlyList<NodoGuardar>? nodos, IReadOnlyList<int> quitados, ReglasArbol? reglas, string usuario,
        CancellationToken cancelacion = default)
    {
        // Regla y Campos viajan como texto JSON: así se guardan en su columna.
        var json = nodos is null ? null : JsonSerializer.Serialize(nodos.Select(n => new
        {
            n.Clave, n.ClavePadre, n.Id, n.Nombre, n.Contacto, n.Orden, n.Accion, n.IdCalificacion,
            Regla = n.Regla is null ? null : JsonSerializer.Serialize(n.Regla, Json),
            Campos = n.Campos is null ? null : JsonSerializer.Serialize(n.Campos, Json),
        }), Json);
        return ejecutor.ConsultarAsync(
            Cart + "USP_GUARDA_ARBOL",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("Nodos", json, DbType.String, -1),
                new ParametroSp("Quitados", string.Join(',', quitados), DbType.AnsiString, -1),
                new ParametroSp("PromesaDiasMaximo", (short?)reglas?.PromesaDiasMaximo, DbType.Int16),
                new ParametroSp("PromesaTopeSaldo", reglas?.PromesaTopeSaldo, DbType.Boolean),
                new ParametroSp("PromesasActivasMaximo", (byte?)reglas?.PromesasActivasMaximo, DbType.Byte),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);
    }

    public Task CambiarListaAsync(byte idCartera, bool propio, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cart + "USP_ARBOL_PROPIO",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("Propio", propio, DbType.Boolean),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);
}
