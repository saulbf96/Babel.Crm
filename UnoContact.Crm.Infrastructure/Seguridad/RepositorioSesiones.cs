using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;

namespace UnoContact.Crm.Infrastructure.Seguridad;

/// <summary>Sello de la única sesión vigente de cada usuario (seguridad.Usuario.SelloSesion, 10/12/2026).</summary>
public sealed class RepositorioSesiones(IEjecutorProcedimientos ejecutor) : IRepositorioSesiones
{
    public async Task<Guid> IniciarAsync(int idUsuario, string? ip, string? equipo, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            "seguridad.USP_INICIA_SESION",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32), new ParametroSp("Ip", ip, DbType.String, 45),
             new ParametroSp("Equipo", Corta(equipo, 200), DbType.String, 200)],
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

    public Task CerrarAsync(int idUsuario, Guid sello, string motivo = MotivosCierre.Salio, string? detalle = null,
        CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "seguridad.USP_CIERRA_SESION",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32), new ParametroSp("Sello", sello, DbType.Guid),
             new ParametroSp("Motivo", MotivosCierre.Validos.Contains(motivo) ? motivo : MotivosCierre.Salio, DbType.String, 30),
             new ParametroSp("Detalle", Corta(detalle, 1000), DbType.String, 1000)],
            r => Convert.ToInt32(r["Afectados"]),
            cancelacion);

    public Task RegistrarEventoAsync(string usuario, string evento, string? detalle, string? ip, string? equipo,
        CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            "auditoria.USP_REGISTRA_SESION",
            [new ParametroSp("Usuario", Corta(usuario, 50) ?? string.Empty, DbType.String, 50),
             new ParametroSp("Evento", Corta(evento, 30), DbType.String, 30),
             new ParametroSp("Detalle", Corta(detalle, 1000), DbType.String, 1000),
             new ParametroSp("Ip", Corta(ip, 45), DbType.String, 45),
             new ParametroSp("Equipo", Corta(equipo, 200), DbType.String, 200)],
            cancelacion);

    public async Task<HorarioSesion> ConsultarHorarioAsync(int idUsuario, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            "seguridad.USP_CONSULTA_HORARIO_SESION",
            [new ParametroSp("IdUsuario", idUsuario, DbType.Int32)],
            r => new HorarioSesion(Convert.ToBoolean(r["Aplica"]), r["Entrada"] as string, r["Salida"] as string, (DateTime)r["Ahora"]),
            cancelacion);
        return filas.Count > 0 ? filas[0] : new HorarioSesion(false, null, null, DateTime.Now);
    }

    private static string? Corta(string? texto, int largo) =>
        texto is null ? null : texto.Length > largo ? texto[..largo] : texto;
}
