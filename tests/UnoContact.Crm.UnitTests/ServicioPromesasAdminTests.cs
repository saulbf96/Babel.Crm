using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Promesas;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioPromesasAdminTests
{
    private const string MotivoValido = "El cliente cambió la fecha de pago.";

    private readonly RepositorioFalso _repositorio = new();
    private readonly UsuarioFalso _usuario = new();
    private readonly AutorizacionFalsa _autorizacion = new();

    private ServicioPromesasAdmin CrearServicio() => new(_repositorio, _usuario, _autorizacion);

    [Fact]
    public async Task Cancelar_usa_la_campana_y_el_usuario_de_la_sesion_y_recorta_el_motivo()
    {
        await CrearServicio().CancelarAsync(40, new SolicitudCancelarPromesa("  " + MotivoValido + "  "));

        Assert.Equal(40, _repositorio.IdPromesa);
        Assert.Equal((byte)7, _repositorio.Cartera);
        Assert.Equal("ADMIN", _repositorio.Usuario);
        Assert.Equal(MotivoValido, _repositorio.Motivo);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("corto")]
    public async Task Cancelar_sin_motivo_suficiente_se_rechaza(string? motivo)
    {
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().CancelarAsync(40, new SolicitudCancelarPromesa(motivo)));
        Assert.Null(_repositorio.IdPromesa);
    }

    [Fact]
    public async Task Motivo_demasiado_largo_se_rechaza()
    {
        var largo = new string('x', ServicioPromesasAdmin.MotivoMaximo + 1);
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().CancelarAsync(40, new SolicitudCancelarPromesa(largo)));
        Assert.Null(_repositorio.IdPromesa);
    }

    [Fact]
    public async Task Cancelar_sin_promesa_se_rechaza()
    {
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().CancelarAsync(0, new SolicitudCancelarPromesa(MotivoValido)));
        Assert.Null(_repositorio.IdPromesa);
    }

    [Fact]
    public async Task Root_consulta_y_cancela_en_todas_las_campanas()
    {
        _usuario.EsRoot = true;

        await CrearServicio().ConsultarAsync(EstatusPromesa.Activas, TipoRegistro.Todo, null);
        Assert.Null(_repositorio.Cartera);

        await CrearServicio().CancelarAsync(40, new SolicitudCancelarPromesa(MotivoValido));
        Assert.Null(_repositorio.Cartera);
    }

    [Fact]
    public async Task Consultar_manda_filtro_y_texto_recortado_vacio_como_null()
    {
        await CrearServicio().ConsultarAsync(EstatusPromesa.Canceladas, TipoRegistro.Negociaciones, "  juan ");
        Assert.Equal(EstatusPromesa.Canceladas, _repositorio.Estatus);
        Assert.Equal(TipoRegistro.Negociaciones, _repositorio.Tipo);
        Assert.Equal("juan", _repositorio.Texto);
        Assert.Equal((byte)7, _repositorio.Cartera);

        await CrearServicio().ConsultarAsync(EstatusPromesa.Todas, TipoRegistro.Todo, "   ");
        Assert.Null(_repositorio.Texto);
    }

    [Fact]
    public async Task Sin_campana_activa_no_consulta()
    {
        _usuario.IdCartera = 0;
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            CrearServicio().ConsultarAsync(EstatusPromesa.Activas, TipoRegistro.Todo, null));
    }

    [Fact]
    public async Task Gestor_sin_permiso_cancela_con_la_clave_de_quien_autoriza()
    {
        var r = await CrearServicio().CancelarDesdeGestionAsync(
            10, 40, new SolicitudCancelarDesdeGestion(MotivoValido, "maria", "Clave123"), "1.1.1.1");

        Assert.Equal("MARIA", r.Autorizo);
        Assert.Equal(1, _autorizacion.Llamadas);
        Assert.Equal((byte)7, _autorizacion.Campana);
        Assert.Equal("MARIA", _repositorio.Autorizo);
        Assert.Equal("ADMIN", _repositorio.Usuario);      // quién lo pidió
        Assert.Equal(10, _repositorio.CuentaAbierta);     // debe ser de la cuenta abierta
        Assert.Equal(40, _repositorio.IdPromesa);
    }

    [Fact]
    public async Task Quien_tiene_el_permiso_cancela_desde_gestion_sin_pedir_clave()
    {
        _usuario.Permisos = ["gestion-nueva", "promesas"];

        var r = await CrearServicio().CancelarDesdeGestionAsync(
            10, 40, new SolicitudCancelarDesdeGestion(MotivoValido, null, null), "1.1.1.1");

        Assert.Null(r.Autorizo);
        Assert.Equal(0, _autorizacion.Llamadas);
        Assert.Equal(40, _repositorio.IdPromesa);
    }

    [Fact]
    public async Task Si_no_autoriza_no_se_cancela()
    {
        _autorizacion.Rechazar = true;

        await Assert.ThrowsAsync<ArgumentException>(() => CrearServicio().CancelarDesdeGestionAsync(
            10, 40, new SolicitudCancelarDesdeGestion(MotivoValido, "maria", "mal"), "1.1.1.1"));
        Assert.Null(_repositorio.IdPromesa);
    }

    [Fact]
    public async Task Motivo_corto_se_rechaza_antes_de_gastar_un_intento_del_supervisor()
    {
        await Assert.ThrowsAsync<ArgumentException>(() => CrearServicio().CancelarDesdeGestionAsync(
            10, 40, new SolicitudCancelarDesdeGestion("corto", "maria", "Clave123"), "1.1.1.1"));
        Assert.Equal(0, _autorizacion.Llamadas);
        Assert.Null(_repositorio.IdPromesa);
    }

    [Fact]
    public async Task Cancelar_negociacion_de_babel_usa_la_campana_y_valida_el_motivo()
    {
        await Assert.ThrowsAsync<ArgumentException>(() =>
            CrearServicio().CancelarNegociacionAsync(6, new SolicitudCancelarPromesa("corto")));
        Assert.Null(_repositorio.IdNegociacion);

        await CrearServicio().CancelarNegociacionAsync(6, new SolicitudCancelarPromesa(" " + MotivoValido));
        Assert.Equal(6, _repositorio.IdNegociacion);
        Assert.Equal((byte)7, _repositorio.Cartera);
        Assert.Equal(MotivoValido, _repositorio.Motivo);
        Assert.Null(_repositorio.IdPromesa); // no toca promesas
    }

    private sealed class UsuarioFalso : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 0;
        public int IdUsuario => 99;
        public string Usuario => "ADMIN";
        public int IdCartera { get; set; } = 7;
        public bool EsRoot { get; set; }
        public string Cartera => "CARTERA_PRUEBA";
        public IReadOnlyCollection<string> Perfiles => ["Administrador"];
        public IReadOnlyCollection<string> Permisos { get; set; } = ["gestion-nueva"];
    }

    private sealed class AutorizacionFalsa : IServicioAutorizacion
    {
        public int Llamadas { get; private set; }
        public string? Usuario { get; private set; }
        public byte Campana { get; private set; }
        public bool Rechazar { get; set; }

        public Task<string> AutorizarAsync(string? usuario, string? contrasena, string permiso, byte idCartera, string ip, CancellationToken cancelacion = default)
        {
            Llamadas++;
            Usuario = usuario;
            Campana = idCartera;
            if (Rechazar) throw new ArgumentException(ServicioAcceso.MensajeInvalido);
            Assert.Equal("promesas", permiso);
            return Task.FromResult("MARIA");
        }
    }

    private sealed class RepositorioFalso : IRepositorioPromesasAdmin
    {
        public byte? Cartera { get; private set; }
        public EstatusPromesa? Estatus { get; private set; }
        public TipoRegistro? Tipo { get; private set; }
        public long? IdNegociacion { get; private set; }
        public string? Texto { get; private set; }
        public long? IdPromesa { get; private set; }
        public string? Motivo { get; private set; }
        public string? Usuario { get; private set; }
        public string? Autorizo { get; private set; }
        public long? CuentaAbierta { get; private set; }

        public Task<IReadOnlyList<PromesaAdmin>> ConsultarAsync(byte? idCartera, EstatusPromesa estatus, TipoRegistro tipo, string? texto, CancellationToken cancelacion)
        {
            Cartera = idCartera;
            Estatus = estatus;
            Tipo = tipo;
            Texto = texto;
            return Task.FromResult<IReadOnlyList<PromesaAdmin>>([]);
        }

        public Task CancelarAsync(long idPromesa, byte? idCartera, string motivo, string usuario, string? autorizo, long? idCuentaAbierta, CancellationToken cancelacion)
        {
            Autorizo = autorizo;
            CuentaAbierta = idCuentaAbierta;
            IdPromesa = idPromesa;
            Cartera = idCartera;
            Motivo = motivo;
            Usuario = usuario;
            return Task.CompletedTask;
        }

        public Task CancelarNegociacionAsync(long idNegociacion, byte? idCartera, string motivo, string usuario, CancellationToken cancelacion)
        {
            IdNegociacion = idNegociacion;
            Cartera = idCartera;
            Motivo = motivo;
            Usuario = usuario;
            return Task.CompletedTask;
        }
    }
}
