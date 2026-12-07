using System.Globalization;
using System.Text;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
using UnoContact.Crm.Application.Campanas;

namespace UnoContact.Crm.Infrastructure.Campanas;

/// <summary>
/// Lee Excel (.xlsx, primera hoja) o texto separado (.csv/.txt, coma, punto y coma, tabulador o |)
/// fila por fila sin cargar el archivo completo en memoria (archivos de 60 mil+ filas).
/// Todos los valores salen como texto: números con punto decimal y fechas como yyyy-MM-dd.
/// </summary>
public sealed class LectorArchivoTabular : ILectorArchivoTabular
{
    public IEnumerable<IReadOnlyList<string?>> LeerFilas(Stream archivo, string nombreArchivo)
    {
        var extension = Path.GetExtension(nombreArchivo).ToLowerInvariant();
        return extension switch
        {
            ".xlsx" => LeerExcel(archivo),
            ".csv" or ".txt" => LeerTexto(archivo),
            ".xls" => throw new ArgumentException("El formato .xls (Excel 97-2003) no se puede leer. Guárdalo como .xlsx o .csv."),
            _ => throw new ArgumentException("Sube un archivo .xlsx o .csv."),
        };
    }

    // ------------------------------------------------------------------ Excel
    private static IEnumerable<IReadOnlyList<string?>> LeerExcel(Stream archivo)
    {
        SpreadsheetDocument documento;
        try
        {
            documento = SpreadsheetDocument.Open(archivo, false);
        }
        catch (Exception ex) when (ex is OpenXmlPackageException or InvalidDataException or FileFormatException)
        {
            throw new ArgumentException("El archivo no es un Excel válido.");
        }

        using (documento)
        {
            var libro = documento.WorkbookPart ?? throw new ArgumentException("El archivo no es un Excel válido.");
            var hoja = HojaConDatos(libro)
                       ?? throw new ArgumentException("El Excel no tiene ninguna hoja con datos.");
            var textos = libro.SharedStringTablePart?.SharedStringTable?.Elements<SharedStringItem>()
                .Select(s => s.InnerText).ToArray() ?? [];
            var estilosFecha = EstilosFecha(libro);

            using var lector = OpenXmlReader.Create(hoja);
            while (lector.Read())
            {
                if (lector.ElementType != typeof(Row) || !lector.IsStartElement) continue;

                var fila = new List<string?>();
                if (lector.ReadFirstChild())
                {
                    do
                    {
                        if (lector.ElementType != typeof(Cell)) continue;
                        var celda = (Cell)lector.LoadCurrentElement()!;
                        var indice = IndiceColumna(celda.CellReference?.Value) ?? fila.Count;
                        while (fila.Count < indice) fila.Add(null);
                        fila.Add(ValorCelda(celda, textos, estilosFecha));
                    } while (lector.ReadNextSibling());
                }
                yield return fila;
            }
        }
    }

    /// <summary>
    /// Primera hoja VISIBLE que tenga al menos una fila; si no hay, la primera oculta con filas.
    /// Hay archivos con una hoja "RESUMEN" oculta y vacía antes de la de datos (MOVILIDAD).
    /// </summary>
    private static WorksheetPart? HojaConDatos(WorkbookPart libro)
    {
        var hojas = libro.Workbook?.Sheets?.Elements<Sheet>()
            .Where(s => s.Id?.Value is not null)
            .Select(s => (Visible: s.State?.Value is null || s.State.Value == SheetStateValues.Visible,
                          Parte: (WorksheetPart)libro.GetPartById(s.Id!.Value!)))
            .ToList() ?? [];

        return hojas.Where(h => h.Visible).Select(h => h.Parte).FirstOrDefault(TieneFilas)
               ?? hojas.Where(h => !h.Visible).Select(h => h.Parte).FirstOrDefault(TieneFilas);
    }

