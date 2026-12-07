using System.ComponentModel.DataAnnotations;

namespace UnoContact.Crm.Application.Gestion;

/// <summary>Cuenta de la cartera activa (equivalente al ID CONTROL del escritorio).</summary>
public sealed record CuentaResumen(
    long IdCuenta,
    byte IdCartera,
    string Cartera,
    // Número de control de BABEL: null en cuentas cargadas en UNO Contact (Carga de asignaciones).
    int? IdControlLegacy,
    string NumeroCuenta,
    string? NombreCliente,
    string? SituacionCuenta,
    string? RazonMora,
    decimal? Saldo,
    string? Empleado,
    bool Activo,
    DateTime FechaRegistro);

public sealed record CuentaDetalle(
    long IdCuenta,
    byte IdCartera,
    string Cartera,
    // Número de control de BABEL: null en cuentas cargadas en UNO Contact (Carga de asignaciones).
    int? IdControlLegacy,
    string NumeroCuenta,
    string? NombreCliente,
    string? SituacionCuenta,
    string? RazonMora,
    decimal? Saldo,
    byte IdSegmento,
    byte IdProducto,
    byte IdCampana,
    bool Activo,
    DateTime FechaRegistro);

public sealed record TelefonoResumen(
    long IdTelefono,
    string Numero,
    string? Tipo,
    byte? Calificacion,
    string? Origen,
    bool Activo,
    DateTime FechaRegistro,
    // Contados de las gestiones (como en BABEL): veces que se marcó y cuántas sin contacto.
    int Intentos = 0,
    int Fallidos = 0,
    DateTime? UltimaGestion = null,
    // Calificación: nombre y tipo (POSITIVA verde, NEUTRA amarillo, NEGATIVA gris).
    string? CalificacionNombre = null,
    string? CalificacionTipo = null,
    // null = no se sabe de quién es.
    DeQuienTelefono? DeQuien = null);

/// <summary>
/// Dato de la campaña para la carátula del gestor: columna del layout vigente marcada "Gestor",
/// con su etiqueta y el valor de la última carga (null = vino vacío).
/// </summary>
public sealed record DatoCampana(int Orden, string Etiqueta, string TipoDato, string? Valor);

/// <summary>
/// Resultado de una gestión. <paramref name="Contacto"/>: TITULAR, TERCERO o NO (paso "¿Tuviste contacto?");
/// <paramref name="Calificacion"/>: cómo queda el teléfono al guardar (como BABEL).
/// </summary>
public sealed record TipoGestionDto(
    int IdTipoGestion,
    // Dentro de qué opción está; null = primer nivel. Los que tienen otras adentro solo abren el siguiente nivel.
    int? IdPadre,
    string Nombre,
    string? Contacto = null,
    byte? IdCalificacion = null,
    string? Calificacion = null,
    string Accion = "COMENTARIO",
    // Solo con acción PROMESA.
    ReglaPromesa? Regla = null,
    IReadOnlyList<CampoGestion>? Campos = null);

/// <summary>Otro gestor con la cuenta abierta ahora mismo.</summary>
public sealed record UsoCuenta(string Usuario, DateTime Desde);

/// <summary>Gestión que guardó OTRO gestor mientras yo tenía la cuenta abierta.</summary>
public sealed record GestionAjena(string Usuario, DateTime Fecha, string Resultado);

/// <summary>
/// Presencia en una cuenta (01/12/2026): hora del servidor, quién más la tiene abierta y qué gestionaron otros
/// desde que la abrí. Evita que dos gestores trabajen la misma cuenta "a ciegas".
/// </summary>
public sealed record PresenciaCuenta(DateTime Ahora, IReadOnlyList<UsoCuenta> Abierta, IReadOnlyList<GestionAjena> GestionesDesde)
{
    /// <summary>Arma la presencia del resultado único de la base (Tipo AHORA / ABIERTA / GESTION).</summary>
    public static PresenciaCuenta DeFilas(IReadOnlyList<(string Tipo, string Usuario, DateTime Fecha, string Detalle)> filas)
    {
        var ahora = filas.FirstOrDefault(f => f.Tipo == "AHORA").Fecha;
        return new(
            ahora == default ? DateTime.Now : ahora,
            filas.Where(f => f.Tipo == "ABIERTA").Select(f => new UsoCuenta(f.Usuario, f.Fecha)).ToList(),
            filas.Where(f => f.Tipo == "GESTION").OrderBy(f => f.Fecha).Select(f => new GestionAjena(f.Usuario, f.Fecha, f.Detalle)).ToList());
    }
}

