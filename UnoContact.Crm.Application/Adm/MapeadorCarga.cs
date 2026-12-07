using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using UnoContact.Crm.Application.Campanas;

namespace UnoContact.Crm.Application.Adm;

/// <summary>Estado de una fila en la temporal (adm.CargaCuenta.Estado).</summary>
public static class EstadosFila
{
    public const char Valida = 'V';
    public const char Repetida = 'R';   // lo marca la base: vino otra fila de la misma cuenta después
    public const char SinCuenta = 'S';
    public const char Rechazada = 'X';  // obligatorio vacío o cuenta demasiado larga: la cuenta no se toca
}

/// <summary>Una fila del archivo ya convertida con el layout, lista para la temporal.</summary>
public sealed record FilaCarga(
    int Fila,
    string? NumeroCuenta,
    string? NombreCliente,
    decimal? Saldo,
    string? Telefonos,
    string? Datos,
    char Estado,
    string? Avisos);

/// <summary>
/// Convierte las filas del archivo con el layout de la campaña (30/11/2026). Funciones puras.
/// Validaciones mínimas acordadas con el usuario (BABEL no validaba nada): sin número de cuenta se brinca;
/// un dato con formato mal se deja vacío y se avisa; obligatorio vacío = la fila no se aplica.
/// </summary>
public static partial class MapeadorCarga
{
    public const int LongitudCuenta = 50;
    public const int LongitudNombre = 200;
    public const int LongitudTelefonos = 400;
    /// <summary>Tope de ope.Cuenta.Saldo (decimal(18,2)).</summary>
    public const decimal SaldoMaximo = 10_000_000_000_000_000m;
    private const int MaximoEnLista = 10;

    private static readonly string[] FormatosFecha =
        ["yyyy-MM-dd", "yyyy-MM-dd HH:mm:ss", "dd/MM/yyyy", "d/M/yyyy", "dd/MM/yyyy HH:mm:ss", "yyyyMMdd", "dd-MM-yyyy"];

    /// <summary>
    /// El archivo debe traer exactamente las columnas del layout (sin importar orden ni mayúsculas).
    /// Regresa el mensaje de error, o null si coincide.
    /// </summary>
    public static string? ValidarEncabezados(IReadOnlyList<CampoLayout> layout, IReadOnlyList<string> encabezados, string campana, int version)
    {
        var enArchivo = new HashSet<string>(encabezados, StringComparer.OrdinalIgnoreCase);
        var enLayout = new HashSet<string>(layout.Select(c => c.Columna), StringComparer.OrdinalIgnoreCase);
        var faltan = layout.Select(c => c.Columna).Where(c => !enArchivo.Contains(c)).ToList();
        var sobran = encabezados.Where(c => !enLayout.Contains(c)).ToList();
        if (faltan.Count == 0 && sobran.Count == 0) return null;

        var partes = new List<string> { $"El archivo no coincide con el layout de {campana} (versión {version})." };
        if (faltan.Count > 0) partes.Add($"Faltan {faltan.Count}: {Lista(faltan)}.");
        if (sobran.Count > 0) partes.Add($"Sobran {sobran.Count}: {Lista(sobran)}.");
        partes.Add("Si el archivo cambió, edita el layout en Campañas para poder cargarlo.");
        return string.Join(" ", partes);
    }

    /// <summary>Encabezados limpios, con la MISMA regla que al leer el layout (columnas sin nombre = COLUMNA_n).</summary>
    public static List<string> LimpiarEncabezados(IReadOnlyList<string?> fila) => AnalizadorColumnas.Encabezados(fila);

