using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Adm;
using UnoContact.Crm.Application.Campanas;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.UnitTests;

/// <summary>Carga de asignaciones tipo Cuadre con layout (30/11/2026).</summary>
public sealed class ServicioCargasTests
{
    private static readonly IReadOnlyList<CampoLayout> Layout =
    [
        new(1, "CLIENTE_UNICO", "Cuenta", TiposDato.Texto, DestinosCampo.Llave, true, true),
        new(2, "NOMBRE_CTE", "Nombre", TiposDato.Texto, DestinosCampo.Nombre, false, true),
        new(3, "SALDO_TOTAL", "Saldo", TiposDato.Decimal, DestinosCampo.Saldo, false, true),
        new(4, "TELEFONO1", "Tel 1", TiposDato.Telefono, DestinosCampo.Telefono, false, true),
        new(5, "TELEFONO2", "Tel 2", TiposDato.Telefono, DestinosCampo.Telefono, false, true),
        new(6, "PRODUCTO", "Producto", TiposDato.Texto, DestinosCampo.Adicional, true, true),
        new(7, "FECHA_PAGO", "Fecha de pago", TiposDato.Fecha, DestinosCampo.Adicional, false, true),
        new(8, "VACIA", "Vacía", TiposDato.Texto, DestinosCampo.Ignorar, false, false),
    ];

    private static readonly Dictionary<string, int> Indices =
        Layout.Select((c, i) => (c.Columna, i)).ToDictionary(x => x.Columna, x => x.i, StringComparer.OrdinalIgnoreCase);

    // ------------------------------------------------------------ mapeo de filas
    [Fact]
    public void Fila_completa_se_convierte_con_el_layout()
    {
        var f = MapeadorCarga.Mapear(2, ["1-2-3456-001", " JUAN PEREZ ", "1,250.555", "55 1234 5678", "5512345678", "CREDIMAX", "15/11/2026", "x"], Layout, Indices);

        Assert.Equal(EstadosFila.Valida, f.Estado);
        Assert.Equal("1-2-3456-001", f.NumeroCuenta);
        Assert.Equal("JUAN PEREZ", f.NombreCliente);
        Assert.Equal(1250.56m, f.Saldo);
        Assert.Equal("5512345678", f.Telefonos); // el repetido se quita
        Assert.Equal("""{"PRODUCTO":"CREDIMAX","FECHA_PAGO":"2026-11-15"}""", f.Datos); // lo ignorado no se guarda
        Assert.Null(f.Avisos);
    }

    [Fact]
    public void Dato_con_formato_mal_queda_vacio_con_aviso_y_la_cuenta_si_entra()
    {
        var f = MapeadorCarga.Mapear(3, ["A1", "ANA", "abc", "0", "123", "CONSUMO", "31/02/2026", null], Layout, Indices);

        Assert.Equal(EstadosFila.Valida, f.Estado);
        Assert.Null(f.Saldo);
        Assert.Null(f.Telefonos); // "0" es relleno: sin aviso; "123" es muy corto: aviso
        Assert.Contains("Saldo: \"abc\" no es un número", f.Avisos);
        Assert.Contains("Tel 2: \"123\" no es un teléfono", f.Avisos);
        Assert.Contains("Fecha de pago", f.Avisos);
        Assert.DoesNotContain("Tel 1", f.Avisos);
    }

    [Fact]
    public void Sin_cuenta_se_brinca_y_obligatorio_vacio_se_rechaza()
    {
        var sinCuenta = MapeadorCarga.Mapear(4, ["", "ANA", "10", null, null, "CONSUMO", null, null], Layout, Indices);
        var sinProducto = MapeadorCarga.Mapear(5, ["A2", "ANA", "10", null, null, " ", null, null], Layout, Indices);

        Assert.Equal(EstadosFila.SinCuenta, sinCuenta.Estado);
        Assert.StartsWith("Sin número de cuenta", sinCuenta.Avisos);
        Assert.Equal(EstadosFila.Rechazada, sinProducto.Estado);
        Assert.Equal("A2", sinProducto.NumeroCuenta); // se conserva: la cuenta no se retira
        Assert.Contains("Falta Producto", sinProducto.Avisos);
    }

    [Fact]
    public void Encabezados_deben_coincidir_con_el_layout()
    {
        var iguales = Layout.Select(c => c.Columna.ToLowerInvariant()).Reverse().ToList(); // orden y mayúsculas no importan
        var distintos = Layout.Select(c => c.Columna).Where(c => c != "PRODUCTO").Append("ZONA").ToList();

        Assert.Null(MapeadorCarga.ValidarEncabezados(Layout, iguales, "LEGAL", 2));
        var error = MapeadorCarga.ValidarEncabezados(Layout, distintos, "LEGAL", 2);
        Assert.Contains("Faltan 1: PRODUCTO.", error);
        Assert.Contains("Sobran 1: ZONA.", error);
        Assert.Contains("edita el layout", error);
    }

