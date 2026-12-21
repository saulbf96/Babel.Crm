# Pruebas de punta a punta (Playwright)

Revisan el CRM completo en el navegador. Sirven sobre todo para **antes y después de migrar la base**:
si todas pasan con la base vieja y con la nueva, la migración no rompió nada.

## Variables (PowerShell, una vez por ventana)
```powershell
$env:E2E_USUARIO = "TU_GESTOR"            # usuario telefónico SIN permisos de administración
$env:E2E_CONTRASENA = "..."
$env:E2E_ADMIN_USUARIO = "TU_ADMIN"       # Administrador con la campaña BANCO_AZTECA_LEGAL activa
$env:E2E_ADMIN_CONTRASENA = "..."
```
Las contraseñas nunca van en los archivos.

## Correr
```powershell
cd tests\e2e
npx playwright test --ui              # con ventana, para ver cada paso
npx playwright test                   # todas, sin ventana; luego: npx playwright show-report
npm run test:solo-lectura             # solo las que NO guardan nada
```

## Contra la base del ensayo (UNO_CRM_ENSAYO)
```powershell
$env:E2E_SQL_BASE = 'UNO_CRM_ENSAYO'; $env:E2E_CAMPANA = 'PRUEBAS E2E'
$env:E2E_USUARIO = 'GESTOR';  $env:E2E_CONTRASENA = '...'
$env:E2E_ADMIN_USUARIO = 'ADMIN'; $env:E2E_ADMIN_CONTRASENA = '...'
$env:E2E_ROOT_USUARIO = 'ROOT'; $env:E2E_ROOT_CONTRASENA = '...'   # opcional: solo la prueba de ROOT
```
Antes, una vez: `ensayo/05_datos_prueba_ensayo.sql` (ADMIN y GESTOR con principal PRUEBAS E2E; ADMIN con todas las campañas y todos los permisos).

## Archivos agregados el 09/12/2026 (las pruebas completas)
| Archivo | Guarda datos | Revisa |
|---|---|---|
| acceso-completo | No | Todas las direcciones sin sesión, Inicio/Gestión, dirección que no existe, Acceso denegado, ROOT ve todo, cierre por inactividad, límite de intentos (al final espera 1 min) |
| seguridad | Sí (cuenta de prueba) | API sin sesión = 401, CSRF, crear cuentas por API ya no existe, cookie segura y encabezados, `<script>` no se ejecuta |
| permisos-matriz | Sí (y lo borra) | Los 18 permisos uno por uno: con él abre su pantalla/API; todo lo demás Acceso denegado y 403. Tipificación general, dar permisos (no lo que no tiene, no los propios), no bloquearse a sí mismo |
| personal-completo | Sí (y lo borra) | Alta (validaciones, repetido, dar acceso a otra campaña, altas por fechas, Excel), Consulta (filtros, editar, cancelar, Excel, no editar de otra campaña), Usuarios (solo bloqueados), reglas de contraseña, Asignación (confirmar/cancelar, marcar todos), Bajas (validaciones, detalle, Excel, reactivar) |
| gestion-mas | Sí (cuenta de prueba) | Buscar por nombre/teléfono, sin resultados, cuenta inactiva, teléfono inválido, domicilio editar y correo inválido, TODAS las ramas del árbol, sin tipificar, salir sin guardar, tiempos y productividad, agenda pasada, reglas de promesa, negociación (editar/deshacer/cambiar/quitar), anular con clave mala y buena, minimizar herramientas, receso excedido |
| migrados | No | Cada campaña migrada: cuentas reales (con promesas, con gestiones, vigente, ya salió) — datos, teléfonos y conteos de cada pestaña contra la base; búsqueda < 3 s; pantallas de administración con los datos migrados |
| campana-propia (+11) | Sí (y lo borra) | Versiones de layout, leer desde archivo y quitar las que no vienen, archivo inválido, avisos en Excel, retomar carga, salida masiva, filtros del historial, datos de campaña para el gestor, preguntas y vista previa de tipificación, tipificación general, "Que regrese ya" |

