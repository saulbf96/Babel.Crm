namespace UnoContact.Crm.Application.Acceso;

/// <summary>
/// Una sola sesión por usuario (10/12/2026). Cada entrada genera un sello nuevo que va en la cookie; si el mismo
/// usuario entra en otra computadora, el sello cambia y la sesión anterior deja de servir ("Tu sesión expiró").
/// Desactivar, bloquear a mano, restablecer contraseña, dar de baja o cambiar el perfil también borran el sello.
/// </summary>
public interface IRepositorioSesiones
{
    /// <summary>Sello nuevo para esta entrada (reemplaza el de cualquier otra computadora).</summary>
    Task<Guid> IniciarAsync(int idUsuario, CancellationToken cancelacion = default);

    /// <summary>¿El sello sigue siendo el vigente y el usuario sigue activo?</summary>
    Task<bool> EsVigenteAsync(int idUsuario, Guid sello, CancellationToken cancelacion = default);

    /// <summary>"Salir": borra el sello solo si es el de esta sesión.</summary>
    Task CerrarAsync(int idUsuario, Guid sello, CancellationToken cancelacion = default);
}
