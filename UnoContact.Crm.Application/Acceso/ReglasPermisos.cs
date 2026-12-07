using UnoContact.Crm.Application.Sesion;

namespace UnoContact.Crm.Application.Acceso;

/// <summary>
/// Permisos por opción de menú (26/11/2026). Reglas del usuario:
///  - Permisos = SOLO los del PERFIL del usuario (seg.Perfil, configurable). ROOT tiene todos. Nadie tiene permisos por fuera (02/12/2026).
///  - "inicio" siempre se tiene.
///  - Solo administradores (perfil Administrador) o ROOT dan permisos, y solo los que ellos tienen.
///  - Nadie cambia sus propios permisos (lo hace otro administrador); ROOT sí puede.
/// La clave de cada permiso es la de <see cref="CatalogoMenu"/>.
/// </summary>
public static class ReglasPermisos
{
    public const string Inicio = "inicio";

    /// <summary>Permiso especial: puede dar o quitar permisos a otros usuarios.</summary>
    public const string AdministrarPermisos = "administrar-permisos";

    /// <summary>Todas las claves de permiso que existen.</summary>
    public static IReadOnlySet<string> Todas { get; } =
        CatalogoMenu.Opciones.Select(o => o.Clave).ToHashSet(StringComparer.Ordinal);

    /// <summary>Lo que le toca por su PERFIL (o todo, si es ROOT). Ignora claves que ya no existen.</summary>
    public static HashSet<string> Base(IEnumerable<string> permisosDelPerfil, bool esRoot) =>
        esRoot
            ? Todas.ToHashSet(StringComparer.Ordinal)
            : permisosDelPerfil.Where(Todas.Contains).ToHashSet(StringComparer.Ordinal);

    /// <summary>Lo que puede hacer: los permisos de su perfil (ROOT, todos) + inicio siempre.</summary>
    public static IReadOnlySet<string> Efectivos(IEnumerable<string> permisosDelPerfil, bool esRoot)
    {
        var permisos = Base(permisosDelPerfil, esRoot);
        permisos.Add(Inicio);
        return permisos;
    }

    /// <summary>
    /// ¿Puede este usuario dar o quitar permisos? Lo decide el permiso 'administrar-permisos' de su perfil
    /// (antes: fijo Administrador o Supervisor). Siempre limitado a lo que él tiene (<see cref="ValidarCambio"/>).
    /// </summary>
    public static bool PuedeAdministrar(IEnumerable<string> permisosActor, bool actorEsRoot) =>
        actorEsRoot || permisosActor.Contains(AdministrarPermisos);

    /// <summary>
    /// Valida un cambio de permisos. Regresa null si es válido o el mensaje para el usuario.
    /// </summary>
    /// <param name="actual">Permisos efectivos actuales del usuario destino (vacío si es nuevo).</param>
    /// <param name="deseados">Permisos que quedarían.</param>
    public static string? ValidarCambio(
        bool actorEsRoot, IReadOnlySet<string> permisosActor,
        int idUsuarioActor, int? idUsuarioDestino,
        IReadOnlySet<string> actual, IEnumerable<string> deseados)
    {
        if (!PuedeAdministrar(permisosActor, actorEsRoot))
            return "No tienes permiso para dar ni quitar permisos.";

        if (idUsuarioDestino == idUsuarioActor && !actorEsRoot)
            return "No puedes cambiar tus propios permisos; pídelo a otro administrador.";

        var quiero = deseados.Where(Todas.Contains).ToHashSet(StringComparer.Ordinal);
        quiero.Add(Inicio);
        var cambiados = Todas.Where(c => quiero.Contains(c) != actual.Contains(c));
        if (!actorEsRoot)
        {
            var ajenos = cambiados.Where(c => !permisosActor.Contains(c)).ToList();
            if (ajenos.Count > 0)
            {
                var titulos = CatalogoMenu.Opciones.Where(o => ajenos.Contains(o.Clave)).Select(o => o.Titulo);
                return $"No puedes dar ni quitar permisos que tú no tienes: {string.Join(", ", titulos)}.";
            }
        }
        return null;
    }
}
