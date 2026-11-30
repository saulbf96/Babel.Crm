using System.Globalization;
using System.Text.RegularExpressions;

namespace UnoContact.Crm.Application.Campanas;

/// <summary>
/// Lee las filas de un archivo de ejemplo (la primera = encabezados) y propone, por columna,
/// el tipo de dato y a dónde va. Función pura: el archivo lo abre <see cref="ILectorArchivoTabular"/>.
/// </summary>
public static partial class AnalizadorColumnas
{
    /// <summary>Tope de valores distintos que se guardan por columna para saber si son únicos.</summary>
    private const int TopeUnicos = 500_000;
    private const int MaximoEjemplos = 2;

    public static AnalisisArchivo Analizar(IEnumerable<IReadOnlyList<string?>> filas, string nombreArchivo)
    {
        using var e = filas.GetEnumerator();
        if (!e.MoveNext())
            throw new ArgumentException("El archivo está vacío.");

        var encabezados = Encabezados(e.Current);
        if (encabezados.Count == 0)
            throw new ArgumentException("La primera fila del archivo debe traer los nombres de las columnas.");

        var repetidas = encabezados.GroupBy(h => h, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (repetidas.Count > 0)
            throw new ArgumentException($"El archivo tiene columnas repetidas: {string.Join(", ", repetidas)}.");

        var perfiles = encabezados.Select(_ => new Perfil()).ToArray();
        var total = 0;
        while (e.MoveNext())
        {
            var fila = e.Current;
            if (fila.All(string.IsNullOrWhiteSpace)) continue; // renglones en blanco al final
            total++;
            for (var i = 0; i < perfiles.Length; i++)
                perfiles[i].Observar(i < fila.Count ? fila[i] : null);
        }

        var columnas = encabezados
            .Select((h, i) => perfiles[i].Resultado(i + 1, h, total))
            .ToList();
        return new AnalisisArchivo(nombreArchivo, total, SugerirDestinos(columnas));
    }

    /// <summary>
    /// Encabezados limpios. Se usa igual al leer el layout y al cargar, para que coincidan:
    /// recorta espacios, quita columnas vacías al final y nombra las que vienen SIN nombre como
    /// COLUMNA_n (su posición), porque pueden traer datos (MOVILIDAD trae datos en la 12 sin encabezado).
    /// </summary>
    public static List<string> Encabezados(IReadOnlyList<string?> fila)
    {
        var lista = fila.Select(h => (h ?? string.Empty).Trim()).ToList();
        while (lista.Count > 0 && lista[^1].Length == 0) lista.RemoveAt(lista.Count - 1);
        return lista.Select((h, i) => h.Length > 0 ? h : $"{PrefijoSinNombre}{i + 1}").ToList();
    }

    /// <summary>Nombre que reciben las columnas sin encabezado: COLUMNA_12.</summary>
    public const string PrefijoSinNombre = "COLUMNA_";

    /// <summary>Destinos sugeridos por nombre y contenido; el usuario los corrige en pantalla.</summary>
    private static IReadOnlyList<ColumnaAnalizada> SugerirDestinos(List<ColumnaAnalizada> columnas)
    {
        // Las columnas vacías NO se ignoran (decisión del usuario 30/11/2026): algún día pueden venir
        // llenas y sus datos se perderían. Van como Dato adicional tipo Texto (acepta cualquier valor).
        var resultado = columnas.Select(c => c with
        {
            DestinoSugerido = c.TipoSugerido == TiposDato.Telefono && c.PorcentajeVacios < 100
                ? DestinosCampo.Telefono
                : DestinosCampo.Adicional,
        }).ToList();

        // Llave: columna completa y sin repetidos; primero por nombre, si no, la primera que cumpla
        // (MOVILIDAD usa "IDUnico"). El usuario la puede cambiar.
        var llave = resultado
            .Where(c => c.PorcentajeVacios == 0 && c.ValoresUnicos && c.TipoSugerido is TiposDato.Texto or TiposDato.Entero)
            .OrderByDescending(c => PareceLlave(c.Columna))
            .ThenBy(c => c.Orden)
            .FirstOrDefault();
        Reemplazar(resultado, llave, DestinosCampo.Llave);

        var nombre = resultado.FirstOrDefault(c =>
            c.DestinoSugerido == DestinosCampo.Adicional && c.TipoSugerido == TiposDato.Texto && PareceNombreCliente(c.Columna));
        Reemplazar(resultado, nombre, DestinosCampo.Nombre);

        var saldo = resultado
            .Where(c => c.DestinoSugerido == DestinosCampo.Adicional
                        && c.TipoSugerido is TiposDato.Decimal or TiposDato.Entero
                        && Normal(c.Columna).StartsWith("SALDO", StringComparison.Ordinal))
            .OrderByDescending(c => Normal(c.Columna) == "SALDO_TOTAL" || Normal(c.Columna) == "SALDO")
            .FirstOrDefault();
        Reemplazar(resultado, saldo, DestinosCampo.Saldo);

        return resultado;
    }

    private static void Reemplazar(List<ColumnaAnalizada> lista, ColumnaAnalizada? columna, string destino)
    {
        if (columna is null) return;
        var i = lista.FindIndex(c => c.Orden == columna.Orden);
        lista[i] = lista[i] with { DestinoSugerido = destino };
    }

    private static int PareceLlave(string columna)
    {
        var n = Normal(columna);
        if (n is "CUENTA" or "NUMERO_CUENTA" or "NUM_CUENTA" or "NO_CUENTA" or "CLIENTE_UNICO" or "IDUNICO" or "ID_UNICO") return 3;
        if (n.Contains("CUENTA") || n.Contains("CREDITO") || n.Contains("CONTRATO") || n.Contains("FOLIO")) return 2;
        if (n.StartsWith("ID_", StringComparison.Ordinal) || n.Contains("CLIENTE")) return 1;
        return 0;
    }

    private static bool PareceNombreCliente(string columna)
    {
        var n = Normal(columna);
        if (!n.Contains("NOMBRE")) return false;
        string[] otros = ["AVAL", "DESPACHO", "EMPLEO", "EMPRESA", "GESTOR", "EMPLEADO", "REFERENCIA", "SUCURSAL"];
        return !otros.Any(n.Contains);
    }

    private static bool PareceTelefono(string columna)
    {
        var n = Normal(columna);
        return n.Contains("TEL") || n.Contains("CEL") || n.Contains("MOVIL") || n.Contains("PHONE");
    }

    private static string Normal(string columna) =>
        Regex.Replace(columna.Trim().ToUpperInvariant(), @"[\s\-\.]+", "_");

    [GeneratedRegex(@"^\d{1,15}$")]
    private static partial Regex SoloDigitos();

    [GeneratedRegex(@"^\d{10}$")]
    private static partial Regex Digitos10();

    [GeneratedRegex(@"^-?\d{1,18}$")]
    private static partial Regex Entero();

    [GeneratedRegex(@"^-?\d+(\.\d+)?$")]
    private static partial Regex Decimal();

    private static readonly string[] FormatosFecha =
        ["yyyy-MM-dd", "yyyy-MM-dd HH:mm:ss", "dd/MM/yyyy", "d/M/yyyy", "dd/MM/yyyy HH:mm:ss", "yyyyMMdd"];

    /// <summary>Lo que se va viendo de una columna.</summary>
    private sealed class Perfil
    {
        private int vacios, llenos, longitudMaxima;
        private bool todosEnteros = true, todosDecimales = true, todasFechas = true, todos10Digitos = true, todosTelefono = true;
        private bool algunCeroInicial;
        private readonly HashSet<string> distintos = new(StringComparer.Ordinal);
        private bool unicos = true, topeAlcanzado;
        private readonly List<string> ejemplos = [];

        public void Observar(string? valor)
        {
            var v = valor?.Trim();
            if (string.IsNullOrEmpty(v))
            {
                vacios++;
                return;
            }

            llenos++;
            if (v.Length > longitudMaxima) longitudMaxima = v.Length;
            if (ejemplos.Count < MaximoEjemplos && !ejemplos.Contains(v)) ejemplos.Add(v);

            // Teléfono: solo dígitos (se aceptan espacios, guiones y paréntesis). Los archivos traen "0"
            // o números cortos cuando no hay teléfono, por eso con nombre de teléfono basta con ser dígitos.
            var digitos = Regex.Replace(v, @"[\s\-\(\)]", string.Empty);
            if (!SoloDigitos().IsMatch(digitos)) todosTelefono = false;
            if (!Digitos10().IsMatch(digitos)) todos10Digitos = false;

            var entero = Entero().IsMatch(v);
            if (entero && v.Length > 1 && v[0] == '0') algunCeroInicial = true;
            if (!entero) todosEnteros = false;
            if (!Decimal().IsMatch(v)) todosDecimales = false;
            if (todasFechas && !DateTime.TryParseExact(v, FormatosFecha, CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                todasFechas = false;

            if (unicos && !topeAlcanzado)
            {
                if (!distintos.Add(v)) unicos = false;
                else if (distintos.Count >= TopeUnicos) topeAlcanzado = true;
            }
        }

        public ColumnaAnalizada Resultado(int orden, string columna, int total)
        {
            string tipo;
            if (llenos == 0) tipo = TiposDato.Texto;
            else if (todosTelefono && (PareceTelefono(columna) || todos10Digitos)) tipo = TiposDato.Telefono;
            // Con ceros a la izquierda (p. ej. "00123") se queda en texto para no perderlos.
            else if (todosEnteros && !algunCeroInicial) tipo = TiposDato.Entero;
            else if (todosDecimales && !algunCeroInicial) tipo = TiposDato.Decimal;
            else if (todasFechas) tipo = TiposDato.Fecha;
            else tipo = TiposDato.Texto;

            var porcentajeVacios = total == 0 ? 100 : (int)Math.Round(100.0 * vacios / total, MidpointRounding.AwayFromZero);
            if (porcentajeVacios == 100 && llenos > 0) porcentajeVacios = 99; // casi vacía no es vacía
            return new ColumnaAnalizada(
                orden, columna, tipo, DestinosCampo.Adicional, porcentajeVacios, longitudMaxima,
                ValoresUnicos: llenos > 0 && unicos && !topeAlcanzado,
                Ejemplos: ejemplos);
        }
    }
}
