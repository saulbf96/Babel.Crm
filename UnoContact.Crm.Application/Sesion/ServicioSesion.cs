using UnoContact.Crm.Application.Abstracciones;

namespace UnoContact.Crm.Application.Sesion;

/// <summary>Datos de la sesión que necesita el frontend para armar el menú y las rutas.</summary>
public sealed record SesionDto(
    int IdEmpleado,
    string Usuario,
    int IdCartera,
    string Cartera,
    bool DebeCambiarContrasena,
    IReadOnlyList<string> Perfiles,
    IReadOnlyList<OpcionMenuDto> Menu,
    string? MotivoCambioContrasena = null,
    IReadOnlyList<string>? Permisos = null,
    bool EsRoot = false,
    int MinutosInactividad = 30);

public sealed record OpcionMenuDto(
    string Clave, string Titulo, string Icono, string Ruta, string? Grupo = null);

public interface IServicioSesion
{
    SesionDto ObtenerSesion();
}

public sealed class ServicioSesion(IUsuarioActual usuario) : IServicioSesion
{
    public SesionDto ObtenerSesion()
    {
        // El menú sale de los permisos (los de su perfil) que van en la cookie.
        var permisos = usuario.Permisos;
        var opciones = CatalogoMenu.Opciones.Where(o => usuario.EsRoot || permisos.Contains(o.Clave)).ToList();
        var menu = opciones
            .Where(o => o.EsMenu) // los permisos especiales no son pantallas
            .Select(o => new OpcionMenuDto(o.Clave, o.Titulo, o.Icono, o.Ruta, o.Grupo))
            .ToList();

        return new SesionDto(
            usuario.IdEmpleado,
            usuario.Usuario,
            usuario.IdCartera,
            usuario.Cartera,
            usuario.DebeCambiarContrasena,
            usuario.Perfiles.Order().ToList(),
            menu,
            usuario.MotivoCambioContrasena,
            opciones.Select(o => o.Clave).ToList(), // también los especiales (ej. dar permisos a otros)
            usuario.EsRoot,
            usuario.MinutosInactividad);
    }
}
