using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Configuracion;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioConfiguracionCampanaTests
{
    private readonly Repositorio repo = new();
    private ServicioConfiguracionCampana Servicio => new(repo, new Persona());

    [Fact]
    public async Task Crear_lista_propia_nace_vacia_sin_nada_de_la_general()
    {
        var lista = await Servicio.CrearListaAsync("receso", 14, new SolicitudListaCampana([2, 1, 2, 0]));
        Assert.Equal("LEGAL", lista.Nombre); // solo regresa la suya
        Assert.Equal("RECESO|14||ANA", repo.Ultimo); // aunque manden ids, no se copia nada

        await Servicio.CrearListaAsync("lugar_pago", 14, new SolicitudListaCampana([]));
        Assert.Equal("LUGAR_PAGO|14||ANA", repo.Ultimo);
    }

    [Theory]
    [InlineData("OTRA", 14, 1)]
    [InlineData("LUGAR_PAGO", 0, 1)]
    public async Task Crear_lista_invalida_no_llega_a_la_base(string tipo, int campana, int id)
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Servicio.CrearListaAsync(tipo, (byte)campana, new SolicitudListaCampana([id])));
        Assert.Null(repo.Ultimo);
    }

    [Fact]
    public async Task Guardar_minutos_solo_cambia_esa_campana()
    {
        await Servicio.GuardarMinutosAsync(14, 45);
        Assert.Equal("30|14:45|ANA", repo.Guardado); // el general se queda en 30
    }

    [Theory]
    [InlineData(14, 5)]
    [InlineData(14, 120)]
    [InlineData(14, 0)] // "nunca" no existe
    [InlineData(0, 30)]
    public async Task Minutos_solo_acepta_15_30_45_o_60_y_una_campana(int campana, int minutos)
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Servicio.GuardarMinutosAsync((byte)campana, minutos));
        Assert.Null(repo.Guardado);
    }

    [Theory]
    [InlineData(14, "14")]
    [InlineData(0, "general")] // ROOT sin campaña
    public async Task Minutos_de_la_campana_o_los_generales(int campana, string esperado)
    {
        await Servicio.ConsultarMinutosAsync(campana);
        Assert.Equal(esperado, repo.Ultimo);
    }

    private sealed class Persona : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 1;
        public int IdUsuario => 1;
        public string Usuario => "ANA";
        public int IdCartera => 14;
        public string Cartera => "LEGAL";
        public IReadOnlyCollection<string> Perfiles => [];
    }

    private sealed class Repositorio : IRepositorioConfiguracionCampana
    {
        public string? Ultimo { get; private set; }
        public string? Guardado { get; private set; }

        public Task<IReadOnlyList<ListaCampana>> ConsultarListasAsync(string tipo, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<ListaCampana>>([new(1, "AZTECA", false), new(14, "LEGAL", true)]);

        public Task CrearListaAsync(string tipo, byte idCartera, string ids, string usuario, CancellationToken cancelacion = default) =>
            Anotar($"{tipo}|{idCartera}|{ids}|{usuario}");

        public Task QuitarListaAsync(string tipo, byte idCartera, string usuario, CancellationToken cancelacion = default) =>
            Anotar($"{tipo}|{idCartera}|{usuario}");

        public Task<int> ConsultarMinutosAsync(byte? idCartera, CancellationToken cancelacion = default)
        {
            Ultimo = idCartera?.ToString() ?? "general";
            return Task.FromResult(30);
        }

        public Task GuardarInactividadAsync(int general, string campanas, string usuario, CancellationToken cancelacion = default)
        {
            Guardado = $"{general}|{campanas}|{usuario}";
            return Task.CompletedTask;
        }

        private Task Anotar(string que)
        {
            Ultimo = que;
            return Task.CompletedTask;
        }
    }
}
