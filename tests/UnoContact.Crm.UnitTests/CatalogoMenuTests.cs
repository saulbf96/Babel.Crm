using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Sesion;

namespace UnoContact.Crm.UnitTests;

public sealed class CatalogoMenuTests
{
    [Fact]
    public void Las_claves_no_se_repiten()
    {
        var claves = CatalogoMenu.Opciones.Select(o => o.Clave).ToList();
        Assert.Equal(claves.Count, claves.Distinct().Count());
    }

    [Fact]
    public void Dar_permisos_es_un_permiso_especial_no_una_pantalla()
    {
        var opcion = Assert.Single(CatalogoMenu.Opciones, o => o.Clave == ReglasPermisos.AdministrarPermisos);
        Assert.False(opcion.EsMenu);
        Assert.Contains(ReglasPermisos.AdministrarPermisos, ReglasPermisos.Todas);
    }

    [Fact]
    public void Las_pantallas_tienen_ruta()
    {
        Assert.All(CatalogoMenu.Opciones.Where(o => o.EsMenu), o => Assert.StartsWith("/", o.Ruta));
    }

    [Fact]
    public void La_sesion_manda_tambien_los_permisos_especiales_pero_no_al_menu()
    {
        var sesion = new ServicioSesion(new Persona { Permisos = ["inicio", "empleados", ReglasPermisos.AdministrarPermisos] }).ObtenerSesion();
        Assert.Contains(ReglasPermisos.AdministrarPermisos, sesion.Permisos!);
        Assert.DoesNotContain(sesion.Menu, m => m.Clave == ReglasPermisos.AdministrarPermisos);
    }

    private sealed class Persona : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 1;
        public int IdUsuario => 1;
        public string Usuario => "ADMIN";
        public int IdCartera => 7;
        public string Cartera => "";
        public IReadOnlyCollection<string> Perfiles => [];
        public IReadOnlyCollection<string> Permisos { get; init; } = [];
    }
}
