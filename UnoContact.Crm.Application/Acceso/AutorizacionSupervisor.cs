using UnoContact.Crm.Application.Carteras;

namespace UnoContact.Crm.Application.Acceso;

/// <summary>
/// Autorización "con la clave del supervisor" (07/12/2026): alguien con un permiso escribe SU usuario y contraseña
/// en la pantalla de otro para aprobar una acción (ej. cancelar una promesa desde Gestión).
/// Mismas reglas que el login (ServicioAcceso): los intentos fallidos SÍ cuentan para el bloqueo de 3,
/// bloqueado o inactivo no autoriza. NO abre sesión ni guarda la contraseña.
/// Quien autoriza debe tener el permiso pedido y ser de la campaña (principal o adicional), salvo ROOT o
/// quien tiene "Cambia cartera" (puede trabajar en cualquier campaña).
/// </summary>
public interface IServicioAutorizacion
{
    /// <returns>Usuario de quien autorizó (en mayúsculas).</returns>
    /// <exception cref="ArgumentException">No autorizado, con el motivo para mostrar.</exception>
    Task<string> AutorizarAsync(string? usuario, string? contrasena, string permiso, byte idCartera, string ip, CancellationToken cancelacion = default);
}

public sealed class ServicioAutorizacion(
    IRepositorioUsuarios repositorio,
    IControlIntentos intentos,
    IRepositorioPerfiles perfiles,
    IRepositorioCarteras carteras) : IServicioAutorizacion
{
    public const string Equipo = "CRM-WEB-AUTORIZA";
    public const string MensajeSinPermiso = "Ese usuario no puede autorizar esta acción.";

    public async Task<string> AutorizarAsync(
        string? usuario, string? contrasena, string permiso, byte idCartera, string ip, CancellationToken cancelacion = default)
    {
        var u = usuario?.Trim().ToUpperInvariant() ?? string.Empty;
        var c = contrasena?.Trim() ?? string.Empty;
        if (u.Length == 0 || c.Length == 0)
            throw new ArgumentException("Escribe el usuario y la contraseña de quien autoriza.");

        if (await repositorio.EstaBloqueadoAsync(u, cancelacion))
        {
            intentos.Reiniciar(u);
            throw new ArgumentException("El usuario que autoriza está bloqueado.");
        }

        var encontrado = await repositorio.ValidarAsync(u, c, cancelacion);
        if (encontrado is null)
        {
            var fallos = intentos.RegistrarFallo(u);
            if (fallos >= ServicioAcceso.IntentosPermitidos)
            {
                intentos.Reiniciar(u);
                if (await repositorio.BloquearAsync(u, ip, Equipo, (byte)fallos, cancelacion))
                    throw new ArgumentException("El usuario que autoriza se bloqueó por intentos fallidos. Repórtalo a tu administrador.");
            }
            throw new ArgumentException(ServicioAcceso.MensajeInvalido);
        }

        intentos.Reiniciar(u);
        if (encontrado.Bloqueado)
            throw new ArgumentException("El usuario que autoriza está bloqueado.");
        if (!encontrado.Activo)
            throw new ArgumentException("El usuario que autoriza no está activo.");

        var delPerfil = await perfiles.DeUsuarioAsync(encontrado.IdUsuario, cancelacion);
        var permisos = ReglasPermisos.Efectivos(delPerfil.Permisos, encontrado.EsRoot);
        if (!permisos.Contains(permiso))
            throw new ArgumentException(MensajeSinPermiso);

        var cualquierCampana = encontrado.EsRoot || permisos.Contains(ServicioCarteras.PermisoCambiaCartera);
        if (!cualquierCampana && await carteras.ValidarAsync(encontrado.IdUsuario, idCartera, cancelacion) is null)
            throw new ArgumentException("Ese usuario no es de esta campaña.");

        return encontrado.Usuario.Trim().ToUpperInvariant();
    }
}
