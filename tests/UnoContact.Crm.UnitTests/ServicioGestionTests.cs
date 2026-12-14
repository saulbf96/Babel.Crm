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

    // 12/12/2026: ROOT (sin empleado) al guardar gestión daba error 500. Ahora 400 con el porqué y no llega a la base.
    [Fact]
    public async Task Root_sin_empleado_no_guarda_gestion_y_dice_por_que()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(0, 5));

        var e = await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarGestionAsync(new SolicitudGestion(
            IdCuenta: 9, IdTipoGestion: 1, Comentario: "x", IdTelefono: null, TelefonoMarcado: "5544332211",
            Inbound: false, TiempoLlamadaSegundos: 0, TiempoEscrituraSegundos: 0)));
        Assert.Equal(ServicioGestion.SinEmpleado, e.Message);
        Assert.Equal(0, repositorio.IdEmpleado);
    }

    [Fact]
    public async Task Registrar_telefono_guarda_solo_los_10_digitos_y_de_quien_es()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 5));

        await servicio.RegistrarTelefonoAsync(9, new("55 1234-5678", null, null, "GESTOR", new("REFERIDO", "Laura", "Hermano(a)")));

        Assert.Equal("5512345678", repositorio.Telefono!.Numero);
        Assert.Equal(new DeQuienTelefono("REFERIDO", "LAURA", "Hermano(a)"), repositorio.Telefono.DeQuien);
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarTelefonoAsync(9, new("12345", null, null, null)));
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
                Notas: null,
                IdTipoGestion: Parcial)));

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
        public IReadOnlyCollection<string> Permisos { get; init; } = ["gestion-negociar"];
    }

    // ---------- Negociación (03/12/2026): la promesa es su primer pago ----------
    private static readonly DateOnly Hoy = DateOnly.FromDateTime(DateTime.Today);

    private static SolicitudPromesa ConNegociacion(
        decimal descuento = 20, string frecuencia = "MENSUAL", decimal monto = 40, int diasSegundo = 30, decimal segundo = 40) =>
        new(10, 1, monto, Hoy, null, null, "DESEMPLEO", null, new SolicitudNegociacion(
            100, descuento, frecuencia, [new(1, Hoy, 40), new(2, Hoy.AddDays(diasSegundo), segundo)]),
            descuento == 0 ? Plan : Descuento);

    // ---------- Árbol: cada opción lleva su propia regla ----------
    private const int Parcial = 34, Plan = 33, Recurrente = 35, Total = 36, Descuento = 37, Diez = 38, Recado = 15;
    private static readonly string[] Todas = ["SEMANAL", "QUINCENAL", "MENSUAL"];
    private static readonly TipoGestionDto[] Arbol =
    [
        new(1, null, "SEGUIMIENTO", "TITULAR"),
        new(3, null, "REPORTE DE PAGO", "TITULAR", Accion: "PAGO"),
        new(2, null, "PROMESA DE PAGO", "TITULAR"),
        Promesa(Plan, "PLAN", new("LIBRE", "OPCIONAL", 1, 60, Todas)),
        Promesa(Parcial, "PARCIAL", new()),
        Promesa(Recurrente, "RECURRENTE", new("LIBRE", "NO", 2, 60, Todas)),
        Promesa(Total, "LIQUIDACIÓN TOTAL", new("SALDO")),
        Promesa(Descuento, "CON DESCUENTO", new("SALDO", "OPCIONAL", 1, 60, Todas, 99.99m)),
        Promesa(Diez, "BUEN FIN", new("SALDO", "OBLIGATORIO", 1, 3, ["MENSUAL"], 10, LugarPago: "OBLIGATORIO", RazonMora: "NO")),
        new(Recado, null, "RECADO", "TERCERO", Campos: [new("Parentesco", "LISTA", true, ["Mamá", "Otro"]), new("Dejó fecha", "FECHA")]),
    ];

    private static TipoGestionDto Promesa(int id, string nombre, ReglaPromesa regla) => new(id, 2, nombre, "TITULAR", Accion: "PROMESA", Regla: regla);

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
        await servicio.RegistrarPromesaAsync(ConNegociacion() with { Negociacion = null, IdTipoGestion = Parcial });
        await servicio.RegistrarPromesaAsync(ConNegociacion(descuento: 0)); // plan sin descuento: tampoco
        Assert.True(repositorio.PromesaRegistrada);
    }

    // ---------- Árbol de tipificación (03/12/2026) ----------
    [Fact]
    public async Task Cada_promesa_se_revisa_con_la_regla_de_su_opcion()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 5));
        var sola = ConNegociacion() with { Negociacion = null };
        var plan = ConNegociacion(descuento: 0);
        var diez = new SolicitudPromesa(10, 1, 40, Hoy, "OXXO", null, null, null,
            new SolicitudNegociacion(100, 10, "MENSUAL", [new(0, Hoy, 40), new(1, Hoy.AddDays(30), 50)]), Diez);
        var mensajes = new (SolicitudPromesa Mala, string Mensaje)[]
        {
            (sola with { IdTipoGestion = 0 }, "ya no está disponible"),
            (sola with { IdTipoGestion = 999 }, "ya no está disponible"),
            (sola with { IdTipoGestion = 2 }, "siguiente nivel"),
            (sola with { IdTipoGestion = 1 }, "no pide promesa"),
            (sola with { IdTipoGestion = Recurrente }, "Captura los pagos"),
            (sola with { IdTipoGestion = Parcial, RazonMora = " " }, "razón de mora"),
            (plan with { IdTipoGestion = Parcial }, "de un solo pago"),
            (plan with { IdTipoGestion = Total }, "de un solo pago"),
            (ConNegociacion() with { IdTipoGestion = Plan }, "no lleva descuento"),
            (diez with { Negociacion = diez.Negociacion! with { PorcentajeDescuento = 10.01m } }, "máximo es de 10 %"),
            (diez with { Negociacion = diez.Negociacion! with { Frecuencia = "SEMANAL" } }, "cada cuándo"),
            (diez with { Negociacion = diez.Negociacion! with { Pagos = [new(1, Hoy, 40), new(2, Hoy.AddDays(30), 50)] } }, "pago inicial"),
            (diez with { LugarPago = null }, "dónde va a pagar"),
        };
        foreach (var (mala, mensaje) in mensajes)
            Assert.Contains(mensaje, (await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarPromesaAsync(mala))).Message);
        Assert.False(repositorio.PromesaRegistrada);

        foreach (var buena in new[] { sola with { IdTipoGestion = Parcial }, sola with { IdTipoGestion = Total }, plan with { IdTipoGestion = Recurrente }, ConNegociacion(), diez })
            await servicio.RegistrarPromesaAsync(buena);
        Assert.Equal(("BUEN FIN", true), repositorio.UltimaPromesa);
        await servicio.RegistrarPromesaAsync(plan);
        Assert.Equal(("PLAN", false), repositorio.UltimaPromesa);
    }

    [Fact]
    public async Task Las_preguntas_de_la_opcion_se_revisan_y_se_guardan()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 5));
        SolicitudGestion Con(params RespuestaCampo[] r) => new(10, Recado, "X", null, null, false, null, null, Respuestas: r);

        foreach (var mala in new[] { Con(), Con(new RespuestaCampo("Parentesco", "Vecina")), Con(new("Parentesco", "Mamá"), new("Dejó fecha", "31/12/2026")) })
            await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarGestionAsync(mala));
        Assert.Null(repositorio.Datos);

        // Lo que no es pregunta de la opción no se guarda; lo opcional puede ir vacío.
        await servicio.RegistrarGestionAsync(Con(new("parentesco", " mamá "), new("Dejó fecha", ""), new("Otra cosa", "x")));
        Assert.Equal([new DatoGestion(1, "Parentesco", "LISTA", "Mamá")], repositorio.Datos!);
    }

    [Theory]
    [InlineData("NUMERO", "12.5", true)]
    [InlineData("NUMERO", "1e5", false)]
    [InlineData("DINERO", "10.50", true)]
    [InlineData("DINERO", "10.505", false)]
    [InlineData("DINERO", "-1", false)]
    [InlineData("SINO", "Sí", true)]
    [InlineData("SINO", "quizá", false)]
    public void Respuesta_segun_lo_que_se_contesta(string tipo, string valor, bool bien)
    {
        IReadOnlyList<DatoGestion> Contestar() => CampoGestion.Contestar([new("P", tipo)], [new("P", valor)]);
        if (bien) Assert.Equal(valor, Contestar()[0].Valor);
        else Assert.Throws<ArgumentException>(Contestar);
    }

    [Fact]
    public async Task Pago_reportado_revisa_monto_dia_y_medio()
    {
        var repositorio = new RepositorioFalso();
        var servicio = new ServicioGestion(repositorio, Usuario(42, 5));
        SolicitudGestion Con(decimal monto, int dias, string? medio) =>
            new(10, 3, "PAGO", null, null, false, null, null, null, new SolicitudPagoReportado(monto, Hoy.AddDays(dias), medio));

        foreach (var mala in new[] { Con(0, 0, "SPEI"), Con(10.005m, 0, "SPEI"), Con(10, 1, "SPEI"), Con(10, -63, "SPEI"), Con(10, 0, " ") })
            await Assert.ThrowsAsync<ArgumentException>(() => servicio.RegistrarGestionAsync(mala));
        Assert.Null(repositorio.Pago);

        await servicio.RegistrarGestionAsync(Con(10, -62, " SPEI "));
        Assert.Equal(new SolicitudPagoReportado(10, Hoy.AddDays(-62), "SPEI"), repositorio.Pago);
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
            servicio.RegistrarPromesaAsync(new SolicitudPromesa(10, null, (decimal)monto, fecha, null, null, "DESEMPLEO", null, null, Parcial)));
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
        public SolicitudPagoReportado? Pago { get; private set; }

        public Task<IReadOnlyList<PagoReportadoResumen>> ConsultarPagosReportadosAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<PagoReportadoResumen>>([]);

        public ReglasCampana? Reglas { get; set; }

        public Task<IReadOnlyList<TipoGestionDto>> ConsultarTiposAsync(byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<TipoGestionDto>>(Arbol);

        public IReadOnlyList<DatoGestion>? Datos { get; private set; }
        public (string Tipo, bool CuadraSaldo)? UltimaPromesa { get; private set; }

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
            CancellationToken cancelacion = default)
        {
            Telefono = solicitud;
            return Task.FromResult(new ResultadoOperacion(1, "Teléfono capturado."));
        }

        public SolicitudTelefono? Telefono { get; private set; }

        public Task<ResultadoOperacion> EditarTelefonoAsync(
            DeQuienTelefono? deQuien, byte idCartera, long idCuenta, long idTelefono, string usuario,
            CancellationToken cancelacion = default) =>
            Task.FromResult(new ResultadoOperacion(idTelefono, "Teléfono actualizado."));

        public Task<IReadOnlyList<GestionResumen>> ConsultarGestionesAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<GestionResumen>>([]);

        public Task<ResultadoOperacion> RegistrarGestionAsync(
            SolicitudGestion solicitud, IReadOnlyList<DatoGestion> datos, byte idCartera, int idEmpleado, string usuario,
            CancellationToken cancelacion = default)
        {
            IdCartera = idCartera;
            IdEmpleado = idEmpleado;
            Comentario = solicitud.Comentario;
            TelefonoMarcado = solicitud.TelefonoMarcado;
            Pago = solicitud.Pago;
            Datos = datos;
            return Task.FromResult(new ResultadoOperacion(1, "Gestión registrada."));
        }

        public Task<IReadOnlyList<PromesaResumen>> ConsultarPromesasAsync(
            byte idCartera, long idCuenta, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<PromesaResumen>>([]);

        public Task<ResultadoOperacion> RegistrarPromesaAsync(
            SolicitudPromesa solicitud, string tipoPromesa, bool cuadraSaldo, byte idCartera, int idEmpleado, string usuario,
            CancellationToken cancelacion = default)
        {
            PromesaRegistrada = true;
            UltimaPromesa = (tipoPromesa, cuadraSaldo);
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