    /// <summary>¿La hoja tiene al menos una fila? (lee solo hasta la primera, sin cargar la hoja).</summary>
    private static bool TieneFilas(WorksheetPart hoja)
    {
        using var lector = OpenXmlReader.Create(hoja);
        while (lector.Read())
            if (lector.ElementType == typeof(Row) && lector.IsStartElement) return true;
        return false;
    }

    private static string? ValorCelda(Cell celda, string[] textos, HashSet<uint> estilosFecha)
    {
        var tipo = celda.DataType?.Value;
        if (tipo == CellValues.InlineString) return celda.InlineString?.InnerText;

        var crudo = celda.CellValue?.Text;
        if (crudo is null) return null;

        if (tipo == CellValues.SharedString)
            return int.TryParse(crudo, out var i) && i >= 0 && i < textos.Length ? textos[i] : null;
        if (tipo == CellValues.Boolean) return crudo == "1" ? "1" : "0";
        if (tipo == CellValues.String || tipo == CellValues.Error) return crudo;

        // Número (o fecha guardada como número con formato de fecha).
        if (celda.StyleIndex?.Value is uint estilo && estilosFecha.Contains(estilo)
            && double.TryParse(crudo, NumberStyles.Float, CultureInfo.InvariantCulture, out var oa)
            && oa is > 0 and < 2958466)
        {
            var fecha = DateTime.FromOADate(oa);
            return fecha.TimeOfDay == TimeSpan.Zero
                ? fecha.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
                : fecha.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
        }

        // Excel guarda los decimales como double ("1234.5600000000001") o con notación científica ("1.2E+3"):
        // se regresan como los ve el usuario (el double más corto que da el mismo valor), sin notación científica.
        if ((crudo.Contains('.') || crudo.Contains('E', StringComparison.OrdinalIgnoreCase))
            && double.TryParse(crudo, NumberStyles.Float, CultureInfo.InvariantCulture, out var numero))
        {
            var corto = numero.ToString("R", CultureInfo.InvariantCulture);
            return corto.Contains('E', StringComparison.OrdinalIgnoreCase)
                ? ((decimal)numero).ToString(CultureInfo.InvariantCulture)
                : corto;
        }
        return crudo;
    }

    /// <summary>Índices de estilo (CellFormat) cuyo formato numérico es de fecha.</summary>
    private static HashSet<uint> EstilosFecha(WorkbookPart libro)
    {
        var resultado = new HashSet<uint>();
        var hojaEstilos = libro.WorkbookStylesPart?.Stylesheet;
        if (hojaEstilos?.CellFormats is null) return resultado;

        var personalizados = hojaEstilos.NumberingFormats?.Elements<NumberingFormat>()
            .Where(n => n.NumberFormatId?.Value is not null)
            .ToDictionary(n => n.NumberFormatId!.Value, n => n.FormatCode?.Value ?? string.Empty)
            ?? [];

        uint indice = 0;
        foreach (var formato in hojaEstilos.CellFormats.Elements<CellFormat>())
        {
            var id = formato.NumberFormatId?.Value ?? 0;
            var esFecha = id is (>= 14 and <= 22) or (>= 45 and <= 47)
                          || (personalizados.TryGetValue(id, out var codigo) && PareceFormatoFecha(codigo));
            if (esFecha) resultado.Add(indice);
            indice++;
        }
        return resultado;
    }

    private static bool PareceFormatoFecha(string codigo)
    {
        // Quita textos entre comillas y colores [Red] antes de buscar d/m/y.
        var limpio = new StringBuilder();
        var enComillas = false;
        var enCorchete = false;
        foreach (var c in codigo)
        {
            if (c == '"') { enComillas = !enComillas; continue; }
            if (c == '[') { enCorchete = true; continue; }
            if (c == ']') { enCorchete = false; continue; }
            if (!enComillas && !enCorchete) limpio.Append(char.ToLowerInvariant(c));
        }
        var s = limpio.ToString();
        return s.Contains('d') || s.Contains('y') || (s.Contains('m') && !s.Contains('0') && !s.Contains('#'));
    }