    /// <summary>Convierte una fila. <paramref name="indices"/>: columna del layout → posición en el archivo.</summary>
    public static FilaCarga Mapear(int numeroFila, IReadOnlyList<string?> fila, IReadOnlyList<CampoLayout> layout, IReadOnlyDictionary<string, int> indices)
    {
        string? cuenta = null, nombre = null;
        decimal? saldo = null;
        var telefonos = new List<string>();
        var datos = new Dictionary<string, object?>(StringComparer.Ordinal);
        var avisos = new List<string>();
        var rechazada = false;

        foreach (var campo in layout)
        {
            if (campo.Destino == DestinosCampo.Ignorar) continue;

            var i = indices[campo.Columna];
            var crudo = i < fila.Count ? fila[i]?.Trim() : null;
            if (string.IsNullOrEmpty(crudo)) crudo = null;

            var valor = Convertir(crudo, campo.TipoDato, out var malFormato);
            if (malFormato) avisos.Add($"{campo.Etiqueta}: \"{Recortar(crudo!, 30)}\" no es {NombreTipo(campo.TipoDato)}");

            if (valor is null && campo.Obligatorio && campo.Destino != DestinosCampo.Llave)
            {
                avisos.Add($"Falta {campo.Etiqueta}");
                rechazada = true;
            }

            switch (campo.Destino)
            {
                case DestinosCampo.Llave:
                    cuenta = valor;
                    break;
                case DestinosCampo.Nombre:
                    nombre = valor is null ? null : Recortar(valor, LongitudNombre);
                    break;
                case DestinosCampo.Saldo:
                    if (valor is null) break;
                    var importe = Math.Round(decimal.Parse(valor, CultureInfo.InvariantCulture), 2);
                    if (Math.Abs(importe) < SaldoMaximo) saldo = importe;
                    else avisos.Add($"{campo.Etiqueta}: el importe es demasiado grande");
                    break;
                case DestinosCampo.Telefono:
                    if (valor is not null && !telefonos.Contains(valor)) telefonos.Add(valor);
                    break;
                default:
                    if (valor is not null) datos[campo.Columna] = valor;
                    break;
            }
        }

        var estado = EstadosFila.Valida;
        if (cuenta is null)
        {
            estado = EstadosFila.SinCuenta;
            avisos.Insert(0, "Sin número de cuenta");
        }
        else if (cuenta.Length > LongitudCuenta)
        {
            estado = EstadosFila.Rechazada;
            avisos.Insert(0, $"Número de cuenta de más de {LongitudCuenta} caracteres");
            cuenta = null; // no cabe: no se puede ligar con ninguna cuenta
        }
        else if (rechazada)
        {
            estado = EstadosFila.Rechazada;
        }

        var tels = telefonos.Count == 0 ? null : Recortar(string.Join('|', telefonos), LongitudTelefonos);
        return new FilaCarga(
            numeroFila, cuenta, nombre, saldo, tels,
            datos.Count == 0 ? null : JsonSerializer.Serialize(datos),
            estado,
            avisos.Count == 0 ? null : Recortar(string.Join("; ", avisos), 1000));
    }

    /// <summary>Valor normalizado según el tipo; null si viene vacío o con formato mal (<paramref name="malFormato"/>).</summary>
    public static string? Convertir(string? crudo, string tipo, out bool malFormato)
    {
        malFormato = false;
        if (crudo is null) return null;

        switch (tipo)
        {
            case TiposDato.Entero:
                var entero = crudo.Replace(",", string.Empty);
                if (Entero().IsMatch(entero)) return entero.TrimStart('+');
                // "123.0" de Excel también es entero.
                if (decimal.TryParse(entero, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) && d == decimal.Truncate(d))
                    return decimal.Truncate(d).ToString(CultureInfo.InvariantCulture);
                break;

            case TiposDato.Decimal:
                var texto = crudo.Replace("$", string.Empty).Replace(",", string.Empty).Trim();
                if (decimal.TryParse(texto, NumberStyles.Float, CultureInfo.InvariantCulture, out var dec))
                    return dec.ToString(CultureInfo.InvariantCulture);
                break;

            case TiposDato.Fecha:
                if (DateTime.TryParseExact(crudo, FormatosFecha, CultureInfo.InvariantCulture, DateTimeStyles.None, out var f))
                    return f.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                break;

            case TiposDato.Telefono:
                var digitos = new string(crudo.Where(char.IsDigit).ToArray());
                // "0" o "0000000000" = no hay teléfono (relleno común en los archivos): sin aviso.
                if (digitos.Length == 0 || digitos.All(c => c == '0')) return null;
                if (digitos.Length is >= 7 and <= 15) return digitos;
                break;

            default: // TEXTO
                return crudo;
        }

        malFormato = true;
        return null;
    }

    private static string NombreTipo(string tipo) => tipo switch
    {
        TiposDato.Entero => "un número entero",
        TiposDato.Decimal => "un número",
        TiposDato.Fecha => "una fecha",
        TiposDato.Telefono => "un teléfono",
        _ => "texto",
    };

    private static string Lista(List<string> columnas) =>
        string.Join(", ", columnas.Take(MaximoEnLista)) + (columnas.Count > MaximoEnLista ? $" y {columnas.Count - MaximoEnLista} más" : string.Empty);

    private static string Recortar(string texto, int maximo) => texto.Length <= maximo ? texto : texto[..maximo];

    [GeneratedRegex(@"^[+-]?\d{1,18}$")]
    private static partial Regex Entero();
}
