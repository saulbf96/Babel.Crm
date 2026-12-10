using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;

namespace UnoContact.Crm.Infrastructure.Seguridad;

/// <summary>Sello de la única sesión vigente de cada usuario (seguridad.Usuario.SelloSesion, 10/12/2026).</summary>
public sealed class RepositorioSesiones(IEjecutorProcedimientos ejecutor) : IRepositorioSesiones
{
    public async Task<Guid> IniciarAsync(int idUsuario, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            "seguridad.USP_INICIA_SESION",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32)],
            r => (Guid)r["Sello"],
            cancelacion);
        return filas[0];
    }

    public async Task<bool> EsVigenteAsync(int idUsuario, Guid sello, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            "seguridad.USP_VALIDA_SESION",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32), new ParametroSp("Sello", sello, DbType.Guid)],
            r => Convert.ToBoolean(r["Vigente"]),
            cancelacion);
        return filas.Count > 0 && filas[0];
    }

    public Task CerrarAsync(int idUsuario, Guid sello, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "seguridad.USP_CIERRA_SESION",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32), new ParametroSp("Sello", sello, DbType.Guid)],
            r => Convert.ToInt32(r["Afectados"]),
            cancelacion);
}
