namespace UnoContact.Crm.Application.Acceso;

/// <summary>Perfil del usuario y sus permisos base (sin ajustes personales). Perfil null = sin acceso.</summary>
public sealed record PermisosBase(string? Perfil, IReadOnlySet<string> Permisos);

/// <summary>Perfil de acceso (Configuración → Perfiles).</summary>
public sealed record PerfilAdmin(byte IdPerfil, string Nombre, string? Descripcion, bool Activo, int Usuarios, IReadOnlyList<string> Permisos);

public sealed record SolicitudPerfil(byte? IdPerfil, string? Nombre, string? Descripcion, bool Activo = true);

public sealed record SolicitudPermisosPerfil(IReadOnlyList<string>? Permisos);

/// <summary>
/// Perfiles en la base (49, 01/12/2026): el PERFIL es del USUARIO (el puesto es de RH). Reemplaza el enum
/// fijo Asesor/Supervisor/Administrador y la tabla puesto→perfil de appsettings.
/// </summary>
public interface IRepositorioPerfiles
{
    Task<PermisosBase> DeUsuarioAsync(int idUsuario, CancellationToken cancelacion = default);
    Task<IReadOnlySet<string>> DePerfilAsync(byte idPerfil, CancellationToken cancelacion = default);
    Task<IReadOnlyList<PerfilAdmin>> ConsultarAsync(CancellationToken cancelacion = default);
    Task<byte> GuardarAsync(byte? idPerfil, string nombre, string? descripcion, bool activo, string usuario, CancellationToken cancelacion = default);
    Task GuardarPermisosAsync(byte idPerfil, string claves, string usuario, CancellationToken cancelacion = default);
    Task EliminarAsync(byte idPerfil, string usuario, CancellationToken cancelacion = default);
}

public interface IServicioPerfiles
{
    Task<IReadOnlyList<PerfilAdmin>> ConsultarAsync(CancellationToken cancelacion = default);
    Task<IReadOnlyList<PerfilAdmin>> GuardarAsync(SolicitudPerfil solicitud, CancellationToken cancelacion = default);
    Task<IReadOnlyList<PerfilAdmin>> GuardarPermisosAsync(byte idPerfil, SolicitudPermisosPerfil solicitud, CancellationToken cancelacion = default);
    Task<IReadOnlyList<PerfilAdmin>> EliminarAsync(byte idPerfil, CancellationToken cancelacion = default);
}

/// <summary>
/// Configuración → Perfiles. Regla de seguridad: quien no es ROOT solo puede poner o quitar en un
/// perfil los permisos que él mismo tiene (no puede darse más acceso del que tiene).
/// </summary>
public sealed class ServicioPerfiles(IRepositorioPerfiles repositorio, Abstracciones.IUsuarioActual usuario) : IServicioPerfiles
{
    public Task<IReadOnlyList<PerfilAdmin>> ConsultarAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarAsync(cancelacion);

    public async Task<IReadOnlyList<PerfilAdmin>> GuardarAsync(SolicitudPerfil solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var nombre = solicitud.Nombre?.Trim();
        if (string.IsNullOrEmpty(nombre))
            throw new ArgumentException("Escribe el nombre del perfil.", nameof(solicitud));
        if (nombre.Length > 50)
            throw new ArgumentException("El nombre del perfil es muy largo (máximo 50 letras).", nameof(solicitud));
        var descripcion = solicitud.Descripcion?.Trim();
        if (descripcion is { Length: > 200 })
            throw new ArgumentException("La descripción es muy larga (máximo 200 letras).", nameof(solicitud));

        await repositorio.GuardarAsync(solicitud.IdPerfil, nombre, descripcion, solicitud.Activo, usuario.Usuario, cancelacion);
        return await repositorio.ConsultarAsync(cancelacion);
    }

    public async Task<IReadOnlyList<PerfilAdmin>> GuardarPermisosAsync(
        byte idPerfil, SolicitudPermisosPerfil solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var perfiles = await repositorio.ConsultarAsync(cancelacion);
        var perfil = perfiles.FirstOrDefault(p => p.IdPerfil == idPerfil)
            ?? throw new ArgumentException("El perfil no existe.", nameof(idPerfil));

        // Mismas reglas que al dar permisos a un empleado (lo encontraron las pruebas automáticas el 09/12/2026:
        // sin esto, cualquiera con Configuración cambiaba los permisos de los perfiles, incluso los del suyo).
        if (!ReglasPermisos.PuedeAdministrar(usuario.Permisos, usuario.EsRoot))
            throw new ArgumentException("No tienes permiso para dar ni quitar permisos.");
        if (!usuario.EsRoot && usuario.Perfiles.Any(n => string.Equals(n?.Trim(), perfil.Nombre.Trim(), StringComparison.OrdinalIgnoreCase)))
            throw new ArgumentException("No puedes cambiar tus propios permisos (es tu perfil); pídelo a otro administrador.");

        var nuevos = (solicitud.Permisos ?? []).Where(ReglasPermisos.Todas.Contains).ToHashSet(StringComparer.Ordinal);
        nuevos.Add(ReglasPermisos.Inicio);
        var antes = perfil.Permisos.ToHashSet(StringComparer.Ordinal);
        if (!usuario.EsRoot)
        {
            var mios = usuario.Permisos.ToHashSet(StringComparer.Ordinal);
            var ajenos = nuevos.Except(antes).Concat(antes.Except(nuevos)).Where(c => !mios.Contains(c)).ToList();
            if (ajenos.Count > 0)
            {
                var titulos = Sesion.CatalogoMenu.Opciones.Where(o => ajenos.Contains(o.Clave)).Select(o => o.Titulo);
                throw new ArgumentException($"No puedes dar ni quitar permisos que tú no tienes: {string.Join(", ", titulos)}.");
            }
        }

        await repositorio.GuardarPermisosAsync(idPerfil, string.Join(',', nuevos.Order(StringComparer.Ordinal)), usuario.Usuario, cancelacion);
        return await repositorio.ConsultarAsync(cancelacion);
    }

    public async Task<IReadOnlyList<PerfilAdmin>> EliminarAsync(byte idPerfil, CancellationToken cancelacion = default)
    {
        if (idPerfil == 0) throw new ArgumentException("El perfil no es válido.", nameof(idPerfil));
        await repositorio.EliminarAsync(idPerfil, usuario.Usuario, cancelacion);
        return await repositorio.ConsultarAsync(cancelacion);
    }
}
