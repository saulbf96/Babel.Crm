using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.Application.Configuracion;

/// <summary>Reglas de la promesa que valen para toda la campaña.</summary>
public sealed record ReglasArbol(bool Propio, int PromesaDiasMaximo, bool PromesaTopeSaldo, int PromesasActivasMaximo);

/// <summary>Árbol de una campaña (el suyo o el general). Reglas null = es el general.</summary>
public sealed record ConfiguracionArbol(ReglasArbol? Reglas, IReadOnlyList<TipoGestionDto> Nodos);

/// <summary>
/// Opción del árbol. IdTipoGestion negativo = nueva (solo sirve para decir quién está dentro de quién).
/// El orden es el de la lista.
/// </summary>
public sealed record NodoArbol(
    int IdTipoGestion,
    int? IdPadre,
    string? Nombre,
    string? Contacto,
    string? Accion,
    byte? IdCalificacion = null,
    ReglaPromesa? Regla = null,
    IReadOnlyList<CampoGestion>? Campos = null);

/// <param name="Nodos">El árbol completo; null = no cambia.</param>
/// <param name="Quitados">Opciones que el usuario quitó (para no borrar las que otra persona acaba de agregar).</param>
public sealed record SolicitudArbol(IReadOnlyList<NodoArbol>? Nodos, IReadOnlyList<int>? Quitados = null, ReglasArbol? Reglas = null);

/// <summary>Nodo ya revisado, como lo recibe la base.</summary>
public sealed record NodoGuardar(
    int Clave, int? ClavePadre, int? Id, string Nombre, string Contacto, int Orden, string Accion,
    byte? IdCalificacion, ReglaPromesa? Regla, IReadOnlyList<CampoGestion>? Campos);

public interface IRepositorioArbolTipificacion
{
    Task<ReglasArbol?> ConsultarReglasAsync(byte idCartera, CancellationToken cancelacion = default);

    /// <summary>idCartera null = el árbol general.</summary>
    Task<IReadOnlyList<TipoGestionDto>> ConsultarNodosAsync(byte? idCartera, CancellationToken cancelacion = default);

    Task GuardarAsync(byte? idCartera, IReadOnlyList<NodoGuardar>? nodos, IReadOnlyList<int> quitados, ReglasArbol? reglas, string usuario, CancellationToken cancelacion = default);

    Task CambiarListaAsync(byte idCartera, bool propio, string usuario, CancellationToken cancelacion = default);
}

public interface IServicioArbolTipificacion
{
    Task<ConfiguracionArbol> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default);
    Task<ConfiguracionArbol> GuardarAsync(byte? idCartera, SolicitudArbol solicitud, CancellationToken cancelacion = default);
    Task<ConfiguracionArbol> CambiarListaAsync(byte idCartera, bool propio, CancellationToken cancelacion = default);
}

/// <summary>
/// Configuración → Tipificación (03/12/2026): el usuario arma el árbol que ve el gestor, con los niveles, las promesas
/// y las preguntas que necesite, sin programar. Una opción con otras adentro solo abre el siguiente nivel.
/// </summary>
public sealed class ServicioArbolTipificacion(IRepositorioArbolTipificacion repositorio, IUsuarioActual usuario) : IServicioArbolTipificacion
{
    public const int NivelesMaximos = 10;
    public const int NodosMaximos = 500;
    public const int DiasMaximos = 90;
    public const int PromesasActivasTope = 20;
    private static readonly string[] Contactos = ["TITULAR", "TERCERO", "NO"];
    private static readonly string[] Acciones = ["COMENTARIO", "PROMESA", "PAGO"];

    public async Task<ConfiguracionArbol> ConsultarAsync(byte? idCartera, CancellationToken cancelacion = default)
    {
        ReglasArbol? reglas = null;
        if (idCartera is { } id)
            reglas = await repositorio.ConsultarReglasAsync(id, cancelacion) ?? throw new ArgumentException("La campaña no existe.", nameof(idCartera));
        return new(reglas, await repositorio.ConsultarNodosAsync(idCartera, cancelacion));
    }

