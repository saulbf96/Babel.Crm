using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Campanas;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioResultadosCampanaTests
{
    private static ServicioResultadosCampana Crear(RepositorioFalso repo) => new(repo, new UsuarioFalso());

    [Theory]
    [InlineData(0)]
    [InlineData(91)]
    public async Task Dias_fuera_de_rango_no_llegan_a_la_base(int dias)
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() =>
            Crear(repo).GuardarAsync(14, new SolicitudResultados(false, dias, false, null)));
        Assert.Null(repo.ListaGuardada);
    }

    [Fact]
    public async Task Lista_propia_vacia_no_se_permite()
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() =>
            Crear(repo).GuardarAsync(14, new SolicitudResultados(true, 5, true, [])));
    }

    [Fact]
    public async Task Lista_propia_se_manda_como_id_orden_sin_repetidos()
    {
        var repo = new RepositorioFalso();
        await Crear(repo).GuardarAsync(14, new SolicitudResultados(true, 5, true,
            [new ResultadoElegido(2, 1), new ResultadoElegido(13, 1), new ResultadoElegido(2, 9), new ResultadoElegido(5, 2)]));
        Assert.Equal("2:1,13:1,5:2", repo.ListaGuardada);
    }

    [Fact]
    public async Task Lista_general_no_manda_resultados()
    {
        var repo = new RepositorioFalso();
        await Crear(repo).GuardarAsync(14, new SolicitudResultados(false, 30, false, [new ResultadoElegido(2, 1)]));
        Assert.Equal(string.Empty, repo.ListaGuardada);
    }

    [Theory]
    [InlineData(null, "TITULAR", "PROMESA")]
    [InlineData("Remanente", "OTRO", "PROMESA")]
    [InlineData("Remanente", "TITULAR", "PAGAR")]
    public async Task Resultado_propio_invalido_no_llega_a_la_base(string? nombre, string contacto, string accion)
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() =>
            Crear(repo).GuardarPropioAsync(14, new SolicitudResultadoPropio(null, nombre, contacto, accion, 1)));
        Assert.Null(repo.PropioGuardado);
    }

    [Fact]
    public async Task Resultado_propio_normaliza_grupo_y_accion()
    {
        var repo = new RepositorioFalso();
        await Crear(repo).GuardarPropioAsync(14, new SolicitudResultadoPropio(null, " Remanente ", "titular", "promesa", 1));
        Assert.Equal("Remanente|TITULAR|PROMESA", repo.PropioGuardado);
    }

    private sealed class UsuarioFalso : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 0;
        public int IdUsuario => 1;
        public string Usuario => "ROOT";
        public int IdCartera => 0;
        public string Cartera => string.Empty;
        public IReadOnlyCollection<UnoContact.Crm.Domain.Seguridad.Perfil> Perfiles => [];
        public bool EsRoot => true;
    }

    private sealed class RepositorioFalso : IRepositorioResultadosCampana
    {
        public string? ListaGuardada { get; private set; }
        public string? PropioGuardado { get; private set; }

        public Task<(bool Propios, int Dias, bool Tope)?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<(bool, int, bool)?>((false, 30, false));

        public Task<IReadOnlyList<ResultadoDeCampana>> ConsultarResultadosAsync(byte idCartera, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<ResultadoDeCampana>>([]);

        public Task GuardarAsync(byte idCartera, bool propios, string lista, int dias, bool tope, string usuario, CancellationToken cancelacion = default)
        {
            ListaGuardada = lista;
            return Task.CompletedTask;
        }

        public Task<long> GuardarPropioAsync(byte idCartera, byte? idTipoGestion, string nombre, string contacto, string accion, byte? idCalificacion, CancellationToken cancelacion = default)
        {
            PropioGuardado = $"{nombre}|{contacto}|{accion}";
            return Task.FromResult(1L);
        }

        public Task<IReadOnlyList<CalificacionTelefonoDto>> ConsultarCalificacionesAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<CalificacionTelefonoDto>>([]);
    }
}
