using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Sesion;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace UnoContact.Crm.Server.Controllers;

public sealed record OpcionPermiso(string Clave, string Titulo, string Grupo, string Icono);

public sealed record PerfilOpcion(byte IdPerfil, string Nombre, string? Descripcion);

/// <summary>Catálogo de permisos, perfiles activos y lo que trae cada perfil (alta/edición de empleados).</summary>
[ApiController]
[Route("api/permisos")]
[Authorize]
public sealed class PermisosController(IRepositorioPerfiles perfiles) : ControllerBase
{
    /// <summary>Permisos que se pueden dar, agrupados como en el menú ("inicio" siempre se tiene).</summary>
    [HttpGet("catalogo")]
    public ActionResult<IReadOnlyList<OpcionPermiso>> Catalogo() =>
        Ok(CatalogoMenu.Opciones
            .Where(o => o.Clave != ReglasPermisos.Inicio)
            .Select(o => new OpcionPermiso(o.Clave, o.Titulo, o.Grupo ?? o.Titulo, o.Icono))
            .ToList());

    /// <summary>Perfiles activos para elegir en el alta/edición.</summary 
    [HttpGet("perfiles")]
    public async Task<ActionResult<IReadOnlyList<PerfilOpcion>>> Perfiles(CancellationToken cancelacion) =>
        Ok((await perfiles.ConsultarAsync(cancelacion))
            .Where(p => p.Activo)
            .OrderBy(p => p.Nombre, StringComparer.OrdinalIgnoreCase)
            .Select(p => new PerfilOpcion(p.IdPerfil, p.Nombre, p.Descripcion))
            .ToList());

    /// <summary>Permisos que trae un perfil (para marcar las casillas al elegirlo).</summary>
    [HttpGet("perfil/{idPerfil:int}")]
    public async Task<ActionResult<IReadOnlyList<string>>> DelPerfil(byte idPerfil, CancellationToken cancelacion) =>
        Ok((await perfiles.DePerfilAsync(idPerfil, cancelacion))
            .Where(c => c != ReglasPermisos.Inicio && ReglasPermisos.Todas.Contains(c))
            .OrderBy(c => c)
            .ToList());
}


