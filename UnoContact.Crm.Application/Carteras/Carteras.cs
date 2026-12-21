using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.Application.Carteras;

/// <summary>
/// Empleado que puede cambiarse de campaña en "Asignación de cartera" (cart.USP_CONSULTA_PERSONAL):
/// solo los de la campaña en la que está la sesión (para otra, "Cambia cartera"). <paramref name="Cuentas"/> = cuentas activas en su
/// principal; con cuentas no se puede cambiar (decisión del usuario, 28/11/2026).
/// </summary>
public sealed record PersonalCartera(
    int IdEmpleado,
    string NombreCompleto,
    string? Usuario,
    string Puesto,
    byte IdCartera,
    string Cartera,
    int Cuentas,
    // Sus adicionales (se van con él al cambiarlo), p. ej. "SEARS (340 cuentas), BAZ_MOVILIDAD".
    string? Adicionales = null);

/// <summary>Cambia la campaña principal de los empleados a <paramref name="IdCartera"/>.</summary>
public sealed record SolicitudAsignacionPersonal(IReadOnlyList<int> IdsEmpleados, byte IdCartera);

public sealed record ResultadoAsignacion(int Asignados, int Omitidos, string Mensaje);

public interface IRepositorioCarteras
{
    Task<CarteraDto?> ValidarAsync(int idUsuario, byte idCartera, CancellationToken cancelacion = default);

    /// <param name="idCartera">Campaña de la sesión: solo su gente (si es una de las campañas del usuario).</param>
    Task<IReadOnlyList<PersonalCartera>> ConsultarPersonalAsync(int idUsuario, byte? idCartera, CancellationToken cancelacion = default);

    /// <summary>Todas las campañas activas (destino de Asignación de cartera).</summary>
    Task<IReadOnlyList<CarteraDto>> ConsultarDestinosAsync(CancellationToken cancelacion = default);

    Task<ResultadoAsignacion> AsignarAsync(
        SolicitudAsignacionPersonal solicitud, int idUsuario, byte? idCarteraOrigen, string usuario,
        bool deMisCampanas = false, CancellationToken cancelacion = default);
}

public interface IServicioCarteras
{
    Task<IReadOnlyList<CarteraDto>> ConsultarAsync(CancellationToken cancelacion = default);

    Task<CarteraDto?> ValidarAsync(byte idCartera, CancellationToken cancelacion = default);

    /// <summary>Empleados de la campaña en la que está la sesión, con sus cuentas activas.</summary>
    Task<IReadOnlyList<PersonalCartera>> ConsultarPersonalAsync(CancellationToken cancelacion = default);

    /// <summary>Campañas a las que se puede mandar gente: todas las activas.</summary>
    Task<IReadOnlyList<CarteraDto>> ConsultarDestinosAsync(CancellationToken cancelacion = default);

    Task<ResultadoAsignacion> AsignarAsync(
        SolicitudAsignacionPersonal solicitud, CancellationToken cancelacion = default);

    /// <summary>
    /// "Moverlo a &lt;mi campaña&gt;" (Alta de empleados): trae al empleado a la campaña de la sesión, solo si quien lo
    /// mueve también tiene acceso a la campaña donde está (ROOT: cualquiera). 12/12/2026.
    /// </summary>
    Task<ResultadoAsignacion> TraerAsync(int idEmpleado, CancellationToken cancelacion = default);
}
