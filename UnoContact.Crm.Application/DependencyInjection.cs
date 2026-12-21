using UnoContact.Crm.Application.Abstracciones;
using UnoContact.Crm.Application.Acceso;
using UnoContact.Crm.Application.Adm;
using UnoContact.Crm.Application.Campanas;
using UnoContact.Crm.Application.Carteras;
using UnoContact.Crm.Application.Catalogos;
using UnoContact.Crm.Application.Gestion;
using UnoContact.Crm.Application.Rh;
using UnoContact.Crm.Application.Sesion;
using UnoContact.Crm.Application.Usuarios;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace UnoContact.Crm.Application;

public static class DependencyInjection
{
    /// <summary>Registra los casos de uso de la capa de aplicación.</summary>
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.TryAddSingleton(TimeProvider.System); // hora del servidor (horario de acceso)
        services.AddScoped<ContextoAuditoria>(); // quién/IP/equipo/campaña para la auditoría en SQL
        services.AddScoped<IServicioSesion, ServicioSesion>();
        services.AddScoped<IServicioAcceso, ServicioAcceso>();
        services.AddScoped<IServicioCambioContrasena, ServicioCambioContrasena>();
        services.AddScoped<IServicioEmpleados, ServicioEmpleados>();
        services.AddScoped<IServicioBajas, ServicioBajas>();
        services.AddScoped<Promesas.IServicioPromesasAdmin, Promesas.ServicioPromesasAdmin>();
        services.AddScoped<Acceso.IServicioAutorizacion, Acceso.ServicioAutorizacion>();
        services.AddScoped<IServicioAnulacionGestion, ServicioAnulacionGestion>();
        services.AddScoped<IServicioCatalogos, ServicioCatalogos>();
        services.AddScoped<IServicioCarteras, ServicioCarteras>();
        services.AddScoped<IServicioCargas, ServicioCargas>();
        services.AddScoped<IServicioCampanas, ServicioCampanas>();
        services.AddScoped<IServicioPerfiles, ServicioPerfiles>();
        services.AddScoped<Configuracion.IServicioArbolTipificacion, Configuracion.ServicioArbolTipificacion>();
        services.AddScoped<UnoContact.Crm.Application.Configuracion.IServicioConfiguracionCampana, UnoContact.Crm.Application.Configuracion.ServicioConfiguracionCampana>();
        services.AddScoped<UnoContact.Crm.Application.Configuracion.IServicioConfiguracion, UnoContact.Crm.Application.Configuracion.ServicioConfiguracion>();
        services.AddScoped<IServicioGestion, ServicioGestion>();
        services.AddScoped<IServicioHerramientas, ServicioHerramientas>();
        services.AddScoped<IServicioRecesosProgramados, ServicioRecesosProgramados>();
        services.AddScoped<IServicioNotaRapida, ServicioNotaRapida>();
        services.AddScoped<IServicioUsuarios, ServicioUsuarios>();
        return services;
    }
}