public sealed record SolicitudPresencia(DateTime? Desde);

/// <summary>Reglas de la promesa de la campaña (#7). DiasMaximo 30 si no se configuró.</summary>
public sealed record ReglasCampana(int PromesaDiasMaximo, bool PromesaTopeSaldo, decimal MontoMinimo, int PromesasActivasMaximo = 1);

public sealed record GestionResumen(
    long IdGestion,
    int IdTipoGestion,
    string TipoGestion,
    string? Comentario,
    string? TelefonoMarcado,
    bool Inbound,
    DateTime FechaInicio,
    DateTime? FechaFin,
    int? TiempoLlamadaSegundos,
    int? TiempoEscrituraSegundos,
    string? Empleado,
    // Lo contestado en las preguntas propias de la opción: "Folio: A1 · Parentesco: Mamá".
    string? Datos = null,
    // (67) Cuándo se guardó (solo las de hoy se pueden anular) y, si se anuló, cuándo, quién, quién autorizó y por qué.
    DateTime? FechaRegistro = null,
    DateTime? FechaAnulacion = null,
    string? UsuarioAnulacion = null,
    string? AutorizoAnulacion = null,
    string? MotivoAnulacion = null);

public sealed record PromesaResumen(
    long IdPromesa,
    decimal Monto,
    DateOnly FechaPromesa,
    string? LugarPago,
    string? FuenteIngreso,
    string? RazonMora,
    string? Notas,
    string Estatus,
    long? IdGestion,
    DateTime FechaRegistro,
    string? TipoPromesa = null,
    // (65) Si se canceló: cuándo, quién y por qué.
    DateTime? FechaCancelacion = null,
    string? UsuarioCancelacion = null,
    string? MotivoCancelacion = null,
    string? AutorizoCancelacion = null,
    // Si la promesa es el primer pago de una negociación: cuántos pagos tiene (cancelarla cancela todo).
    int? NumeroPagosNegociacion = null);

/// <summary>Pago que el cliente dice que ya hizo (no está confirmado por el banco).</summary>
public sealed record PagoReportadoResumen(
    long IdPagoReportado,
    decimal Monto,
    DateOnly FechaPago,
    string MedioPago,
    DateTime FechaRegistro,
    string? Empleado,
    // (67) Su gestión se anuló por error de captura.
    bool Anulado = false);

public sealed record DemograficoResumen(
    long IdDemografico,
    string? Calle,
    string? Colonia,
    string? CodigoPostal,
    string? Delegacion,
    string? Estado,
    string? Telefono,
    string? Email,
    DateTime FechaRegistro);

public sealed record SolicitudCuenta(
    [Range(1, int.MaxValue)] int IdControlLegacy,
    [Required][StringLength(50)] string NumeroCuenta,
    [StringLength(200)] string? NombreCliente,
    [StringLength(50)] string? SituacionCuenta,
    [StringLength(100)] string? RazonMora,
    [Range(0, double.MaxValue)] decimal? Saldo);

public sealed record ResultadoCuenta(long IdCuenta, string Mensaje);

public sealed record SolicitudTelefono(
    [Required][StringLength(30)] string Numero,
    [StringLength(20)] string? Tipo,
    [Range(0, 255)] byte? Calificacion,
    [StringLength(50)] string? Origen,
    DeQuienTelefono? DeQuien = null);

