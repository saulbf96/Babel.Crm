namespace UnoContact.Crm.Application.Abstracciones;

/// <summary>
/// Quién, desde dónde y en qué campaña se está trabajando (10/12/2026). El ejecutor de procedimientos se lo pasa a
/// SQL Server en cada conexión (SESSION_CONTEXT): con eso los triggers de auditoría saben quién hizo cada alta,
/// cambio o baja. Por omisión sale de la petición (cookie, IP, navegador); un trabajo en segundo plano (cargas) o
/// el inicio de sesión lo fijan a mano con <see cref="Fijar"/>.
/// </summary>
public sealed class ContextoAuditoria
{
    public string? Usuario { get; private set; }
    public string? Ip { get; private set; }
    public string? Equipo { get; private set; }
    public int? IdCampana { get; private set; }

    /// <summary>true: ya no se toma de la petición.</summary>
    public bool Fijado { get; private set; }

    public void Fijar(string? usuario, string? ip, string? equipo, int? idCampana)
    {
        Usuario = usuario;
        Ip = ip;
        Equipo = equipo;
        IdCampana = idCampana;
        Fijado = true;
    }
}
