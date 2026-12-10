using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioPerfilesTests
{
    private static readonly PerfilAdmin Gestor = new(1, "Gestor", null, true, 492, ["inicio", "gestion-nueva"]);

    [Fact]
    public async Task Un_no_root_no_puede_agregar_a_un_perfil_permisos_que_no_tiene()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioPerfiles(repo, new Actor(false, ["inicio", "gestion-nueva", "configuracion", "administrar-permisos"]));

        var e = await Assert.ThrowsAsync<ArgumentException>(() =>
            servicio.GuardarPermisosAsync(1, new SolicitudPermisosPerfil(["gestion-nueva", "bajas"])));
        Assert.Contains("Bajas de personal", e.Message);
        Assert.Null(repo.Guardadas);
    }

    [Fact]
    public async Task Root_puede_todo_y_se_ignoran_claves_que_no_existen()
    {
        var repo = new RepositorioFalso();
        await new ServicioPerfiles(repo, new Actor(true, [])).GuardarPermisosAsync(1, new SolicitudPermisosPerfil(["bajas", "no-existe"]));
        Assert.Equal("bajas,inicio", repo.Guardadas);
    }

    [Fact]
    public async Task Inicio_siempre_va_aunque_no_lo_manden()
    {
        var repo = new RepositorioFalso();
        await new ServicioPerfiles(repo, new Actor(false, ["inicio", "gestion-nueva", "administrar-permisos"])).GuardarPermisosAsync(1, new SolicitudPermisosPerfil(["gestion-nueva"]));
        Assert.Equal("gestion-nueva,inicio", repo.Guardadas);
    }

    [Fact]
    public async Task Sin_administrar_permisos_no_cambia_los_permisos_de_un_perfil()
    {
        var repo = new RepositorioFalso();
        var e = await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioPerfiles(repo, new Actor(false, ["inicio", "gestion-nueva", "configuracion"]))
                .GuardarPermisosAsync(1, new SolicitudPermisosPerfil(["gestion-nueva"])));
        Assert.Contains("No tienes permiso", e.Message);
        Assert.Null(repo.Guardadas);
    }

    [Fact]
    public async Task Nadie_cambia_los_permisos_de_su_propio_perfil_salvo_root()
    {
        var repo = new RepositorioFalso();
        var e = await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioPerfiles(repo, new Actor(false, ["inicio", "gestion-nueva", "administrar-permisos"], "gestor"))
                .GuardarPermisosAsync(1, new SolicitudPermisosPerfil(["gestion-nueva"])));
        Assert.Contains("propios", e.Message);
        Assert.Null(repo.Guardadas);

        await new ServicioPerfiles(repo, new Actor(true, [], "Gestor")).GuardarPermisosAsync(1, new SolicitudPermisosPerfil(["gestion-nueva"]));
        Assert.Equal("gestion-nueva,inicio", repo.Guardadas);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    public async Task Perfil_sin_nombre_no_llega_a_la_base(string? nombre)
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioPerfiles(repo, new Actor(true, [])).GuardarAsync(new SolicitudPerfil(null, nombre, null)));
        Assert.False(repo.SeGuardoPerfil);
    }

    private sealed class Actor(bool root, IReadOnlyCollection<string> permisos, string perfil = "Administrador") : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 1;
        public int IdUsuario => 1;
        public string Usuario => "ADMIN";
        public int IdCartera => 1;
        public string Cartera => "X";
        public IReadOnlyCollection<string> Perfiles => [perfil];
        public IReadOnlyCollection<string> Permisos => permisos;
        public bool EsRoot => root;
    }

    private sealed class RepositorioFalso : IRepositorioPerfiles
    {
        public string? Guardadas { get; private set; }
        public bool SeGuardoPerfil { get; private set; }

        public Task<PermisosBase> DeUsuarioAsync(int idUsuario, CancellationToken cancelacion = default) =>
            Task.FromResult(new PermisosBase(null, new HashSet<string>()));
        public Task<IReadOnlySet<string>> DePerfilAsync(byte idPerfil, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlySet<string>>(new HashSet<string>());
        public Task<IReadOnlyList<PerfilAdmin>> ConsultarAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<PerfilAdmin>>([Gestor]);
        public Task<byte> GuardarAsync(byte? idPerfil, string nombre, string? descripcion, bool activo, string usuario, CancellationToken cancelacion = default)
        {
            SeGuardoPerfil = true;
            return Task.FromResult((byte)1);
        }
        public Task GuardarPermisosAsync(byte idPerfil, string claves, string usuario, CancellationToken cancelacion = default)
        {
            Guardadas = claves;
            return Task.CompletedTask;
        }
        public Task EliminarAsync(byte idPerfil, string usuario, CancellationToken cancelacion = default) => Task.CompletedTask;
    }
}
