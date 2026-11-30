namespace UnoContact.Crm.Application.Adm;

public sealed record ProcesoAsignacionDto(byte IdProceso, string Nombre, string? Descripcion);

/// <summary>Renglón del historial de cargas.</summary>
public sealed record CargaAsignacionResumen(
    int IdCarga,
    byte IdCartera,
    string Cartera,
    byte Proceso,
    string ProcesoNombre,
    string NombreArchivo,
    string Estatus,
    int TotalRegistros,
    int Procesados,
    int Errores,
    string? Mensaje,
    string? Usuario,
    DateTime FechaInicio,
    DateTime? FechaFin,
    int? VersionLayout = null,
    int Nuevas = 0,
    int Actualizadas = 0,
    int Reactivadas = 0,
    int Salen = 0,
    string? UsuarioAplica = null,
    DateTime? FechaAplicacion = null);

/// <summary>Vista previa (estatus PREPARADA) o resultado (APLICADA) de una carga Cuadre.</summary>
public sealed record ResumenCarga(
    int IdCarga,
    byte IdCartera,
    string Cartera,
    string NombreArchivo,
    string Estatus,
    int? VersionLayout,
    int TotalRegistros,
    int ActivasAntes,
    int Nuevas,
    int Actualizadas,
    int Reactivadas,
    int Salen,
    int Repetidas,
    int SinCuenta,
    int Rechazadas,
    int ConAvisos,
    string? Mensaje,
    string? Usuario,
    DateTime FechaInicio,
    string? UsuarioAplica,
    DateTime? FechaAplicacion)
{
    /// <summary>Porcentaje máximo de cuentas activas que pueden salir sin confirmación extra.</summary>
    public const int PorcentajeSalidaMasiva = 30;

    /// <summary>Saldrían más del 30 % de las activas: hay que confirmar dos veces (posible archivo equivocado).</summary>
    public bool SalidaMasiva => ActivasAntes > 0 && Salen * 100 > ActivasAntes * PorcentajeSalidaMasiva;
}

/// <summary>Fila con aviso (para el Excel de revisión).</summary>
public sealed record AvisoCarga(int Fila, string? NumeroCuenta, string Estado, string? Avisos);

public sealed record SolicitudAplicarCarga(bool ConfirmaSalidaMasiva);

public interface IRepositorioCargas
{
    Task<IReadOnlyList<ProcesoAsignacionDto>> ConsultarProcesosAsync(CancellationToken cancelacion = default);

    Task<IReadOnlyList<CargaAsignacionResumen>> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default);

    /// <summary>Crea el encabezado (estatus LEYENDO).</summary>
    Task<int> IniciarAsync(byte idCartera, int versionLayout, string nombreArchivo, int idUsuario, string usuario, CancellationToken cancelacion = default);

    /// <summary>Pasa las filas a la temporal (carga masiva).</summary>
    Task GuardarFilasAsync(int idCarga, IReadOnlyList<FilaCarga> filas, CancellationToken cancelacion = default);

    /// <summary>Marca repetidas y calcula la vista previa (estatus PREPARADA).</summary>
    Task<ResumenCarga> PrepararAsync(int idCarga, CancellationToken cancelacion = default);

    Task<ResumenCarga?> ConsultarCargaAsync(int idCarga, CancellationToken cancelacion = default);

    Task<ResumenCarga> AplicarAsync(int idCarga, bool confirmaSalidaMasiva, int idUsuario, string usuario, CancellationToken cancelacion = default);

    Task CancelarAsync(int idCarga, string usuario, CancellationToken cancelacion = default);

    Task<IReadOnlyList<AvisoCarga>> ConsultarAvisosAsync(int idCarga, CancellationToken cancelacion = default);
}

public interface IServicioCargas
{
    Task<IReadOnlyList<ProcesoAsignacionDto>> ConsultarProcesosAsync(CancellationToken cancelacion = default);

    Task<IReadOnlyList<CargaAsignacionResumen>> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default);

    /// <summary>Lee el archivo, lo valida contra el layout, lo pasa a la temporal y regresa la vista previa.</summary>
    Task<ResumenCarga> PrepararAsync(byte idCartera, Stream archivo, string nombreArchivo, CancellationToken cancelacion = default);

    Task<ResumenCarga> AplicarAsync(int idCarga, bool confirmaSalidaMasiva, CancellationToken cancelacion = default);

    Task CancelarAsync(int idCarga, CancellationToken cancelacion = default);

    Task<IReadOnlyList<AvisoCarga>> ConsultarAvisosAsync(int idCarga, CancellationToken cancelacion = default);
}
