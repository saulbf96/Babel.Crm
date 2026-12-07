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
/// Opciones de menú (= claves de permiso). Qué ve cada quien lo decide su PERFIL (seg.Perfil, configurable).
/// Del BABEL GESTION se quitaron (02/12/2026): Buscar, Bloquear (= receso) y Cancelar, que ya están en Nueva gestión;
/// Softphone (no marcaba: guardaba una gestión falsa) y Bloc de Notas (lo reemplaza la nota rápida).
/// </summary>
public static class CatalogoMenu
{
    public const string Negociar = "gestion-negociar";
    public const string TipificacionGeneral = "configuracion-tipificacion-general";
    /// <summary>Pantalla Promesas y negociaciones; también es quien puede autorizar cancelar desde Gestión.</summary>
    public const string Promesas = "promesas";
    /// <summary>Anular gestiones por error de captura; también es quien puede autorizarlo desde Gestión.</summary>
    public const string AnularGestion = "gestion-anular";

    public static IReadOnlyList<OpcionMenu> Opciones { get; } =
    [
        new("inicio", "Inicio", "home", "/inicio"),

        // --- Gestión ---
        new("gestion-nueva", "Gestión", "support_agent", "/gestion/nueva", "Gestión"),
        // Botón Negociar dentro de Gestión (antes iba junto con la calculadora).
        new(Negociar, "Negociar", "handshake", "", "Gestión", EsMenu: false),
        // Anular una gestión de hoy por error de captura (07/12/2026, script 67). Sin él, autoriza alguien que lo tenga.
        new(AnularGestion, "Anular gestiones (o autorizarlo)", "block", "", "Gestión", EsMenu: false),

        // --- Herramientas ---
        // "Notas" no es una pantalla: es el botón junto al reloj que abre la nota flotante (layout/nota-rapida).
        new("herramientas-notas", "Notas", "sticky_note_2", "", "Herramientas", EsMenu: false),
        // Tampoco es una pantalla (03/12/2026): calculadora flotante junto a Notas.
        new("herramientas-calculadora", "Calculadora", "calculate", "", "Herramientas", EsMenu: false),

        // --- Área de Administración (las cinco pantallas del BABEL ADMINISTRATIVO) ---
        new("empleados", "Consulta de empleados", "badge", "/administracion/empleados", "Administración"),
        new("alta-empleados", "Alta de empleados", "person_add", "/administracion/alta-empleados", "Administración"),
        new("bajas", "Bajas de personal", "person_remove", "/administracion/bajas", "Administración"),
        new("asignar-personal", "Asignación de cartera", "assignment_ind", "/administracion/asignar-personal", "Administración"),
        new("cambiar-cartera", "Cambio de cartera", "swap_horiz", "/administracion/cambiar-cartera", "Administración"),
        // Ver y cancelar promesas y negociaciones (07/12/2026, script 65). Perfil base: Administrador.
        new(Promesas, "Promesas y negociaciones", "event_busy", "/administracion/promesas", "Administración"),
        // Campañas y su layout de carga (30/11/2026): sustituye el alta de campañas que hacía el programador en la base.
        // Sin perfil base: solo ROOT y a quien se le dé el permiso (crear campañas es delicado).
        new("campanas", "Campañas", "campaign", "/administracion/campanas", "Administración"),
        // Configuración general en pestañas (01/12/2026): tipos de receso y, después, otros catálogos.
        // Sin perfil base: solo ROOT y a quien se le dé el permiso.
        new("configuracion", "Configuración", "settings", "/administracion/configuracion", "Administración"),
        // Dentro de Configuración: cambia lo que ven todas las campañas sin lista propia.
        new(TipificacionGeneral, "Editar la tipificación general", "account_tree", "", "Administración", EsMenu: false),
        new("carga-asignaciones", "Carga de asignaciones", "upload_file", "/administracion/carga-asignaciones", "Administración"),
        new("usuarios", "Usuarios", "manage_accounts", "/administracion/usuarios", "Administración"),

        // --- Permisos especiales (no son pantallas) ---
        // Quién puede dar o quitar permisos a otros (antes: fijo "Administrador o Supervisor").
        new(ReglasPermisos.AdministrarPermisos, "Dar permisos a otros usuarios", "admin_panel_settings", "", "Administración", EsMenu: false),
    ];

}

