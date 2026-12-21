# Prueba de carga (k6): muchos usuarios trabajando a la vez

> **SOLO en tu PC o en un servidor de PRUEBAS con una COPIA de la base. NUNCA en producción.**

## Qué simula
| Quién | Qué hace (al azar, como en la operación real) |
|---|---|
| **Gestores** `K6G001…` | Buscan y abren **sus** cuentas; ven historial, teléfonos, promesas, pagos, domicilios, negociaciones y agenda; "hablan" de 8 a 25 s; guardan gestiones **sin contacto (55 %)**, **con contacto (25 %)**, **promesa (15 %)** y **pago (5 %)**; agendan llamadas; cambian domicilio; agregan teléfonos; toman **recesos** y regresan; escriben su **nota rápida**; consultan su **productividad**; hacen búsquedas pesadas por nombre y teléfono |
| **Administradores** `K6A001…` | Consultan empleados, usuarios, bajas, promesas, campañas, cargas y personal; **dan de alta empleados**, les ponen **horario** y **perfil**, los **bloquean, desbloquean y restablecen su contraseña**, los **dan de baja y reactivan**; **ponen y quitan permisos** a su perfil `K6 PERFIL …`; revisan la configuración |

Todo pasa en la campaña **ZZ CARGA K6** y con lo que ellos mismos crean. No tocan nada real.

## 1. Instalar k6 (una sola vez)
```powershell
winget install k6 --source winget
```
Cierra y abre la PowerShell. Revisa que esté con `k6 version`.

## 2. Preparar los datos
La contraseña **no va en ningún archivo**: va en la variable.
```powershell
cd C:\Users\sbasilio\source\repos\Babel.Crm\tests\carga
$env:CARGA_CONTRASENA = 'Carga!2026x'      # la que quieras
python preparar.py 60 3000                 # 60 = gestores + administradores que vas a simular; 3000 cuentas
```
Crea la campaña ZZ CARGA K6, las cuentas `K6-000001…` y los usuarios `K6G001…`, `K6A001…`.

## 3. Correr (con el CRM prendido)
```powershell
$env:CARGA_GESTORES = '50'      # gestores al mismo tiempo
$env:CARGA_ADMINS   = '5'       # administradores al mismo tiempo  (GESTORES + ADMINS <= lo que preparaste)
$env:CARGA_MINUTOS  = '15'      # cuánto tiempo trabajan todos juntos
$env:CARGA_CUENTAS  = '3000'    # las mismas que preparaste
$env:K6_WEB_DASHBOARD = 'true'
$env:K6_WEB_DASHBOARD_EXPORT = 'reporte-carga.html'
k6 run carga.js
```
- **Mientras corre:** abre `http://127.0.0.1:5665` y verás las gráficas en vivo.
- **Al terminar:** queda `reporte-carga.html` con todo el reporte.
- **Para verlo con tus ojos:** mientras corre, en otra PowerShell corre una prueba de Playwright con navegador (por ejemplo `npx playwright test pruebas/buscar-cuenta.spec.ts --headed` en `tests/e2e`) y observa si el CRM se siente lento.

Duración aproximada: entrada escalonada (≈ 1 minuto por cada 7 gestores) + `CARGA_MINUTOS` + 1 minuto de salida.

## 4. Cómo leer el resultado
| Dato | Qué significa | Meta |
|---|---|---|
| `http_req_failed` | Peticiones que **fallaron** en el servidor (500, caídas) | < 1 % |
| `http_req_duration{accion:abrir_cuenta}` p(95) | El 95 % de las veces abrir una cuenta tardó menos de esto | < 1.5 s |
| `…{accion:guardar_gestion}` p(95) | Guardar la gestión | < 2 s |
| `rechazos_de_negocio` | Reglas del CRM que dijeron "no" (p. ej. "ya tiene una promesa activa"). No son errores del servidor, pero si son muchos, revísalos | — |
| `limite_de_inicio_de_sesion` | Veces que el límite de **10 inicios de sesión por minuto** hizo esperar a alguien | ver nota |
| `sesiones_perdidas` | Usuarios a los que se les cerró la sesión a la mitad | 0 |

✓ verde = cumplió la meta · ✗ rojo = no la cumplió.

Ve subiendo por escalones (**10 → 25 → 50 → 100** gestores) y anota en cuál empiezan los ✗: ese es el límite de ese servidor.

## 5. Limpiar al terminar
```powershell
sqlcmd -S localhost -E -I -f 65001 -b -d BABEL_UNIFICADA -i limpiar.sql
```
Borra la campaña ZZ CARGA K6 con todo lo suyo, los empleados `CARGA K6 …` y los perfiles `K6 PERFIL …`. La auditoría no se borra.

## Nota: límite de 10 inicios de sesión por minuto
El servidor cuenta los inicios de sesión **por dirección IP**. Aquí todos los usuarios simulados salen de tu PC (una sola IP), por eso entran escalonados.
