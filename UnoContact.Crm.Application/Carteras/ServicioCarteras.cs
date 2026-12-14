using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.Application.Carteras;

/// <summary>
/// Campañas visibles y "Asignación de cartera" (cambio de campaña principal).
/// Reglas (decisiones del usuario, 28/11/2026), las valida la base (cart.USP_ASIGNA_PERSONAL):
/// solo empleados de la campaña de la sesión (el destino puede ser cualquier campaña activa);
/// con cuentas asignadas no se cambia;
/// la principal anterior se quita; sin préstamo a operativo.
/// </summary>
public sealed class ServicioCarteras(
    IRepositorioCarteras repositorio,
    IRepositorioCatalogos catalogos,
    IUsuarioActual usuario) : IServicioCarteras
{
    /// <summary>Clave del permiso (opción de menú) "Cambia cartera".</summary>
    public const string PermisoCambiaCartera = "cambiar-cartera";

    /// <summary>
    /// Quien tiene "Cambia cartera" en su menú (o es ROOT) puede cambiarse a CUALQUIER campaña activa,
    /// sin importar su puesto (decisión del usuario 28/11/2026: los perfiles se van a reducir y todo
    /// se controlará con permisos). Sin ese permiso: solo su principal y sus adicionales.
    /// </summary>
    public bool CambiaACualquierCampana => usuario.EsRoot || usuario.Permisos.Contains(PermisoCambiaCartera);

    public Task<IReadOnlyList<CarteraDto>> ConsultarAsync(CancellationToken cancelacion = default) =>
        CambiaACualquierCampana
            ? repositorio.ConsultarDestinosAsync(cancelacion)
            : catalogos.ConsultarCarterasAsync(usuario.IdUsuario, cancelacion);

    public async Task<CarteraDto?> ValidarAsync(byte idCartera, CancellationToken cancelacion = default)
    {
        if (idCartera == 0) return null;
        if (CambiaACualquierCampana)
            return (await repositorio.ConsultarDestinosAsync(cancelacion)).FirstOrDefault(c => c.IdCartera == idCartera);
        return await repositorio.ValidarAsync(usuario.IdUsuario, idCartera, cancelacion);
    }

    /// <summary>Solo la gente de la campaña de la sesión (decisión del usuario, 28/11/2026).</summary>
    public Task<IReadOnlyList<PersonalCartera>> ConsultarPersonalAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarPersonalAsync(usuario.IdUsuario, CarteraSesion(), cancelacion);

    public Task<IReadOnlyList<CarteraDto>> ConsultarDestinosAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarDestinosAsync(cancelacion);

    public Task<ResultadoAsignacion> AsignarAsync(
        SolicitudAsignacionPersonal solicitud, CancellationToken cancelacion = default)
    {
        if (solicitud.IdCartera == 0)
            throw new ArgumentException("Selecciona la campaña destino.", nameof(solicitud));

        var ids = (solicitud.IdsEmpleados ?? []).Where(id => id > 0).Distinct().ToList();
        if (ids.Count == 0)
            throw new ArgumentException("Selecciona al menos un empleado.", nameof(solicitud));

        return repositorio.AsignarAsync(
            solicitud with { IdsEmpleados = ids }, usuario.IdUsuario, CarteraSesion(), usuario.Usuario, cancelacion: cancelacion);
    }

    public Task<ResultadoAsignacion> TraerAsync(int idEmpleado, CancellationToken cancelacion = default)
    {
        if (idEmpleado <= 0) throw new ArgumentException("Selecciona al menos un empleado.", nameof(idEmpleado));
        // El destino es la campaña de la sesión (también para ROOT, que la elige al entrar).
        var destino = usuario.IdCartera is >= 1 and <= 255
            ? (byte)usuario.IdCartera
            : throw new InvalidOperationException("La sesión no tiene una cartera activa.");
        return repositorio.AsignarAsync(
            new SolicitudAsignacionPersonal([idEmpleado], destino), usuario.IdUsuario, null, usuario.Usuario,
            deMisCampanas: !usuario.EsRoot, cancelacion: cancelacion);
    }

    /// <summary>Campaña de la sesión; ROOT = null (todas las campañas, decisión del usuario 30/11/2026).</summary>
    private byte? CarteraSesion() =>
        usuario.EsRoot ? null
        : usuario.IdCartera is >= 1 and <= 255
            ? (byte)usuario.IdCartera
            : throw new InvalidOperationException("La sesión no tiene una cartera activa.");
}
