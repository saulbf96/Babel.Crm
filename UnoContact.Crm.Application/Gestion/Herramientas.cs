using System.ComponentModel.DataAnnotations;

namespace UnoContact.Crm.Application.Gestion;

/// <summary>Nota de seguimiento de FRM_NOTAS (CONSULTA_CANT_NOTAS / INSERTA_CANT_NOTAS).</summary>
public sealed record NotaResumen(
    long IdNota,
    string TipoSeguimiento,
    DateTime FechaSeguimiento,
    string? Telefono,
    int? Pagos,
    decimal? Importe,
    string? Texto,
    DateTime FechaRegistro,
    string? Empleado);

/// <summary>Control de recesos/break del legacy (FRM_BLOQUEAR), no bloqueo de cuenta.</summary>
public sealed record RecesoResumen(
    long IdReceso, string? TipoReceso, DateTime Inicio, DateTime? Fin, int? Minutos, int? MinutosMaximo = null);

/// <summary>Tipo de receso con su tiempo máximo (BABEL avisa si se pasa).</summary>
public sealed record TipoRecesoDto(byte IdTipoReceso, string Nombre, int MinutosMaximo);

public sealed record RecesoActivo(long IdReceso, DateTime Inicio, string Mensaje);

/// <summary>Agenda de llamadas (FRM_AGENDAR, inactivo en el legacy; habilitado en el CRM).</summary>
public sealed record AgendaResumen(
    long IdAgenda,
    long IdCuenta,
    string NumeroCuenta,
    string? NombreCliente,
    DateTime FechaHora,
    string? Telefono,
    string? Asunto,
    string Estatus,
    string? Empleado);

public sealed record SolicitudAgenda(
    long IdCuenta,
    DateTime FechaHora,
    [StringLength(30)] string? Telefono,
    [StringLength(200)] string? Asunto);

/// <summary>Un pago del calendario de la negociación. Numero 0 = pago inicial.</summary>
public sealed record PagoNegociacion(int Numero, DateOnly Fecha, decimal Monto);

/// <summary>Negociación guardada de la cuenta. Las de BABEL no traen calendario de pagos.</summary>
public sealed record NegociacionResumen(
    long IdNegociacion,
    string? TipoNegociacion,
    string? TipoPago,
    decimal MontoOriginal,
    decimal PorcentajeDescuento,
    decimal MontoFinal,
    int NumeroPagos,
    DateOnly? FechaPrimerPago,
    string? Comentario,
    DateTime FechaRegistro,
    string? Empleado,
    IReadOnlyList<PagoNegociacion> Pagos);

/// <summary>
/// Negociación que acompaña a la promesa (la promesa ES el primer pago). El descuento lo pone el gestor, sin tope.
/// Saldo: manda el de la cuenta; este solo cuenta si la cuenta no trae saldo.
/// </summary>
public sealed record SolicitudNegociacion(
    decimal Saldo,
    decimal PorcentajeDescuento,
    [StringLength(50)] string? Frecuencia,
    IReadOnlyList<PagoNegociacion> Pagos);

public sealed record SolicitudActualizaDemografico(
    long IdCuenta,
    [StringLength(200)] string? Calle,
    [StringLength(150)] string? Colonia,
    [StringLength(10)] string? CodigoPostal,
    [StringLength(150)] string? Delegacion,
    [StringLength(100)] string? Estado,
    [StringLength(30)] string? Telefono,
    [StringLength(150)] string? Email);

public interface IRepositorioHerramientas
{
    Task<IReadOnlyList<NotaResumen>> ConsultarNotasAsync(byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<RecesoActivo> IniciarRecesoAsync(byte idCartera, int idEmpleado, string tipoReceso, CancellationToken cancelacion = default);
    Task<ResultadoOperacion> FinalizarRecesoAsync(long idReceso, byte idCartera, int idEmpleado, CancellationToken cancelacion = default);
    Task<IReadOnlyList<RecesoResumen>> ConsultarRecesosAsync(byte idCartera, int idEmpleado, CancellationToken cancelacion = default);
    Task<IReadOnlyList<TipoRecesoDto>> ConsultarTiposRecesoAsync(byte? idCartera, CancellationToken cancelacion = default);

    Task<IReadOnlyList<AgendaResumen>> ConsultarAgendaAsync(byte idCartera, long? idCuenta, CancellationToken cancelacion = default);
    Task<ResultadoOperacion> RegistrarAgendaAsync(SolicitudAgenda solicitud, byte idCartera, int idEmpleado, CancellationToken cancelacion = default);
    Task<ResultadoOperacion> CambiarEstatusAgendaAsync(long idAgenda, byte idCartera, string estatus, CancellationToken cancelacion = default);

    Task<IReadOnlyList<NegociacionResumen>> ConsultarNegociacionesAsync(byte idCartera, long idCuenta, CancellationToken cancelacion = default);

    Task<ResultadoOperacion> ActualizarDemograficoAsync(
        SolicitudActualizaDemografico solicitud, byte idCartera, string usuario, CancellationToken cancelacion = default);
}

public interface IServicioHerramientas
{
    Task<IReadOnlyList<NotaResumen>> ConsultarNotasAsync(long idCuenta, CancellationToken cancelacion = default);

    Task<RecesoActivo> IniciarRecesoAsync(string tipoReceso, CancellationToken cancelacion = default);
    Task<ResultadoOperacion> FinalizarRecesoAsync(long idReceso, CancellationToken cancelacion = default);
    Task<IReadOnlyList<RecesoResumen>> ConsultarRecesosAsync(CancellationToken cancelacion = default);
    Task<IReadOnlyList<TipoRecesoDto>> ConsultarTiposRecesoAsync(CancellationToken cancelacion = default);

    Task<IReadOnlyList<AgendaResumen>> ConsultarAgendaAsync(long? idCuenta, CancellationToken cancelacion = default);
    Task<ResultadoOperacion> RegistrarAgendaAsync(SolicitudAgenda solicitud, CancellationToken cancelacion = default);
    Task<ResultadoOperacion> CambiarEstatusAgendaAsync(long idAgenda, string estatus, CancellationToken cancelacion = default);

    Task<IReadOnlyList<NegociacionResumen>> ConsultarNegociacionesAsync(long idCuenta, CancellationToken cancelacion = default);

    Task<ResultadoOperacion> ActualizarDemograficoAsync(
        SolicitudActualizaDemografico solicitud, CancellationToken cancelacion = default);
}
