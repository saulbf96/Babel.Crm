using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Configuracion;

namespace UnoContact.Crm.Infrastructure.Configuracion;

/// <summary>Catálogos generales de la pantalla Configuración.</summary>
public sealed class RepositorioConfiguracion(IEjecutorProcedimientos ejecutor) : IRepositorioConfiguracion
{
    private const string Base = "BABEL_UNIFICADA.ope.";

    public Task<IReadOnlyList<TipoRecesoAdmin>> ConsultarTiposRecesoAsync(byte? idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_TIPOS_RECESO_ADMIN",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new TipoRecesoAdmin(
                Convert.ToByte(r["IdTipoReceso"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToInt32(r["MinutosMaximo"]),
                Convert.ToBoolean(r["Activo"]),
                Convert.ToInt32(r["Usos"])),
            cancelacion);

    public Task<IReadOnlyList<OpcionGestionAdmin>> ConsultarOpcionesAsync(string tipo, byte? idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_OPCIONES_GESTION_ADMIN",
            [new ParametroSp("Tipo", tipo, DbType.AnsiString, 20), new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new OpcionGestionAdmin(
                Convert.ToInt32(r["IdOpcion"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToBoolean(r["Activo"]),
                Convert.ToInt32(r["Usos"])),
            cancelacion);

    public async Task<long> GuardarOpcionAsync(
        int? idOpcion, string tipo, string nombre, bool activo, byte? idCartera, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_GUARDA_OPCION_GESTION",
            [
                new ParametroSp("IdOpcion", idOpcion, DbType.Int32),
                new ParametroSp("Tipo", tipo, DbType.AnsiString, 20),
                new ParametroSp("Nombre", nombre, DbType.AnsiString, 100),
                new ParametroSp("Activo", activo, DbType.Boolean),
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);
        return filas.Count > 0 ? filas[0] : throw new InvalidOperationException("El guardado de la opción no devolvió resultado.");
    }

    public Task EliminarOpcionAsync(int idOpcion, string tipo, byte? idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_ELIMINA_OPCION_GESTION",
            [new ParametroSp("IdOpcion", idOpcion, DbType.Int32), new ParametroSp("Tipo", tipo, DbType.AnsiString, 20), new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public Task EliminarTipoRecesoAsync(byte idTipoReceso, byte? idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_ELIMINA_TIPO_RECESO",
            [new ParametroSp("IdTipoReceso", idTipoReceso, DbType.Byte), new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    // ---------------- Resultados de llamada (lista general) ----------------
    private const string Cat = "BABEL_UNIFICADA.cat.";

    public Task<IReadOnlyList<ResultadoGeneral>> ConsultarResultadosGeneralesAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cat + "USP_CONSULTA_RESULTADOS_GENERALES",
            [],
            r => new ResultadoGeneral(
                Convert.ToByte(r["IdTipoGestion"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToString(r["Contacto"]) ?? string.Empty,
                Convert.ToString(r["Accion"]) ?? "COMENTARIO",
                r["IdCalificacion"] is DBNull ? null : Convert.ToByte(r["IdCalificacion"]),
                r["Calificacion"] is DBNull ? null : Convert.ToString(r["Calificacion"]),
                Convert.ToBoolean(r["Activo"]),
                r["Orden"] is DBNull ? 0 : Convert.ToInt32(r["Orden"]),
                Convert.ToInt32(r["CampanasQueLaUsan"])),
            cancelacion);

    public Task GuardarResultadoGeneralAsync(
        byte? id, string nombre, string contacto, string accion, byte? idCalificacion, bool activo, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cat + "USP_GUARDA_RESULTADO_GENERAL",
            [
                new ParametroSp("IdTipoGestion", id, DbType.Byte),
                new ParametroSp("Nombre", nombre, DbType.AnsiString, 100),
                new ParametroSp("Contacto", contacto, DbType.AnsiString, 10),
                new ParametroSp("Accion", accion, DbType.AnsiString, 20),
                new ParametroSp("IdCalificacion", idCalificacion, DbType.Byte),
                new ParametroSp("Activo", activo, DbType.Boolean),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public Task OrdenarResultadosGeneralesAsync(string contacto, string ids, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Cat + "USP_ORDENA_RESULTADOS_GENERALES",
            [new ParametroSp("Contacto", contacto, DbType.AnsiString, 10), new ParametroSp("Ids", ids, DbType.AnsiString, 1000)],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public Task<IReadOnlyList<CalificacionTelefonoConfig>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "BABEL_UNIFICADA.cart.USP_CONSULTA_CALIFICACIONES_TELEFONO",
            [],
            r => new CalificacionTelefonoConfig(
                Convert.ToByte(r["IdCalificacion"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToString(r["Tipo"]) ?? string.Empty),
            cancelacion);

    // ---------------- Puestos ----------------
    public Task<IReadOnlyList<PuestoAdmin>> ConsultarPuestosAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "BABEL_UNIFICADA.rh.USP_CONSULTA_PUESTOS_ADMIN",
            [],
            r => new PuestoAdmin(
                Convert.ToByte(r["IdPuesto"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                Convert.ToBoolean(r["Activo"]),
                Convert.ToInt32(r["Empleados"])),
            cancelacion);

    public Task GuardarPuestoAsync(byte? idPuesto, string nombre, bool activo, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "BABEL_UNIFICADA.rh.USP_GUARDA_PUESTO",
            [
                new ParametroSp("IdPuesto", idPuesto, DbType.Byte),
                new ParametroSp("Nombre", nombre, DbType.AnsiString, 100),
                new ParametroSp("Activo", activo, DbType.Boolean),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public Task EliminarPuestoAsync(byte idPuesto, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "BABEL_UNIFICADA.rh.USP_ELIMINA_PUESTO",
            [new ParametroSp("IdPuesto", idPuesto, DbType.Byte), new ParametroSp("Usuario", usuario, DbType.AnsiString, 50)],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public async Task<long> GuardarTipoRecesoAsync(
        byte? idTipoReceso, string nombre, int minutosMaximo, bool activo, byte? idCartera, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_GUARDA_TIPO_RECESO",
            [
                new ParametroSp("IdTipoReceso", idTipoReceso, DbType.Byte),
                new ParametroSp("Nombre", nombre, DbType.AnsiString, 50),
                new ParametroSp("MinutosMaximo", (short)minutosMaximo, DbType.Int16),
                new ParametroSp("Activo", activo, DbType.Boolean),
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);
        return filas.Count > 0 ? filas[0] : throw new InvalidOperationException("El guardado del receso no devolvió resultado.");
    }
}
