using UnoContact.Crm.Application.Acceso;

namespace UnoContact.Crm.UnitTests;

public sealed class ReglasPermisosTests
{
    // Permisos del perfil "Gestor" sembrado (seg.PerfilPermiso, script 48).
    private static readonly string[] Gestor =
    [
        "inicio", "gestion-nueva", "gestion-bloquear", "gestion-cancelar", "gestion-agendar", "herramientas-buscar",
        "herramientas-notas", "herramientas-bloc", "herramientas-calculadora", "herramientas-actualiza",
        "herramientas-expedientes", "herramientas-softphone",
    ];

    [Fact]
    public void Dar_permisos_lo_decide_el_permiso_administrar_permisos()
    {
        Assert.True(ReglasPermisos.PuedeAdministrar(["inicio", ReglasPermisos.AdministrarPermisos], false));
        Assert.True(ReglasPermisos.PuedeAdministrar([], true));       // ROOT
        Assert.False(ReglasPermisos.PuedeAdministrar(Gestor, false));  // su perfil no lo trae
    }

    [Fact]
    public void Base_ignora_claves_que_ya_no_existen()
    {
        var b = ReglasPermisos.Base(["gestion-nueva", "pantalla-que-ya-no-existe"], false);
        Assert.Contains("gestion-nueva", b);
        Assert.DoesNotContain("pantalla-que-ya-no-existe", b);
    }

    [Fact]
    public void Root_tiene_todo_y_los_ajustes_le_aplican()
    {
        Assert.True(ReglasPermisos.Todas.IsSubsetOf(ReglasPermisos.Efectivos([], esRoot: true, [])));

        var sinBajas = ReglasPermisos.Efectivos([], esRoot: true, [new AjustePermiso("bajas", false)]);
        Assert.DoesNotContain("bajas", sinBajas); // ROOT sí puede quitarse permisos a sí mismo
    }

    [Fact]
    public void Efectivos_son_perfil_mas_ajustes_e_inicio_siempre()
    {
        var p = ReglasPermisos.Efectivos(Gestor.Where(c => c != "inicio"), false,
            [new AjustePermiso("empleados", true), new AjustePermiso("gestion-bloquear", false)]);

        Assert.Contains("inicio", p);
        Assert.Contains("gestion-nueva", p);           // del perfil
        Assert.Contains("empleados", p);               // agregado a la persona
        Assert.DoesNotContain("gestion-bloquear", p);  // quitado a la persona
        Assert.DoesNotContain("bajas", p);
    }

    [Fact]
    public void Sin_perfil_solo_tiene_inicio()
    {
        Assert.Equal(["inicio"], ReglasPermisos.Efectivos([], false, []));
    }

    [Fact]
    public void Ajustes_guardan_solo_las_diferencias_contra_el_perfil()
    {
        var baseGestor = ReglasPermisos.Base(Gestor, false);
        var deseados = baseGestor.Where(c => c != "gestion-bloquear").Append("empleados");

        var ajustes = ReglasPermisos.Ajustes(baseGestor, deseados);

        Assert.Equal(2, ajustes.Count);
        Assert.Contains(new AjustePermiso("empleados", true), ajustes);
        Assert.Contains(new AjustePermiso("gestion-bloquear", false), ajustes);
        Assert.Equal("empleados:1,gestion-bloquear:0", ReglasPermisos.Serializar(ajustes));
    }

    [Fact]
    public void Sin_el_permiso_no_da_permisos()
    {
        var error = ReglasPermisos.ValidarCambio(false, new HashSet<string> { "empleados" }, 1, 2,
            new HashSet<string>(), ["empleados"]);
        Assert.Equal("No tienes permiso para dar ni quitar permisos.", error);
    }

    [Fact]
    public void Nadie_cambia_sus_propios_permisos_salvo_root()
    {
        var mios = ReglasPermisos.Todas.ToHashSet();
        Assert.Contains("propios", ReglasPermisos.ValidarCambio(false, mios, 7, 7, mios, ["inicio"])!);
        Assert.Null(ReglasPermisos.ValidarCambio(true, mios, 7, 7, mios, ["inicio"])); // ROOT sí
    }

    [Fact]
    public void Un_admin_no_da_ni_quita_lo_que_no_tiene()
    {
        var actor = new HashSet<string> { "inicio", "empleados", "alta-empleados", ReglasPermisos.AdministrarPermisos };
        var actual = new HashSet<string> { "inicio" };

        Assert.Null(ReglasPermisos.ValidarCambio(false, actor, 1, 2, actual, ["empleados"]));
        var error = ReglasPermisos.ValidarCambio(false, actor, 1, 2, actual, ["empleados", "bajas"]);
        Assert.Contains("Bajas de personal", error);
    }
}
