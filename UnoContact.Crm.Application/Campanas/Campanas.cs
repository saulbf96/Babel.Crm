namespace UnoContact.Crm.Application.Campanas;

/// <summary>Tipos de dato que puede tener una columna del layout.</summary>
public static class TiposDato
{
    public const string Texto = "TEXTO";
    public const string Entero = "ENTERO";
    public const string Decimal = "DECIMAL";
    public const string Fecha = "FECHA";
    public const string Telefono = "TELEFONO";

    public static readonly IReadOnlyList<string> Todos = [Texto, Entero, Decimal, Fecha, Telefono];
}

/// <summary>A dónde va cada columna del archivo al cargar.</summary>
public static class DestinosCampo
{
    /// <summary>Número de cuenta: identifica la cuenta (una sola columna).</summary>
    public const string Llave = "LLAVE";
    public const string Nombre = "NOMBRE";
    public const string Saldo = "SALDO";
    public const string Telefono = "TELEFONO";
    /// <summary>Dato propio de la campaña (se guarda como dato adicional).</summary>
    public const string Adicional = "ADICIONAL";
    /// <summary>La columna viene en el archivo pero no se guarda.</summary>
    public const string Ignorar = "IGNORAR";

    public static readonly IReadOnlyList<string> Todos = [Llave, Nombre, Saldo, Telefono, Adicional, Ignorar];
}

/// <summary>Campaña en la pantalla Campañas (cart.USP_CONSULTA_CAMPANAS_ADMIN).</summary>
public sealed record CampanaAdmin(
    byte IdCartera,
    string Nombre,
    byte IdCliente,
    string Cliente,
    bool Activo,
    int? VersionLayout,
    DateTime? FechaLayout,
    int Campos,
    int Cuentas,
    int Empleados,
    bool ResultadosPropios = false,
    int ResultadosEnLista = 0,
    int PromesaDiasMaximo = 30);

/// <summary>
/// Alta o edición de campaña: solo el nombre (decisión del usuario 30/11/2026). Su cliente y su
/// departamento se crean/renombran por dentro con el mismo nombre (cart.USP_GUARDA_CAMPANA).
/// </summary>
public sealed record SolicitudCampana(string Nombre, bool Activo = true);

public sealed record ResultadoCampana(byte IdCartera, string Nombre);

/// <summary>Una columna del layout.</summary>
public sealed record CampoLayout(
    int Orden,
    string Columna,
    string Etiqueta,
    string TipoDato,
    string Destino,
    bool Obligatorio,
    bool VisibleGestor);

public sealed record LayoutCampana(
    int Version,
    bool Vigente,
    string Origen,
    string? NombreArchivo,
    string? Usuario,
    DateTime FechaRegistro,
    IReadOnlyList<CampoLayout> Campos);

public sealed record VersionLayout(
    int Version,
    bool Vigente,
    string Origen,
    string? NombreArchivo,
    string? Usuario,
    DateTime FechaRegistro,
    int Campos);

/// <param name="Origen">MANUAL (capturado en pantalla) o ARCHIVO (leído de un archivo de ejemplo).</param>
public sealed record SolicitudLayout(IReadOnlyList<CampoLayout> Campos, string Origen, string? NombreArchivo);

public sealed record ResultadoLayout(bool Cambio, int Version, string Mensaje);

/// <summary>Lo que se detectó de una columna del archivo de ejemplo.</summary>
public sealed record ColumnaAnalizada(
    int Orden,
    string Columna,
    string TipoSugerido,
    string DestinoSugerido,
    int PorcentajeVacios,
    int LongitudMaxima,
    bool ValoresUnicos,
    IReadOnlyList<string> Ejemplos);

public sealed record AnalisisArchivo(string NombreArchivo, int Filas, IReadOnlyList<ColumnaAnalizada> Columnas);

public interface IRepositorioCampanas
{
    Task<IReadOnlyList<CampanaAdmin>> ConsultarAsync(CancellationToken cancelacion = default);
    Task<ResultadoCampana> GuardarAsync(byte? idCartera, SolicitudCampana solicitud, CancellationToken cancelacion = default);
    Task<LayoutCampana?> ConsultarLayoutAsync(byte idCartera, int? version, CancellationToken cancelacion = default);
    Task<IReadOnlyList<VersionLayout>> ConsultarVersionesAsync(byte idCartera, CancellationToken cancelacion = default);
    Task<ResultadoLayout> GuardarLayoutAsync(
        byte idCartera, SolicitudLayout solicitud, int idUsuario, string usuario, CancellationToken cancelacion = default);
}

/// <summary>Lee un archivo (Excel o CSV) fila por fila: primero los encabezados, luego los valores como texto.</summary>
public interface ILectorArchivoTabular
{
    /// <exception cref="ArgumentException">Formato no soportado o archivo sin encabezados.</exception>
    IEnumerable<IReadOnlyList<string?>> LeerFilas(Stream archivo, string nombreArchivo);
}

public interface IServicioCampanas
{
    Task<IReadOnlyList<CampanaAdmin>> ConsultarAsync(CancellationToken cancelacion = default);
    Task<ResultadoCampana> CrearAsync(SolicitudCampana solicitud, CancellationToken cancelacion = default);
    Task<ResultadoCampana> EditarAsync(byte idCartera, SolicitudCampana solicitud, CancellationToken cancelacion = default);
    Task<LayoutCampana?> ConsultarLayoutAsync(byte idCartera, int? version, CancellationToken cancelacion = default);
    Task<IReadOnlyList<VersionLayout>> ConsultarVersionesAsync(byte idCartera, CancellationToken cancelacion = default);
    Task<ResultadoLayout> GuardarLayoutAsync(byte idCartera, SolicitudLayout solicitud, CancellationToken cancelacion = default);
    AnalisisArchivo Analizar(Stream archivo, string nombreArchivo);
}
