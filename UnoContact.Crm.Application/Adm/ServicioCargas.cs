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
    IUsuarioActual usuario,
    IEjecutorCargas ejecutor) : IServicioCargas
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
        IEnumerator<IReadOnlyList<string?>>? filas = null;
        var entregado = false; // true = el archivo ya es del trabajo en segundo plano y él lo cierra
        try
        {
            var campana = await CampanaPermitidaAsync(idCartera, cancelacion);
            var layout = await campanas.ConsultarLayoutAsync(idCartera, null, cancelacion)
                         ?? throw new ArgumentException($"{campana.Nombre} todavía no tiene layout. Créalo en Campañas.");

            var nombre = Path.GetFileName(nombreArchivo ?? string.Empty);
            if (nombre.Length > 260) nombre = nombre[..260];

            // Lo que se puede saber al momento se revisa ANTES de tocar la base: si no coincide, no se registra nada.
            filas = lector.LeerFilas(archivo, nombre).GetEnumerator();
            if (!filas.MoveNext()) throw new ArgumentException("El archivo está vacío.");

            var encabezados = MapeadorCarga.LimpiarEncabezados(filas.Current);
            var error = MapeadorCarga.ValidarEncabezados(layout.Campos, encabezados, campana.Nombre, layout.Version);
            if (error is not null) throw new ArgumentException(error);

            var indices = layout.Campos.ToDictionary(
                c => c.Columna,
                c => encabezados.FindIndex(h => string.Equals(h, c.Columna, StringComparison.OrdinalIgnoreCase)),
                StringComparer.OrdinalIgnoreCase);

            var numero = 1; // la fila 1 son los encabezados
            do
            {
                if (!filas.MoveNext()) throw new ArgumentException("El archivo no trae cuentas (solo encabezados).");
                numero++;
            } while (filas.Current.All(string.IsNullOrWhiteSpace));

            // Última parte ligada a la petición. El registro ya no se corta aunque el usuario recargue justo aquí.
            cancelacion.ThrowIfCancellationRequested();
            var idCarga = await repositorio.IniciarAsync(
                idCartera, layout.Version, nombre, usuario.IdUsuario, usuario.Usuario, CancellationToken.None);

            var lectura = filas;
            entregado = ejecutor.Iniciar(idCarga, PasosCarga.Leyendo, async (repo, detener) =>
            {
                try
                {
                    var convertidas = Convertir(lectura, numero, layout.Campos, indices, detener);
                    await repo.GuardarFilasAsync(idCarga, convertidas, detener);
                    await repo.PrepararAsync(idCarga, detener);
                }
                finally
                {
                    lectura.Dispose();
                    await archivo.DisposeAsync();
                }
            });
            if (!entregado) throw new InvalidOperationException("No se pudo iniciar la lectura del archivo.");

            return await ConEstadoAsync(idCarga, CancellationToken.None);
        }
        finally
        {
            if (!entregado)
            {
                filas?.Dispose();
                await archivo.DisposeAsync();
            }
        }
    }

    /// <summary>Convierte las filas con el layout; el lector ya está parado en la primera fila con datos.</summary>
    private static List<FilaCarga> Convertir(
        IEnumerator<IReadOnlyList<string?>> filas, int numero, IReadOnlyList<CampoLayout> campos,
        IReadOnlyDictionary<string, int> indices, CancellationToken detener)
    {
        var convertidas = new List<FilaCarga>();
        do
        {
            detener.ThrowIfCancellationRequested();
            if (!filas.Current.All(string.IsNullOrWhiteSpace)) // renglones en blanco
            {
                if (convertidas.Count >= MaximoFilas)
                    throw new ArgumentException($"El archivo pasa de {MaximoFilas:N0} filas.");
                convertidas.Add(MapeadorCarga.Mapear(numero, filas.Current, campos, indices));
            }
            numero++;
        } while (filas.MoveNext());
        return convertidas;
    }

    public async Task<ResumenCarga> ConsultarCargaAsync(int idCarga, CancellationToken cancelacion = default)
    {
        var carga = await ConEstadoAsync(idCarga, cancelacion);
        await CampanaPermitidaAsync(carga.IdCartera, cancelacion);
        return carga;
    }

    public async Task<ResumenCarga> AplicarAsync(int idCarga, bool confirmaSalidaMasiva, CancellationToken cancelacion = default)
    {
        var carga = await CargaPermitidaAsync(idCarga, cancelacion);
        // Lo evidente se contesta al momento; el SP lo vuelve a validar todo al aplicar.
        if (carga.Estatus != "PREPARADA") throw new ArgumentException("Esta carga ya fue aplicada o cancelada.");
        if (carga.SalidaMasiva && !confirmaSalidaMasiva)
            throw new ArgumentException("Saldrían más del 30 % de las cuentas activas. Confirma que es el archivo correcto.");

        // Se copian aquí: en segundo plano ya no hay sesión.
        var (idUsuario, nombreUsuario) = (usuario.IdUsuario, usuario.Usuario);
        if (!ejecutor.Iniciar(idCarga, PasosCarga.Aplicando,
                (repo, detener) => repo.AplicarAsync(idCarga, confirmaSalidaMasiva, idUsuario, nombreUsuario, detener)))
            throw new ArgumentException("Esta carga ya se está procesando.");
        return carga with { EnProceso = PasosCarga.Aplicando };
    }

    public async Task CancelarAsync(int idCarga, CancellationToken cancelacion = default)
    {
        await CargaPermitidaAsync(idCarga, cancelacion);
        if (ejecutor.Paso(idCarga) is not null)
            throw new ArgumentException("La carga se está procesando. Espera a que termine.");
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

    private async Task<ResumenCarga> CargaPermitidaAsync(int idCarga, CancellationToken cancelacion)
    {
        var carga = await repositorio.ConsultarCargaAsync(idCarga, cancelacion)
                    ?? throw new ArgumentException("La carga no existe.");
        await CampanaPermitidaAsync(carga.IdCartera, cancelacion);
        return carga;
    }

    /// <summary>
    /// El paso se lee ANTES que la base: si ya no hay nada corriendo, lo que diga la base es el resultado final.
    /// Al revés, una carga que termina entre las dos lecturas parecería que falló.
    /// </summary>
    private async Task<ResumenCarga> ConEstadoAsync(int idCarga, CancellationToken cancelacion)
    {
        var paso = ejecutor.Paso(idCarga);
        var carga = await repositorio.ConsultarCargaAsync(idCarga, cancelacion)
                    ?? throw new ArgumentException("La carga no existe.");
        return carga with { EnProceso = paso };
    }
}
