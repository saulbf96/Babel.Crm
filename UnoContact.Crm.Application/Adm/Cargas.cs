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

    /// <summary>Qué está haciendo el servidor con ella en este momento (<see cref="PasosCarga"/>); null = nada.</summary>
    public string? EnProceso { get; init; }
}

public static class PasosCarga
{
    public const string Leyendo = "LEYENDO";
    public const string Aplicando = "APLICANDO";
}

/// <summary>
/// Corre el trabajo pesado de una carga en el servidor, sin depender de la petición ni de la pantalla (02/12/2026):
/// el usuario puede cambiar de pantalla, recargar o cerrar el navegador.
/// </summary>
public interface IEjecutorCargas
{
    /// <summary>Arranca el trabajo y regresa de inmediato. false = esa carga ya tiene un trabajo corriendo.</summary>
    bool Iniciar(int idCarga, string paso, Func<IRepositorioCargas, CancellationToken, Task> trabajo);

    /// <summary>Paso que está corriendo, o null si ninguno.</summary>
    string? Paso(int idCarga);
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

    /// <summary>Guarda por qué no terminó: al leer queda en ERROR; al aplicar sigue PREPARADA.</summary>
    Task RegistrarFallaAsync(int idCarga, string mensaje, CancellationToken cancelacion = default);

    /// <summary>Cierra las cargas abandonadas: sin confirmar en 24 h o leyendo por más de 30 min.</summary>
    Task LimpiarAbandonadasAsync(CancellationToken cancelacion = default);

    Task<IReadOnlyList<AvisoCarga>> ConsultarAvisosAsync(int idCarga, CancellationToken cancelacion = default);
}

public interface IServicioCargas
{
    Task<IReadOnlyList<ProcesoAsignacionDto>> ConsultarProcesosAsync(CancellationToken cancelacion = default);

    Task<IReadOnlyList<CargaAsignacionResumen>> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default);

    /// <summary>
    /// Valida los encabezados contra el layout y deja al servidor leyendo el archivo; regresa de inmediato.
    /// El avance se sigue con <see cref="ConsultarCargaAsync"/>. El servicio se queda con el archivo y lo cierra.
    /// </summary>
    Task<ResumenCarga> PrepararAsync(byte idCartera, Stream archivo, string nombreArchivo, CancellationToken cancelacion = default);

    /// <summary>Cómo va una carga (EnProceso = null: ya terminó el paso).</summary>
    Task<ResumenCarga> ConsultarCargaAsync(int idCarga, CancellationToken cancelacion = default);

    /// <summary>Deja al servidor aplicando la carga; regresa de inmediato.</summary>
    Task<ResumenCarga> AplicarAsync(int idCarga, bool confirmaSalidaMasiva, CancellationToken cancelacion = default);

    Task CancelarAsync(int idCarga, CancellationToken cancelacion = default);

    Task<IReadOnlyList<AvisoCarga>> ConsultarAvisosAsync(int idCarga, CancellationToken cancelacion = default);
}
