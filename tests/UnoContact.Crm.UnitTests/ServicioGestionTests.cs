using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioGestionTests
{
    [Fact]
    public async Task Consultar_cuentas_usa_la_cartera_de_la_sesion()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(7, 3));

        await servicio.ConsultarCuentasAsync("  cuenta  ");

        Assert.Equal(3, repositorio.IdCartera);
        Assert.Equal("cuenta", repositorio.Texto);
    }

    [Fact]
    public async Task Registrar_gestion_usa_empleado_y_cartera_de_la_sesion()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 5));

        await servicio.RegistrarGestionAsync(new SolicitudGestion(
            IdCuenta: 9,
            IdTipoGestion: 1,
            Comentario: "  Cliente localizado  ",
            IdTelefono: null,
            TelefonoMarcado: "  5544332211  ",
            Inbound: false,
            TiempoLlamadaSegundos: 30,
            TiempoEscrituraSegundos: 20));

        Assert.Equal(5, repositorio.IdCartera);
        Assert.Equal(42, repositorio.IdEmpleado);
        Assert.Equal("Cliente localizado", repositorio.Comentario);
        Assert.Equal("5544332211", repositorio.TelefonoMarcado);
    }

    [Fact]
    public async Task Registrar_promesa_rechaza_monto_cero_antes_de_llamar_al_repositorio()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 1));

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarPromesaAsync(
            new SolicitudPromesa(
                IdCuenta: 1,
                IdGestion: null,
                Monto: 0,
                FechaPromesa: DateOnly.FromDateTime(DateTime.Today),
                LugarPago: null,
                FuenteIngreso: null,
                RazonMora: null,
                Notas: null)));

        Assert.False(repositorio.PromesaRegistrada);
    }

    [Fact]
    public async Task Sin_cartera_activa_no_consulta_cuentas()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(1, 0));

        await Assert.ThrowsAsync<InvalidOperationException>(() => servicio.ConsultarCuentasAsync(null));
        Assert.False(repositorio.Consulto);
    }

    // ---------- Cuenta en uso / revisión antes de guardar (01/12/2026) ----------
    [Fact]
    public async Task Presencia_marca_al_gestor_con_su_cartera_y_desde()
    {
        var repositorio = new RepositorioFalso();
        var desde = new DateTime(2026, 12, 1, 10, 0, 0);
        await new ServicioGestion(repositorio, Usuario(42, 5)).PresenciaAsync(900, desde);

        Assert.Equal(((byte)5, 900L, (int?)42, (DateTime?)desde), repositorio.UltimaPresencia);
    }

    [Fact]
    public async Task Presencia_sin_empleado_solo_consulta_y_no_lo_marca_como_abierta()
    {
        var repositorio = new RepositorioFalso();
        await new ServicioGestion(repositorio, Usuario(0, 5)).PresenciaAsync(900, null);

        Assert.Null(repositorio.UltimaPresencia!.Value.Empleado);
    }

    [Fact]
    public async Task Presencia_de_cuenta_invalida_no_llega_a_la_base()
    {
        var repositorio = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() => new ServicioGestion(repositorio, Usuario(42, 5)).PresenciaAsync(0, null));
        Assert.Null(repositorio.UltimaPresencia);
    }

    [Fact]
    public async Task Liberar_solo_aplica_a_quien_es_empleado()
    {
        var repositorio = new RepositorioFalso();
        await new ServicioGestion(repositorio, Usuario(0, 5)).LiberarAsync(900);
        Assert.Null(repositorio.UltimaLiberada);

        await new ServicioGestion(repositorio, Usuario(42, 5)).LiberarAsync(900);
        Assert.Equal((900L, 42), repositorio.UltimaLiberada);
    }

    [Fact]
    public void Presencia_separa_hora_abiertas_y_gestiones_de_otros_en_orden()
    {
        var ahora = new DateTime(2026, 12, 1, 10, 30, 0);
        var p = PresenciaCuenta.DeFilas(
        [
            ("GESTION", "JPEREZ", ahora.AddMinutes(-2), "PROMESA DE PAGO"),
            ("AHORA", "", ahora, ""),
            ("ABIERTA", "MLOPEZ", ahora.AddMinutes(-5), ""),
            ("GESTION", "MLOPEZ", ahora.AddMinutes(-9), "NO CONTESTA"),
        ]);

        Assert.Equal(ahora, p.Ahora);
        Assert.Equal("MLOPEZ", Assert.Single(p.Abierta).Usuario);
        Assert.Equal(["NO CONTESTA", "PROMESA DE PAGO"], p.GestionesDesde.Select(g => g.Resultado));
    }

    private static UsuarioFalso Usuario(int idEmpleado, int idCartera) =>
        new(idEmpleado, idCartera);

    private sealed class UsuarioFalso(int idEmpleado, int idCartera) : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado { get; } = idEmpleado;
        public int IdUsuario => 1;
        public string Usuario => "ASESOR";
        public int IdCartera { get; } = idCartera;
        public string Cartera => "BANCO_AZTECA";
        public IReadOnlyCollection<string> Perfiles => ["Gestor"];
        public IReadOnlyCollection<string> Permisos { get; init; } = ["herramientas-calculadora"];
    }

    // ---------- Negociación (03/12/2026): la promesa es su primer pago ----------
    private static readonly DateOnly Hoy = DateOnly.FromDateTime(DateTime.Today);

    private static SolicitudPromesa ConNegociacion(
        decimal descuento = 20, string frecuencia = "MENSUAL", decimal monto = 40, int diasSegundo = 30, decimal segundo = 40) =>
        new(10, 1, monto, Hoy, null, null, "DESEMPLEO", null, new SolicitudNegociacion(
            100, descuento, frecuencia, [new(1, Hoy, 40), new(2, Hoy.AddDays(diasSegundo), segundo)]));

    [Theory]
    [InlineData(0)]
    [InlineData(20)]
    [InlineData(99.99)] // sin tope
    public async Task Negociacion_acepta_el_descuento_que_ponga_el_gestor(double descuento)
    {
        var repositorio = new RepositorioFalso();
        await new ServicioGestion(repositorio, Usuario(42, 5)).RegistrarPromesaAsync(ConNegociacion((decimal)descuento));
        Assert.True(repositorio.PromesaRegistrada);
    }

    [Fact]
    public async Task Negociacion_rechaza_lo_imposible()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 5));
        foreach (var mala in new[]
        {
            ConNegociacion(descuento: 100), ConNegociacion(descuento: -1), ConNegociacion(frecuencia: "DIARIO"),
            ConNegociacion(monto: 30), ConNegociacion(diasSegundo: 0), ConNegociacion(segundo: 0),
            ConNegociacion() with { Negociacion = new SolicitudNegociacion(100, 20, "MENSUAL", []) },
            ConNegociacion() with { Negociacion = ConNegociacion().Negociacion! with { Saldo = 0 } },
        })
            await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarPromesaAsync(mala));
        Assert.False(repositorio.PromesaRegistrada);
    }

    [Fact]
    public async Task Negociar_pide_el_permiso_pero_la_promesa_sola_no()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, new UsuarioFalso(42, 5) { Permisos = ["gestion-nueva"] });
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarPromesaAsync(ConNegociacion()));
        await servicio.RegistrarPromesaAsync(ConNegociacion() with { Negociacion = null });
        Assert.True(repositorio.PromesaRegistrada);
    }

    [Fact]
    public async Task Caratula_usa_la_campana_de_la_sesion_y_valida_la_cuenta()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 5));

        var datos = await servicio.ConsultarDatosCampanaAsync(10);

        Assert.Equal("Producto", datos[0].Etiqueta);
        Assert.Equal((byte)5, repositorio.CarteraDatos);
        await Assert.ThrowsAnyAsync<ArgumentException>(() => servicio.ConsultarDatosCampanaAsync(0));
    }

    [Theory]
    [InlineData(0.49, 1)]   // monto menor al mínimo
    [InlineData(100, -1)]   // fecha en el pasado
    [InlineData(100, 31)]   // más de 30 días
    public async Task Promesa_aplica_las_reglas_de_babel(double monto, int dias)
    {
        var servicio = new ServicioGestion(new RepositorioFalso(), Usuario(42, 5));
        var fecha = DateOnly.FromDateTime(DateTime.Today).AddDays(dias);

        await Assert.ThrowsAnyAsync<ArgumentException>(() =>
            servicio.RegistrarPromesaAsync(new SolicitudPromesa(10, null, (decimal)monto, fecha, null, null, null, null)));
    }

    [Fact]
    public async Task Productividad_es_del_empleado_de_la_sesion_y_ceros_sin_empleado()
    {
        var repo = new RepositorioFalso();
        var conEmpleado = await new ServicioGestion(repo, Usuario(42, 5)).ConsultarProductividadAsync();
        var sinEmpleado = await new ServicioGestion(new RepositorioFalso(), Usuario(0, 5)).ConsultarProductividadAsync();

        Assert.Equal(42, repo.EmpleadoProductividad);
        Assert.Equal(5, conEmpleado.Gestiones);
        Assert.Equal(0, sinEmpleado.Gestiones);
    }

    private sealed class RepositorioFalso : IRepositorioGestion
    {
        public byte IdCartera { get; private set; }
        public int IdEmpleado { get; private set; }
        public string? Texto { get; private set; }
        public string? Comentario { get; private set; }
        public string? TelefonoMarcado { get; private set; }
        public bool Consulto { get; private set; }
        public bool PromesaRegistrada { get; private set; }

        public ReglasCampana? Reglas { get; set; }

        public Task<IReadOnlyList<TipoGestionDto>> ConsultarTiposAsync(byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<TipoGestionDto>>([]);

        public Task<ReglasCampana?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult(Reglas);

        public Task<IReadOnlyList<CuentaResumen>> ConsultarCuentasAsync(
            byte idCartera, string? texto, CancellationToken cancelacion = default)
        {
            Consulto = true;
            IdCartera = idCartera;
            Texto = texto;
            return Task.FromResult<IReadOnlyList<CuentaResumen>>([]);
        }

        public Task<ResultadoCuenta> CrearCuentaAsync(
            SolicitudCuenta solicitud, byte idCartera, int? idEmpleado, string usuario,
            CancellationToken cancelacion = default) =>
            Task.FromResult(new ResultadoCuenta(1, "Cuenta capturada."));

        public Task<CuentaDetalle?> ConsultarCuentaAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<CuentaDetalle?>(null);

        public Task<IReadOnlyList<TelefonoResumen>> ConsultarTelefonosAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<TelefonoResumen>>([]);

        public byte? CarteraDatos { get; private set; }

        public Task<IReadOnlyList<DatoCampana>> ConsultarDatosCampanaAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default)
        {
            CarteraDatos = idCartera;
            return Task.FromResult<IReadOnlyList<DatoCampana>>([new DatoCampana(1, "Producto", "TEXTO", "CREDIMAX")]);
        }

        public Task<ResultadoOperacion> RegistrarTelefonoAsync(
            SolicitudTelefono solicitud, byte idCartera, long idCuenta, string usuario,
            CancellationToken cancelacion = default) =>
            Task.FromResult(new ResultadoOperacion(1, "Teléfono capturado."));

        public Task<IReadOnlyList<GestionResumen>> ConsultarGestionesAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<GestionResumen>>([]);

        public Task<ResultadoOperacion> RegistrarGestionAsync(
            SolicitudGestion solicitud, byte idCartera, int idEmpleado, string usuario,
            CancellationToken cancelacion = default)
        {
            IdCartera = idCartera;
            IdEmpleado = idEmpleado;
            Comentario = solicitud.Comentario;
            TelefonoMarcado = solicitud.TelefonoMarcado;
            return Task.FromResult(new ResultadoOperacion(1, "Gestión registrada."));
        }

        public Task<IReadOnlyList<PromesaResumen>> ConsultarPromesasAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<PromesaResumen>>([]);

        public Task<ResultadoOperacion> RegistrarPromesaAsync(
            SolicitudPromesa solicitud, byte idCartera, int idEmpleado, string usuario,
            CancellationToken cancelacion = default)
        {
            PromesaRegistrada = true;
            return Task.FromResult(new ResultadoOperacion(1, "Promesa registrada."));
        }

        public Task<IReadOnlyList<DemograficoResumen>> ConsultarDemograficosAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<DemograficoResumen>>([]);

        public Task<IReadOnlyList<OpcionGestion>> ConsultarOpcionesAsync(byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<OpcionGestion>>([new OpcionGestion("LUGAR_PAGO", "Sucursal")]);

        public int? EmpleadoProductividad { get; private set; }

        public (byte Cartera, long Cuenta, int? Empleado, DateTime? Desde)? UltimaPresencia { get; private set; }
        public (long Cuenta, int Empleado)? UltimaLiberada { get; private set; }

        public Task<PresenciaCuenta> PresenciaAsync(byte idCartera, long idCuenta, int? idEmpleado, string usuario, DateTime? desde, CancellationToken cancelacion = default)
        {
            UltimaPresencia = (idCartera, idCuenta, idEmpleado, desde);
            return Task.FromResult(new PresenciaCuenta(DateTime.Now, [], []));
        }

        public Task LiberarAsync(long idCuenta, int idEmpleado, CancellationToken cancelacion = default)
        {
            UltimaLiberada = (idCuenta, idEmpleado);
            return Task.CompletedTask;
        }

        public Task<ProductividadDia> ConsultarProductividadAsync(byte idCartera, int idEmpleado, CancellationToken cancelacion = default)
        {
            EmpleadoProductividad = idEmpleado;
            return Task.FromResult(new ProductividadDia(5, 3, 2, 1, 1500, 120));
        }
    }
}
