using System.Data;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Carteras;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.Infrastructure.Carteras;

/// <summary>Acceso a carteras y "Asignación de cartera" en BABEL_UNIFICADA.</summary>
public sealed class RepositorioCarteras(IEjecutorProcedimientos ejecutor) : IRepositorioCarteras
{

    public async Task<CarteraDto?> ValidarAsync(int idUsuario, byte idCartera, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            "campanas.USP_VALIDA_CARTERA",
            [
                new ParametroSp("IdUsuario", idUsuario, DbType.Int32),
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
            ],
            r => new CarteraDto(
                IdCartera: Convert.ToByte(r["IdCartera"]),
                Nombre: Convert.ToString(r["Nombre"]) ?? string.Empty,
                IdCliente: Convert.ToByte(r["IdCliente"]),
                Cliente: Convert.ToString(r["Cliente"]) ?? string.Empty,
                IdBaseLegacy: r["IdBaseLegacy"] is DBNull ? null : Convert.ToByte(r["IdBaseLegacy"]),
                IdDepartamento: r["IdDepartamento"] is DBNull ? null : Convert.ToByte(r["IdDepartamento"])),
            cancelacion);

        return filas.Count > 0 ? filas[0] : null;
    }

    public Task<IReadOnlyList<PersonalCartera>> ConsultarPersonalAsync(int idUsuario, byte? idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "campanas.USP_CONSULTA_PERSONAL",
            [
                new ParametroSp("IdUsuario", idUsuario, DbType.Int32),
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
            ],
            r => new PersonalCartera(
                IdEmpleado: Convert.ToInt32(r["IdEmpleado"]),
                NombreCompleto: Convert.ToString(r["NombreCompleto"])?.Trim() ?? string.Empty,
                Usuario: r["Usuario"] is DBNull ? null : Convert.ToString(r["Usuario"]),
                Puesto: Convert.ToString(r["Puesto"]) ?? string.Empty,
                IdCartera: Convert.ToByte(r["IdCartera"]),
                Cartera: Convert.ToString(r["Cartera"]) ?? string.Empty,
                Cuentas: Convert.ToInt32(r["Cuentas"]),
                Adicionales: r["Adicionales"] is DBNull ? null : Convert.ToString(r["Adicionales"])),
            cancelacion);

    /// <summary>Sin @IdUsuario, cart.USP_CONSULTA_CARTERAS regresa todas las activas.</summary>
    public Task<IReadOnlyList<CarteraDto>> ConsultarDestinosAsync(CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            "campanas.USP_CONSULTA_CARTERAS",
            [new ParametroSp("IdUsuario", null, DbType.Int32)],
            r => new CarteraDto(
                IdCartera: Convert.ToByte(r["IdCartera"]),
                Nombre: Convert.ToString(r["Nombre"]) ?? string.Empty,
                IdCliente: Convert.ToByte(r["IdCliente"]),
                Cliente: Convert.ToString(r["Cliente"]) ?? string.Empty,
                IdBaseLegacy: r["IdBaseLegacy"] is DBNull ? null : Convert.ToByte(r["IdBaseLegacy"]),
                IdDepartamento: r["IdDepartamento"] is DBNull ? null : Convert.ToByte(r["IdDepartamento"])),
            cancelacion);

    public async Task<ResultadoAsignacion> AsignarAsync(
        SolicitudAsignacionPersonal solicitud, int idUsuario, byte? idCarteraOrigen, string usuario,
        bool deMisCampanas = false, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            "campanas.USP_ASIGNA_PERSONAL",
            [
                new ParametroSp("IdsEmpleados", string.Join(',', solicitud.IdsEmpleados), DbType.AnsiString, -1),
                new ParametroSp("IdCartera", solicitud.IdCartera, DbType.Byte),
                new ParametroSp("IdUsuario", idUsuario, DbType.Int32),
                new ParametroSp("IdCarteraOrigen", idCarteraOrigen, DbType.Byte),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
                new ParametroSp("DeMisCampanas", deMisCampanas, DbType.Boolean),
            ],
            r => new ResultadoAsignacion(
                Asignados: Convert.ToInt32(r["Asignados"]),
                Omitidos: Convert.ToInt32(r["Omitidos"]),
                Mensaje: Convert.ToString(r["Mensaje"]) ?? string.Empty),
            cancelacion);

        return filas.Count > 0
            ? filas[0]
            : throw new InvalidOperationException("La asignación no devolvió resultado.");
    }
}