    // ------------------------------------------------------------ servicio
    [Fact]
    public async Task Solo_se_ofrece_el_proceso_cuadre()
    {
        var servicio = Servicio(new RepositorioFalso(), [["X"]]);

        var procesos = await servicio.ConsultarProcesosAsync();

        Assert.Equal([ServicioCargas.ProcesoCuadre], procesos.Select(p => p.IdProceso));
    }

    [Fact]
    public async Task Archivo_que_no_coincide_se_rechaza_sin_registrar_nada()
    {
        var repo = new RepositorioFalso();
        var servicio = Servicio(repo, [["CLIENTE_UNICO", "OTRA"], ["A1", "x"]]);

        var e = await Assert.ThrowsAsync<ArgumentException>(() => servicio.PrepararAsync(1, Stream.Null, "x.csv"));
        Assert.Contains("no coincide con el layout", e.Message);
        Assert.Null(repo.Filas);
    }

    [Fact]
    public async Task Campana_que_no_ve_el_usuario_se_rechaza()
    {
        var servicio = Servicio(new RepositorioFalso(), [["X"]]);

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.PrepararAsync(9, Stream.Null, "x.csv"));
    }

    [Fact]
    public async Task Archivo_valido_pasa_a_la_temporal_sin_renglones_en_blanco()
    {
        var repo = new RepositorioFalso();
        string?[] encabezados = [.. Layout.Select(c => c.Columna)];
        var servicio = Servicio(repo,
        [
            encabezados,
            ["A1", "ANA", "10", null, null, "CONSUMO", null, null],
            [null, null, null, null, null, null, null, null],
            ["A2", "LUIS", "20", null, null, "TOR", null, null],
        ]);

        await servicio.PrepararAsync(1, Stream.Null, @"C:\ruta\LEGAL.xlsx");

        Assert.Equal(["A1", "A2"], repo.Filas!.Select(f => f.NumeroCuenta));
        Assert.Equal([2, 4], repo.Filas!.Select(f => f.Fila)); // número de fila real del archivo
        Assert.Equal("LEGAL.xlsx", repo.NombreArchivo);
    }

    [Fact]
    public async Task Con_permiso_cambia_cartera_o_root_puede_cargar_a_cualquier_campana()
    {
        // Misma regla que la lista de campañas de la pantalla (antes la lista la mostraba y el servidor la rechazaba).
        string?[] encabezados = [.. Layout.Select(c => c.Columna)];
        IReadOnlyList<IReadOnlyList<string?>> filas = [encabezados, ["A1", "ANA", "10", null, null, "CONSUMO", null, null]];

        var (repoPermiso, repoRoot) = (new RepositorioFalso(), new RepositorioFalso());
        var conPermiso = new ServicioCargas(repoPermiso, new CampanasFalsas(), new CatalogosFalsos(), new LectorFalso(filas),
            new UsuarioFalso { PermisosAsignados = ["cambiar-cartera"] }, new EjecutorFalso(repoPermiso));
        var root = new ServicioCargas(repoRoot, new CampanasFalsas(), new CatalogosFalsos(), new LectorFalso(filas),
            new UsuarioFalso { Root = true }, new EjecutorFalso(repoRoot));

        Assert.Equal("PREPARADA", (await conPermiso.PrepararAsync(14, Stream.Null, "x.csv")).Estatus);
        Assert.Equal("PREPARADA", (await root.PrepararAsync(14, Stream.Null, "x.csv")).Estatus);
        await Assert.ThrowsAsync<ArgumentException>(() => Servicio(new RepositorioFalso(), filas).PrepararAsync(14, Stream.Null, "x.csv"));
    }

    // ------------------------------------------------------------ en segundo plano (02/12/2026)
    private static readonly IReadOnlyList<IReadOnlyList<string?>> UnaCuenta =
        [[.. Layout.Select(c => c.Columna)], ["A1", "ANA", "10", null, null, "CONSUMO", null, null]];

    [Fact]
    public async Task Preparar_contesta_sin_esperar_la_lectura_y_termina_aunque_se_corte_la_peticion()
    {
        var repo = new RepositorioFalso();
        var ejecutor = new EjecutorFalso { Pausado = true };
        using var peticion = new CancellationTokenSource();
        var archivo = new MemoryStream([1]);

        var r = await Servicio(repo, UnaCuenta, ejecutor).PrepararAsync(1, archivo, "x.csv", peticion.Token);

        Assert.Equal(PasosCarga.Leyendo, r.EnProceso);
        Assert.Null(repo.Filas);
        Assert.True(archivo.CanRead); // sigue abierto: lo necesita el segundo plano

        await peticion.CancelAsync(); // el usuario recargó la página
        await ejecutor.ContinuarAsync(repo);

        Assert.Equal(["A1"], repo.Filas!.Select(f => f.NumeroCuenta));
        Assert.Equal("PREPARADA", repo.Estatus);
        Assert.False(archivo.CanRead); // y al terminar se cierra
    }

    [Fact]
    public async Task Archivo_rechazado_se_cierra_y_no_arranca_nada()
    {
        var ejecutor = new EjecutorFalso();
        var archivo = new MemoryStream([1]);
        var soloEncabezados = new List<IReadOnlyList<string?>> { UnaCuenta[0], new string?[] { null, " " } };

        var e = await Assert.ThrowsAsync<ArgumentException>(
            () => Servicio(new RepositorioFalso(), soloEncabezados, ejecutor).PrepararAsync(1, archivo, "x.csv"));

        Assert.Contains("solo encabezados", e.Message);
        Assert.False(archivo.CanRead);
        Assert.Equal(0, ejecutor.Iniciados);
    }

    [Fact]
    public async Task Aplicar_contesta_al_momento_y_no_se_puede_confirmar_ni_cancelar_dos_veces()
    {
        var repo = new RepositorioFalso { Estatus = "PREPARADA" };
        var ejecutor = new EjecutorFalso { Pausado = true };
        var servicio = Servicio(repo, UnaCuenta, ejecutor);

        Assert.Equal(PasosCarga.Aplicando, (await servicio.AplicarAsync(1, false)).EnProceso);
        Assert.Equal(PasosCarga.Aplicando, (await servicio.ConsultarCargaAsync(1)).EnProceso);
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AplicarAsync(1, false));
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.CancelarAsync(1));

        await ejecutor.ContinuarAsync(repo);
        var final = await servicio.ConsultarCargaAsync(1);
        Assert.Null(final.EnProceso);
        Assert.Equal("APLICADA", final.Estatus);
    }

    [Fact]
    public async Task Salida_masiva_sin_confirmar_se_rechaza_al_momento()
    {
        var ejecutor = new EjecutorFalso();
        var repo = new RepositorioFalso { Estatus = "PREPARADA", ActivasAntes = 100, Salen = 31 };

        await Assert.ThrowsAsync<ArgumentException>(() => Servicio(repo, UnaCuenta, ejecutor).AplicarAsync(1, false));
        Assert.Equal(0, ejecutor.Iniciados);
    }

    private static ServicioCargas Servicio(
        RepositorioFalso repo, IReadOnlyList<IReadOnlyList<string?>> filas, EjecutorFalso? ejecutor = null) =>
        new(repo, new CampanasFalsas(), new CatalogosFalsos(), new LectorFalso(filas), new UsuarioFalso(), ejecutor ?? new EjecutorFalso(repo));

    /// <summary>Corre el trabajo al momento, o lo deja en pausa para simular que el servidor sigue ocupado.</summary>
    private sealed class EjecutorFalso(RepositorioFalso? repo = null) : IEjecutorCargas
    {
        private Func<IRepositorioCargas, CancellationToken, Task>? _trabajo;
        private string? _paso;
        public bool Pausado { get; init; }
        public int Iniciados { get; private set; }

        public string? Paso(int idCarga) => _paso;

        public bool Iniciar(int idCarga, string paso, Func<IRepositorioCargas, CancellationToken, Task> trabajo)
        {
            if (_paso is not null) return false;
            Iniciados++;
            (_paso, _trabajo) = (paso, trabajo);
            if (!Pausado) ContinuarAsync(repo!).GetAwaiter().GetResult();
            return true;
        }

        public async Task ContinuarAsync(IRepositorioCargas repo)
        {
            await _trabajo!(repo, CancellationToken.None);
            _paso = null;
        }
    }

    private sealed class RepositorioFalso : IRepositorioCargas
    {
        public IReadOnlyList<FilaCarga>? Filas { get; private set; }
        public string? NombreArchivo { get; private set; }
        public string Estatus { get; set; } = "LEYENDO";
        public int ActivasAntes { get; init; }
        public int Salen { get; init; }

        private ResumenCarga Resumen(int idCarga) =>
            new(idCarga, 1, "LEGAL", "x", Estatus, 1, Filas?.Count ?? 0, ActivasAntes, Filas?.Count ?? 0, 0, 0, Salen, 0, 0, 0, 0, null, null, DateTime.Now, null, null);

        public Task<IReadOnlyList<ProcesoAsignacionDto>> ConsultarProcesosAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<ProcesoAsignacionDto>>(
                [new(1, "CUADRE", null), new(2, "ACTUALIZACION", null), new(3, "RETIRO", null), new(4, "INSERCION / REASIGNACION", null)]);

        public Task<IReadOnlyList<CargaAsignacionResumen>> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<CargaAsignacionResumen>>([]);

        public Task<int> IniciarAsync(byte idCartera, int versionLayout, string nombreArchivo, int idUsuario, string usuario, CancellationToken cancelacion = default)
        {
            NombreArchivo = nombreArchivo;
            return Task.FromResult(1);
        }

        public Task GuardarFilasAsync(int idCarga, IReadOnlyList<FilaCarga> filas, CancellationToken cancelacion = default)
        {
            Filas = filas;
            return Task.CompletedTask;
        }

        public Task<ResumenCarga> PrepararAsync(int idCarga, CancellationToken cancelacion = default)
        {
            Estatus = "PREPARADA";
            return Task.FromResult(Resumen(idCarga));
        }

        public Task<ResumenCarga?> ConsultarCargaAsync(int idCarga, CancellationToken cancelacion = default) => Task.FromResult<ResumenCarga?>(Resumen(idCarga));

        public Task<ResumenCarga> AplicarAsync(int idCarga, bool confirmaSalidaMasiva, int idUsuario, string usuario, CancellationToken cancelacion = default)
        {
            Estatus = "APLICADA";
            return Task.FromResult(Resumen(idCarga));
        }

        public Task RegistrarFallaAsync(int idCarga, string mensaje, CancellationToken cancelacion = default) => Task.CompletedTask;
        public Task LimpiarAbandonadasAsync(CancellationToken cancelacion = default) => Task.CompletedTask;
        public Task CancelarAsync(int idCarga, string usuario, CancellationToken cancelacion = default) => Task.CompletedTask;
        public Task<IReadOnlyList<AvisoCarga>> ConsultarAvisosAsync(int idCarga, CancellationToken cancelacion = default) => throw new NotSupportedException();
    }

    private sealed class CampanasFalsas : IRepositorioCampanas
    {
        public Task<LayoutCampana?> ConsultarLayoutAsync(byte idCartera, int? version, CancellationToken cancelacion = default) =>
            Task.FromResult<LayoutCampana?>(new LayoutCampana(1, true, "MANUAL", null, "T", DateTime.Now, Layout));

        public Task<IReadOnlyList<CampanaAdmin>> ConsultarAsync(CancellationToken cancelacion = default) => throw new NotSupportedException();
        public Task<ResultadoCampana> GuardarAsync(byte? idCartera, SolicitudCampana solicitud, CancellationToken cancelacion = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<VersionLayout>> ConsultarVersionesAsync(byte idCartera, CancellationToken cancelacion = default) => throw new NotSupportedException();
        public Task<ResultadoLayout> GuardarLayoutAsync(byte idCartera, SolicitudLayout solicitud, int idUsuario, string usuario, CancellationToken cancelacion = default) => throw new NotSupportedException();
    }

    private sealed class CatalogosFalsos : IRepositorioCatalogos
    {
        // null = todas las activas (ROOT o con permiso Cambia cartera); con usuario = solo las suyas (la 1).
        public Task<IReadOnlyList<CarteraDto>> ConsultarCarterasAsync(int? idUsuario, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<CarteraDto>>(idUsuario is null
                ? [new CarteraDto(1, "LEGAL", 1, "LEGAL", null, null), new CarteraDto(14, "BANCO_AZTECA_LEGAL", 14, "BANCO_AZTECA_LEGAL", null, null)]
                : [new CarteraDto(1, "LEGAL", 1, "LEGAL", null, null)]);

        public Task<IReadOnlyList<PuestoDto>> ConsultarPuestosAsync(CancellationToken cancelacion = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<DepartamentoDto>> ConsultarDepartamentosAsync(CancellationToken cancelacion = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<SexoDto>> ConsultarSexosAsync(CancellationToken cancelacion = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<TurnoDto>> ConsultarTurnosAsync(CancellationToken cancelacion = default) => throw new NotSupportedException();
    }

    private sealed class LectorFalso(IReadOnlyList<IReadOnlyList<string?>> filas) : ILectorArchivoTabular
    {
        public IEnumerable<IReadOnlyList<string?>> LeerFilas(Stream archivo, string nombreArchivo) => filas;
    }

    private sealed class UsuarioFalso : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 1;
        public int IdUsuario => 1;
        public string Usuario => "PRUEBA";
        public int IdCartera => 1;
        public string Cartera => "LEGAL";
        public IReadOnlyCollection<string> Perfiles => ["Administrador"];
        public IReadOnlyCollection<string> PermisosAsignados { get; init; } = [];
        public IReadOnlyCollection<string> Permisos => PermisosAsignados;
        public bool Root { get; init; }
        public bool EsRoot => Root;
    }
}
