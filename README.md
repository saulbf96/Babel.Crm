# UNO Contact CRM

CRM web que reemplaza a los aplicativos de escritorio **BABEL GESTION** (asesor) y **BABEL ADMINISTRATIVO** (back office).
Trabaja sobre una **base local unificada** (`BABEL_UNIFICADA`) con `IdCartera` en las tablas de negocio, sin una base por cartera.

## Tecnología

| Parte | Tecnología |
|---|---|
| Backend | ASP.NET Core Web API, .NET 10 (C#) |
| Frontend | Angular 22 + Angular Material |
| Datos | SQL Server, EF Core 10 y procedimientos almacenados |
| Servidor | IIS |

## Estructura

```
UnoContact.Crm.slnx
├─ UnoContact.Crm.Domain          Entidades y reglas puras (perfiles, puestos)
├─ UnoContact.Crm.Application     Casos de uso e interfaces (acceso, sesión, menú)
├─ UnoContact.Crm.Infrastructure  EF Core, ejecución de procedimientos, usuarios del CRM
├─ UnoContact.Crm.Server          Web API (controladores, seguridad, bitácora)
├─ uno-contact-crm.client          Angular 22 + Material
└─ tests
   ├─ UnoContact.Crm.UnitTests
   └─ UnoContact.Crm.IntegrationTests
```

Dependencias: `Server → Application + Infrastructure`, `Infrastructure → Application`, `Application → Domain`.

## Inicio de sesión

Login **propio del CRM**: usuarios en la base `BABEL_UNIFICADA` (esquema `seg`) con contraseñas **PBKDF2** (nunca en claro). El login del escritorio no se reutiliza porque sus procedimientos están cifrados y la llave ya no se tiene.

- Al tercer intento fallido se bloquea al usuario y se registra en `BABEL_UNIFICADA.log.AccesoBloqueo`.
- El perfil (Asesor, Supervisor, Administrador) sale del **puesto** del usuario: `Seguridad:PuestosPorPerfil` en `appsettings.json` (tabla por confirmar con usuarios).
- La sesión es una cookie `HttpOnly`, `Secure`, `SameSite=Strict` que vence tras 30 minutos sin actividad.
- La contraseña nunca se escribe en bitácora y los usuarios inactivos o bloqueados no entran.

Usuarios de prueba (solo local): se crean con `database/BABEL_UNIFICADA/04_seg_usuarios.sql` y `24_seg_crear_root.ps1`; para poner una contraseña temporal a ADMIN, ROOT u otro usuario usa `25_seg_restablecer_usuario_sistema.ps1`. **Las contraseñas no se escriben en el repositorio.**

**ROOT** (`seg.Usuario.EsRoot = 1`) no tiene campaña: ve y opera **todas** las campañas en Usuarios, Bajas, Consulta/Editar empleados, historial de altas y Asignación de cartera. Los demás administradores solo ven su campaña.

## Módulos de Administración

| Pantalla | Estado |
|---|---|
| Consulta de empleados | Funcional (editar; ROOT edita a cualquiera) |
| Alta de empleados | Funcional (multi-campaña, contraseña temporal única, historial) |
| Bajas de personal | Funcional (baja lógica y reactivación) |
| Usuarios | Funcional (bloquear, desbloquear, restablecer contraseña, buscador) |
| Cambio de cartera | Funcional (cambio de campaña de la sesión) |
| Asignación de cartera | Funcional (cambio de campaña principal; no se mueve a quien tiene cuentas) |
| Campañas | Funcional (alta/edición por nombre y layout de carga versionado) |
| Carga de asignaciones | Funcional (solo proceso Cuadre en esta versión) |

### Campañas y layout de carga

- Cada campaña tiene un **layout versionado** (`cart.LayoutCampana` / `cart.LayoutCampo`): columnas del archivo del cliente con tipo de dato (texto, entero, decimal, fecha, teléfono), destino (número de cuenta, nombre, saldo, teléfono, dato adicional o ignorar), obligatorio y si lo ve el gestor.
- El layout se captura en pantalla o se lee de un archivo de ejemplo (`.xlsx`, `.csv`, `.txt`); editar crea una versión nueva y las anteriores se conservan.
- **No se crean tablas por campaña**: todas comparten las mismas tablas con `IdCartera`; los datos propios de la campaña van en `ope.Cuenta.DatosCarga` (JSON).

### Carga de asignaciones (Cuadre)

El archivo es **diario** y trae la cartera completa: lo que viene es lo que ven los gestores.

1. El archivo debe traer **exactamente** las columnas del layout vigente (si sobran o faltan, se rechaza y dice cuáles).
2. Las filas pasan a la **temporal** `adm.CargaCuenta`, que **nunca se borra** (histórico de cada carga).
3. **Vista previa**: nuevas, se actualizan, regresan, dejan de verse; avisos de repetidas, sin cuenta y datos mal escritos (Excel). Si dejarían de verse más del 30 % de las activas, se pide confirmar.
4. Al confirmar se aplica todo o nada en `ope.Cuenta`: misma cuenta = misma fila; las que no vienen quedan inactivas (no se borran); los teléfonos capturados por gestores no se tocan.

### Scripts de base

`database/` **no se versiona en git**: los scripts viven en `database/BABEL_UNIFICADA/` y deben respaldarse aparte. Se corren con `sqlcmd -S localhost -E -I -f 65001 -i <script>` (`-I` para QUOTED_IDENTIFIER, `-f 65001` para los acentos).

| Script | Qué hace |
|---|---|
| 28 | Campañas y layouts (`cart.LayoutCampana`, `cart.LayoutCampo`) |
| 29 | Carga de asignaciones Cuadre (temporal `adm.CargaCuenta`, aplicar, cancelar, historial) |
| 30 | ROOT en Usuarios y Bajas (todas las campañas) |
| 31 | ROOT en historial de altas |
| 32 | Campaña solo con nombre (cliente y departamento por dentro) |
| 33 | Corrige el índice único de `IdBaseLegacy` (permitía una sola campaña nueva) |
| 34 | Listas de campañas en orden alfabético |
| 35 | ROOT en Asignación de cartera y consulta 20 veces más rápida |

## Configuración local (secretos)

Los secretos **no van en el código ni en `appsettings.json`**. En Visual Studio: clic derecho en `UnoContact.Crm.Server` → **Administrar secretos de usuario** y captura:

```json
{
  "ConnectionStrings": {
    "UnoContact": "Server=localhost;Database=BABEL_UNIFICADA;Integrated Security=true;TrustServerCertificate=true"
  }
}
```

Usa siempre una base **local o de pruebas**, nunca la de producción. La base `BABEL_UNIFICADA` se crea con los scripts de `database/BABEL_UNIFICADA/` (01 a 06, en ese orden).

## Ejecutar

1. Abre `UnoContact.Crm.slnx` en Visual Studio.
2. Proyecto de inicio: `UnoContact.Crm.Server` (perfil `https`).
3. **F5**. Arranca la API y Angular; el navegador abre la pantalla de acceso.

En desarrollo, la raíz del API redirige a Angular (`SpaProxy:Url` en
`appsettings.Development.json`). Si el navegador no abre, revisa que el perfil sea
`https` y que `launchBrowser` esté en `true` en `launchSettings.json`.

Se abre **solo Chrome**: el navegador lo abre el proyecto de Angular (`uno-contact-crm.client/.vscode/launch.json`, perfil "localhost (Chrome)"); la API no abre navegador (`launchBrowser: false`).

URLs de desarrollo: Angular `https://localhost:51276`, API `https://localhost:7263`, salud `https://localhost:7263/api/salud`.

## Pruebas

```powershell
dotnet test                      # .NET (unitarias e integración)
cd uno-contact-crm.client; npx ng test --watch=false   # Angular (Vitest)
```

## Publicar en IIS

1. Clic derecho en `UnoContact.Crm.Server` → **Publicar** → Carpeta. Angular se compila y queda dentro del sitio.
2. En el servidor: Hosting Bundle de .NET 10, sitio con HTTPS y grupo de aplicaciones "Sin código administrado".
3. Secretos del servidor como variable de entorno del grupo de aplicaciones: `ConnectionStrings__UnoContact`.

## Reglas del repositorio

- Ramas: `feature/*` → PR a `release/v.1.00` → `Preprod` → `master`.
- Crear las ramas **sin seguimiento** de release, para que `git push` no suba directo a ella:
  `git switch -c feature/<nombre> --no-track origin/release/v.1.00` y el primer push con `git push -u origin feature/<nombre>`.
- El código descompilado de BABEL **no** se sube aquí.
- Nunca se suben secretos ni datos reales de clientes o empleados.