    /// <summary>"AB12" → 27 (base 0).</summary>
    private static int? IndiceColumna(string? referencia)
    {
        if (string.IsNullOrEmpty(referencia)) return null;
        var n = 0;
        foreach (var c in referencia)
        {
            if (c is < 'A' or > 'Z') break;
            n = n * 26 + (c - 'A' + 1);
        }
        return n == 0 ? null : n - 1;
    }

    // ------------------------------------------------------------------ CSV
    /// <summary>
    /// Revisa los primeros bytes: un .csv/.txt debe ser texto. Detecta un Excel renombrado (empieza con "PK")
    /// y archivos binarios (imágenes, PDF…) que de otro modo saldrían como columnas basura.
    /// </summary>
    private static void ValidarQueSeaTexto(Stream archivo)
    {
        if (!archivo.CanSeek) return;
        var inicio = archivo.Position;
        var muestra = new byte[4096];
        var leidos = archivo.Read(muestra, 0, muestra.Length);
        archivo.Position = inicio;
        if (leidos == 0) return;

        if (leidos >= 2 && muestra[0] == (byte)'P' && muestra[1] == (byte)'K')
            throw new ArgumentException("Este archivo es un Excel (.xlsx) con otra extensión. Cámbiale la extensión a .xlsx y vuelve a subirlo.");
        if (leidos >= 4 && muestra[0] == (byte)'%' && muestra[1] == (byte)'P' && muestra[2] == (byte)'D' && muestra[3] == (byte)'F')
            throw new ArgumentException("Este archivo es un PDF. Sube el archivo en .xlsx o .csv.");

        // Texto normal no trae bytes nulos ni muchos caracteres de control.
        var control = 0;
        for (var i = 0; i < leidos; i++)
        {
            var b = muestra[i];
            if (b == 0) throw new ArgumentException("El archivo no es un texto válido (.csv). Sube el archivo en .xlsx o .csv.");
            if (b < 32 && b is not (9 or 10 or 13)) control++;
        }
        if (control * 100 > leidos * 5)
            throw new ArgumentException("El archivo no es un texto válido (.csv). Sube el archivo en .xlsx o .csv.");
    }

    private static IEnumerable<IReadOnlyList<string?>> LeerTexto(Stream archivo)
    {
        ValidarQueSeaTexto(archivo);
        using var lector = new StreamReader(archivo, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
        var primera = lector.ReadLine();
        if (primera is null) yield break;

        var separador = new[] { ',', ';', '\t', '|' }.MaxBy(s => primera.Count(c => c == s));
        yield return Partir(primera, separador);

        string? linea;
        while ((linea = lector.ReadLine()) is not null)
        {
            // Campos entre comillas con saltos de línea: se juntan las líneas hasta cerrar comillas.
            while (linea.Count(c => c == '"') % 2 == 1)
            {
                var siguiente = lector.ReadLine();
                if (siguiente is null) break;
                linea += "\n" + siguiente;
            }
            yield return Partir(linea, separador);
        }
    }

    private static List<string?> Partir(string linea, char separador)
    {
        var campos = new List<string?>();
        var actual = new StringBuilder();
        var enComillas = false;
        for (var i = 0; i < linea.Length; i++)
        {
            var c = linea[i];
            if (enComillas)
            {
                if (c == '"' && i + 1 < linea.Length && linea[i + 1] == '"') { actual.Append('"'); i++; }
                else if (c == '"') enComillas = false;
                else actual.Append(c);
            }
            else if (c == '"') enComillas = true;
            else if (c == separador) { campos.Add(actual.ToString()); actual.Clear(); }
            else actual.Append(c);
        }
        campos.Add(actual.ToString());
        return campos;
    }
}
