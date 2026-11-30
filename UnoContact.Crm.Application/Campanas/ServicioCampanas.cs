using UnoContact.Crm.Application.Abstracciones;

namespace UnoContact.Crm.Application.Campanas;

/// <summary>
/// Pantalla Campañas (30/11/2026): alta/edición de campañas y su layout de carga versionado.
/// Opción B acordada con el usuario: no se crean tablas por campaña; el layout es un catálogo
/// de columnas con tipo de dato y destino.
/// </summary>
public sealed class ServicioCampanas(
    IRepositorioCampanas repositorio,
    ILectorArchivoTabular lector,
    IUsuarioActual usuario) : IServicioCampanas
{
    public const int LongitudNombre = 75;
    public const string OrigenManual = "MANUAL";
    public const string OrigenArchivo = "ARCHIVO";

    public Task<IReadOnlyList<CampanaAdmin>> ConsultarAsync(CancellationToken cancelacion = default) =>
        repositorio.ConsultarAsync(cancelacion);

    public Task<ResultadoCampana> CrearAsync(SolicitudCampana solicitud, CancellationToken cancelacion = default) =>
        repositorio.GuardarAsync(null, Normalizar(solicitud), cancelacion);

    public Task<ResultadoCampana> EditarAsync(byte idCartera, SolicitudCampana solicitud, CancellationToken cancelacion = default)
    {
        if (idCartera == 0) throw new ArgumentException("La campaña no existe.");
        return repositorio.GuardarAsync(idCartera, Normalizar(solicitud), cancelacion);
    }

    public Task<LayoutCampana?> ConsultarLayoutAsync(byte idCartera, int? version, CancellationToken cancelacion = default) =>
        repositorio.ConsultarLayoutAsync(idCartera, version is > 0 ? version : null, cancelacion);

    public Task<IReadOnlyList<VersionLayout>> ConsultarVersionesAsync(byte idCartera, CancellationToken cancelacion = default) =>
        repositorio.ConsultarVersionesAsync(idCartera, cancelacion);

    public Task<ResultadoLayout> GuardarLayoutAsync(byte idCartera, SolicitudLayout solicitud, CancellationToken cancelacion = default)
    {
        if (idCartera == 0) throw new ArgumentException("La campaña no existe.");

        var campos = ReglasLayout.Normalizar(solicitud.Campos);
        var errores = ReglasLayout.Validar(campos);
        if (errores.Count > 0) throw new ArgumentException(string.Join(" ", errores));

        var origen = string.Equals(solicitud.Origen, OrigenArchivo, StringComparison.OrdinalIgnoreCase) ? OrigenArchivo : OrigenManual;
        var archivo = origen == OrigenArchivo && !string.IsNullOrWhiteSpace(solicitud.NombreArchivo)
            ? Path.GetFileName(solicitud.NombreArchivo.Trim())
            : null;
        if (archivo?.Length > 260) archivo = archivo[..260];

        return repositorio.GuardarLayoutAsync(
            idCartera, new SolicitudLayout(campos, origen, archivo), usuario.IdUsuario, usuario.Usuario, cancelacion);
    }

    public AnalisisArchivo Analizar(Stream archivo, string nombreArchivo)
    {
        var nombre = Path.GetFileName(nombreArchivo ?? string.Empty);
        return AnalizadorColumnas.Analizar(lector.LeerFilas(archivo, nombre), nombre);
    }

    private static SolicitudCampana Normalizar(SolicitudCampana s)
    {
        var nombre = UnirEspacios(s.Nombre).ToUpperInvariant();
        if (nombre.Length == 0) throw new ArgumentException("Escribe el nombre de la campaña.");
        if (nombre.Length > LongitudNombre) throw new ArgumentException($"El nombre no puede pasar de {LongitudNombre} caracteres.");

        return new SolicitudCampana(nombre, s.Activo);
    }

    private static string UnirEspacios(string? texto) =>
        string.Join(' ', (texto ?? string.Empty).Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
}
