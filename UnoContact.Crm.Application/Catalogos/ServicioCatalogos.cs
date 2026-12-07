using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.Application.Catalogos;

/// <summary>Junta los catálogos en una sola llamada para las pantallas de Administración.</summary>
public sealed class ServicioCatalogos(
    IRepositorioCatalogos repositorio,
    IUsuarioActual usuario) : IServicioCatalogos
{
    public async Task<CatalogosDto> ConsultarAsync(CancellationToken cancelacion = default)
    {
        // Misma regla que Cambia cartera: con ese permiso (o ROOT) todas las campañas; sin él, las suyas.
        var todas = usuario.EsRoot || usuario.Permisos.Contains(Carteras.ServicioCarteras.PermisoCambiaCartera);
        var carteras = await repositorio.ConsultarCarterasAsync(todas ? null : usuario.IdUsuario, cancelacion);
        var puestos = await repositorio.ConsultarPuestosAsync(cancelacion);
        var departamentos = await repositorio.ConsultarDepartamentosAsync(cancelacion);
        var sexos = await repositorio.ConsultarSexosAsync(cancelacion);
        var turnos = await repositorio.ConsultarTurnosAsync(cancelacion);

        return new CatalogosDto(carteras, puestos, departamentos, sexos, turnos);
    }
}