    public async Task<ConfiguracionArbol> GuardarAsync(byte? idCartera, SolicitudArbol solicitud, CancellationToken cancelacion = default)
    {
        ArgumentNullException.ThrowIfNull(solicitud);
        var reglas = idCartera is null ? null : solicitud.Reglas;
        if (reglas is { PromesaDiasMaximo: < 1 or > DiasMaximos })
            throw new ArgumentException($"Los días máximos de la promesa deben ser de 1 a {DiasMaximos}.");
        if (reglas is { PromesasActivasMaximo: < 1 or > PromesasActivasTope })
            throw new ArgumentException($"Las promesas activas por cuenta deben ser de 1 a {PromesasActivasTope}.");
        if (solicitud.Nodos is null && reglas is null)
            throw new ArgumentException("No hay cambios que guardar.");

        var nodos = solicitud.Nodos is null ? null : Validar(solicitud.Nodos);
        await repositorio.GuardarAsync(idCartera, nodos, solicitud.Quitados ?? [], reglas, usuario.Usuario, cancelacion);
        return await ConsultarAsync(idCartera, cancelacion);
    }

    public async Task<ConfiguracionArbol> CambiarListaAsync(byte idCartera, bool propio, CancellationToken cancelacion = default)
    {
        await repositorio.CambiarListaAsync(idCartera, propio, usuario.Usuario, cancelacion);
        return await ConsultarAsync(idCartera, cancelacion);
    }

    /// <summary>Que el gestor nunca se quede sin opciones ni con un árbol que no se pueda recorrer.</summary>
    public static IReadOnlyList<NodoGuardar> Validar(IReadOnlyList<NodoArbol> nodos)
    {
        if (nodos.Count > NodosMaximos) throw new ArgumentException($"El árbol puede tener hasta {NodosMaximos} opciones.");
        if (nodos.Any(n => n.IdTipoGestion == 0) || nodos.DistinctBy(n => n.IdTipoGestion).Count() != nodos.Count)
            throw new ArgumentException("Hay opciones repetidas. Actualiza la página.");
        var porId = nodos.ToDictionary(n => n.IdTipoGestion);
        var conHijos = nodos.Where(n => n.IdPadre is not null).Select(n => n.IdPadre!.Value).ToHashSet();
        var orden = new Dictionary<(int?, bool), int>();
        var resultado = new List<NodoGuardar>(nodos.Count);

        foreach (var n in nodos)
        {
            var nombre = n.Nombre?.Trim().ToUpperInvariant() ?? "";
            if (nombre.Length == 0) throw new ArgumentException("Hay una opción sin nombre.");
            if (nombre.Length > 50) throw new ArgumentException($"“{nombre}” es muy largo (máximo 50 letras).");
            if (!Contactos.Contains(n.Contacto)) throw new ArgumentException($"“{nombre}”: elige con quién habló.");

            var nivel = 1;
            for (var p = n; p.IdPadre is { } idPadre; nivel++)
            {
                if (!porId.TryGetValue(idPadre, out p!)) throw new ArgumentException($"“{nombre}” está dentro de una opción que ya no existe.");
                if (nivel >= NivelesMaximos) throw new ArgumentException($"“{nombre}”: el árbol puede tener hasta {NivelesMaximos} niveles.");
                if ((p.Contacto == "NO") != (n.Contacto == "NO")) throw new ArgumentException($"“{nombre}” mezcla “sí hubo contacto” con “no hubo contacto”.");
            }

            var carpeta = conHijos.Contains(n.IdTipoGestion);
            var accion = carpeta ? "COMENTARIO" : n.Accion;
            if (!Acciones.Contains(accion)) throw new ArgumentException($"“{nombre}”: elige qué hace.");
            if (accion != "COMENTARIO" && n.Contacto == "NO") throw new ArgumentException($"“{nombre}”: sin contacto no puede pedir promesa ni pago.");

            var lugar = (n.IdPadre, n.Contacto == "NO");
            orden[lugar] = orden.GetValueOrDefault(lugar) + 1;
            resultado.Add(new NodoGuardar(
                n.IdTipoGestion, n.IdPadre, n.IdTipoGestion > 0 ? n.IdTipoGestion : null, nombre, n.Contacto!, orden[lugar], accion!,
                carpeta ? null : n.IdCalificacion,
                accion == "PROMESA" ? (n.Regla ?? throw new ArgumentException($"“{nombre}”: falta cómo se calcula la promesa.")).Validar(nombre) : null,
                carpeta ? null : CampoGestion.Validar(n.Campos, nombre)));
        }

        if (resultado.GroupBy(n => (n.ClavePadre, n.Contacto == "NO", n.Nombre)).FirstOrDefault(g => g.Count() > 1) is { } repetido)
            throw new ArgumentException($"“{repetido.Key.Nombre}” está dos veces en el mismo lugar.");
        if (!resultado.Any(n => n.Contacto == "NO") || resultado.All(n => n.Contacto == "NO"))
            throw new ArgumentException("Debe haber al menos una opción con contacto y una sin contacto.");
        return resultado;
    }
}
