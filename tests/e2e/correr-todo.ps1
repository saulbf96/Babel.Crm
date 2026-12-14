<#
  Corre TODAS las pruebas de Playwright contra la base del ensayo (UNO_CRM_ENSAYO), viendo el navegador.
    1. Levanta la aplicación (API + Angular) en otra ventana, si no está arriba.
    2. Espera a que responda https://localhost:51276.
    3. Pide las contraseñas (no se ven al escribir y no se guardan en ningún archivo).
    4. Corre las pruebas con el navegador visible, una por una.
    5. Abre el reporte con fotos de lo que falló.
  Uso:  powershell -ExecutionPolicy Bypass -File .\correr-todo.ps1            (todas)
        powershell -ExecutionPolicy Bypass -File .\correr-todo.ps1 migrados   (solo un archivo)
#>
param([string]$Solo = '', [switch]$OlvidarClaves, [string]$Base = 'UNO_CRM_ENSAYO2')
$ErrorActionPreference = 'Stop'
$e2e = $PSScriptRoot
$raiz = Resolve-Path (Join-Path $e2e '..\..')
$url = 'https://localhost:51276'

function Arriba {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5
        return $r.StatusCode -lt 500
    } catch [System.Net.WebException] {
        return $null -ne $_.Exception.Response   # respondió (aunque sea error de certificado/redirección)
    } catch { return $false }
}

# El certificado de desarrollo no es de confianza para PowerShell 5: se acepta solo para esta revisión.
add-type @"
using System.Net; using System.Security.Cryptography.X509Certificates;
public class ConfiarDesarrollo : ICertificatePolicy { public bool CheckValidationResult(ServicePoint s, X509Certificate c, WebRequest r, int p) { return true; } }
"@ -ErrorAction SilentlyContinue
[System.Net.ServicePointManager]::CertificatePolicy = New-Object ConfiarDesarrollo
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

# ---------------------------------------------------------------- 1 y 2. Aplicación
if (Arriba) {
    Write-Host "La aplicación ya está arriba en $url" -ForegroundColor Green
} else {
    Write-Host 'Levantando la aplicación en otra ventana (no la cierres mientras corren las pruebas)...' -ForegroundColor Cyan
    $servidor = Join-Path $raiz 'UnoContact.Crm.Server'
    Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$servidor'; dotnet run --launch-profile https"
    $inicio = Get-Date
    while (-not (Arriba)) {
        if (((Get-Date) - $inicio).TotalMinutes -gt 5) { throw 'La aplicación no respondió en 5 minutos. Revisa la otra ventana.' }
        Write-Host ("   esperando a la aplicación... {0:mm\:ss}" -f ((Get-Date) - $inicio))
        Start-Sleep -Seconds 10
    }
    Write-Host 'La aplicación está lista.' -ForegroundColor Green
    Start-Sleep -Seconds 5
}

# ---------------------------------------------------------------- 3. Variables y contraseñas
# Las contraseñas se piden UNA sola vez y se guardan CIFRADAS con tu usuario de Windows (DPAPI) en tu carpeta
# personal, fuera del proyecto: nadie más (ni otra cuenta de Windows) las puede leer. Para cambiarlas: -OlvidarClaves.
$archivoClaves = Join-Path $env:LOCALAPPDATA 'UnoContactCrm\claves-pruebas.xml'
if ($OlvidarClaves) { Remove-Item $archivoClaves -ErrorAction SilentlyContinue }
$guardadas = @{}
if (Test-Path $archivoClaves) { $guardadas = Import-Clixml $archivoClaves }
function Texto([securestring]$s) {
    return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}
function Clave([string]$quien, [switch]$Opcional) {
    if ($guardadas.ContainsKey($quien)) { return Texto $guardadas[$quien] }
    $extra = if ($Opcional) { ' (Enter para saltar)' } else { '' }
    $s = Read-Host "Contraseña de $quien$extra (se pide solo esta vez)" -AsSecureString
    if ($s.Length -gt 0) { $guardadas[$quien] = $s }
    return Texto $s
}
$env:E2E_SQL_BASE = $Base   # la MISMA base a la que apunta la aplicación (appsettings)
$env:E2E_CAMPANA = 'PRUEBAS E2E'
$env:E2E_USUARIO = 'GESTOR'
$env:E2E_ADMIN_USUARIO = 'ADMIN'
$env:E2E_CONTRASENA = Clave 'GESTOR'
$env:E2E_ADMIN_CONTRASENA = Clave 'ADMIN'
$r = Clave 'ROOT' -Opcional
if ($r) { $env:E2E_ROOT_USUARIO = 'ROOT'; $env:E2E_ROOT_CONTRASENA = $r }
New-Item -ItemType Directory -Force (Split-Path $archivoClaves) | Out-Null
$guardadas | Export-Clixml $archivoClaves

# ---------------------------------------------------------------- 4. Pruebas
Set-Location $e2e
Remove-Item (Join-Path $e2e '.auth') -Recurse -Force -ErrorAction SilentlyContinue   # sesiones de otra base
$inicioPruebas = Get-Date
Write-Host "Corriendo las pruebas con el navegador visible ($((Get-Date).ToString('HH:mm')))..." -ForegroundColor Cyan
$argumentos = @('playwright', 'test', '--headed', '--reporter=list,html')
if ($Solo) { $argumentos += $Solo; $env:E2E_INICIO_CORRIDA = '' }
else {
    # Corrida completa: hora del SERVIDOR al empezar. La última prueba (zz-cobertura-auditoria) revisa en la auditoría
    # que las 55 acciones del portal se hicieron y que cada una dejó su registro con quién la hizo.
    $env:E2E_INICIO_CORRIDA = (& sqlcmd -S localhost -E -h -1 -W -Q "SET NOCOUNT ON; SELECT CONVERT(varchar(19), SYSDATETIME(), 120)" | Select-Object -First 1).Trim()
    Write-Host "Inicio de la corrida (hora del servidor): $env:E2E_INICIO_CORRIDA"
}
& npx @argumentos 2>&1 | Tee-Object -FilePath (Join-Path $e2e 'resultado.txt')
$codigo = $LASTEXITCODE
Write-Host ("Terminó en {0:hh\:mm\:ss}. Resultado completo en tests\e2e\resultado.txt" -f ((Get-Date) - $inicioPruebas)) -ForegroundColor Cyan
if ($codigo -eq 0) { Write-Host 'TODAS PASARON' -ForegroundColor Green } else { Write-Host 'Hubo pruebas que fallaron: revisa el reporte.' -ForegroundColor Yellow }

# ---------------------------------------------------------------- 5. Reporte
& npx playwright show-report
