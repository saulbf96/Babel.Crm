using System.ComponentModel.DataAnnotations;

namespace UnoContact.Crm.Application.Gestion;

/// <summary>De quién es un teléfono de la cuenta (03/12/2026). Pertenece: TITULAR o REFERIDO.</summary>
public sealed record DeQuienTelefono(
    [StringLength(10)] string? Pertenece,
    [StringLength(100)] string? Nombre = null,
    [StringLength(40)] string? Parentesco = null,
    [StringLength(200)] string? Nota = null)
{
    public const string Titular = "TITULAR";
    public const string Referido = "REFERIDO";

    /// <summary>Los mismos que muestra la pantalla (features/gestion/gestion-reglas.ts).</summary>
    public static IReadOnlyList<string> Parentescos { get; } =
    [
        "Esposo(a)", "Padre o madre", "Hijo(a)", "Hermano(a)", "Otro familiar",
        "Amigo(a)", "Vecino(a)", "Compañero(a) de trabajo", "Otro",
    ];

    /// <summary>Limpia y valida. Solo el referido lleva nombre, parentesco (obligatorio) y nota. null = no se sabe de quién es.</summary>
    public static DeQuienTelefono? Normalizar(DeQuienTelefono? datos)
    {
        switch (Limpiar(datos?.Pertenece)?.ToUpperInvariant())
        {
            case null:
                return null;
            case Titular:
                return new(Titular);
            case Referido:
                var parentesco = Limpiar(datos!.Parentesco)
                    ?? throw new ArgumentException("Elige el parentesco del referido.", nameof(datos));
                if (!Parentescos.Contains(parentesco))
                    throw new ArgumentException("El parentesco no es válido.", nameof(datos));
                return new(Referido, Limpiar(datos.Nombre)?.ToUpperInvariant(), parentesco, Limpiar(datos.Nota));
            default:
                throw new ArgumentException("Indica si el teléfono es del titular o de un referido.", nameof(datos));
        }
    }

    private static string? Limpiar(string? valor) => string.IsNullOrWhiteSpace(valor) ? null : valor.Trim();
}
