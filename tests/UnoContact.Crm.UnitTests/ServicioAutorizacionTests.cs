using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Carteras;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioAutorizacionTests
{
    private const string Permiso = "promesas";
    private const byte Campana = 7;

    private readonly RepositorioFalso _usuarios = new();
    private readonly IntentosFalsos _intentos = new();
    private readonly PerfilesFalsos _perfiles = new();
    private readonly CarterasFalsas _carteras = new();

    private ServicioAutorizacion Crear() => new(_usuarios, _intentos, _perfiles, _carteras);

    private static UsuarioCrm Supervisor(bool activo = true, bool bloqueado = false, bool root = false) =>
        new(IdUsuario: 50, IdEmpleado: 500, Usuario: "MARIA", IdPuesto: 2, IdArea: 1, Bloqueado: bloqueado,
            Activo: activo, IdCartera: Campana, Cartera: "LEGAL", EsRoot: root);

    private Task<string> Autorizar(string? usuario = "maria ", string? contrasena = "Clave123") =>
        Crear().AutorizarAsync(usuario, contrasena, Permiso, Campana, "10.0.0.1");

    [Fact]
    public async Task Con_permiso_y_de_la_campana_autoriza_y_regresa_su_usuario()
    {
        _usuarios.Usuario = Supervisor();
        _perfiles.Permisos = ["promesas"];
        _carteras.Suyas = [Campana];

        Assert.Equal("MARIA", await Autorizar());
        Assert.Equal("MARIA", _usuarios.UltimoUsuario); // en mayúsculas y sin espacios, como el login
    }

    [Theory]
    [InlineData(null, "x")]
    [InlineData("MARIA", "")]
    [InlineData("  ", "  ")]
    public async Task Sin_usuario_o_contrasena_no_cuenta_intento(string? usuario, string? contrasena)
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Autorizar(usuario, contrasena));
        Assert.Null(_usuarios.UltimoUsuario);
    }

    [Fact]
    public async Task Tres_contrasenas_equivocadas_bloquean_al_que_autoriza()
    {
        _usuarios.Usuario = null; // contraseña incorrecta

        var e1 = await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
        await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
        Assert.False(_usuarios.Bloqueado);
        var e3 = await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());

        Assert.Equal(ServicioAcceso.MensajeInvalido, e1.Message);
        Assert.Contains("se bloqueó", e3.Message);
        Assert.True(_usuarios.Bloqueado);
        Assert.Equal(ServicioAutorizacion.Equipo, _usuarios.EquipoBloqueo);
    }

    [Fact]
    public async Task Bloqueado_no_autoriza_aunque_la_contrasena_sea_correcta()
    {
        _usuarios.Usuario = Supervisor();
        _usuarios.BloqueadoEnBase = true;
        _perfiles.Permisos = ["promesas"];

        var e = await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
        Assert.Contains("bloqueado", e.Message);
    }

    [Fact]
    public async Task Inactivo_no_autoriza()
    {
        _usuarios.Usuario = Supervisor(activo: false);
        _perfiles.Permisos = ["promesas"];

        await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
    }

    [Fact]
    public async Task Sin_el_permiso_no_autoriza()
    {
        _usuarios.Usuario = Supervisor();
        _perfiles.Permisos = ["gestion-nueva"];
        _carteras.Suyas = [Campana];

        var e = await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
        Assert.Equal(ServicioAutorizacion.MensajeSinPermiso, e.Message);
    }

    [Fact]
    public async Task De_otra_campana_no_autoriza()
    {
        _usuarios.Usuario = Supervisor();
        _perfiles.Permisos = ["promesas"];
        _carteras.Suyas = [99];

        var e = await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
        Assert.Contains("campaña", e.Message);
    }

    [Fact]
    public async Task Con_cambia_cartera_o_root_autoriza_en_cualquier_campana()
    {
        _usuarios.Usuario = Supervisor();
        _perfiles.Permisos = ["promesas", ServicioCarteras.PermisoCambiaCartera];
        Assert.Equal("MARIA", await Autorizar());

        _usuarios.Usuario = Supervisor(root: true);
        _perfiles.Permisos = [];
        Assert.Equal("MARIA", await Autorizar());
    }

    [Fact]
    public async Task Un_acierto_reinicia_los_intentos()
    {
        _usuarios.Usuario = null;
        await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
        await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());

        _usuarios.Usuario = Supervisor();
        _perfiles.Permisos = ["promesas"];
        _carteras.Suyas = [Campana];
        await Autorizar();

        _usuarios.Usuario = null;
        await Assert.ThrowsAsync<ArgumentException>(() => Autorizar());
        Assert.False(_usuarios.Bloqueado); // empezó de cero
    }

    private sealed class RepositorioFalso : IRepositorioUsuarios
    {
        public UsuarioCrm? Usuario { get; set; }
        public string? UltimoUsuario { get; private set; }
        public bool Bloqueado { get; private set; }
        public string? EquipoBloqueo { get; private set; }
        public bool BloqueadoEnBase { get; set; }

        public Task<UsuarioCrm?> ValidarAsync(string usuario, string contrasena, CancellationToken cancelacion)
        {
            UltimoUsuario = usuario;
            return Task.FromResult(Usuario);
        }

        public Task<bool> EstaBloqueadoAsync(string usuario, CancellationToken cancelacion) => Task.FromResult(BloqueadoEnBase);

        public Task<MotivoCambioContrasena> EstadoContrasenaAsync(int idUsuario, int diasVigencia, CancellationToken cancelacion) =>
            Task.FromResult(MotivoCambioContrasena.Ninguno);

        public Task<ReusoContrasena> RevisarReusoAsync(int idUsuario, string contrasena, int recordadas, CancellationToken cancelacion) =>
            Task.FromResult(ReusoContrasena.Ninguno);

        public Task<bool> BloquearAsync(string usuario, string ip, string equipo, byte intentos, CancellationToken cancelacion)
        {
            Bloqueado = true;
            EquipoBloqueo = equipo;
            return Task.FromResult(true);
        }

        public Task CambiarContrasenaAsync(int idUsuario, string contrasenaNueva, CancellationToken cancelacion) => Task.CompletedTask;
    }

    private sealed class IntentosFalsos : IControlIntentos
    {
        private readonly Dictionary<string, int> _fallos = [];
        public int RegistrarFallo(string usuario) => _fallos[usuario] = _fallos.GetValueOrDefault(usuario) + 1;
        public void Reiniciar(string usuario) => _fallos.Remove(usuario);
    }

    private sealed class PerfilesFalsos : IRepositorioPerfiles
    {
        public string[] Permisos { get; set; } = [];

        public Task<PermisosBase> DeUsuarioAsync(int idUsuario, CancellationToken cancelacion = default) =>
            Task.FromResult(new PermisosBase("Supervisor", new HashSet<string>(Permisos)));
        public Task<IReadOnlySet<string>> DePerfilAsync(byte idPerfil, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlySet<string>>(new HashSet<string>(Permisos));
        public Task<IReadOnlyList<PerfilAdmin>> ConsultarAsync(CancellationToken cancelacion = default) => Task.FromResult<IReadOnlyList<PerfilAdmin>>([]);
        public Task<byte> GuardarAsync(byte? idPerfil, string nombre, string? descripcion, bool activo, string usuario, CancellationToken cancelacion = default) => Task.FromResult((byte)1);
        public Task GuardarPermisosAsync(byte idPerfil, string claves, string usuario, CancellationToken cancelacion = default) => Task.CompletedTask;
        public Task EliminarAsync(byte idPerfil, string usuario, CancellationToken cancelacion = default) => Task.CompletedTask;
    }

    private sealed class CarterasFalsas : IRepositorioCarteras
    {
        public byte[] Suyas { get; set; } = [];

        public Task<CarteraDto?> ValidarAsync(int idUsuario, byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult(Suyas.Contains(idCartera) ? new CarteraDto(idCartera, "C", 1, "CLIENTE", null, null) : null);
        public Task<IReadOnlyList<PersonalCartera>> ConsultarPersonalAsync(int idUsuario, byte? idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<PersonalCartera>>([]);
        public Task<IReadOnlyList<CarteraDto>> ConsultarDestinosAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<CarteraDto>>([]);
        public Task<ResultadoAsignacion> AsignarAsync(SolicitudAsignacionPersonal solicitud, int idUsuario, byte? idCarteraOrigen, string usuario, bool deMisCampanas = false, CancellationToken cancelacion = default) =>
            Task.FromResult(new ResultadoAsignacion(0, 0, "ok"));
    }
}
