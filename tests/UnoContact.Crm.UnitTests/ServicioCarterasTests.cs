using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Carteras;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.UnitTests;

/// <summary>
/// Asignación de cartera (28/11/2026): el servicio limpia la solicitud y manda la campaña de la sesión
/// como origen; las reglas (alcance, cuentas) las aplica la base.
/// </summary>
public sealed class ServicioCarterasTests
{
    [Fact]
    public async Task Asignar_sin_destino_se_rechaza()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso());

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AsignarAsync(new SolicitudAsignacionPersonal([5], 0)));
        Assert.Null(repo.Recibida);
    }

    [Fact]
    public async Task Asignar_sin_empleados_validos_se_rechaza()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso());

        await Assert.ThrowsAsync<ArgumentException>(() => servicio.AsignarAsync(new SolicitudAsignacionPersonal([0, -3], 3)));
        Assert.Null(repo.Recibida);
    }

    [Fact]
    public async Task Asignar_quita_repetidos_y_manda_quien_asigna_para_su_alcance()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso());

        await servicio.AsignarAsync(new SolicitudAsignacionPersonal([7, 7, 0, 9], 3));

        Assert.Equal(new[] { 7, 9 }, repo.Recibida!.IdsEmpleados);
        Assert.Equal((byte)3, repo.Recibida.IdCartera);
        Assert.Equal(42, repo.IdUsuario);     // la base calcula sus campañas con este usuario
        Assert.Equal("ADMINPRUEBA", repo.Usuario);
    }

    [Fact]
    public async Task Origen_es_la_campana_de_la_sesion()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso { CarteraActual = 10 });

        await servicio.ConsultarPersonalAsync();
        await servicio.AsignarAsync(new SolicitudAsignacionPersonal([7], 3));

        Assert.Equal((byte)10, repo.CarteraConsulta);
        Assert.Equal((byte)10, repo.CarteraOrigen);
    }

    [Fact]
    public async Task Root_ve_y_mueve_gente_de_todas_las_campanas()
    {
        // ROOT no tiene campaña: origen = todas (null), aunque la sesión traiga una.
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso { Root = true, CarteraActual = 10 });

        await servicio.ConsultarPersonalAsync();
        await servicio.AsignarAsync(new SolicitudAsignacionPersonal([7], 3));

        Assert.Null(repo.CarteraConsulta);
        Assert.Null(repo.CarteraOrigen);
        Assert.Equal((byte)3, repo.Recibida!.IdCartera);
    }

    // 12/12/2026 "Moverlo a <mi campaña>" en Alta de empleados (antes fallaba siempre: buscaba al empleado en MI campaña)
    [Fact]
    public async Task Traer_lo_mueve_a_mi_campana_si_tengo_acceso_a_la_suya()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso { CarteraActual = 10 });

        await servicio.TraerAsync(7);

        Assert.Equal((byte)10, repo.Recibida!.IdCartera);     // destino: la campaña de la sesión
        Assert.Equal([7], repo.Recibida.IdsEmpleados);
        Assert.Null(repo.CarteraOrigen);                       // origen: cualquiera de MIS campañas…
        Assert.True(repo.DeMisCampanas);                       // …lo revisa la base
        Assert.Equal("ADMINPRUEBA", repo.Usuario);
    }

    [Fact]
    public async Task Root_trae_de_cualquier_campana()
    {
        var repo = new RepositorioFalso();
        await new ServicioCarteras(repo, null!, new UsuarioFalso { Root = true, CarteraActual = 13 }).TraerAsync(7);
        Assert.Equal((byte)13, repo.Recibida!.IdCartera);
        Assert.False(repo.DeMisCampanas);
    }

    [Fact]
    public async Task Traer_sin_empleado_no_llega_a_la_base()
    {
        var repo = new RepositorioFalso();
        await Assert.ThrowsAsync<ArgumentException>(() => new ServicioCarteras(repo, null!, new UsuarioFalso()).TraerAsync(0));
        Assert.Null(repo.Recibida);
    }

    [Fact]
    public async Task Con_permiso_cambia_cartera_ve_y_entra_a_cualquier_campana()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso { PermisosAsignados = ["cambiar-cartera"] });

        Assert.True(servicio.CambiaACualquierCampana);
        Assert.Equal(3, (await servicio.ConsultarAsync()).Count);          // todas las activas
        Assert.NotNull(await servicio.ValidarAsync(13));                     // una que no es suya
        Assert.Null(await servicio.ValidarAsync(99));                        // no existe
        Assert.False(repo.ValidoPropia);                                     // no se limita a las suyas
    }

    [Fact]
    public async Task Sin_permiso_cambia_cartera_solo_sus_campanas()
    {
        var repo = new RepositorioFalso();
        var servicio = new ServicioCarteras(repo, null!, new UsuarioFalso());

        Assert.False(servicio.CambiaACualquierCampana);
        await servicio.ValidarAsync(13);
        Assert.True(repo.ValidoPropia);                                      // valida contra las suyas
    }

    private sealed class RepositorioFalso : IRepositorioCarteras
    {
        public SolicitudAsignacionPersonal? Recibida { get; private set; }
        public int IdUsuario { get; private set; }
        public string? Usuario { get; private set; }
        public byte? CarteraConsulta { get; private set; }
        public byte? CarteraOrigen { get; private set; }
        public bool DeMisCampanas { get; private set; }

        public bool ValidoPropia { get; private set; }

        public Task<CarteraDto?> ValidarAsync(int idUsuario, byte idCartera, CancellationToken cancelacion = default)
        {
            ValidoPropia = true;
            return Task.FromResult<CarteraDto?>(null);
        }

        public Task<IReadOnlyList<PersonalCartera>> ConsultarPersonalAsync(int idUsuario, byte? idCartera, CancellationToken cancelacion = default)
        {
            CarteraConsulta = idCartera;
            return Task.FromResult<IReadOnlyList<PersonalCartera>>([]);
        }

        public Task<IReadOnlyList<CarteraDto>> ConsultarDestinosAsync(CancellationToken cancelacion = default) =>
            Task.FromResult<IReadOnlyList<CarteraDto>>(
                new byte[] { 1, 10, 13 }.Select(id => new CarteraDto(id, "C" + id, 1, "CLIENTE", null, null)).ToList());

        public Task<ResultadoAsignacion> AsignarAsync(SolicitudAsignacionPersonal solicitud, int idUsuario, byte? idCarteraOrigen, string usuario, bool deMisCampanas = false, CancellationToken cancelacion = default)
        {
            Recibida = solicitud;
            IdUsuario = idUsuario;
            CarteraOrigen = idCarteraOrigen;
            DeMisCampanas = deMisCampanas;
            Usuario = usuario;
            return Task.FromResult(new ResultadoAsignacion(solicitud.IdsEmpleados.Count, 0, "ok"));
        }
    }

    private sealed class UsuarioFalso : IUsuarioActual
    {
        public IReadOnlyCollection<string> PermisosAsignados { get; init; } = [];
        public int CarteraActual { get; init; } = 1;
        public bool Root { get; init; }
        public bool EsRoot => Root;
        public IReadOnlyCollection<string> Permisos => PermisosAsignados;
        public bool EstaAutenticado => true;
        public int IdEmpleado => 1;
        public int IdUsuario => 42;
        public string Usuario => "ADMINPRUEBA";
        public int IdCartera => CarteraActual;
        public string Cartera => "BANCO_AZTECA";
        public IReadOnlyCollection<string> Perfiles => ["Administrador"];
    }
}
