using UnoContact.Crm.Application.Configuracion;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioConfiguracionTests
{
    [Theory]
    [InlineData(null, 15)]
    [InlineData("   ", 15)]
    [InlineData("Break", 0)]
    [InlineData("Break", 241)]
    public async Task Guardar_receso_invalido_no_llega_a_la_base(string? nombre, int minutos)
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioConfiguracion(repo);

        await Assert.ThrowsAsync<ArgumentException>(() =>
            servicio.GuardarTipoRecesoAsync(new SolicitudTipoReceso(null, nombre, minutos)));
        Assert.Equal(0, repo.Guardados);
    }

    [Fact]
    public async Task Guardar_receso_limpia_el_nombre_y_regresa_la_lista()
    {
        var repo = new RepositorioFalso();
        var lista = await new ServicioConfiguracion(repo)
            .GuardarTipoRecesoAsync(new SolicitudTipoReceso(null, "  Junta  ", 20));

        Assert.Equal("Junta", repo.UltimoNombre);
        Assert.Single(lista);
    }

    [Theory]
    [InlineData("OTRA", "Sucursal")]
    [InlineData(null, "Sucursal")]
    [InlineData("LUGAR_PAGO", "  ")]
    public async Task Guardar_opcion_invalida_no_llega_a_la_base(string? tipo, string nombre)
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioConfiguracion(repo).GuardarOpcionAsync(new SolicitudOpcionGestion(null, tipo, nombre)));
        Assert.Equal(0, repo.Guardados);
    }

    [Fact]
    public async Task Guardar_opcion_acepta_tipo_en_minusculas_y_limpia_el_nombre()
    {
        var repo = new RepositorioFalso();
        await new ServicioConfiguracion(repo).GuardarOpcionAsync(new SolicitudOpcionGestion(null, "lugar_pago", " Pago en OXXO "));

        Assert.Equal("LUGAR_PAGO", repo.UltimoTipo);
        Assert.Equal("Pago en OXXO", repo.UltimoNombre);
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData(0, null)] // 0 = la general
    [InlineData(14, 14)]
    public async Task Guardar_opcion_en_la_lista_de_la_campana_regresa_esa_misma_lista(int? campana, int? lista)
    {
        var repo = new RepositorioFalso();
        await new ServicioConfiguracion(repo).GuardarOpcionAsync(new SolicitudOpcionGestion(null, "LUGAR_PAGO", "OXXO", true, (byte?)campana));
        Assert.Equal((byte?)lista, repo.ListaGuardada);
        Assert.Equal((byte?)lista, repo.ListaConsultada);
    }

    [Fact]
    public async Task Eliminar_opcion_con_tipo_invalido_no_llega_a_la_base()
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() => new ServicioConfiguracion(repo).EliminarOpcionAsync("OTRA", 5));
        Assert.Equal(0, repo.Eliminados);
    }

    [Fact]
    public async Task Eliminar_receso_llama_a_la_base_y_regresa_la_lista()
    {
        var repo = new RepositorioFalso();
        var lista = await new ServicioConfiguracion(repo).EliminarTipoRecesoAsync(6);
        Assert.Equal(1, repo.Eliminados);
        Assert.Single(lista);
    }

    [Theory]
    [InlineData(null, "TITULAR", "PROMESA")]
    [InlineData("Remanente", "OTRA", "PROMESA")]
    [InlineData("Remanente", "TITULAR", "PAGAR")]
    public async Task Resultado_general_invalido_no_llega_a_la_base(string? nombre, string contacto, string accion)
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioConfiguracion(repo).GuardarResultadoGeneralAsync(new SolicitudResultadoGeneral(null, nombre, contacto, accion, 1)));
        Assert.Equal(0, repo.Guardados);
    }

    [Fact]
    public async Task Ordenar_manda_ids_sin_repetir_en_su_orden()
    {
        var repo = new RepositorioFalso();
        await new ServicioConfiguracion(repo).OrdenarResultadosGeneralesAsync(new SolicitudOrdenResultados("tercero", [4, 13, 4, 7]));
        Assert.Equal("TERCERO|4,13,7", repo.UltimoOrden);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    public async Task Puesto_sin_nombre_no_llega_a_la_base(string? nombre)
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() =>
            new ServicioConfiguracion(repo).GuardarPuestoAsync(new SolicitudPuesto(null, nombre), "ROOT"));
        Assert.Null(repo.UltimoPuesto);
    }

    [Fact]
    public async Task Puesto_limpia_el_nombre()
    {
        var repo = new RepositorioFalso();
        await new ServicioConfiguracion(repo).GuardarPuestoAsync(new SolicitudPuesto(null, "  Analista de calidad "), "ROOT");
        Assert.Equal("Analista de calidad", repo.UltimoPuesto);
    }

    private sealed class RepositorioFalso : IRepositorioConfiguracion
    {
        public string? UltimoPuesto { get; private set; }

        public Task<IReadOnlyList<PuestoAdmin>> ConsultarPuestosAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<PuestoAdmin>>([]);

        public Task GuardarPuestoAsync(byte? idPuesto, string nombre, bool activo, string usuario, CancellationToken cancelacion = default)
        {
            UltimoPuesto = nombre;
            return Task.CompletedTask;
        }

        public Task EliminarPuestoAsync(byte idPuesto, string usuario, CancellationToken cancelacion = default) => Task.CompletedTask;

        public string? UltimoOrden { get; private set; }

        public Task<IReadOnlyList<ResultadoGeneral>> ConsultarResultadosGeneralesAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<ResultadoGeneral>>([]);

        public Task GuardarResultadoGeneralAsync(byte? id, string nombre, string contacto, string accion, byte? idCalificacion, bool activo, CancellationToken cancelacion = default)
        {
            Guardados++;
            return Task.CompletedTask;
        }

        public Task OrdenarResultadosGeneralesAsync(string contacto, string ids, CancellationToken cancelacion = default)
        {
            UltimoOrden = $"{contacto}|{ids}";
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<CalificacionTelefonoConfig>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<CalificacionTelefonoConfig>>([]);

        public int Eliminados { get; private set; }

        public Task EliminarOpcionAsync(int idOpcion, string tipo, byte? idCartera, CancellationToken cancelacion = default)
        {
            Eliminados++;
            return Task.CompletedTask;
        }

        public Task EliminarTipoRecesoAsync(byte idTipoReceso, byte? idCartera, CancellationToken cancelacion = default)
        {
            Eliminados++;
            return Task.CompletedTask;
        }

        public string? UltimoTipo { get; private set; }

        public byte? ListaConsultada { get; private set; }
        public byte? ListaGuardada { get; private set; }

        public Task<IReadOnlyList<OpcionGestionAdmin>> ConsultarOpcionesAsync(string tipo, byte? idCartera, CancellationToken cancelacion = default)
        {
            ListaConsultada = idCartera;
            return Task.FromResult<IReadOnlyList<OpcionGestionAdmin>>([]);
        }

        public Task<long> GuardarOpcionAsync(int? idOpcion, string tipo, string nombre, bool activo, byte? idCartera, CancellationToken cancelacion = default)
        {
            ListaGuardada = idCartera;
            Guardados++;
            UltimoTipo = tipo;
            UltimoNombre = nombre;
            return Task.FromResult(1L);
        }

        public int Guardados { get; private set; }
        public string? UltimoNombre { get; private set; }

        public Task<IReadOnlyList<TipoRecesoAdmin>> ConsultarTiposRecesoAsync(byte? idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<TipoRecesoAdmin>>([new TipoRecesoAdmin(1, UltimoNombre ?? "Break", 15, true, 0)]);

        public Task<long> GuardarTipoRecesoAsync(byte? idTipoReceso, string nombre, int minutosMaximo, bool activo, byte? idCartera, CancellationToken cancelacion = default)
        {
            Guardados++;
            UltimoNombre = nombre;
            return Task.FromResult(1L);
        }
    }
}
