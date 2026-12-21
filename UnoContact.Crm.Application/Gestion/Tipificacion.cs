using System.Globalization;

namespace UnoContact.Crm.Application.Gestion;

/// <summary>
/// Cómo se calcula la promesa de una opción del árbol (cat.TipoGestion.Regla). La llena el usuario en Configuración;
/// el mismo cálculo sirve para cualquier combinación. Los textos válidos son los de negociacion-reglas.ts.
/// </summary>
/// <param name="Calculo">LIBRE = el gestor escribe los montos; SALDO = sale de lo que debe el cliente, menos el descuento.</param>
/// <param name="Inicial">Pago inicial: NO, OPCIONAL u OBLIGATORIO (no cuenta en PagosMinimo / PagosMaximo).</param>
public sealed record ReglaPromesa(
    string Calculo = "LIBRE",
    string Inicial = "NO",
    int PagosMinimo = 1,
    int PagosMaximo = 1,
    IReadOnlyList<string>? Frecuencias = null,
    decimal DescuentoMaximo = 0,
    // Qué más se pide: NO, OPCIONAL u OBLIGATORIO.
    string LugarPago = "OPCIONAL",
    string RazonMora = "OBLIGATORIO",
    string FuenteIngreso = "OPCIONAL")
{
    public const int PagosTope = 60;
    public const decimal DescuentoTope = 99.99m;
    public const string UnSoloPago = "UN SOLO PAGO";
    private static readonly string[] Calculos = ["LIBRE", "SALDO"];
    private static readonly string[] Pedir = ["NO", "OPCIONAL", "OBLIGATORIO"];
    private static readonly string[] TodasLasFrecuencias = ["SEMANAL", "QUINCENAL", "MENSUAL"];

    /// <summary>Revisa la regla que armó el usuario y la deja limpia.</summary>
    public ReglaPromesa Validar(string opcion)
    {
        ArgumentException Error(string texto) => new($"“{opcion}”: {texto}");
        if (!Calculos.Contains(Calculo)) throw Error("elige de dónde sale el monto.");
        if (new[] { Inicial, LugarPago, RazonMora, FuenteIngreso }.Any(x => !Pedir.Contains(x)))
            throw Error("revisa qué se pide en la promesa.");
        if (PagosMinimo < 1 || PagosMaximo > PagosTope || PagosMinimo > PagosMaximo)
            throw Error($"los pagos deben ser de 1 a {PagosTope}, y el mínimo no puede pasar del máximo.");
        var varios = PagosMaximo > 1 || Inicial != "NO";
        var frecuencias = varios ? TodasLasFrecuencias.Where(f => Frecuencias?.Contains(f) == true).ToArray() : [];
        if (varios && frecuencias.Length == 0) throw Error("elige cada cuándo puede pagar.");
        var descuento = Calculo == "SALDO" ? DescuentoMaximo : 0;
        if (descuento is < 0 or > DescuentoTope || decimal.Round(descuento, 2) != descuento)
            throw Error("el descuento máximo debe ser de 0 a 99.99 %.");
        return this with { Frecuencias = frecuencias, DescuentoMaximo = descuento };
    }

    /// <summary>¿La promesa que capturó el gestor cumple la regla de su opción?</summary>
    public void ValidarPromesa(SolicitudPromesa s)
    {
        var pagos = s.Negociacion?.Pagos;
        var normales = pagos?.Count(p => p.Numero > 0) ?? 1;
        var conInicial = pagos?.Any(p => p.Numero == 0) ?? false;
        if (normales < PagosMinimo || normales > PagosMaximo)
            throw new ArgumentException(PagosMaximo == 1
                ? "Esta promesa es de un solo pago."
                : $"Captura los pagos: de {PagosMinimo} a {PagosMaximo}.");
        if (conInicial && Inicial == "NO") throw new ArgumentException("Esta promesa no lleva pago inicial.");
        if (!conInicial && Inicial == "OBLIGATORIO") throw new ArgumentException("Captura el pago inicial.");
        if (s.Negociacion is { } n)
        {
            var unico = pagos!.Count == 1 && n.Frecuencia == UnSoloPago;
            if (!unico && Frecuencias?.Contains(n.Frecuencia) != true)
                throw new ArgumentException("Elige cada cuándo va a pagar.");
            if (n.PorcentajeDescuento > DescuentoMaximo)
                throw new ArgumentException(DescuentoMaximo == 0
                    ? "Esta promesa no lleva descuento."
                    : $"El descuento máximo es de {DescuentoMaximo:0.##} %.");
        }
        if (LugarPago == "OBLIGATORIO" && string.IsNullOrWhiteSpace(s.LugarPago)) throw new ArgumentException("Elige dónde va a pagar.");
        if (RazonMora == "OBLIGATORIO" && string.IsNullOrWhiteSpace(s.RazonMora)) throw new ArgumentException("Elige la razón de mora.");
        if (FuenteIngreso == "OBLIGATORIO" && string.IsNullOrWhiteSpace(s.FuenteIngreso)) throw new ArgumentException("Elige la fuente de ingreso.");
    }
}

