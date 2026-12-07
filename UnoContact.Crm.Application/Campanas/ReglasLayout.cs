namespace UnoContact.Crm.Application.Campanas;

/// <summary>
/// Reglas del layout de una campaña (30/11/2026). Funciones puras para poder probarlas.
/// </summary>
public static class ReglasLayout
{
    public const int MaximoColumnas = 300;
    public const int LongitudColumna = 128;
    public const int LongitudEtiqueta = 100;

    /// <summary>Limpia el layout: recorta textos, numera el orden 1..N, la llave siempre es obligatoria.</summary>
    public static IReadOnlyList<CampoLayout> Normalizar(IEnumerable<CampoLayout>? campos) =>
        (campos ?? [])
            .Select((c, i) =>
            {
                var columna = (c.Columna ?? string.Empty).Trim();
                var etiqueta = string.IsNullOrWhiteSpace(c.Etiqueta) ? columna : c.Etiqueta.Trim();
                var destino = (c.Destino ?? string.Empty).Trim().ToUpperInvariant();
                return new CampoLayout(
                    Orden: i + 1,
                    Columna: columna,
                    Etiqueta: etiqueta,
                    TipoDato: (c.TipoDato ?? string.Empty).Trim().ToUpperInvariant(),
                    Destino: destino,
                    Obligatorio: c.Obligatorio || destino == DestinosCampo.Llave,
                    VisibleGestor: destino != DestinosCampo.Ignorar && c.VisibleGestor);
            })
            .ToList();

    /// <summary>Errores del layout (vacío = válido). Mensajes cortos para mostrar al usuario.</summary>
    public static IReadOnlyList<string> Validar(IReadOnlyList<CampoLayout> campos)
    {
        var errores = new List<string>();
        if (campos.Count == 0)
        {
            errores.Add("Agrega al menos una columna.");
            return errores;
        }

        if (campos.Count > MaximoColumnas)
            errores.Add($"El layout no puede tener más de {MaximoColumnas} columnas.");

        if (campos.Any(c => c.Columna.Length == 0))
            errores.Add("Hay columnas sin nombre.");
        if (campos.Any(c => c.Columna.Length > LongitudColumna))
            errores.Add($"El nombre de una columna no puede pasar de {LongitudColumna} caracteres.");
        if (campos.Any(c => c.Etiqueta.Length > LongitudEtiqueta))
            errores.Add($"La etiqueta no puede pasar de {LongitudEtiqueta} caracteres.");

        var repetidas = campos
            .Where(c => c.Columna.Length > 0)
            .GroupBy(c => c.Columna, StringComparer.OrdinalIgnoreCase)
            .Where(g => g.Count() > 1)
            .Select(g => g.Key)
            .ToList();
        if (repetidas.Count > 0)
            errores.Add($"Columnas repetidas: {string.Join(", ", repetidas)}.");

        var tipoInvalido = campos.Where(c => !TiposDato.Todos.Contains(c.TipoDato)).Select(c => c.Columna).ToList();
        if (tipoInvalido.Count > 0)
            errores.Add($"Elige el tipo de dato de: {string.Join(", ", tipoInvalido)}.");

        var destinoInvalido = campos.Where(c => !DestinosCampo.Todos.Contains(c.Destino)).Select(c => c.Columna).ToList();
        if (destinoInvalido.Count > 0)
            errores.Add($"Elige a dónde va: {string.Join(", ", destinoInvalido)}.");

        var llaves = campos.Where(c => c.Destino == DestinosCampo.Llave).ToList();
        if (llaves.Count != 1)
            errores.Add("Marca una sola columna como número de cuenta.");
        else if (llaves[0].TipoDato is not (TiposDato.Texto or TiposDato.Entero))
            errores.Add("El número de cuenta debe ser texto o entero.");

        if (campos.Count(c => c.Destino == DestinosCampo.Nombre) > 1)
            errores.Add("Solo una columna puede ser el nombre del cliente.");
        if (campos.Any(c => c.Destino == DestinosCampo.Nombre && c.TipoDato != TiposDato.Texto))
            errores.Add("El nombre del cliente debe ser texto.");

        if (campos.Count(c => c.Destino == DestinosCampo.Saldo) > 1)
            errores.Add("Solo una columna puede ser el saldo.");
        if (campos.Any(c => c.Destino == DestinosCampo.Saldo && c.TipoDato is not (TiposDato.Decimal or TiposDato.Entero)))
            errores.Add("El saldo debe ser decimal o entero.");

        var telefonosMalTipo = campos
            .Where(c => c.Destino == DestinosCampo.Telefono && c.TipoDato != TiposDato.Telefono)
            .Select(c => c.Columna)
            .ToList();
        if (telefonosMalTipo.Count > 0)
            errores.Add($"Las columnas de teléfono deben ser tipo Teléfono: {string.Join(", ", telefonosMalTipo)}.");

        return errores;
    }
}
