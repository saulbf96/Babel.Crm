namespace UnoContact.Crm.Application.Rh;

/// <summary>Acceso a los empleados del CRM (base única BABEL_UNIFICADA, esquema rh).</summary>
public interface IRepositorioEmpleados
{
    Task<IReadOnlyList<EmpleadoResumen>> ConsultarAsync(FiltroEmpleados filtro, CancellationToken cancelacion = default);

    Task<ResultadoAltaEmpleado> AltaAsync(
        SolicitudAltaEmpleado solicitud,
        byte idCartera,
        string usuario,
        CancellationToken cancelacion = default);

    /// <summary>Usuario del empleado, si es ROOT y su perfil (null si no tiene usuario).</summary>
    Task<(int IdUsuario, bool EsRoot, byte? IdPerfil)?> PerfilDeEmpleadoAsync(
        int idEmpleado, CancellationToken cancelacion = default);

    /// <summary>Empleados (activos o de baja) con el mismo nombre completo, sin importar mayúsculas ni acentos.</summary>
    Task<IReadOnlyList<EmpleadoCoincidente>> BuscarDuplicadosAsync(
        string nombre, string paterno, string materno, byte idCartera, CancellationToken cancelacion = default);

    /// <summary>Da acceso a la cartera a un empleado activo, sin moverlo de su cartera actual.</summary>
    Task DarAccesoCarteraAsync(int idEmpleado, byte idCartera, string usuario, CancellationToken cancelacion = default);

    /// <summary>Altas hechas en el sistema (bitácora) en la cartera, entre dos fechas (inclusivo).</summary>
    Task<IReadOnlyList<AltaRegistrada>> ConsultarAltasAsync(byte? idCartera, DateOnly desde, DateOnly hasta, CancellationToken cancelacion = default);

    /// <summary>Edita nombre, puesto, sexo y horario de un empleado activo de la cartera.</summary>
    Task EditarAsync(int idEmpleado, byte idCartera, SolicitudEdicionEmpleado solicitud, string usuario, CancellationToken cancelacion = default);

    /// <summary>Campañas activas del empleado: la principal y las adicionales.</summary>
    Task<IReadOnlyList<CampanaEmpleado>> CampanasDeEmpleadoAsync(int idEmpleado, CancellationToken cancelacion = default);

    /// <summary>
    /// Deja como adicionales exactamente <paramref name="adicionales"/>, tocando solo las campañas de
    /// <paramref name="alcance"/>. Nunca toca la principal. La base no deja quitar una adicional con cuentas.
    /// </summary>
    Task GuardarCampanasAsync(int idEmpleado, byte idCartera, IReadOnlyCollection<byte> adicionales, IReadOnlyCollection<byte> alcance, string usuario, CancellationToken cancelacion = default);
}

/// <summary>Casos de uso de empleados: consulta y alta.</summary>
public interface IServicioEmpleados
{
    Task<IReadOnlyList<EmpleadoResumen>> ConsultarAsync(FiltroEmpleados filtro, CancellationToken cancelacion = default);

    Task<ResultadoAltaEmpleado> AltaAsync(SolicitudAltaEmpleado solicitud, CancellationToken cancelacion = default);

    /// <summary>Da acceso a la cartera activa de la sesión a un empleado que ya existe (en lugar de duplicarlo).</summary>
    Task DarAccesoCarteraAsync(int idEmpleado, CancellationToken cancelacion = default);

    /// <summary>Historial de altas de la cartera de la sesión. Sin fechas: la semana actual (lunes a hoy).</summary>
    Task<IReadOnlyList<AltaRegistrada>> ConsultarAltasAsync(DateOnly? desde, DateOnly? hasta, CancellationToken cancelacion = default);

    /// <summary>Edita el empleado (NUEVO: BABEL no tenía edición).</summary>
    Task EditarAsync(int idEmpleado, SolicitudEdicionEmpleado solicitud, CancellationToken cancelacion = default);

    /// <summary>Permisos actuales del empleado y si quien consulta los puede cambiar.</summary>
    Task<PermisosEmpleado> ConsultarPermisosAsync(int idEmpleado, CancellationToken cancelacion = default);

    /// <summary>Campañas actuales del empleado (principal + adicionales).</summary>
    Task<IReadOnlyList<CampanaEmpleado>> ConsultarCampanasAsync(int idEmpleado, CancellationToken cancelacion = default);
}