/// <summary>Pregunta propia de una opción del árbol (cat.TipoGestion.Campos).</summary>
public sealed record CampoGestion(string? Etiqueta, string? Tipo, bool Obligatorio = false, IReadOnlyList<string>? Opciones = null)
{
    public const int CamposMaximos = 15;
    public const int OpcionesMaximas = 50;
    private static readonly string[] Tipos = ["TEXTO", "NUMERO", "DINERO", "FECHA", "LISTA", "SINO"];

    public static IReadOnlyList<CampoGestion>? Validar(IReadOnlyList<CampoGestion>? campos, string opcion)
    {
        ArgumentException Error(string texto) => new($"“{opcion}”: {texto}");
        if (campos is not { Count: > 0 }) return null;
        if (campos.Count > CamposMaximos) throw Error($"puede tener hasta {CamposMaximos} preguntas.");
        var limpios = campos.Select(c =>
        {
            var etiqueta = c.Etiqueta?.Trim();
            if (string.IsNullOrEmpty(etiqueta)) throw Error("hay una pregunta sin texto.");
            if (etiqueta.Length > 50) throw Error($"la pregunta “{etiqueta}” es muy larga (máximo 50 letras).");
            if (!Tipos.Contains(c.Tipo)) throw Error($"elige qué se contesta en “{etiqueta}”.");
            if (c.Tipo != "LISTA") return new CampoGestion(etiqueta, c.Tipo, c.Obligatorio);
            var opciones = (c.Opciones ?? []).Select(o => o?.Trim() ?? "").Where(o => o.Length > 0)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            if (opciones.Length is 0 or > OpcionesMaximas) throw Error($"la lista “{etiqueta}” debe tener de 1 a {OpcionesMaximas} opciones.");
            if (opciones.Any(o => o.Length > 100)) throw Error($"en la lista “{etiqueta}” hay una opción muy larga (máximo 100 letras).");
            return new CampoGestion(etiqueta, c.Tipo, c.Obligatorio, opciones);
        }).ToArray();
        if (limpios.Select(c => c.Etiqueta).Distinct(StringComparer.OrdinalIgnoreCase).Count() != limpios.Length)
            throw Error("hay dos preguntas iguales.");
        return limpios;
    }

    /// <summary>Revisa lo que contestó el gestor contra las preguntas que tiene HOY la opción.</summary>
    public static IReadOnlyList<DatoGestion> Contestar(IReadOnlyList<CampoGestion>? campos, IReadOnlyList<RespuestaCampo>? respuestas)
    {
        var datos = new List<DatoGestion>();
        foreach (var campo in campos ?? [])
        {
            var valor = respuestas?.FirstOrDefault(r => string.Equals(r.Etiqueta?.Trim(), campo.Etiqueta, StringComparison.OrdinalIgnoreCase))?.Valor?.Trim();
            if (string.IsNullOrEmpty(valor))
            {
                if (campo.Obligatorio) throw new ArgumentException($"Contesta “{campo.Etiqueta}”.");
                continue;
            }
            var limpio = campo.Normalizar(valor) ?? throw new ArgumentException($"Revisa lo que contestaste en “{campo.Etiqueta}”.");
            datos.Add(new DatoGestion(datos.Count + 1, campo.Etiqueta!, campo.Tipo!, limpio));
        }
        return datos;
    }

    private string? Normalizar(string valor)
    {
        decimal numero;
        switch (Tipo)
        {
            case "TEXTO":
                return valor.Length <= 500 ? valor : null;
            case "LISTA":
                return Opciones?.FirstOrDefault(o => string.Equals(o, valor, StringComparison.OrdinalIgnoreCase));
            case "SINO":
                return valor is "Sí" or "No" ? valor : null;
            case "FECHA":
                return DateOnly.TryParseExact(valor, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _) ? valor : null;
            default:
                if (!decimal.TryParse(valor, NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out numero)
                    || Math.Abs(numero) > 999_999_999_999m)
                    return null;
                if (Tipo == "DINERO" && (numero < 0 || decimal.Round(numero, 2) != numero)) return null;
                return numero.ToString(CultureInfo.InvariantCulture);
        }
    }
}

/// <summary>Lo que contestó el gestor en una pregunta propia de la opción.</summary>
public sealed record RespuestaCampo(string? Etiqueta, string? Valor);

/// <summary>Respuesta ya revisada (ope.GestionDato). Guarda la pregunta como estaba ese día.</summary>
public sealed record DatoGestion(int Orden, string Etiqueta, string Tipo, string Valor);
