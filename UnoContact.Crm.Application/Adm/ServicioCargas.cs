using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Campanas;
using UnoContact.Crm.Application.Catalogos;

namespace UnoContact.Crm.Application.Adm;

/// <summary>
/// Carga de asignaciones tipo Cuadre con el layout de la campaña (30/11/2026).
/// Archivo diario = foto completa: lo que viene es lo que ven los gestores.
/// Flujo: archivo → layout → temporal (adm.CargaCuenta, nunca se borra) → vista previa → confirmar → ope.Cuenta.
/// </summary>
public sealed class ServicioCargas(
    IRepositorioCargas repositorio,
    IRepositorioCampanas campanas,
    IRepositorioCatalogos catalogos,
    ILectorArchivoTabular lector,
    IUsuarioActual usuario) : IServicioCargas
{
    /// <summary>
    /// En esta versión la carga SIEMPRE es Cuadre (decisión del usuario 30/11/2026): todavía no se sabe
    /// cómo funcionan Actualización, Retiro e Inserción/Reasignación. Siguen en adm.ProcesoAsignacion;
    /// para habilitarlos, quitar este filtro.
    /// </summary>
    public const byte ProcesoCuadre = 1;

    /// <summary>Tope defensivo de filas por archivo (los reales traen ~70 mil).</summary>
    public const int MaximoFilas = 1_000_000;

    public async Task<IReadOnlyList<ProcesoAsignacionDto>> ConsultarProcesosAsync(CancellationToken cancelacion = default) =>
        (await repositorio.ConsultarProcesosAsync(cancelacion)).Where(p => p.IdProceso == ProcesoCuadre).ToList();

    public Task<IReadOnlyList<CargaAsignacionResumen>> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default) =>
        repositorio.ConsultarAsync(idCartera is > 0 ? idCartera : null, cancelacion);

    public async Task<ResumenCarga> PrepararAsync(
        byte idCartera, Stream archivo, string nombreArchivo, CancellationToken cancelacion = default)
    {
        var campana = await CampanaPermitidaAsync(idCartera, cancelacion);
        var layout = await campanas.ConsultarLayoutAsync(idCartera, null, cancelacion)
                     ?? throw new ArgumentException($"{campana.Nombre} todavía no tiene layout. Créalo en Campañas.");

        var nombre = Path.GetFileName(nombreArchivo ?? string.Empty);
        if (nombre.Length > 260) nombre = nombre[..260];

        // Leer y convertir todo ANTES de tocar la base: si el archivo no coincide, no se registra nada.
        using var filas = lector.LeerFilas(archivo, nombre).GetEnumerator();
        if (!filas.MoveNext()) throw new ArgumentException("El archivo está vacío.");

        var encabezados = MapeadorCarga.LimpiarEncabezados(filas.Current);
        var error = MapeadorCarga.ValidarEncabezados(layout.Campos, encabezados, campana.Nombre, layout.Version);
        if (error is not null) throw new ArgumentException(error);

        var indices = layout.Campos.ToDictionary(
            c => c.Columna,
            c => encabezados.FindIndex(h => string.Equals(h, c.Columna, StringComparison.OrdinalIgnoreCase)),
            StringComparer.OrdinalIgnoreCase);

        var convertidas = new List<FilaCarga>();
        var numero = 1; // la fila 1 son los encabezados
        while (filas.MoveNext())
        {
            numero++;
            if (filas.Current.All(string.IsNullOrWhiteSpace)) continue; // renglones en blanco
            if (convertidas.Count >= MaximoFilas)
                throw new ArgumentException($"El archivo pasa de {MaximoFilas:N0} filas.");
            convertidas.Add(MapeadorCarga.Mapear(numero, filas.Current, layout.Campos, indices));
        }
        if (convertidas.Count == 0) throw new ArgumentException("El archivo no trae cuentas (solo encabezados).");

        var idCarga = await repositorio.IniciarAsync(idCartera, layout.Version, nombre, usuario.IdUsuario, usuario.Usuario, cancelacion);
        try
        {
            await repositorio.GuardarFilasAsync(idCarga, convertidas, cancelacion);
            return await repositorio.PrepararAsync(idCarga, cancelacion);
        }
        catch
        {
            // Que no quede una carga a medias como pendiente (sin tapar el error original).
            try { await repositorio.CancelarAsync(idCarga, usuario.Usuario, CancellationToken.None); }
            catch { /* ya estaba cerrada */ }
            throw;
        }
    }

    public async Task<ResumenCarga> AplicarAsync(int idCarga, bool confirmaSalidaMasiva, CancellationToken cancelacion = default)
    {
        await CargaPermitidaAsync(idCarga, cancelacion);
        return await repositorio.AplicarAsync(idCarga, confirmaSalidaMasiva, usuario.IdUsuario, usuario.Usuario, cancelacion);
    }

    public async Task CancelarAsync(int idCarga, CancellationToken cancelacion = default)
    {
        await CargaPermitidaAsync(idCarga, cancelacion);
        await repositorio.CancelarAsync(idCarga, usuario.Usuario, cancelacion);
    }

    public async Task<IReadOnlyList<AvisoCarga>> ConsultarAvisosAsync(int idCarga, CancellationToken cancelacion = default)
    {
        await CargaPermitidaAsync(idCarga, cancelacion);
        return await repositorio.ConsultarAvisosAsync(idCarga, cancelacion);
    }

    /// <summary>
    /// Solo se carga a campañas que el usuario puede ver. MISMA regla que la lista de campañas de la
    /// pantalla (ServicioCatalogos): ROOT o con permiso "Cambia cartera" = todas las activas; si no, las suyas.
    /// </summary>
    private async Task<CarteraDto> CampanaPermitidaAsync(byte idCartera, CancellationToken cancelacion)
    {
        if (idCartera == 0) throw new ArgumentException("Selecciona la campaña.");
        var todas = usuario.EsRoot || usuario.Permisos.Contains(Carteras.ServicioCarteras.PermisoCambiaCartera);
        var visibles = await catalogos.ConsultarCarterasAsync(todas ? null : usuario.IdUsuario, cancelacion);
        return visibles.FirstOrDefault(c => c.IdCartera == idCartera)
               ?? throw new ArgumentException("Selecciona una campaña válida.");
    }

    private async Task CargaPermitidaAsync(int idCarga, CancellationToken cancelacion)
    {
        var carga = await repositorio.ConsultarCargaAsync(idCarga, cancelacion)
                    ?? throw new ArgumentException("La carga no existe.");
        await CampanaPermitidaAsync(carga.IdCartera, cancelacion);
    }
}