public sealed record SolicitudGestion(
    [Range(1, long.MaxValue)] long IdCuenta,
    [Range(1, int.MaxValue)] int IdTipoGestion,
    [StringLength(4000)] string? Comentario,
    long? IdTelefono,
    [StringLength(30)] string? TelefonoMarcado,
    bool Inbound,
    int? TiempoLlamadaSegundos,
    int? TiempoEscrituraSegundos,
    // Tiempo sin gestionar antes de esta gestión (BABEL: NEGE_TIEMPO_MUERTO).
    int? TiempoMuertoSegundos = null,
    // Solo con resultados de acción PAGO; se guarda junto con la gestión.
    SolicitudPagoReportado? Pago = null,
    // Preguntas propias de la opción.
    IReadOnlyList<RespuestaCampo>? Respuestas = null);

public sealed record SolicitudPagoReportado(decimal Monto, DateOnly Fecha, [StringLength(100)] string? MedioPago);

/// <summary>Opción de catálogo de la captura: LUGAR_PAGO, RAZON_MORA o FUENTE_INGRESO.</summary>
public sealed record OpcionGestion(string Tipo, string Nombre);

/// <summary>Productividad del gestor HOY en la campaña de la sesión.</summary>
public sealed record ProductividadDia(int Gestiones, int Contactos, int ContactosTitular, int Promesas, decimal MontoPromesas, int SegundosLlamada);

public sealed record SolicitudPromesa(
    [Range(1, long.MaxValue)] long IdCuenta,
    long? IdGestion,
    [Range(0.01, double.MaxValue)] decimal Monto,
    DateOnly FechaPromesa,
    [StringLength(100)] string? LugarPago,
    [StringLength(100)] string? FuenteIngreso,
    [StringLength(100)] string? RazonMora,
    [StringLength(4000)] string? Notas,
    SolicitudNegociacion? Negociacion = null,
    // Opción del árbol con la que se guardó la gestión: de ella salen el tipo y las reglas.
    int IdTipoGestion = 0);

public sealed record ResultadoOperacion(long Id, string Mensaje);

public interface IRepositorioGestion
{
    /// <summary>Resultados que ve la campaña (su lista propia o la general).</summary>
    Task<IReadOnlyList<TipoGestionDto>> ConsultarTiposAsync(byte idCartera, CancellationToken cancelacion = default);

    Task<ReglasCampana?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default);

    Task<IReadOnlyList<CuentaResumen>> ConsultarCuentasAsync(
        byte idCartera, string? texto, CancellationToken cancelacion = default);

    Task<ResultadoCuenta> CrearCuentaAsync(
        SolicitudCuenta solicitud, byte idCartera, int? idEmpleado, string usuario,
        CancellationToken cancelacion = default);

    Task<CuentaDetalle?> ConsultarCuentaAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<IReadOnlyList<TelefonoResumen>> ConsultarTelefonosAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<IReadOnlyList<DatoCampana>> ConsultarDatosCampanaAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<ResultadoOperacion> RegistrarTelefonoAsync(
        SolicitudTelefono solicitud, byte idCartera, long idCuenta, string usuario,
        CancellationToken cancelacion = default);

    Task<ResultadoOperacion> EditarTelefonoAsync(
        DeQuienTelefono? deQuien, byte idCartera, long idCuenta, long idTelefono, string usuario,
        CancellationToken cancelacion = default);

    Task<IReadOnlyList<GestionResumen>> ConsultarGestionesAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<ResultadoOperacion> RegistrarGestionAsync(
        SolicitudGestion solicitud, IReadOnlyList<DatoGestion> datos, byte idCartera, int idEmpleado, string usuario,
        CancellationToken cancelacion = default);

    Task<IReadOnlyList<PromesaResumen>> ConsultarPromesasAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    /// <param name="cuadraSaldo">Los pagos salen de lo que debe el cliente: la base revisa que el saldo no haya cambiado.</param>
    Task<ResultadoOperacion> RegistrarPromesaAsync(
        SolicitudPromesa solicitud, string tipoPromesa, bool cuadraSaldo, byte idCartera, int idEmpleado, string usuario,
        CancellationToken cancelacion = default);

    Task<IReadOnlyList<PagoReportadoResumen>> ConsultarPagosReportadosAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<IReadOnlyList<DemograficoResumen>> ConsultarDemograficosAsync(
        byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<IReadOnlyList<OpcionGestion>> ConsultarOpcionesAsync(byte idCartera, CancellationToken cancelacion = default);

    Task<ProductividadDia> ConsultarProductividadAsync(byte idCartera, int idEmpleado, CancellationToken cancelacion = default);

    Task<PresenciaCuenta> PresenciaAsync(byte idCartera, long idCuenta, int? idEmpleado, string usuario, DateTime? desde, CancellationToken cancelacion = default);

    Task LiberarAsync(long idCuenta, int idEmpleado, CancellationToken cancelacion = default);
}

