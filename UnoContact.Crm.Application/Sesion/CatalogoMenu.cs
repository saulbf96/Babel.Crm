using UnoContact.Crm.Application.Acceso;

namespace UnoContact.Crm.Application.Sesion;

/// <summary>Opción del menú principal del CRM.</summary>
/// <param name="Grupo">Sección del menú legacy a la que pertenece (Gestión, Herramientas, etc.).</param>
/// <param name="EsMenu">false = permiso especial: se da en Permisos pero no aparece en el menú.</param>
public sealed record OpcionMenu(
    string Clave,
    string Titulo,
    string Icono,
    string Ruta,
    string? Grupo = null,
    bool EsMenu = true);

/// <summary>
/// Opciones de menú (= claves de permiso). Qué ve cada quien lo decide su PERFIL (seg.Perfil, configurable) + ajustes. Reemplaza la carga de menú por puesto de FRM_PRINCIPAL (escritorio).
/// Los grupos "Gestión" y "Herramientas" reproducen el MenuStrip de FRM_GESTION_CARTERA:
/// Gestión = 4 submenús, Herramientas = 7 submenús.
/// </summary>
public static class CatalogoMenu
{

    public static IReadOnlyList<OpcionMenu> Opciones { get; } =
    [
        new("inicio", "Inicio", "home", "/inicio"),

        // --- FRM_GESTION_CARTERA: menú "Gestión" (4 submenús) ---
        new("gestion-nueva", "Nueva Gestion", "support_agent", "/gestion/nueva", "Gestión"),
        new("gestion-bloquear", "Bloquear", "lock", "/gestion/bloquear", "Gestión"),
        new("gestion-cancelar", "Cancelar", "cancel", "/gestion/cancelar", "Gestión"),
        new("gestion-agendar", "Agendar Llamada", "event", "/gestion/agendar-llamada", "Gestión"),

        // --- FRM_GESTION_CARTERA: menú "Herramientas" (7 submenús) ---
        new("herramientas-buscar", "Buscar", "search", "/herramientas/buscar", "Herramientas"),
        new("herramientas-notas", "Notas", "note", "/herramientas/notas", "Herramientas"),
        new("herramientas-bloc", "Bloc de Notas", "description", "/herramientas/bloc-notas", "Herramientas"),
        new("herramientas-calculadora", "Calculadora", "calculate", "/herramientas/calculadora", "Herramientas"),
        new("herramientas-actualiza", "Actualiza Información", "update", "/herramientas/actualiza-informacion", "Herramientas"),
        new("herramientas-expedientes", "Expedientes", "folder", "/herramientas/expedientes", "Herramientas"),
        new("herramientas-softphone", "Softphone", "phone", "/herramientas/softphone", "Herramientas"),

        // --- Área de Administración (las cinco pantallas del BABEL ADMINISTRATIVO) ---
        new("empleados", "Consulta de empleados", "badge", "/administracion/empleados", "Administración"),
        new("alta-empleados", "Alta de empleados", "person_add", "/administracion/alta-empleados", "Administración"),
        new("bajas", "Bajas de personal", "person_remove", "/administracion/bajas", "Administración"),
        new("asignar-personal", "Asignación de cartera", "assignment_ind", "/administracion/asignar-personal", "Administración"),
        new("cambiar-cartera", "Cambio de cartera", "swap_horiz", "/administracion/cambiar-cartera", "Administración"),
        // Campañas y su layout de carga (30/11/2026): sustituye el alta de campañas que hacía el programador en la base.
        // Sin perfil base: solo ROOT y a quien se le dé el permiso (crear campañas es delicado).
        new("campanas", "Campañas", "campaign", "/administracion/campanas", "Administración"),
        // Configuración general en pestañas (01/12/2026): tipos de receso y, después, otros catálogos.
        // Sin perfil base: solo ROOT y a quien se le dé el permiso.
        new("configuracion", "Configuración", "settings", "/administracion/configuracion", "Administración"),
        new("carga-asignaciones", "Carga de asignaciones", "upload_file", "/administracion/carga-asignaciones", "Administración"),
        new("usuarios", "Usuarios", "manage_accounts", "/administracion/usuarios", "Administración"),

        // --- Permisos especiales (no son pantallas) ---
        // Quién puede dar o quitar permisos a otros (antes: fijo "Administrador o Supervisor").
        new(ReglasPermisos.AdministrarPermisos, "Dar permisos a otros usuarios", "admin_panel_settings", "", "Administración", EsMenu: false),
    ];

}

