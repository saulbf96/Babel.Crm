<#
  Escaneo de seguridad COMPLETO con ZAP contra el CRM publicado (https://10.80.16.6/UnoContactCrm).
  SOLO mientras producción está en pruebas: el ataque deja datos basura y después se re-migra desde cero.
  Antes: sin gestores trabajando, avisar a TI (su firewall puede verlo como ataque) y que nadie use el usuario ADMIN
  (sesión única: si alguien entra con ADMIN, ZAP se queda sin sesión).
  Uso:  powershell -ExecutionPolicy Bypass -File .\correr-zap.ps1          (todo, hasta ~4 h)
  Resultado: resultados\zap-reporte-<fecha>.html (para leer) y .json (para revisar los hallazgos).
#>
param([string]$Url = 'https://10.80.16.6/UnoContactCrm', [string]$Usuario = 'ADMIN',
      [string]$Zap = 'C:\Program Files\ZAP\Zed Attack Proxy')
$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
function Texto([securestring]$s) { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) }

# 1. Iniciar sesión con el usuario de pruebas (contraseña del archivo cifrado de las pruebas E2E).
$claves = Join-Path $env:LOCALAPPDATA 'UnoContactCrm\claves-pruebas.xml'
if (-not (Test-Path $claves)) { throw "No están guardadas las contraseñas de las pruebas ($claves)." }
$g = Import-Clixml $claves
$cuerpo = Join-Path $env:TEMP 'zap-acceso.json'
$frasco = Join-Path $env:TEMP 'zap-cookies.txt'
@{ usuario = $Usuario; contrasena = (Texto $g[$Usuario]) } | ConvertTo-Json -Compress | Set-Content $cuerpo -Encoding ASCII
Remove-Item $frasco -ErrorAction SilentlyContinue
$codigo = & curl.exe -sk -o NUL -w "%{http_code}" -c $frasco -H "Content-Type: application/json" -H "X-UnoContact-Crm: 1" `
    --data "@$cuerpo" "$Url/api/acceso/iniciar"
Remove-Item $cuerpo -ErrorAction SilentlyContinue
if ($codigo -ne '200') { throw "No se pudo iniciar sesión con $Usuario (respuesta $codigo). Si dice 429, espera un minuto." }
$linea = Get-Content $frasco | Where-Object { $_ -match '__Host-UnoContactCrm' } | Select-Object -First 1
Remove-Item $frasco -ErrorAction SilentlyContinue
if (-not $linea) { throw 'El servidor no devolvió la cookie de sesión.' }
$env:SESION = ($linea -split "`t")[-1]
Write-Host "Sesión iniciada con $Usuario." -ForegroundColor Green

# 2. Correr ZAP sin ventana con el plan.
$env:CARPETA_ZAP = $aqui -replace '\\', '/'
$env:FECHA = Get-Date -Format 'yyyyMMdd_HHmm'
New-Item -ItemType Directory -Force (Join-Path $aqui 'resultados') | Out-Null
$bitacora = Join-Path $aqui "resultados\zap-bitacora-$env:FECHA.txt"
Write-Host "Escaneando $Url ($((Get-Date).ToString('HH:mm'))). Tarda hasta ~4 h; no cierres esta ventana." -ForegroundColor Cyan
Push-Location $Zap
$ErrorActionPreference = 'Continue'   # ZAP escribe avisos en stderr; en PowerShell 5.1 con 'Stop' eso cortaría el escaneo
try {
    & .\zap.bat -cmd -autorun (Join-Path $aqui 'plan-zap.yaml') 2>&1 | Tee-Object -FilePath $bitacora
} finally {
    Pop-Location
    $env:SESION = $null
}

# 3. Listo. Revisar en la bitácora que no haya muchos 401 (sería que se perdió la sesión a medio escaneo).
Write-Host "Terminó ($((Get-Date).ToString('HH:mm'))). Reporte: tests\seguridad\zap\resultados\zap-reporte-$env:FECHA.html" -ForegroundColor Cyan
