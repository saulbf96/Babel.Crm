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
}
