using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioAnulacionGestionTests
{
    private const string MotivoValido = "Se guardó en la cuenta equivocada.";

    private readonly RepositorioFalso _repositorio = new();
    private readonly UsuarioFalso _usuario = new();
    private readonly AutorizacionFalsa _autorizacion = new();

    private ServicioAnulacionGestion CrearServicio() => new(_repositorio, _usuario, _autorizacion);

    [Fact]
    public async Task Gestor_sin_permiso_pide_clave_y_guarda_quien_autorizo()
    {
        var r = await CrearServicio().AnularAsync(10, 500, new SolicitudAnularGestion("  " + MotivoValido + "  ", "maria", "Clave1"), "1.2.3.4");

        Assert.Equal(1, _autorizacion.Llamadas);
        Assert.Equal(7, _autorizacion.Campana);
        Assert.Equal("MARIA", r.Autorizo);
        Assert.Equal(1, r.PromesasCanceladas);
        Assert.Equal((500L, (byte)7, 10L, MotivoValido, "PEDRO", "MARIA"), _repositorio.Ultima);
    }

    [Fact]
    public async Task Con_el_permiso_no_pide_clave()
    {
        _usuario.Permisos = ["gestion-nueva", "gestion-anular"];

        var r = await CrearServicio().AnularAsync(10, 500, new SolicitudAnularGestion(MotivoValido, null, null), "ip");

        Assert.Equal(0, _autorizacion.Llamadas);
        Assert.Null(r.Autorizo);
        Assert.Null(_repositorio.Ultima!.Value.Autorizo);
    }

    [Fact]
    public async Task Root_no_pide_clave()
    {
        _usuario.EsRoot = true;
        await CrearServicio().AnularAsync(10, 500, new SolicitudAnularGestion(MotivoValido, null, null), "ip");
        Assert.Equal(0, _autorizacion.Llamadas);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("corto")]
    public async Task Motivo_corto_se_rechaza_sin_gastar_un_intento_del_supervisor(string? motivo)
    {
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().AnularAsync(10, 500, new SolicitudAnularGestion(motivo, "MARIA", "mala"), "ip"));
        Assert.Equal(0, _autorizacion.Llamadas);
        Assert.Null(_repositorio.Ultima);
    }

    [Fact]
    public async Task Motivo_de_mas_de_500_se_rechaza()
    {
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().AnularAsync(10, 500, new SolicitudAnularGestion(new string('x', 501), "MARIA", "x"), "ip"));
    }

    [Fact]
    public async Task Si_la_clave_es_rechazada_no_anula()
    {
        _autorizacion.Rechazar = true;
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().AnularAsync(10, 500, new SolicitudAnularGestion(MotivoValido, "MARIA", "mala"), "ip"));
        Assert.Null(_repositorio.Ultima);
    }

    [Theory]
    [InlineData(0, 500)]
    [InlineData(10, 0)]
    public async Task Ids_invalidos_se_rechazan(long idCuenta, long idGestion)
    {
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().AnularAsync(idCuenta, idGestion, new SolicitudAnularGestion(MotivoValido, "MARIA", "x"), "ip"));
    }

    private sealed class RepositorioFalso : IRepositorioAnulacionGestion
    {
        public (long IdGestion, byte Cartera, long IdCuenta, string Motivo, string Usuario, string? Autorizo)? Ultima { get; private set; }

        public Task<int> AnularAsync(long idGestion, byte idCartera, long idCuenta, string motivo, string usuario, string? autorizo, CancellationToken cancelacion)
        {
            Ultima = (idGestion, idCartera, idCuenta, motivo, usuario, autorizo);
            return Task.FromResult(1);
        }
    }

    private sealed class UsuarioFalso : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 5;
        public int IdUsuario => 50;
        public string Usuario => "PEDRO";
        public int IdCartera => 7;
        public bool EsRoot { get; set; }
        public string Cartera => "CARTERA_PRUEBA";
        public IReadOnlyCollection<string> Perfiles => ["Telefonico"];
        public IReadOnlyCollection<string> Permisos { get; set; } = ["gestion-nueva"];
    }

    private sealed class AutorizacionFalsa : IServicioAutorizacion
    {
        public int Llamadas { get; private set; }
        public byte Campana { get; private set; }
        public bool Rechazar { get; set; }

        public Task<string> AutorizarAsync(string? usuario, string? contrasena, string permiso, byte idCartera, string ip, CancellationToken cancelacion = default)
        {
            Llamadas++;
            Campana = idCartera;
            if (Rechazar) throw new ArgumentException(ServicioAcceso.MensajeInvalido);
            Assert.Equal("gestion-anular", permiso);
            return Task.FromResult((usuario ?? string.Empty).Trim().ToUpperInvariant());
        }
    }
}
