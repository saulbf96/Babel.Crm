using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Rh;

namespace UnoContact.Crm.UnitTests;

/// <summary>
/// Verifica la paridad del Alta con el .exe: la cartera sale de la sesión y el materno es obligatorio.
/// </summary>
public sealed class ServicioEmpleadosTests
{
    private static readonly TimeOnly? Entrada = new TimeOnly(8, 0);
    private static readonly TimeOnly? Salida = new TimeOnly(14, 30);

    [Theory]
    [InlineData(8, 0, 14, 30, 390)]  // horario por defecto: 6 h 30 min
    [InlineData(22, 0, 6, 0, 480)]   // nocturno: cruza la medianoche
    public void Jornada_se_calcula_incluso_cruzando_la_medianoche(int he, int me, int hs, int ms, int minutos)
    {
        Assert.Equal(minutos, ServicioEmpleados.MinutosJornada(new TimeOnly(he, me), new TimeOnly(hs, ms)));
    }

    [Theory]
    [InlineData(9, 0, 9, 0)]    // misma hora
    [InlineData(9, 0, 9, 30)]   // menos de 1 hora
    [InlineData(9, 0, 6, 0)]    // 21 horas: error de dedo (quiso decir 18:00)
    public async Task Horario_invalido_se_rechaza_sin_dar_de_alta(int he, int me, int hs, int ms)
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso());

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AltaAsync(
            new SolicitudAltaEmpleado(14, 1, new TimeOnly(he, me), new TimeOnly(hs, ms), "PRUEBA", "FLUJO", "LOPEZ")));

        Assert.Null(repositorio.SolicitudRecibida);
    }

    [Fact]
    public async Task Alta_sin_horario_se_rechaza()
    {
        var servicio = new ServicioEmpleados(new RepositorioEmpleadosFalso(), new UsuarioActualFalso());

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AltaAsync(
            new SolicitudAltaEmpleado(14, 1, null, Salida, "PRUEBA", "FLUJO", "LOPEZ")));
    }

    [Fact]
    public async Task Alta_usa_la_cartera_de_la_sesion_y_normaliza_nombres()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 7 });

        var resultado = await servicio.AltaAsync(
            new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "  PRUEBA  ", "  FLUJO  ", "  LOPEZ  "));

        Assert.Equal(7, repositorio.IdCarteraRecibido);
        Assert.Equal("ADMIN", repositorio.UsuarioRecibido);
        Assert.Equal("PRUEBA", repositorio.SolicitudRecibida?.Nombre);
        Assert.Equal("FLUJO", repositorio.SolicitudRecibida?.Paterno);
        Assert.Equal("LOPEZ", repositorio.SolicitudRecibida?.Materno);
        Assert.Equal(1, resultado.IdEmpleado);
    }

    [Fact]
    public async Task Alta_sin_materno_se_rechaza_sin_llamar_al_repositorio()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso());

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AltaAsync(
            new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "PRUEBA", "FLUJO", "   ")));

        Assert.Null(repositorio.SolicitudRecibida);
    }

    private static readonly EmpleadoCoincidente Existente =
        new(304, "PRUEBA FLUJO LOPEZ", "EJECUTIVO", true, new DateOnly(2025, 9, 18), "OTRA_CARTERA", false, false, "PFLUJO");

    [Fact]
    public async Task Alta_de_persona_que_ya_existe_no_se_registra_y_regresa_coincidencias()
    {
        var repositorio = new RepositorioEmpleadosFalso { Coincidencias = [Existente] };
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 7 });

        var resultado = await servicio.AltaAsync(new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "Prueba", "Flujo", "Lopez"));

        Assert.Equal(0, resultado.IdEmpleado);
        Assert.Single(resultado.Coincidencias!);
        Assert.Null(repositorio.SolicitudRecibida); // NO se dio de alta
        Assert.Equal((byte)7, repositorio.IdCarteraBusqueda);
    }

    [Fact]
    public async Task Alta_de_homonimo_confirmado_si_se_registra()
    {
        var repositorio = new RepositorioEmpleadosFalso { Coincidencias = [Existente] };
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso());

        var resultado = await servicio.AltaAsync(
            new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "Prueba", "Flujo", "Lopez", ConfirmarHomonimo: true));

        Assert.Equal(1, resultado.IdEmpleado);
        Assert.NotNull(repositorio.SolicitudRecibida);
        Assert.Null(repositorio.IdCarteraBusqueda); // ni siquiera busca
    }

    [Fact]
    public async Task Dar_acceso_usa_la_cartera_de_la_sesion()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 9 });

        await servicio.DarAccesoCarteraAsync(304);

        Assert.Equal((304, (byte)9, "ADMIN"), repositorio.AccesoOtorgado);
    }

    [Fact]
    public async Task Alta_sin_horas_queda_como_no_aplica_horario()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso());

        await servicio.AltaAsync(new SolicitudAltaEmpleado(14, 1, null, null, "PRUEBA", "FLUJO", "LOPEZ"));

        Assert.False(repositorio.SolicitudRecibida!.AplicaHorario);
    }

    [Fact]
    public async Task Root_edita_a_cualquiera_con_la_campana_principal_del_empleado()
    {
        // ROOT está en la campaña 5, el empleado es de SEARS (10): se edita con la 10.
        var repositorio = new RepositorioEmpleadosFalso { Campanas = [new CampanaEmpleado(3, "BAZ_MOVILIDAD", false), new CampanaEmpleado(10, "SEARS", true)] };
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 5, EsRoot = true });

        await servicio.EditarAsync(10, new SolicitudEdicionEmpleado("ANA", "PEREZ", "LOPEZ", 14, 2, new TimeOnly(15, 0), new TimeOnly(21, 30)));

        Assert.Equal((byte)10, repositorio.EdicionCartera);
    }

    [Fact]
    public async Task Editar_usa_la_cartera_de_la_sesion_y_valida_horario()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 5 });

        await servicio.EditarAsync(10, new SolicitudEdicionEmpleado(" ANA ", "PEREZ", "LOPEZ", 14, 2, new TimeOnly(15, 0), new TimeOnly(21, 30)));

        Assert.Equal((byte)5, repositorio.EdicionCartera);
        Assert.Equal("ANA", repositorio.Edicion!.Nombre);
        Assert.True(repositorio.Edicion.AplicaHorario);

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.EditarAsync(10,
            new SolicitudEdicionEmpleado("ANA", "PEREZ", "LOPEZ", 14, 2, new TimeOnly(15, 0), null)));
    }

    [Fact]
    public async Task Historial_de_altas_por_defecto_es_la_semana_actual()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso());
        var hoy = DateOnly.FromDateTime(DateTime.Today);

        await servicio.ConsultarAltasAsync(null, null);

        Assert.Equal(ServicioEmpleados.LunesDe(hoy), repositorio.RangoAltas!.Value.Desde);
        Assert.Equal(DayOfWeek.Monday, repositorio.RangoAltas.Value.Desde.DayOfWeek);
        Assert.Equal(hoy, repositorio.RangoAltas.Value.Hasta);
    }

    [Fact]
    public async Task Historial_de_altas_valida_el_rango()
    {
        var servicio = new ServicioEmpleados(new RepositorioEmpleadosFalso(), new UsuarioActualFalso());
        var hoy = DateOnly.FromDateTime(DateTime.Today);

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.ConsultarAltasAsync(hoy, hoy.AddDays(-1)));   // al revés
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.ConsultarAltasAsync(hoy.AddDays(-400), hoy)); // > 1 año
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.ConsultarAltasAsync(hoy, hoy.AddDays(1)));    // mañana
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.ConsultarAltasAsync(hoy.AddDays(30), hoy.AddDays(60))); // diciembre
    }

    [Fact]
    public async Task Historial_de_altas_permite_un_solo_dia_y_rangos_hacia_atras()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso());
        var hoy = DateOnly.FromDateTime(DateTime.Today);

        await servicio.ConsultarAltasAsync(hoy, hoy);                 // solo hoy
        Assert.Equal((hoy, hoy), repositorio.RangoAltas);
        await servicio.ConsultarAltasAsync(hoy.AddDays(-56), hoy);    // de octubre a hoy
        Assert.Equal((hoy.AddDays(-56), hoy), repositorio.RangoAltas);
    }

    // ---- Multi-campaña (26/11/2026) ----

    [Fact]
    public async Task Multicampana_sin_principal_toma_la_de_la_sesion_si_esta_elegida()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 10 }, carteras: new CarterasFalsas(1, 10));

        await servicio.AltaAsync(new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "PRUEBA", "FLUJO", "LOPEZ",
            Carteras: [1, 10, 1]));

        Assert.Equal(10, repositorio.IdCarteraRecibido);
        Assert.Equal(new byte[] { 1, 10 }, repositorio.SolicitudRecibida?.Carteras); // sin repetidas
        Assert.Equal((byte)10, repositorio.SolicitudRecibida?.CarteraPrincipal);
    }

    [Fact]
    public async Task Multicampana_sin_principal_y_sin_la_de_la_sesion_toma_la_primera()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 7 }, carteras: new CarterasFalsas(1, 10));

        await servicio.AltaAsync(new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "PRUEBA", "FLUJO", "LOPEZ",
            Carteras: [10, 1]));

        Assert.Equal(10, repositorio.IdCarteraRecibido);
    }

    [Fact]
    public async Task Multicampana_principal_que_no_esta_en_las_elegidas_se_rechaza()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso(), carteras: new CarterasFalsas(1, 10));

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AltaAsync(
            new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "PRUEBA", "FLUJO", "LOPEZ",
                Carteras: [1, 10], CarteraPrincipal: 3)));

        Assert.Null(repositorio.SolicitudRecibida);
    }

    [Fact]
    public async Task Multicampana_con_una_campana_sin_acceso_se_rechaza()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso(), carteras: new CarterasFalsas(1));

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AltaAsync(
            new SolicitudAltaEmpleado(14, 1, Entrada, Salida, "PRUEBA", "FLUJO", "LOPEZ",
                Carteras: [1, 10], CarteraPrincipal: 1)));

        Assert.Null(repositorio.SolicitudRecibida);
    }

    // ---- Campañas adicionales en Editar (28/11/2026) ----

    [Fact]
    public async Task Editar_campanas_quita_la_principal_y_limita_el_alcance_a_lo_que_ve()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 1 }, carteras: new CarterasFalsas(1, 3, 7));

        await servicio.EditarAsync(10, new SolicitudEdicionEmpleado("ANA", "PEREZ", "LOPEZ", 14, 2, Entrada, Salida,
            CampanasAdicionales: [1, 3, 3]));

        Assert.Equal(new byte[] { 3 }, repositorio.CampanasGuardadas!.Value.Adicionales);       // sin la principal ni repetidas
        Assert.Equal(new byte[] { 3, 7 }, repositorio.CampanasGuardadas!.Value.Alcance.Order()); // solo lo que ve, sin la principal
    }

    [Fact]
    public async Task Editar_campana_sin_acceso_se_rechaza_sin_guardar()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 1 }, carteras: new CarterasFalsas(1, 3));

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.EditarAsync(10,
            new SolicitudEdicionEmpleado("ANA", "PEREZ", "LOPEZ", 14, 2, Entrada, Salida, CampanasAdicionales: [9])));

        Assert.Null(repositorio.Edicion);
        Assert.Null(repositorio.CampanasGuardadas);
    }

    [Fact]
    public async Task Editar_sin_campanas_no_las_toca()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var servicio = new ServicioEmpleados(repositorio, new UsuarioActualFalso { IdCartera = 1 }, carteras: new CarterasFalsas(1, 3));

        await servicio.EditarAsync(10, new SolicitudEdicionEmpleado("ANA", "PEREZ", "LOPEZ", 14, 2, Entrada, Salida));

        Assert.Null(repositorio.CampanasGuardadas);
    }

    /// <summary>Solo "ve" las carteras indicadas (como cart.USP_CONSULTA_CARTERAS del admin).</summary>
    private sealed class CarterasFalsas(params byte[] visibles) : UnoContact.Crm.Application.Carteras.IServicioCarteras
    {
        public Task<UnoContact.Crm.Application.Catalogos.CarteraDto?> ValidarAsync(byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult(visibles.Contains(idCartera)
                ? new UnoContact.Crm.Application.Catalogos.CarteraDto(idCartera, "C" + idCartera, 1, "CLIENTE", null, null)
                : null);

        public Task<IReadOnlyList<UnoContact.Crm.Application.Catalogos.CarteraDto>> ConsultarAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<UnoContact.Crm.Application.Catalogos.CarteraDto>>(
                visibles.Select(v => new UnoContact.Crm.Application.Catalogos.CarteraDto(v, "C" + v, 1, "CLIENTE", null, null)).ToList());
        public Task<IReadOnlyList<UnoContact.Crm.Application.Carteras.PersonalCartera>> ConsultarPersonalAsync(CancellationToken cancelacion = default) => throw new NotImplementedException();
        /// <summary>Las "visibles" hacen de campañas activas.</summary>
        public Task<IReadOnlyList<UnoContact.Crm.Application.Catalogos.CarteraDto>> ConsultarDestinosAsync(CancellationToken cancelacion = default) =>
            ConsultarAsync(cancelacion);
        public Task<UnoContact.Crm.Application.Carteras.ResultadoAsignacion> AsignarAsync(UnoContact.Crm.Application.Carteras.SolicitudAsignacionPersonal solicitud, CancellationToken cancelacion = default) => throw new NotImplementedException();
        public Task<UnoContact.Crm.Application.Carteras.ResultadoAsignacion> TraerAsync(int idEmpleado, CancellationToken cancelacion = default) => throw new NotImplementedException();
    }

    // ---------- Perfil de acceso en el alta (01/12/2026) ----------
    private sealed class PerfilesFalsos : IRepositorioPerfiles
    {
        // 1 = Gestor (gestión), 3 = Administrador (gestión + bajas).
        public Task<IReadOnlySet<string>> DePerfilAsync(byte idPerfil, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlySet<string>>(idPerfil == 3
                ? new HashSet<string> { "inicio", "gestion-nueva", "bajas" }
                : new HashSet<string> { "inicio", "gestion-nueva" });
        public Task<PermisosBase> DeUsuarioAsync(int idUsuario, CancellationToken cancelacion = default) => throw new NotImplementedException();
        public Task<IReadOnlyList<PerfilAdmin>> ConsultarAsync(CancellationToken cancelacion = default) => throw new NotImplementedException();
        public Task<byte> GuardarAsync(byte? idPerfil, string nombre, string? descripcion, bool activo, string usuario, CancellationToken cancelacion = default) => throw new NotImplementedException();
        public Task GuardarPermisosAsync(byte idPerfil, string claves, string usuario, CancellationToken cancelacion = default) => throw new NotImplementedException();
        public Task EliminarAsync(byte idPerfil, string usuario, CancellationToken cancelacion = default) => throw new NotImplementedException();
    }

    private static SolicitudAltaEmpleado AltaCon(byte? idPerfil) =>
        new(14, 1, Entrada, Salida, "PRUEBA", "PERFIL", "LOPEZ", IdPerfil: idPerfil);

    [Fact]
    public async Task Alta_con_perfil_que_el_actor_tiene_pasa()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var actor = new UsuarioActualFalso { Permisos = ["inicio", "gestion-nueva", "alta-empleados"] };
        await new ServicioEmpleados(repositorio, actor, new PerfilesFalsos()).AltaAsync(AltaCon(1));
        Assert.NotNull(repositorio.SolicitudRecibida);
        Assert.Equal((byte)1, repositorio.SolicitudRecibida!.IdPerfil);
    }

    [Fact]
    public async Task Alta_con_perfil_con_permisos_que_el_actor_no_tiene_se_rechaza()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        var actor = new UsuarioActualFalso { Permisos = ["inicio", "gestion-nueva", "alta-empleados"] }; // no tiene "bajas"
        var e = await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioEmpleados(repositorio, actor, new PerfilesFalsos()).AltaAsync(AltaCon(3)));
        Assert.Contains("no tienes", e.Message);
        Assert.Null(repositorio.SolicitudRecibida);
    }

    [Fact]
    public async Task Root_da_cualquier_perfil()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        await new ServicioEmpleados(repositorio, new UsuarioActualFalso { EsRoot = true }, new PerfilesFalsos()).AltaAsync(AltaCon(3));
        Assert.NotNull(repositorio.SolicitudRecibida);
    }

    [Fact]
    public async Task Alta_sin_acceso_al_sistema_pasa_sin_perfil()
    {
        var repositorio = new RepositorioEmpleadosFalso();
        await new ServicioEmpleados(repositorio, new UsuarioActualFalso(), new PerfilesFalsos()).AltaAsync(AltaCon(null));
        Assert.NotNull(repositorio.SolicitudRecibida);
        Assert.Null(repositorio.SolicitudRecibida!.IdPerfil);
    }

    private static SolicitudEdicionEmpleado CambiaPerfil(byte? idPerfil) =>
        new("ANA", "PEREZ", "LOPEZ", 14, 2, Entrada, Salida, AsignaPerfil: true, IdPerfil: idPerfil);

    [Fact]
    public async Task Editar_cambia_el_perfil_si_tiene_esos_permisos()
    {
        var repositorio = new RepositorioEmpleadosFalso { Destino = (2, false, 1) };
        var actor = new UsuarioActualFalso { Permisos = ["inicio", "gestion-nueva", "bajas", "administrar-permisos"] };
        await new ServicioEmpleados(repositorio, actor, new PerfilesFalsos()).EditarAsync(10, CambiaPerfil(3));
        Assert.Equal((byte)3, repositorio.Edicion!.IdPerfil);
    }

    [Theory]
    [InlineData(2, "gestion-nueva,administrar-permisos")] // el perfil nuevo trae "bajas" y él no
    [InlineData(2, "gestion-nueva,bajas")]                // no puede dar permisos
    [InlineData(1, "gestion-nueva,bajas,administrar-permisos")] // es él mismo
    public async Task Editar_no_cambia_el_perfil(int idUsuarioDestino, string permisos)
    {
        var repositorio = new RepositorioEmpleadosFalso { Destino = (idUsuarioDestino, false, 1) };
        var actor = new UsuarioActualFalso { Permisos = permisos.Split(',') };
        await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioEmpleados(repositorio, actor, new PerfilesFalsos()).EditarAsync(10, CambiaPerfil(3)));
        Assert.Null(repositorio.Edicion);
    }

    private sealed class RepositorioEmpleadosFalso : IRepositorioEmpleados
    {
        public SolicitudEdicionEmpleado? Edicion { get; private set; }

        public (DateOnly Desde, DateOnly Hasta)? RangoAltas { get; private set; }

        public Task<IReadOnlyList<AltaRegistrada>> ConsultarAltasAsync(byte? idCartera, DateOnly desde, DateOnly hasta, CancellationToken cancelacion = default)
        {
            RangoAltas = (desde, hasta);
            return Task.FromResult<IReadOnlyList<AltaRegistrada>>([]);
        }

        public byte? EdicionCartera { get; private set; }

        public (int IdUsuario, bool EsRoot, byte? IdPerfil)? Destino { get; set; }

        public Task<(int IdUsuario, bool EsRoot, byte? IdPerfil)?> PerfilDeEmpleadoAsync(
            int idEmpleado, CancellationToken cancelacion = default) => Task.FromResult(Destino);

        public Task EditarAsync(int idEmpleado, byte idCartera, SolicitudEdicionEmpleado solicitud, string usuario, CancellationToken cancelacion = default)
        {
            Edicion = solicitud;
            EdicionCartera = idCartera;
            return Task.CompletedTask;
        }

        public (IReadOnlyCollection<byte> Adicionales, IReadOnlyCollection<byte> Alcance)? CampanasGuardadas { get; private set; }

        public IReadOnlyList<CampanaEmpleado> Campanas { get; init; } = [];

        public Task<IReadOnlyList<CampanaEmpleado>> CampanasDeEmpleadoAsync(int idEmpleado, CancellationToken cancelacion = default) =>
            Task.FromResult(Campanas);

        public Task GuardarCampanasAsync(int idEmpleado, byte idCartera, IReadOnlyCollection<byte> adicionales, IReadOnlyCollection<byte> alcance, string usuario, CancellationToken cancelacion = default)
        {
            CampanasGuardadas = (adicionales, alcance);
            return Task.CompletedTask;
        }

        public IReadOnlyList<EmpleadoCoincidente> Coincidencias { get; init; } = [];

        public byte? IdCarteraBusqueda { get; private set; }

        public (int, byte, string)? AccesoOtorgado { get; private set; }

        public Task<IReadOnlyList<EmpleadoCoincidente>> BuscarDuplicadosAsync(
            string nombre, string paterno, string materno, byte idCartera, CancellationToken cancelacion = default)
        {
            IdCarteraBusqueda = idCartera;
            return Task.FromResult(Coincidencias);
        }

        public Task DarAccesoCarteraAsync(int idEmpleado, byte idCartera, string usuario, CancellationToken cancelacion = default)
        {
            AccesoOtorgado = (idEmpleado, idCartera, usuario);
            return Task.CompletedTask;
        }

        public byte IdCarteraRecibido { get; private set; }

        public string? UsuarioRecibido { get; private set; }

        public SolicitudAltaEmpleado? SolicitudRecibida { get; private set; }

        public Task<IReadOnlyList<EmpleadoResumen>> ConsultarAsync(
            FiltroEmpleados filtro, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<EmpleadoResumen>>(Array.Empty<EmpleadoResumen>());

        public Task<ResultadoAltaEmpleado> AltaAsync(
            SolicitudAltaEmpleado solicitud,
            byte idCartera,
            string usuario,
            CancellationToken cancelacion = default)
        {
            SolicitudRecibida = solicitud;
            IdCarteraRecibido = idCartera;
            UsuarioRecibido = usuario;
            return Task.FromResult(new ResultadoAltaEmpleado(1, "Alta correcta."));
        }
    }

    private sealed class UsuarioActualFalso : IUsuarioActual
    {
        public bool EstaAutenticado => true;

        public int IdEmpleado => 1;

        public int IdUsuario => 1;

        public string Usuario => "ADMIN";

        public int IdCartera { get; init; } = 7;

        public bool EsRoot { get; init; }

        public IReadOnlyCollection<string> Permisos { get; init; } = [];

        public string Cartera => "BAZ_FRANQUICIA";

        public IReadOnlyCollection<string> Perfiles => ["Administrador"];
    }
}
