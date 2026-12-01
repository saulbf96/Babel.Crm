
namespace UnoContact.Crm.Application.Acceso;

public sealed record SolicitudAcceso(string Usuario, string Contrasena, string Ip, string Equipo);

public sealed record ResultadoAcceso(
    bool Exitoso,
    string? Mensaje,
    UsuarioCrm? Usuario = null,
    // Nombre del perfil de acceso (de la base); vacío = sin perfil.
    IReadOnlyCollection<string>? Perfiles = null,
    MotivoCambioContrasena MotivoCambio = MotivoCambioContrasena.Ninguno,
    // Opciones de menú que puede usar (ReglasPermisos). Van en la cookie.
    IReadOnlyCollection<string>? Permisos = null,
    // true = el usuario está bloqueado: la pantalla deshabilita contraseña y botón.
    bool UsuarioBloqueado = false)
{
    public bool DebeCambiarContrasena => MotivoCambio != MotivoCambioContrasena.Ninguno;

    public static ResultadoAcceso Rechazado(string mensaje) => new(false, mensaje);

    public static ResultadoAcceso Bloqueado(string mensaje) => new(false, mensaje, UsuarioBloqueado: true);
}

public interface IServicioAcceso
{
    Task<ResultadoAcceso> IniciarSesionAsync(SolicitudAcceso solicitud, CancellationToken cancelacion = default);
}

/// <summary>
/// Inicio de sesión con usuario y contraseña de BABEL. Replica las reglas de FRM_ACCESO
/// (bloqueo al tercer intento fallido, usuario bloqueado, cambio de contraseña pendiente)
/// sin el acceso "fuera de línea" ni el registro de contraseñas en la bitácora.
/// </summary>
public sealed class ServicioAcceso(
    IRepositorioUsuarios repositorio,
    IControlIntentos intentos,
    IRepositorioPerfiles perfilesUsuario,
    TimeProvider reloj) : IServicioAcceso
{
    public const int IntentosPermitidos = 3;

    // Mensaje único para no revelar si el usuario existe.
    public const string MensajeInvalido = "Usuario y/o contraseña incorrectos.";

    public const string MensajeSeBloqueo = "El usuario se bloqueó por intentos fallidos. Repórtalo a tu administrador.";
    public const string MensajeBloqueado = "El usuario se encuentra bloqueado. Repórtalo a tu administrador.";

    public async Task<ResultadoAcceso> IniciarSesionAsync(SolicitudAcceso solicitud, CancellationToken cancelacion = default)
    {
        // BABEL convierte el usuario a mayúsculas mientras se escribe y hace Trim a ambos campos.
        var usuario = solicitud.Usuario?.Trim().ToUpperInvariant() ?? string.Empty;
        var contrasena = solicitud.Contrasena?.Trim() ?? string.Empty;
        if (usuario.Length == 0 || contrasena.Length == 0)
        {
            return ResultadoAcceso.Rechazado("Escribe tu usuario y contraseña.");
        }

        // Bloqueado: se avisa siempre, con o sin la contraseña correcta, y ya no cuenta intentos
        // (antes, con contraseña equivocada decía "incorrectos" y lo volvía a bloquear).
        if (await repositorio.EstaBloqueadoAsync(usuario, cancelacion))
        {
            intentos.Reiniciar(usuario);
            return ResultadoAcceso.Bloqueado(MensajeBloqueado);
        }

        var encontrado = await repositorio.ValidarAsync(usuario, contrasena, cancelacion);
        if (encontrado is null)
        {
            var fallos = intentos.RegistrarFallo(usuario);
            if (fallos >= IntentosPermitidos)
            {
                await repositorio.BloquearAsync(usuario, solicitud.Ip, solicitud.Equipo, (byte)fallos, cancelacion);
                intentos.Reiniciar(usuario);
                return ResultadoAcceso.Bloqueado(MensajeSeBloqueo);
            }

            return ResultadoAcceso.Rechazado(MensajeInvalido);
        }

        intentos.Reiniciar(usuario);

        if (encontrado.Bloqueado)
        {
            return ResultadoAcceso.Bloqueado(MensajeBloqueado);
        }

        // BABEL no revisa la columna ACTIVO al entrar; aquí se exige. "Por confirmar con usuarios".
        if (!encontrado.Activo)
        {
            return ResultadoAcceso.Rechazado("El usuario no está activo. Repórtalo a tu administrador.");
        }

        // Permisos = los de SU PERFIL (seg.Perfil, configurable) + ajustes que le dio un administrador (ROOT = todo).
        var delPerfil = await perfilesUsuario.DeUsuarioAsync(encontrado.IdUsuario, cancelacion);
        IReadOnlyCollection<string> perfiles = delPerfil.Perfil is { } nombre ? [nombre] : [];
        var ajustes = await repositorio.PermisosAsync(encontrado.IdUsuario, cancelacion);
        var permisos = ReglasPermisos.Efectivos(delPerfil.Permisos, encontrado.EsRoot, ajustes);
        if (!permisos.Any(p => p != ReglasPermisos.Inicio))
        {
            return ResultadoAcceso.Rechazado("Tu usuario no tiene un perfil de acceso al sistema. Repórtalo a tu administrador.");
        }

        // Horario de acceso (PoliticaHorario): fuera de horario no puede iniciar sesión.
        if (encontrado is { AplicaHorario: true, HoraEntrada: { } entrada, HoraSalida: { } salida })
        {
            var ahora = TimeOnly.FromDateTime(reloj.GetLocalNow().DateTime);
            if (!PoliticaHorario.PuedeEntrar(ahora, entrada, salida))
            {
                return ResultadoAcceso.Rechazado(
                    $"Estás fuera de tu horario de acceso ({entrada:HH\\:mm} a {salida:HH\\:mm}). " +
                    $"Puedes entrar desde las {PoliticaHorario.DesdeCuandoPuedeEntrar(entrada):HH\\:mm}. " +
                    "Si tu horario cambió, pide a tu administrador que lo actualice.");
            }
        }

        // Cambio pendiente: forzado por un admin, o contraseña vencida (PoliticaContrasena.DiasVigencia).
        var motivo = await repositorio.EstadoContrasenaAsync(encontrado.IdUsuario, PoliticaContrasena.DiasVigencia, cancelacion);
        return new ResultadoAcceso(true, null, encontrado, perfiles, motivo, permisos.ToList());
    }
}
