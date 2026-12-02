using UnoContact.Crm.Application.Abstracciones;

namespace UnoContact.Crm.Application.Gestion;

/// <summary>Nota flotante del usuario, como la dejó. X/Y null = donde sale siempre.</summary>
public sealed record NotaRapida(string? Texto, string? Color, string? Estado, int? X, int? Y, bool Fantasma);

public interface IRepositorioNotaRapida
{
    /// <summary>null = nunca ha usado la nota.</summary>
    Task<NotaRapida?> ConsultarAsync(int idUsuario, CancellationToken cancelacion = default);
    Task GuardarAsync(int idUsuario, NotaRapida nota, CancellationToken cancelacion = default);
}

public interface IServicioNotaRapida
{
    Task<NotaRapida> ConsultarAsync(CancellationToken cancelacion = default);
    Task GuardarAsync(NotaRapida nota, CancellationToken cancelacion = default);
}

/// <summary>La nota es SOLO del usuario de la sesión: el cliente nunca manda de quién es.</summary>
public sealed class ServicioNotaRapida(IRepositorioNotaRapida repositorio, IUsuarioActual usuario) : IServicioNotaRapida
{
    public const int LargoMaximo = 2000;
    private static readonly string[] Colores = ["amarillo", "verde", "azul", "rosa", "morado", "gris"];
    private static readonly string[] Estados = ["abierta", "minimizada", "cerrada"];

    public async Task<NotaRapida> ConsultarAsync(CancellationToken cancelacion = default) =>
        await repositorio.ConsultarAsync(usuario.IdUsuario, cancelacion)
        ?? new NotaRapida(string.Empty, "amarillo", "cerrada", null, null, false);

    public Task GuardarAsync(NotaRapida nota, CancellationToken cancelacion = default)
    {
        var texto = nota.Texto ?? string.Empty;
        if (texto.Length > LargoMaximo)
            throw new ArgumentException($"La nota puede tener hasta {LargoMaximo} letras.");
        if (!Colores.Contains(nota.Color) || !Estados.Contains(nota.Estado))
            throw new ArgumentException("La nota no es válida.");
        var conLugar = nota is { X: not null, Y: not null };
        return repositorio.GuardarAsync(
            usuario.IdUsuario,
            nota with { Texto = texto, X = conLugar ? Lugar(nota.X!.Value) : null, Y = conLugar ? Lugar(nota.Y!.Value) : null },
            cancelacion);
    }

    private static int Lugar(int valor) => Math.Clamp(valor, 0, 10_000);
}
