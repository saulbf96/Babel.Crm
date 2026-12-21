using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.UnitTests;

/// <summary>Recesos programados por campaña (02/12/2026).</summary>
public sealed class ServicioRecesosProgramadosTests
{
    private static readonly SolicitudRecesoProgramado Comida = new(null, 1, "Comida", "14:00", "15:00", null, 31, Perfiles: [1]);

    [Theory]
    [InlineData(false, true)]  // cualquier empleado: si le toca o no, lo dice su perfil en la base
    [InlineData(true, false)]  // ROOT nunca: siempre queda quien lo pueda terminar
    public async Task A_root_nunca_se_le_activa(bool root, bool aplica)
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioRecesosProgramados(repo, new UsuarioFalso { Root = root });

        Assert.Equal(aplica, (await servicio.ConsultarEstadoAsync()).Aplica);
        Assert.Equal(aplica, (await servicio.IniciarAsync(5)).Aplica);
        Assert.Equal(aplica ? 1 : 0, repo.Iniciados);
    }

    [Theory]
    [InlineData("", "15:00", null, 31, "hora de inicio")]
    [InlineData("14:00", "3 pm", null, 31, "hora de regreso")]
    [InlineData("15:00", "14:00", null, 31, "después")]
    [InlineData("14:00", "14:05", null, 31, "10 minutos")]
    [InlineData("08:00", "12:01", null, 31, "4 horas")]
    [InlineData("14:00", "15:00", null, 0, "fecha o los días")]
    [InlineData("14:00", "15:00", "2026-12-03", 31, "fecha o los días")]
    [InlineData("14:00", "15:00", "03/12/2026", 0, "fecha no es válida")]
    public async Task Datos_mal_capturados_se_rechazan(string inicio, string fin, string? fecha, int dias, string mensaje)
    {
        var repo = new RepositorioFalso();
        var s = Comida with { HoraInicio = inicio, HoraFin = fin, Fecha = fecha, Dias = (byte)dias };

        var e = await Assert.ThrowsAsync<ArgumentException>(() => Servicio(repo).GuardarAsync(s));
        Assert.Contains(mensaje, e.Message);
        Assert.Null(repo.Guardado);
    }

    // 12/12/2026 (decisión del usuario): el programado lleva su PROPIO nombre, ya no se elige de Tipos de receso.
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("    ")]
    public async Task Sin_nombre_no_se_guarda(string? nombre)
    {
        var repo = new RepositorioFalso();
        var e = await Assert.ThrowsAsync<ArgumentException>(() => Servicio(repo).GuardarAsync(Comida with { Nombre = nombre }));
        Assert.Equal("Escribe el nombre del receso.", e.Message);
        Assert.Null(repo.Guardado);
    }

    [Fact]
    public async Task El_nombre_se_guarda_sin_espacios_de_mas_y_con_maximo_50_letras()
    {
        var repo = new RepositorioFalso();
        await Servicio(repo).GuardarAsync(Comida with { Nombre = "  Junta   de   calidad " });
        Assert.Equal("Junta de calidad", repo.Guardado!.Nombre);

        var e = await Assert.ThrowsAsync<ArgumentException>(() => Servicio(repo).GuardarAsync(Comida with { Nombre = new string('x', 51) }));
        Assert.Contains("hasta 50", e.Message);
    }

    [Fact]
    public async Task Se_elige_uno_varios_o_todos_los_perfiles()
    {
        var repo = new RepositorioFalso();
        await Servicio(repo).GuardarAsync(Comida with { Perfiles = [1, 4, 4] });
        Assert.Equal([1, 4], repo.Guardado!.Perfiles!.Select(p => (int)p));

        await Servicio(repo).GuardarAsync(Comida with { Todos = true, Perfiles = [1] });
        Assert.True(repo.Guardado.Todos);
        Assert.Empty(repo.Guardado.Perfiles!);

        var e = await Assert.ThrowsAsync<ArgumentException>(() => Servicio(repo).GuardarAsync(Comida with { Perfiles = [] }));
        Assert.Contains("al menos un perfil", e.Message);
    }

    [Fact]
    public async Task Una_fecha_se_guarda_sin_dias()
    {
        var repo = new RepositorioFalso();
        await Servicio(repo).GuardarAsync(Comida with { Fecha = "2026-12-03", Dias = 0 });
        Assert.Equal("2026-12-03", repo.Guardado!.Fecha);
        Assert.Null(repo.Guardado.Dias);
    }

    [Fact]
    public async Task Solo_se_ve_y_se_mueve_lo_de_la_campana_en_la_que_esta()
    {
        var repo = new RepositorioFalso(); // el 1 es de la campaña en la que está; el 2, de otra
        var servicio = Servicio(repo);

        Assert.Equal([1], (await servicio.ConsultarAsync()).Select(p => p.IdProgramado));
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.GuardarAsync(Comida with { IdCartera = 14 }));
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.GuardarAsync(Comida with { IdProgramado = 2 }));
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.EliminarAsync(2));
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.TerminarAsync(2, null));
        await Assert.ThrowsAsync<ArgumentException>(() => servicio.ConsultarPersonasAsync(2));
        Assert.Equal(0, repo.Cambios);

        await servicio.TerminarAsync(1, null);
        Assert.Equal(1, repo.Cambios);
    }

    [Fact]
    public void Las_filas_se_separan_por_tipo_y_los_programas_en_orden()
    {
        var dia = new DateTime(2026, 12, 2);
        RecesoConHoras D(long id, int hora) => new(id, "Comida", dia.AddHours(hora), dia.AddHours(hora + 1));

        var e = EstadoRecesoProgramado.DeFilas([("PROGRAMA", D(8, 18)), ("AHORA", D(0, 14)), ("RECESO", D(3, 14)), ("PROGRAMA", D(7, 16))]);

        Assert.Equal(dia.AddHours(14), e.Ahora);
        Assert.Equal(3, e.Receso!.Id);
        Assert.Equal([7L, 8L], e.Programas.Select(p => p.Id));
    }

    private static ServicioRecesosProgramados Servicio(RepositorioFalso repo) =>
        new(repo, new UsuarioFalso { Lista = ["configuracion", "cambiar-cartera"] });

    private sealed class RepositorioFalso : IRepositorioRecesosProgramados
    {
        public int Iniciados { get; private set; }
        public int Cambios { get; private set; }
        public SolicitudRecesoProgramado? Guardado { get; private set; }

        public Task<EstadoRecesoProgramado> ConsultarEstadoAsync(byte idCartera, int idEmpleado, CancellationToken cancelacion = default) =>
            Task.FromResult(new EstadoRecesoProgramado(true, DateTime.Now, null, []));

        public Task IniciarAsync(byte idCartera, int idEmpleado, int idProgramado, CancellationToken cancelacion = default)
        {
            Iniciados++;
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<RecesoProgramadoAdmin>> ConsultarAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<RecesoProgramadoAdmin>>(
            [
                new(1, 1, "LEGAL", "Comida", "14:00", "15:00", null, 31, true, "X", "ACTIVO", 0, false, [1]),
                new(2, 14, "OTRA", "Comida", "14:00", "15:00", null, 31, true, "X", "ACTIVO", 0, true, []),
            ]);

        public Task GuardarAsync(SolicitudRecesoProgramado solicitud, string usuario, CancellationToken cancelacion = default)
        {
            Cambios++;
            Guardado = solicitud;
            return Task.CompletedTask;
        }

        public Task EliminarAsync(int idProgramado, string usuario, CancellationToken cancelacion = default)
        {
            Cambios++;
            return Task.CompletedTask;
        }

        public Task TerminarAsync(int idProgramado, long? idReceso, string usuario, CancellationToken cancelacion = default)
        {
            Cambios++;
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<PersonaEnReceso>> ConsultarPersonasAsync(int idProgramado, CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<PersonaEnReceso>>([]);
    }

    private sealed class UsuarioFalso : IUsuarioActual
    {
        public bool EstaAutenticado => true;
        public int IdEmpleado => 1;
        public int IdUsuario => 1;
        public string Usuario => "PRUEBA";
        public int IdCartera => 1;
        public string Cartera => "LEGAL";
        public IReadOnlyCollection<string> Perfiles => [];
        public IReadOnlyCollection<string> Lista { get; init; } = [];
        public IReadOnlyCollection<string> Permisos => Lista;
        public bool Root { get; init; }
        public bool EsRoot => Root;
    }
}