## Qué revisa cada archivo (las 90 originales)
| Archivo | Guarda datos | Revisa |
|---|---|---|
| **campana-propia** | Sí | Ambiente propio de cero a fin: **crea campaña** (no deja sin nombre ni repetida) → la **renombra** → **layout**: reglas que no dejan guardar uno mal hecho, v1 (cuenta, nombre, saldo, teléfono), v2 (agrega, mueve y quita columnas) → **carga de cuentas** con archivo propio → **recarga** con avisos (sin cuenta, repetidas), cancelar y confirmar → **perfiles**: crear, editar, desactivar, eliminar; uno en uso no se elimina → **empleado en la campaña nueva** con perfil nuevo → entra y **gestiona una cuenta cargada**; no ve cuentas de otra campaña → entra a Promesas, no a Campañas ni Usuarios → **Configuración completa en la campaña de prueba**: Lugares, Razones y Fuentes (lista propia, agregar, editar, desactivar, eliminar, volver a la general), Tipificación (lista propia, agregar/editar/quitar opción, reglas de promesa), Recesos (tipos: crear, editar, eliminar), Sesión (minutos), Puestos (crear, editar, eliminar) → **receso normal** del empleado → **receso programado** solo para su perfil (le cae solo, no deja regresar antes, el admin lo termina, se edita y se elimina) → **desactivar campaña** (no deja con personal activo; tras la baja sí) → reactivar → el dado de baja no entra. La limpieza borra la campaña **ZZ PLAYWRIGHT…** con todo lo suyo y los perfiles **PRUEBA PLAYWRIGHT…** |
| acceso, inicio-sesion, sesion | No | Campos vacíos, contraseña equivocada, mayúsculas, cerrar sesión, recargar |
| permisos | No | El gestor no entra a administración; sin sesión manda a acceso |
| buscar-cuenta, historial | No | Buscar/abrir/cerrar cuenta, teléfonos, las 6 pestañas, productividad |
| pantallas-admin | No | Las 10 pantallas de administración abren sin error |
| **ciclo-usuario** | Sí | Crea su propio empleado (perfil Gestor) y perfil, y recorre todo en orden: alta → 1ª entrada con cambio de contraseña → como gestor sin permisos (no ve ni entra a Administración) → calculadora (7+8=15) → nota que se guarda entre sesiones → cerrar sesión → 3 intentos = bloqueo → desbloquear y restablecer (recuperación) → la temporal deja de servir → bloquear a mano → **poner permiso** (perfil nuevo con Usuarios) → **quitar permiso** → borrar perfil → **horario de acceso** (fuera de horario no entra) → asignación → baja → reactivar |
| guardar-gestion | Sí | Gestión sin contacto |
| gestion-completa | Sí | Entrante, siguiente llamada, con contacto (árbol), agregar/editar teléfono, domicilio, cuenta abierta por otro (2 navegadores), receso, calculadora y nota |
| promesa | Sí | Promesa "Parcial" y cancelarla con clave (1 intento malo a propósito) |
| negociacion | Sí | Liquidación con descuento en 3 pagos y cancelarla con clave |
| reporte-pago | Sí | Pago reportado |
| anular-gestion | Sí | Anular con clave; motivo corto |
| promesas-admin | Sí | Buscar/filtrar; el admin cancela una promesa desde su pantalla |
| administracion | Sí (y lo borra) | Configuración: todas las pestañas + agregar/editar/borrar en Lugares, Razones y Fuentes; Campañas (editar, layout, validación); Carga (sin archivo); Cambio de cartera ida y vuelta; consultas de personal |

**No se prueban a propósito** (cambian datos reales): crear campañas, cargar archivos de asignación,
cambiar la campaña principal de alguien, editar el árbol de tipificación, perfiles, puestos y recesos.

**Las que guardan** solo tocan la cuenta de prueba `1-99-9999-999999`, con comentario "Prueba Playwright…",
o con el empleado de prueba PLAYWRIGHT AUTOMATICO PRUEBA, el teléfono 5599990099 y opciones "PRUEBA PLAYWRIGHT",
y antes de correr borran lo de la corrida anterior (`limpieza/limpiar-pruebas.sql`, SOLO base local).
La auditoría no se borra.

⚠️ No correr las que guardan contra producción.
