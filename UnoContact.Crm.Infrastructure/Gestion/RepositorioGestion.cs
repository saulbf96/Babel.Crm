using System.Data;
using System.Text.Json;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;
using UnoContact.Crm.Infrastructure.Configuracion;

namespace UnoContact.Crm.Infrastructure.Gestion;

/// <summary>
/// Acceso a las tablas ope.* de Gestión. Todos los procedimientos reciben la
/// cartera de la sesión y validan que la cuenta pertenezca a esa cartera.
/// </summary>
public sealed class RepositorioGestion(IEjecutorProcedimientos ejecutor) : IRepositorioGestion
{
    private const string Base = "BABEL_UNIFICADA.ope.";

    public async Task<ReglasCampana?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_REGLAS_CAMPANA",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new ReglasCampana(
                Convert.ToInt32(r["PromesaDiasMaximo"]),
                Convert.ToBoolean(r["PromesaTopeSaldo"]),
                Convert.ToDecimal(r["MontoMinimo"]),
                Convert.ToInt32(r["PromesasActivasMaximo"])),
            cancelacion);
        return filas.Count > 0 ? filas[0] : null;
    }

    public Task<IReadOnlyList<TipoGestionDto>> ConsultarTiposAsync(byte idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_TIPOS_GESTION",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            RepositorioArbolTipificacion.LeerNodo,
            cancelacion);

    public Task<IReadOnlyList<CuentaResumen>> ConsultarCuentasAsync(
        byte idCartera, string? texto, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_CUENTAS",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("Texto", texto, DbType.AnsiString, 100),
            ],
            r => new CuentaResumen(
                IdCuenta: Convert.ToInt64(r["IdCuenta"]),
                IdCartera: Convert.ToByte(r["IdCartera"]),
                Cartera: Convert.ToString(r["Cartera"]) ?? string.Empty,
                IdControlLegacy: r["IdControlLegacy"] is DBNull ? null : Convert.ToInt32(r["IdControlLegacy"]),
                NumeroCuenta: Convert.ToString(r["NumeroCuenta"]) ?? string.Empty,
                NombreCliente: LeerTextoNulo(r, "NombreCliente"),
                SituacionCuenta: LeerTextoNulo(r, "SituacionCuenta"),
                RazonMora: LeerTextoNulo(r, "RazonMora"),
                Saldo: LeerDecimalNulo(r, "Saldo"),
                Empleado: LeerTextoNulo(r, "Empleado"),
                Activo: Convert.ToBoolean(r["Activo"]),
                FechaRegistro: Convert.ToDateTime(r["FechaRegistro"])),
            cancelacion);

    public async Task<ResultadoCuenta> CrearCuentaAsync(
        SolicitudCuenta solicitud, byte idCartera, int? idEmpleado, string usuario,
        CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_CREA_CUENTA",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("IdControlLegacy", solicitud.IdControlLegacy, DbType.Int32),
                new ParametroSp("NumeroCuenta", solicitud.NumeroCuenta, DbType.AnsiString, 50),
                new ParametroSp("NombreCliente", solicitud.NombreCliente, DbType.AnsiString, 200),
                new ParametroSp("SituacionCuenta", solicitud.SituacionCuenta, DbType.AnsiString, 50),
                new ParametroSp("RazonMora", solicitud.RazonMora, DbType.AnsiString, 100),
                new ParametroSp("Saldo", solicitud.Saldo, DbType.Decimal),
                new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
            ],
            r => new ResultadoCuenta(
                Convert.ToInt64(r["IdCuenta"]),
                Convert.ToString(r["Mensaje"]) ?? string.Empty),
            cancelacion);

        return filas.Count > 0
            ? filas[0]
            : throw new InvalidOperationException("El alta de cuenta no devolvió resultado.");
    }

    public async Task<CuentaDetalle?> ConsultarCuentaAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_CUENTA",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("IdCuenta", idCuenta, DbType.Int64),
            ],
            r => new CuentaDetalle(
                IdCuenta: Convert.ToInt64(r["IdCuenta"]),
                IdCartera: Convert.ToByte(r["IdCartera"]),
                Cartera: Convert.ToString(r["Cartera"]) ?? string.Empty,
                IdControlLegacy: r["IdControlLegacy"] is DBNull ? null : Convert.ToInt32(r["IdControlLegacy"]),
                NumeroCuenta: Convert.ToString(r["NumeroCuenta"]) ?? string.Empty,
                NombreCliente: LeerTextoNulo(r, "NombreCliente"),
                SituacionCuenta: LeerTextoNulo(r, "SituacionCuenta"),
                RazonMora: LeerTextoNulo(r, "RazonMora"),
                Saldo: LeerDecimalNulo(r, "Saldo"),
                IdSegmento: Convert.ToByte(r["IdSegmento"]),
                IdProducto: Convert.ToByte(r["IdProducto"]),
                IdCampana: Convert.ToByte(r["IdCampana"]),
                Activo: Convert.ToBoolean(r["Activo"]),
                FechaRegistro: Convert.ToDateTime(r["FechaRegistro"])),
            cancelacion);

        return filas.Count > 0 ? filas[0] : null;
    }

    public Task<IReadOnlyList<TelefonoResumen>> ConsultarTelefonosAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_TELEFONOS",
            ParametrosCuenta(idCartera, idCuenta),
            r => new TelefonoResumen(
                IdTelefono: Convert.ToInt64(r["IdTelefono"]),
                Numero: Convert.ToString(r["Numero"]) ?? string.Empty,
                Tipo: LeerTextoNulo(r, "Tipo"),
                Calificacion: LeerByteNulo(r, "Calificacion"),
                Origen: LeerTextoNulo(r, "Origen"),
                Activo: Convert.ToBoolean(r["Activo"]),
                FechaRegistro: Convert.ToDateTime(r["FechaRegistro"]),
                Intentos: Convert.ToInt32(r["Intentos"]),
                Fallidos: Convert.ToInt32(r["Fallidos"]),
                UltimaGestion: LeerFechaNulo(r, "UltimaGestion"),
                CalificacionNombre: LeerTextoNulo(r, "CalificacionNombre"),
                CalificacionTipo: LeerTextoNulo(r, "CalificacionTipo"),
                DeQuien: LeerTextoNulo(r, "Pertenece") is { } pertenece
                    ? new DeQuienTelefono(pertenece, LeerTextoNulo(r, "NombreReferido"), LeerTextoNulo(r, "Parentesco"), LeerTextoNulo(r, "Nota"))
                    : null),
            cancelacion);

    public Task<IReadOnlyList<DatoCampana>> ConsultarDatosCampanaAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_DATOS_CAMPANA",
            ParametrosCuenta(idCartera, idCuenta),
            r => new DatoCampana(
                Orden: Convert.ToInt32(r["Orden"]),
                Etiqueta: Convert.ToString(r["Etiqueta"]) ?? string.Empty,
                TipoDato: Convert.ToString(r["TipoDato"]) ?? string.Empty,
                Valor: LeerTextoNulo(r, "Valor")),
            cancelacion);

    public async Task<ResultadoOperacion> RegistrarTelefonoAsync(
        SolicitudTelefono solicitud, byte idCartera, long idCuenta, string usuario,
        CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_REGISTRA_TELEFONO",
            [
                .. ParametrosCuenta(idCartera, idCuenta),
                new ParametroSp("Numero", solicitud.Numero, DbType.AnsiString, 30),
                new ParametroSp("Tipo", solicitud.Tipo, DbType.AnsiString, 20),
                new ParametroSp("Calificacion", solicitud.Calificacion, DbType.Byte),
                new ParametroSp("Origen", solicitud.Origen, DbType.AnsiString, 50),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
                .. ParametrosDeQuien(solicitud.DeQuien),
            ],
            MapearResultado,
            cancelacion);

        return Unico(filas, "El registro del teléfono no devolvió resultado.");
    }

    public async Task<ResultadoOperacion> EditarTelefonoAsync(
        DeQuienTelefono? deQuien, byte idCartera, long idCuenta, long idTelefono, string usuario,
        CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_EDITA_TELEFONO",
            [
                .. ParametrosCuenta(idCartera, idCuenta),
                new ParametroSp("IdTelefono", idTelefono, DbType.Int64),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
                .. ParametrosDeQuien(deQuien),
            ],
            MapearResultado,
            cancelacion);

        return Unico(filas, "El cambio del teléfono no devolvió resultado.");
    }

    private static ParametroSp[] ParametrosDeQuien(DeQuienTelefono? d) =>
    [
        new("Pertenece", d?.Pertenece, DbType.AnsiString, 10),
        new("NombreReferido", d?.Nombre, DbType.AnsiString, 100),
        new("Parentesco", d?.Parentesco, DbType.AnsiString, 40),
        new("Nota", d?.Nota, DbType.AnsiString, 200),
    ];

    public Task<IReadOnlyList<GestionResumen>> ConsultarGestionesAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_GESTIONES",
            ParametrosCuenta(idCartera, idCuenta),
            r => new GestionResumen(
                IdGestion: Convert.ToInt64(r["IdGestion"]),
                IdTipoGestion: Convert.ToInt32(r["IdTipoGestion"]),
                TipoGestion: Convert.ToString(r["TipoGestion"]) ?? string.Empty,
                Comentario: LeerTextoNulo(r, "Comentario"),
                TelefonoMarcado: LeerTextoNulo(r, "TelefonoMarcado"),
                Inbound: Convert.ToBoolean(r["Inbound"]),
                FechaInicio: Convert.ToDateTime(r["FechaInicio"]),
                FechaFin: LeerFechaNulo(r, "FechaFin"),
                TiempoLlamadaSegundos: LeerEnteroNulo(r, "TiempoLlamadaSegundos"),
                TiempoEscrituraSegundos: LeerEnteroNulo(r, "TiempoEscrituraSegundos"),
                Empleado: LeerTextoNulo(r, "Empleado"),
                Datos: LeerTextoNulo(r, "Datos"),
                FechaRegistro: LeerFechaNulo(r, "FechaRegistro"),
                FechaAnulacion: LeerFechaNulo(r, "FechaAnulacion"),
                UsuarioAnulacion: LeerTextoNulo(r, "UsuarioAnulacion"),
                AutorizoAnulacion: LeerTextoNulo(r, "AutorizoAnulacion"),
                MotivoAnulacion: LeerTextoNulo(r, "MotivoAnulacion")),
            cancelacion);

    public async Task<ResultadoOperacion> RegistrarGestionAsync(
        SolicitudGestion solicitud, IReadOnlyList<DatoGestion> datos, byte idCartera, int idEmpleado, string usuario,
        CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_REGISTRA_GESTION",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("IdCuenta", solicitud.IdCuenta, DbType.Int64),
                new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32),
                new ParametroSp("IdTipoGestion", solicitud.IdTipoGestion, DbType.Int32),
                new ParametroSp("Comentario", solicitud.Comentario, DbType.String, -1),
                new ParametroSp("IdTelefono", solicitud.IdTelefono, DbType.Int64),
                new ParametroSp("TelefonoMarcado", solicitud.TelefonoMarcado, DbType.AnsiString, 30),
                new ParametroSp("Inbound", solicitud.Inbound, DbType.Boolean),
                new ParametroSp("TiempoLlamadaSegundos", solicitud.TiempoLlamadaSegundos, DbType.Int32),
                new ParametroSp("TiempoEscrituraSegundos", solicitud.TiempoEscrituraSegundos, DbType.Int32),
                new ParametroSp("TiempoMuertoSegundos", solicitud.TiempoMuertoSegundos, DbType.Int32),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
                new ParametroSp("PagoMonto", solicitud.Pago?.Monto, DbType.Decimal),
                new ParametroSp("PagoFecha", solicitud.Pago?.Fecha.ToDateTime(TimeOnly.MinValue), DbType.Date),
                new ParametroSp("PagoMedio", solicitud.Pago?.MedioPago, DbType.AnsiString, 100),
                new ParametroSp("Datos", datos.Count == 0 ? null : JsonSerializer.Serialize(datos, JsonSerializerOptions.Web), DbType.String, -1),
            ],
            MapearResultado,
            cancelacion);

        return Unico(filas, "El registro de la gestión no devolvió resultado.");
    }

    public Task<IReadOnlyList<PromesaResumen>> ConsultarPromesasAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_PROMESAS",
            ParametrosCuenta(idCartera, idCuenta),
            r => new PromesaResumen(
                IdPromesa: Convert.ToInt64(r["IdPromesa"]),
                Monto: Convert.ToDecimal(r["Monto"]),
                FechaPromesa: DateOnly.FromDateTime(Convert.ToDateTime(r["FechaPromesa"])),
                LugarPago: LeerTextoNulo(r, "LugarPago"),
                FuenteIngreso: LeerTextoNulo(r, "FuenteIngreso"),
                RazonMora: LeerTextoNulo(r, "RazonMora"),
                Notas: LeerTextoNulo(r, "Notas"),
                Estatus: Convert.ToString(r["Estatus"]) ?? string.Empty,
                IdGestion: LeerLongNulo(r, "IdGestion"),
                FechaRegistro: Convert.ToDateTime(r["FechaRegistro"]),
                TipoPromesa: LeerTextoNulo(r, "TipoPromesa"),
                FechaCancelacion: LeerFechaNulo(r, "FechaCancelacion"),
                UsuarioCancelacion: LeerTextoNulo(r, "UsuarioCancelacion"),
                MotivoCancelacion: LeerTextoNulo(r, "MotivoCancelacion"),
                AutorizoCancelacion: LeerTextoNulo(r, "AutorizoCancelacion"),
                NumeroPagosNegociacion: r["NumeroPagosNegociacion"] is DBNull ? null : Convert.ToInt32(r["NumeroPagosNegociacion"])),
            cancelacion);

    public Task<IReadOnlyList<PagoReportadoResumen>> ConsultarPagosReportadosAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_PAGOS_REPORTADOS",
            ParametrosCuenta(idCartera, idCuenta),
            r => new PagoReportadoResumen(
                Convert.ToInt64(r["IdPagoReportado"]),
                Convert.ToDecimal(r["Monto"]),
                DateOnly.FromDateTime(Convert.ToDateTime(r["FechaPago"])),
                Convert.ToString(r["MedioPago"]) ?? string.Empty,
                Convert.ToDateTime(r["FechaRegistro"]),
                LeerTextoNulo(r, "Empleado"),
                Convert.ToBoolean(r["Anulado"])),
            cancelacion);

    public async Task<ResultadoOperacion> RegistrarPromesaAsync(
        SolicitudPromesa solicitud, string tipoPromesa, bool cuadraSaldo, byte idCartera, int idEmpleado, string usuario,
        CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_REGISTRA_PROMESA",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("IdCuenta", solicitud.IdCuenta, DbType.Int64),
                new ParametroSp("IdGestion", solicitud.IdGestion, DbType.Int64),
                new ParametroSp("Monto", solicitud.Monto, DbType.Decimal),
                new ParametroSp("FechaPromesa", solicitud.FechaPromesa.ToDateTime(TimeOnly.MinValue), DbType.Date),
                new ParametroSp("LugarPago", solicitud.LugarPago, DbType.AnsiString, 100),
                new ParametroSp("FuenteIngreso", solicitud.FuenteIngreso, DbType.AnsiString, 100),
                new ParametroSp("RazonMora", solicitud.RazonMora, DbType.AnsiString, 100),
                new ParametroSp("Notas", solicitud.Notas, DbType.String, -1),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
                new ParametroSp("TipoPromesa", tipoPromesa, DbType.AnsiString, 50),
                new ParametroSp("IdTipoGestion", solicitud.IdTipoGestion, DbType.Int32),
                new ParametroSp("CuadraSaldo", cuadraSaldo, DbType.Boolean),
                .. ParametrosNegociacion(solicitud.Negociacion, idEmpleado),
            ],
            MapearResultado,
            cancelacion);

        return Unico(filas, "El registro de la promesa no devolvió resultado.");
    }

    public Task<IReadOnlyList<DemograficoResumen>> ConsultarDemograficosAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_DEMOGRAFICOS",
            ParametrosCuenta(idCartera, idCuenta),
            r => new DemograficoResumen(
                IdDemografico: Convert.ToInt64(r["IdDemografico"]),
                Calle: LeerTextoNulo(r, "Calle"),
                Colonia: LeerTextoNulo(r, "Colonia"),
                CodigoPostal: LeerTextoNulo(r, "CodigoPostal"),
                Delegacion: LeerTextoNulo(r, "Delegacion"),
                Estado: LeerTextoNulo(r, "Estado"),
                Telefono: LeerTextoNulo(r, "Telefono"),
                Email: LeerTextoNulo(r, "Email"),
                FechaRegistro: Convert.ToDateTime(r["FechaRegistro"])),
            cancelacion);

    public Task<IReadOnlyList<OpcionGestion>> ConsultarOpcionesAsync(byte idCartera, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_CONSULTA_OPCIONES_GESTION",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte)],
            r => new OpcionGestion(Convert.ToString(r["Tipo"]) ?? string.Empty, Convert.ToString(r["Nombre"]) ?? string.Empty),
            cancelacion);

    public async Task<PresenciaCuenta> PresenciaAsync(
        byte idCartera, long idCuenta, int? idEmpleado, string usuario, DateTime? desde, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_PRESENCIA_CUENTA",
            [
                new ParametroSp("IdCartera", idCartera, DbType.Byte),
                new ParametroSp("IdCuenta", idCuenta, DbType.Int64),
                new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32),
                new ParametroSp("Usuario", usuario, DbType.AnsiString, 50),
                new ParametroSp("Desde", desde, DbType.DateTime2),
            ],
            r => (Tipo: Convert.ToString(r["Tipo"]) ?? string.Empty,
                  Usuario: r["Usuario"] is DBNull ? string.Empty : Convert.ToString(r["Usuario"]) ?? string.Empty,
                  Fecha: Convert.ToDateTime(r["Fecha"]),
                  Detalle: r["Detalle"] is DBNull ? string.Empty : Convert.ToString(r["Detalle"]) ?? string.Empty),
            cancelacion);
        return PresenciaCuenta.DeFilas(filas);
    }

    public Task LiberarAsync(long idCuenta, int idEmpleado, CancellationToken cancelacion = default) =>
        ejecutor.ConsultarAsync(
            Base + "USP_LIBERA_CUENTA",
            [new ParametroSp("IdCuenta", idCuenta, DbType.Int64), new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32)],
            r => Convert.ToInt64(r.GetValue(0)),
            cancelacion);

    public async Task<ProductividadDia> ConsultarProductividadAsync(byte idCartera, int idEmpleado, CancellationToken cancelacion = default)
    {
        var filas = await ejecutor.ConsultarAsync(
            Base + "USP_PRODUCTIVIDAD_DIA",
            [new ParametroSp("IdCartera", idCartera, DbType.Byte), new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32)],
            r => new ProductividadDia(
                Gestiones: Convert.ToInt32(r["Gestiones"]),
                Contactos: r["Contactos"] is DBNull ? 0 : Convert.ToInt32(r["Contactos"]),
                ContactosTitular: r["ContactosTitular"] is DBNull ? 0 : Convert.ToInt32(r["ContactosTitular"]),
                Promesas: Convert.ToInt32(r["Promesas"]),
                MontoPromesas: Convert.ToDecimal(r["MontoPromesas"]),
                SegundosLlamada: Convert.ToInt32(r["SegundosLlamada"])),
            cancelacion);
        return filas.Count > 0 ? filas[0] : new ProductividadDia(0, 0, 0, 0, 0, 0);
    }

    private static ParametroSp[] ParametrosNegociacion(SolicitudNegociacion? n, int idEmpleado) => n is null ? [] :
    [
        new ParametroSp("IdEmpleado", idEmpleado, DbType.Int32),
        new ParametroSp("SaldoNegociado", n.Saldo, DbType.Decimal),
        new ParametroSp("PorcentajeDescuento", n.PorcentajeDescuento, DbType.Decimal),
        new ParametroSp("Frecuencia", n.Frecuencia, DbType.AnsiString, 50),
        new ParametroSp("Pagos", JsonSerializer.Serialize(n.Pagos, JsonSerializerOptions.Web), DbType.String, -1),
    ];

    private static ParametroSp[] ParametrosCuenta(byte idCartera, long idCuenta) =>
    [
        new ParametroSp("IdCartera", idCartera, DbType.Byte),
        new ParametroSp("IdCuenta", idCuenta, DbType.Int64),
    ];

    /// <summary>
    /// Resultado de un alta: la PRIMERA columna es el id (los SP la llaman IdGestion, IdPromesa, IdTelefono, Id…)
    /// y "Mensaje" el texto. Antes se buscaba una columna "Id" fija y el guardado fallaba (IndexOutOfRange).
    /// </summary>
    private static ResultadoOperacion MapearResultado(IDataRecord r) => new(
        Convert.ToInt64(r.GetValue(0)),
        Convert.ToString(r["Mensaje"]) ?? string.Empty);

    private static ResultadoOperacion Unico(IReadOnlyList<ResultadoOperacion> filas, string mensajeError) =>
        filas.Count > 0 ? filas[0] : throw new InvalidOperationException(mensajeError);

    private static string? LeerTextoNulo(IDataRecord r, string columna)
    {
        var i = r.GetOrdinal(columna);
        return r.IsDBNull(i) ? null : Convert.ToString(r.GetValue(i));
    }

    private static byte? LeerByteNulo(IDataRecord r, string columna)
    {
        var i = r.GetOrdinal(columna);
        return r.IsDBNull(i) ? null : Convert.ToByte(r.GetValue(i));
    }

    private static int? LeerEnteroNulo(IDataRecord r, string columna)
    {
        var i = r.GetOrdinal(columna);
        return r.IsDBNull(i) ? null : Convert.ToInt32(r.GetValue(i));
    }

    private static long? LeerLongNulo(IDataRecord r, string columna)
    {
        var i = r.GetOrdinal(columna);
        return r.IsDBNull(i) ? null : Convert.ToInt64(r.GetValue(i));
    }

    private static decimal? LeerDecimalNulo(IDataRecord r, string columna)
    {
        var i = r.GetOrdinal(columna);
        return r.IsDBNull(i) ? null : Convert.ToDecimal(r.GetValue(i));
    }

    private static DateTime? LeerFechaNulo(IDataRecord r, string columna)
    {
        var i = r.GetOrdinal(columna);
        return r.IsDBNull(i) ? null : Convert.ToDateTime(r.GetValue(i));
    }
}