public interface IServicioGestion
{
    Task<IReadOnlyList<TipoGestionDto>> ConsultarTiposAsync(CancellationToken cancelacion = default);

    Task<ReglasCampana> ConsultarReglasAsync(CancellationToken cancelacion = default);

    Task<IReadOnlyList<CuentaResumen>> ConsultarCuentasAsync(
        string? texto, CancellationToken cancelacion = default);

    Task<ResultadoCuenta> CrearCuentaAsync(
        SolicitudCuenta solicitud, CancellationToken cancelacion = default);

    Task<CuentaDetalle?> ConsultarCuentaAsync(
        long idCuenta, CancellationToken cancelacion = default);

    Task<IReadOnlyList<TelefonoResumen>> ConsultarTelefonosAsync(
        long idCuenta, CancellationToken cancelacion = default);

    /// <summary>Carátula: datos de la campaña que el layout marca para el gestor.</summary>
    Task<IReadOnlyList<DatoCampana>> ConsultarDatosCampanaAsync(
        long idCuenta, CancellationToken cancelacion = default);

    Task<ResultadoOperacion> RegistrarTelefonoAsync(
        long idCuenta, SolicitudTelefono solicitud, CancellationToken cancelacion = default);

    /// <summary>Cambia de quién es el teléfono (el número no se cambia).</summary>
    Task<ResultadoOperacion> EditarTelefonoAsync(
        long idCuenta, long idTelefono, DeQuienTelefono deQuien, CancellationToken cancelacion = default);

    Task<IReadOnlyList<GestionResumen>> ConsultarGestionesAsync(
        long idCuenta, CancellationToken cancelacion = default);

    Task<ResultadoOperacion> RegistrarGestionAsync(
        SolicitudGestion solicitud, CancellationToken cancelacion = default);

    Task<IReadOnlyList<PromesaResumen>> ConsultarPromesasAsync(
        long idCuenta, CancellationToken cancelacion = default);

    Task<ResultadoOperacion> RegistrarPromesaAsync(
        SolicitudPromesa solicitud, CancellationToken cancelacion = default);

    Task<IReadOnlyList<PagoReportadoResumen>> ConsultarPagosReportadosAsync(
        long idCuenta, CancellationToken cancelacion = default);

    Task<IReadOnlyList<DemograficoResumen>> ConsultarDemograficosAsync(
        long idCuenta, CancellationToken cancelacion = default);

    /// <summary>Catálogos de la captura (lugar de pago, razón de mora, fuente de ingreso) de la campaña.</summary>
    Task<IReadOnlyList<OpcionGestion>> ConsultarOpcionesAsync(CancellationToken cancelacion = default);

    /// <summary>Productividad del día del gestor de la sesión (ceros si la sesión no tiene empleado, p. ej. ROOT).</summary>
    Task<ProductividadDia> ConsultarProductividadAsync(CancellationToken cancelacion = default);

    /// <summary>Marca "la tengo abierta" y regresa quién más la tiene y qué gestionaron otros desde <paramref name="desde"/>.</summary>
    Task<PresenciaCuenta> PresenciaAsync(long idCuenta, DateTime? desde, CancellationToken cancelacion = default);

    Task LiberarAsync(long idCuenta, CancellationToken cancelacion = default);
}
