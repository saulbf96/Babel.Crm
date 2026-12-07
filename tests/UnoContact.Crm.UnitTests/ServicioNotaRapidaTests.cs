using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioNotaRapidaTests
{
    private readonly Repositorio _repositorio = new();

    private ServicioNotaRapida De(int idUsuario) => new(_repositorio, new Persona(idUsuario));

    [Fact]
    public async Task Cada_quien_ve_solo_la_suya_y_queda_como_la_dejo()
    {
        var mia = new NotaRapida("Llamar a las 5", "verde", "minimizada", 300, 120, true);
        await De(1).GuardarAsync(mia);
        Assert.Equal(mia, await De(1).ConsultarAsync());
        Assert.Equal(new NotaRapida("", "amarillo", "cerrada", null, null, false), await De(2).ConsultarAsync());
    }

    [Fact]
    public async Task El_lugar_se_ajusta_y_a_medias_no_cuenta()
    {
        await De(1).GuardarAsync(new NotaRapida(null, "gris", "abierta", -30, 999_999, false));
        Assert.Equal(new NotaRapida("", "gris", "abierta", 0, 10_000, false), _repositorio.Notas[1]);
        await De(1).GuardarAsync(new NotaRapida("", "gris", "abierta", 50, null, false));
        Assert.Null(_repositorio.Notas[1].X);
    }

    [Theory]
    [InlineData("negro", "abierta", 5)]
    [InlineData(null, "abierta", 5)]
    [InlineData("azul", "rota", 5)]
    [InlineData("azul", "abierta", 2001)]
    public async Task Rechaza_lo_que_no_es_valido(string? color, string estado, int largo) =>
        await Assert.ThrowsAsync<ArgumentException>(() =>
            De(1).GuardarAsync(new NotaRapida(new string('a', largo), color, estado, null, null, false)));

    private sealed class Repositorio : IRepositorioNotaRapida
    {
        public Dictionary<int, NotaRapida> Notas { get; } = [];

        public Task<NotaRapida?> ConsultarAsync(int idUsuario, CancellationToken cancelacion = default) =>
            Task.FromResult(Notas.GetValueOrDefault(idUsuario));

        public Task GuardarAsync(int idUsuario, NotaRapida nota, CancellationToken cancelacion = default)
        {
            Notas[idUsuario] = nota;
            return Task.CompletedTask;
        }
    }

    private sealed class Persona(int idUsuario) : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 1;
        public int IdUsuario => idUsuario;
        public string Usuario => "PRUEBA";
        public int IdCartera => 7;
        public string Cartera => "";
        public IReadOnlyCollection<string> Perfiles => [];
        public IReadOnlyCollection<string> Permisos => [];
    }
}
