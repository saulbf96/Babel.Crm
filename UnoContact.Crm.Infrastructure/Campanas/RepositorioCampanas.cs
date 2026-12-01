using System.Data;
using System.Text.Json;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Campanas;

namespace UnoContact.Crm.Infrastructure.Campanas;

/// <summary>Campañas y layouts en BABEL_UNIFICADA (script 28_cart_campanas_layouts.sql).</summary>
public sealed class RepositorioCampanas(IEjecutorProcedimientos ejecutor) : IRepositorioCampanas
{
    private const string Base = "BABEL_UNIFICADA";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public Task<IReadOnlyList<CampanaAdmin>> ConsultarAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            $"{Base}.cart.USP_CONSULTA_CAMPANAS_ADMIN",
            [],
            r => new CampanaAdmin(
                IdCartera: Convert.ToByte(r["IdCartera"]),
                Nombre: Convert.ToString(r["Nombre"]) ?? string.Empty,
                IdCliente: Convert.ToByte(r["IdCliente"]),
                Cliente: Convert.ToString(r["Cliente"]) ?? string.Empty,
                Activo: Convert.ToBoolean(r["Activo"]),
                VersionLayout: r["VersionLayout"] is DBNull ? null : Convert.ToInt32(r["VersionLayout"]),
                FechaLayout: r["FechaLayout"] is DBNull ? null : Convert.ToDateTime(r["FechaLayout"]),
                Campos: Convert.ToInt32(r["Campos"]),
                Cuentas: Convert.ToInt32(r["Cuentas"]),
                Empleados: Convert.ToInt32(r["Empleados"]),
                ResultadosPropios: Convert.ToBoolean(r["ResultadosPropios"]),
                ResultadosEnLista: Convert.ToInt32(r["ResultadosEnLista"]),
                PromesaDiasMaximo: Convert.ToInt32(r["PromesaDiasMaximo"])),
            cancelacion);

    public async Task<ResultadoCampana> GuardarAsync(
        byte? idCartera, SolicitudCampana solicitud, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            $"{Base}.cart.USP_GUARDA_CAMPANA",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("Nombre", solicitud.Nombre, DbType.AnsiString, 75),
                new ParametroSp("Activo", solicitud.Activo, DbType.Boolean),
            ],
            r => new ResultadoCampana(Convert.ToByte(r["IdCartera"]), Convert.ToString(r["Nombre"]) ?? string.Empty),
            cancelacion);
        return filas.Count > 0 ? filas[0] : throw new InvalidOperationException("La campaña no devolvió identificador.");
    }

    public async Task<LayoutCampana?> ConsultarLayoutAsync(byte idCartera, int? version, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            $"{Base}.cart.USP_CONSULTA_LAYOUT",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("Version", version, DbType.Int32),
            ],
            r => new
            {
                Version = Convert.ToInt32(r["Version"]),
                Vigente = Convert.ToBoolean(r["Vigente"]),
                Origen = Convert.ToString(r["Origen"]) ?? string.Empty,
                NombreArchivo = r["NombreArchivo"] is DBNull ? null : Convert.ToString(r["NombreArchivo"]),
                Usuario = r["Usuario"] is DBNull ? null : Convert.ToString(r["Usuario"]),
                FechaRegistro = Convert.ToDateTime(r["FechaRegistro"]),
                Campo = new CampoLayout(
                    Orden: Convert.ToInt32(r["Orden"]),
                    Columna: Convert.ToString(r["Columna"]) ?? string.Empty,
                    Etiqueta: Convert.ToString(r["Etiqueta"]) ?? string.Empty,
                    TipoDato: Convert.ToString(r["TipoDato"]) ?? string.Empty,
                    Destino: Convert.ToString(r["Destino"]) ?? string.Empty,
                    Obligatorio: Convert.ToBoolean(r["Obligatorio"]),
                    VisibleGestor: Convert.ToBoolean(r["VisibleGestor"])),
            },
            cancelacion);

        if (filas.Count == 0) return null;
        var f = filas[0];
        return new LayoutCampana(f.Version, f.Vigente, f.Origen, f.NombreArchivo, f.Usuario, f.FechaRegistro,
            filas.Select(x => x.Campo).ToList());
    }

    public Task<IReadOnlyList<VersionLayout>> ConsultarVersionesAsync(byte idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            $"{Base}.cart.USP_CONSULTA_LAYOUT_VERSIONES",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new VersionLayout(
                Version: Convert.ToInt32(r["Version"]),
                Vigente: Convert.ToBoolean(r["Vigente"]),
                Origen: Convert.ToString(r["Origen"]) ?? string.Empty,
                NombreArchivo: r["NombreArchivo"] is DBNull ? null : Convert.ToString(r["NombreArchivo"]),
                Usuario: r["Usuario"] is DBNull ? null : Convert.ToString(r["Usuario"]),
                FechaRegistro: Convert.ToDateTime(r["FechaRegistro"]),
                Campos: Convert.ToInt32(r["Campos"])),
            cancelacion);

    public async Task<ResultadoLayout> GuardarLayoutAsync(
        byte idCartera, SolicitudLayout solicitud, int idUsuario, string usuario, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            $"{Base}.cart.USP_GUARDA_LAYOUT",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("CamposJson", JsonSerializer.Serialize(solicitud.Campos, Json), DbType.String, -1),
                new ParametroSp("Origen", solicitud.Origen, DbType.AnsiString, 10),
                new ParametroSp("NombreArchivo", solicitud.NombreArchivo, DbType.String, 260),
                new ParametroSp("IdUsuario", idUsuario, DbType.Int32),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => new ResultadoLayout(
                Cambio: Convert.ToBoolean(r["Cambio"]),
                Version: Convert.ToInt32(r["Version"]),
                Mensaje: Convert.ToString(r["Mensaje"]) ?? string.Empty),
            cancelacion);
        return filas.Count > 0 ? filas[0] : throw new InvalidOperationException("El layout no devolvió versión.");
    }
}
