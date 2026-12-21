namespace UnoContact.Crm.Application.Acceso;

/// <summary>
/// Una sola sesión por usuario (10/12/2026). Cada entrada genera un sello nuevo que va en la cookie; si el mismo
/// usuario entra en otra computadora, el sello cambia y la sesión anterior deja de servir ("Tu sesión expiró").
/// Desactivar, bloquear a mano, restablecer contraseña, dar de baja o cambiar el perfil también borran el sello.
/// </summary>
public interface IRepositorioSesiones
{
    /// <summary>Sello nuevo para esta entrada (reemplaza el de cualquier otra computadora).</summary>
    Task<Guid> IniciarAsync(int idUsuario, string? ip, string? equipo, CancellationToken cancelacion = default);

    /// <summary>¿El sello sigue siendo el vigente y el usuario sigue activo?</summary>
    Task<bool> EsVigenteAsync(int idUsuario, Guid sello, CancellationToken cancelacion = default);

    /// <summary>"Salir": borra el sello solo si es el de esta sesión.</summary>
    Task CerrarAsync(int idUsuario, Guid sello, string motivo = MotivosCierre.Salio, string? detalle = null,
        CancellationToken cancelacion = default);

    /// <summary>Su horario (para avisar y cerrar al terminar) y la hora del servidor.</summary>
    Task<HorarioSesion> ConsultarHorarioAsync(int idUsuario, CancellationToken cancelacion = default);

    /// <summary>Evento de sesión/seguridad (intento fallido, sin permiso, sello viejo, límite de intentos…). Nunca contraseñas.</summary>
    Task RegistrarEventoAsync(string usuario, string evento, string? detalle, string? ip, string? equipo,
        CancellationToken cancelacion = default);
}

/// <summary>Horario de la sesión: si aplica, entrada/salida "HH:mm" y la hora del servidor.</summary>
public sealed record HorarioSesion(bool Aplica, string? Entrada, string? Salida, DateTime Ahora);

/// <summary>Por qué terminó una sesión (auditoria.Sesion.Evento).</summary>
public static class MotivosCierre
{
    public const string Salio = "SALIO";
    public const string ExpiroInactividad = "EXPIRO_INACTIVIDAD";
    public const string SinPermisoUrl = "SIN_PERMISO_URL";
    public const string FinHorario = "FIN_HORARIO";
    public static readonly IReadOnlySet<string> Validos = new HashSet<string> { Salio, ExpiroInactividad, SinPermisoUrl, FinHorario };
}
