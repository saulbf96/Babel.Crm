namespace UnoContact.Crm.Application.Acceso;

/// <summary>
/// Empleado devuelto por BABEL_UNIFICADA.seg.USP_CONSULTA_USUARIO, el login propio
/// del CRM. La cartera inicial se toma de la asignacion activa del empleado.
/// </summary>
public sealed record UsuarioCrm(
    int IdUsuario,
    int IdEmpleado,
    string Usuario,
    short IdPuesto,
    short IdArea,
    bool Bloqueado,
    bool Activo,
    short IdCartera,
    string Cartera,
    // Horario de acceso del empleado (ver PoliticaHorario). Sin empleado => no aplica.
    bool AplicaHorario = false,
    TimeOnly? HoraEntrada = null,
    TimeOnly? HoraSalida = null,
    // ROOT: tiene todos los permisos (ver ReglasPermisos).
    bool EsRoot = false);

/// <summary>Por qué el login exige cambiar la contraseña.</summary>
public enum MotivoCambioContrasena
{
    Ninguno,
    /// <summary>Usuario nuevo, contraseña restablecida o reactivado.</summary>
    Forzado,
    /// <summary>Pasaron <see cref="PoliticaContrasena.DiasVigencia"/> días desde el último cambio.</summary>
    Vencida,
}

/// <summary>Resultado de comparar una contraseña nueva contra la actual y el historial.</summary>
public enum ReusoContrasena
{
    Ninguno,
    Actual,
    Anterior,
}

/// <summary>Procedimientos de usuarios del CRM.</summary>
public interface IRepositorioUsuarios
{
    /// <summary>Valida usuario y contraseña. Regresa null si no coinciden.</summary>
    Task<UsuarioCrm?> ValidarAsync(string usuario, string contrasena, CancellationToken cancelacion);

    /// <summary>true si el usuario existe y está bloqueado (se revisa ANTES de la contraseña).</summary>
    Task<bool> EstaBloqueadoAsync(string usuario, CancellationToken cancelacion);

    /// <summary>Indica si el usuario debe cambiar su contraseña al entrar y por qué (forzado o vencida).</summary>
    Task<MotivoCambioContrasena> EstadoContrasenaAsync(int idUsuario, int diasVigencia, CancellationToken cancelacion);

    /// <summary>Revisa si la contraseña coincide con la actual o con alguna de las últimas <paramref name="recordadas"/>.</summary>
    Task<ReusoContrasena> RevisarReusoAsync(int idUsuario, string contrasena, int recordadas, CancellationToken cancelacion);

    /// <summary>Bloquea al usuario por intentos fallidos.</summary>
    Task BloquearAsync(string usuario, string ip, string equipo, byte intentos, CancellationToken cancelacion);

    /// <summary>Ajustes de permisos del usuario contra lo de su puesto (seg.UsuarioPermiso).</summary>
    Task<IReadOnlyList<AjustePermiso>> PermisosAsync(int idUsuario, CancellationToken cancelacion);

    /// <summary>Guarda la nueva contraseña (la cifra como hash) y baja la bandera de cambio pendiente.</summary>
    Task CambiarContrasenaAsync(int idUsuario, string contrasenaNueva, CancellationToken cancelacion);
}

/// <summary>Cuenta los intentos fallidos por usuario en el servidor.</summary>
public interface IControlIntentos
{
    int RegistrarFallo(string usuario);

    void Reiniciar(string usuario);
}
