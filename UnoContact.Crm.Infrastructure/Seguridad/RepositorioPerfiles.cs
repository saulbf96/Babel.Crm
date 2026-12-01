using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;

namespace UnoContact.Crm.Infrastructure.Seguridad;

/// <summary>Perfiles de acceso en la base (seg.Perfil, seg.PerfilPermiso, seg.Usuario.IdPerfil).</summary>
public sealed class RepositorioPerfiles(IEjecutorProcedimientos ejecutor) : IRepositorioPerfiles
{
    private const string Seg = "BABEL_UNIFICADA.seg.";

    public async Task<PermisosBase> DeUsuarioAsync(int idUsuario, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Seg + "USP_CONSULTA_PERMISOS_USUARIO",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32)],
            r => (Perfil: Convert.ToString(r["Perfil"]), Clave: r["Clave"] is DBNull ? null : Convert.ToString(r["Clave"])),
            cancelacion);
        if (filas.Count == 0) return new PermisosBase(null, new HashSet<string>());
        return new PermisosBase(
            filas[0].Perfil,
            filas.Where(f => f.Clave is not null).Select(f => f.Clave!).ToHashSet(StringComparer.Ordinal));
    }

    public async Task<IReadOnlySet<string>> DePerfilAsync(byte idPerfil, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Seg + "USP_CONSULTA_PERMISOS_PERFIL",
            [new ParametroSp("IdPerfil", idPerfil, DbType.Byte)],
            r => Convert.ToString(r["Clave"]) ?? string.Empty,
            cancelacion);
        return filas.Where(c => c.Length > 0).ToHashSet(StringComparer.Ordinal);
    }

    public Task<IReadOnlyList<PerfilAdmin>> ConsultarAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Seg + "USP_CONSULTA_PERFILES",
            [],
            r => new PerfilAdmin(
                Convert.ToByte(r["IdPerfil"]),
                Convert.ToString(r["Nombre"]) ?? string.Empty,
                r["Descripcion"] is DBNull ? null : Convert.ToString(r["Descripcion"]),
                Convert.ToBoolean(r["Activo"]),
                Convert.ToInt32(r["Usuarios"]),
                (Convert.ToString(r["Permisos"]) ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)),
            cancelacion);

    public async Task<byte> GuardarAsync(byte? idPerfil, string nombre, string? descripcion, bool activo, string usuario, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Seg + "USP_GUARDA_PERFIL",
            [
                new ParametroSp("IdPerfil", idPerfil, DbType.Byte),
                new ParametroSp("Nombre", nombre, DbType.AnsiString, 50),
                new ParametroSp("Descripcion", descripcion, DbType.AnsiString, 200),
                new ParametroSp("Activo", activo, DbType.Boolean),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToByte(r.GetValue(0)),
            cancelacion);
        return filas.Count > 0 ? filas[0] : throw new InvalidOperationException("El guardado del perfil no devolvió resultado.");
    }

    public Task GuardarPermisosAsync(byte idPerfil, string claves, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Seg + "USP_GUARDA_PERMISOS_PERFIL",
            [
                new ParametroSp("IdPerfil", idPerfil, DbType.Byte),
                new ParametroSp("Claves", claves, DbType.AnsiString, 4000),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public Task EliminarAsync(byte idPerfil, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Seg + "USP_ELIMINA_PERFIL",
            [new ParametroSp("IdPerfil", idPerfil, DbType.Byte), new ParametroSp("Usuario", usuario, DbType.AnsiString, 50)],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);
}
