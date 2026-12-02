using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.Infrastructure.Gestion;

/// <summary>Recesos programados por campaña (script 53_ope_recesos_programados.sql).</summary>
public sealed class RepositorioRecesosProgramados(IEjecutorProcedimientos ejecutor) : IRepositorioRecesosProgramados
{
    private const string Base = "BABEL_UNIFICADA.ope.";

    public async Task<EstadoRecesoProgramado> ConsultarEstadoAsync(byte idCartera, int idEmpleado, CancellationToken cancelacion = default) =>
        EstadoRecesoProgramado.DeFilas(await ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_RECESO_PROGRAMADO",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte), new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32)],
            r => (Texto(r["Tipo"]),
                  new RecesoConHoras(Convert.ToInt64(r["Id"]), Texto(r["Nombre"]), Convert.ToDateTime(r["Inicio"]), Convert.ToDateTime(r["Fin"]))),
            cancelacion));

    public Task IniciarAsync(byte idCartera, int idEmpleado, int idProgramado, CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            Base + "USP_INICIA_RECESO_PROGRAMADO",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32),
                new ParametroSp("IdProgramado", idProgramado, DbType.Int32),
            ],
            cancelacion);

    public Task<IReadOnlyList<RecesoProgramadoAdmin>> ConsultarAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_RECESOS_PROGRAMADOS_ADMIN",
            [],
            r => new RecesoProgramadoAdmin(
                Convert.ToInt32(r["IdProgramado"]),
                Convert.ToByte(r["IdCartera"]),
                Texto(r["Campana"]),
                Convert.ToByte(r["IdTipoReceso"]),
                Texto(r["TipoReceso"]),
                Texto(r["HoraInicio"]),
                Texto(r["HoraFin"]),
                r["Fecha"] is DBNull ? null : Texto(r["Fecha"]),
                r["Dias"] is DBNull ? null : Convert.ToByte(r["Dias"]),
                Convert.ToBoolean(r["Activo"]),
                Texto(r["Usuario"]),
                Texto(r["Estado"]),
                Convert.ToInt32(r["Personas"]),
                Convert.ToBoolean(r["Todos"]),
                Texto(r["Perfiles"]).Split(',', StringSplitOptions.RemoveEmptyEntries).Select(byte.Parse).ToList()),
            cancelacion);

    public Task GuardarAsync(SolicitudRecesoProgramado s, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            Base + "USP_GUARDA_RECESO_PROGRAMADO",
            [
                new ParametroSp("IdProgramado", s.IdProgramado, DbType.Int32),
                new ParametroSp("IdCartera", s.IdCartera, DbType.Byte),
                new ParametroSp("IdTipoReceso", s.IdTipoReceso, DbType.Byte),
                new ParametroSp("HoraInicio", s.HoraInicio, DbType.AnsiString, 5),
                new ParametroSp("HoraFin", s.HoraFin, DbType.AnsiString, 5),
                new ParametroSp("Fecha", s.Fecha, DbType.AnsiString, 10),
                new ParametroSp("Dias", s.Dias, DbType.Byte),
                new ParametroSp("Activo", s.Activo, DbType.Boolean),
                new ParametroSp("Todos", s.Todos, DbType.Boolean),
                new ParametroSp("Perfiles", s.Perfiles is { Count: > 0 } ? string.Join(',', s.Perfiles) : null, DbType.AnsiString, 1000),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            cancelacion);

    public Task EliminarAsync(int idProgramado, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            Base + "USP_ELIMINA_RECESO_PROGRAMADO",
            [new ParametroSp("IdProgramado", idProgramado, DbType.Int32), new ParametroSp("Usuario", usuario, DbType.AnsiString, 50)],
            cancelacion);

    public Task TerminarAsync(int idProgramado, long? idReceso, string usuario, CancellationToken cancelacion = default) =>
        ejecutor.EjecutarAsync(
            Base + "USP_TERMINA_RECESO_PROGRAMADO",
            [
                new ParametroSp("IdProgramado", idProgramado, DbType.Int32),
                new ParametroSp("IdReceso", idReceso, DbType.Int64),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            cancelacion);

    public Task<IReadOnlyList<PersonaEnReceso>> ConsultarPersonasAsync(int idProgramado, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_PERSONAS_RECESO",
            [new ParametroSp("IdProgramado", idProgramado, DbType.Int32)],
            r => new PersonaEnReceso(Convert.ToInt64(r["IdReceso"]), Texto(r["Nombre"]), Convert.ToDateTime(r["Inicio"])),
            cancelacion);

    private static string Texto(object valor) => Convert.ToString(valor) ?? string.Empty;
}
