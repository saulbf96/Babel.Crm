<#
  Corre las pruebas de Playwright contra el SERVIDOR publicado (https://10.80.16.6, base UNO_CRM), con TU navegador
  visible. SOLO mientras producción está en pruebas (después se re-migra desde cero).
  Antes, una vez: preparar-produccion.ps1 (crea la campaña PRUEBAS E2E y los usuarios ADMIN/GESTOR/PPRUEBAS).
  Contraseñas: las mismas de tus pruebas locales (archivo cifrado claves-pruebas.xml) y la de "desarrollo" para SQL.
  Uso:  powershell -ExecutionPolicy Bypass -File .\correr-produccion.ps1             (todas, ~2-3 h)
        powershell -ExecutionPolicy Bypass -File .\correr-produccion.ps1 gestion     (solo un archivo)
        powershell -ExecutionPolicy Bypass -File .\correr-produccion.ps1 -Ui         (la ventana de Playwright para elegir)
#>
param([string]$Solo = '', [switch]$Ui, [switch]$SinReporte, [string]$Url = 'https://10.80.16.6/UnoContactCrm', [string]$Servidor = '10.80.16.6')
$ErrorActionPreference = 'Stop'
$e2e = $PSScriptRoot
function Texto([securestring]$s) { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) }

$claves = Join-Path $env:LOCALAPPDATA 'UnoContactCrm\claves-pruebas.xml'
if (-not (Test-Path $claves)) { throw "No están guardadas las contraseñas de las pruebas ($claves). Corre una vez correr-todo.ps1 en local." }
$g = Import-Clixml $claves
$sqlc = Import-Clixml (Join-Path $env:LOCALAPPDATA 'UnoContactCrm\clave-produccion-desarrollo.xml')

$env:E2E_URL = $Url
$env:E2E_SQL_SERVIDOR = $Servidor
$env:E2E_SQL_BASE = 'UNO_CRM'
$env:E2E_SQL_USUARIO = 'desarrollo'
$env:SQLCMDPASSWORD = if ($sqlc -is [securestring]) { Texto $sqlc } else { $sqlc.GetNetworkCredential().Password }
$env:E2E_CAMPANA = 'PRUEBAS E2E'
$env:E2E_USUARIO = 'GESTOR'
$env:E2E_ADMIN_USUARIO = 'ADMIN'
$env:E2E_CONTRASENA = Texto $g['GESTOR']
$env:E2E_ADMIN_CONTRASENA = Texto $g['ADMIN']
if ($g.ContainsKey('ROOT')) { $env:E2E_ROOT_USUARIO = 'ROOT'; $env:E2E_ROOT_CONTRASENA = Texto $g['ROOT'] }

Set-Location $e2e
# Sin esto, al haber fallas Playwright abre el reporte y se queda esperando: la corrida nunca termina.
$env:PLAYWRIGHT_HTML_OPEN = 'never'
Remove-Item (Join-Path $e2e '.auth') -Recurse -Force -ErrorAction SilentlyContinue   # sesiones de otra base
if ($Ui) { & npx playwright test --ui; return }
$argumentos = @('playwright', 'test', '--headed', '--reporter=list,html')
if ($Solo) { $argumentos += ($Solo -split ' '); $env:E2E_INICIO_CORRIDA = '' }
else {
    $env:E2E_INICIO_CORRIDA = (& sqlcmd -S $Servidor -U desarrollo -h -1 -W -Q "SET NOCOUNT ON; SELECT CONVERT(varchar(19), SYSDATETIME(), 120)" | Select-Object -First 1).Trim()
    Write-Host "Inicio de la corrida (hora del servidor): $env:E2E_INICIO_CORRIDA"
}
Write-Host "Corriendo las pruebas contra $Url con el navegador visible ($((Get-Date).ToString('HH:mm')))..." -ForegroundColor Cyan
$inicio = Get-Date
& npx @argumentos 2>&1 | Tee-Object -FilePath (Join-Path $e2e ("resultado-produccion-{0}.txt" -f (Get-Date -Format 'yyyyMMdd_HHmm')))
$codigo = $LASTEXITCODE
Write-Host ("Terminó en {0:hh\:mm\:ss}. Resultado en tests\e2e\resultado-produccion-<fecha>.txt" -f ((Get-Date) - $inicio)) -ForegroundColor Cyan
if ($codigo -eq 0) { Write-Host 'TODAS PASARON' -ForegroundColor Green } else { Write-Host 'Hubo pruebas que fallaron: revisa el reporte.' -ForegroundColor Yellow }
if (-not $SinReporte) { & npx playwright show-report }
