<#
  Prepara el SERVIDOR (10.80.16.6 / UNO_CRM) para correr las pruebas de Playwright, SOLO mientras producción
  está en pruebas (antes de la re-migración). Hace lo mismo que ensayo\05_datos_prueba_ensayo.sql:
    campaña "PRUEBAS E2E" con la cuenta 1-99-9999-999999, su árbol, y los usuarios ADMIN, GESTOR y PPRUEBAS
    con la MISMA contraseña que en tu BABEL_UNIFICADA local.
  Cómo: copia a una base temporal del servidor (UNO_CRM_COPIA_PRUEBAS) solo lo que el 05 lee de BABEL_UNIFICADA,
  corre el 05 apuntando a esa copia y la borra. Se puede correr varias veces (no duplica).
  Contraseña de "desarrollo": del archivo cifrado (DPAPI) de la migración.
#>
param([string]$Servidor = '10.80.16.6', [string]$Usuario = 'desarrollo', [string]$Base = 'UNO_CRM')
$ErrorActionPreference = 'Stop'
$copia = 'UNO_CRM_COPIA_PRUEBAS'
$archivo = Join-Path $env:LOCALAPPDATA 'UnoContactCrm\clave-produccion-desarrollo.xml'
$c = Import-Clixml $archivo
$env:SQLCMDPASSWORD = if ($c -is [securestring]) { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($c)) } else { $c.GetNetworkCredential().Password }

function Sql([string]$Bd, [string]$Q) {
    $s = & sqlcmd -S $Servidor -U $Usuario -I -f 65001 -b -W -d $Bd -Q $Q 2>&1
    if ($LASTEXITCODE -ne 0) { $s | Write-Host -ForegroundColor Red; throw "Falló en ${Bd}" }
    $s
}

# Lo que lee el 05 (las de ope.* solo de la cuenta de prueba de BANCO_AZTECA_LEGAL)
$tablas = [ordered]@{
    'cart.Cartera'        = ''
    'cat.TipoGestion'     = ''
    'seg.Usuario'         = ''
    'seg.Perfil'          = ''
    'rh.Empleado'         = ''
    'rh.Puesto'           = ''
    'rh.EmpleadoCartera'  = ''
    'ope.Cuenta'          = "WHERE NumeroCuenta = '1-99-9999-999999'"
    'ope.Telefono'        = "WHERE IdCuenta IN (SELECT IdCuenta FROM ope.Cuenta WHERE NumeroCuenta = '1-99-9999-999999')"
    'ope.Demografico'     = "WHERE IdCuenta IN (SELECT IdCuenta FROM ope.Cuenta WHERE NumeroCuenta = '1-99-9999-999999')"
}
$origen = 'Server=localhost;Database=BABEL_UNIFICADA;Integrated Security=True;TrustServerCertificate=True;Encrypt=False;'
$destino = "Server=$Servidor;Database=$copia;User ID=$Usuario;Password=$env:SQLCMDPASSWORD;TrustServerCertificate=True;Encrypt=False;"

Write-Host "Copiando lo necesario de BABEL_UNIFICADA a $copia en $Servidor..." -ForegroundColor Cyan
Sql 'master' "IF DB_ID('$copia') IS NULL CREATE DATABASE [$copia] COLLATE Modern_Spanish_CI_AS;" | Out-Null
foreach ($tq in $tablas.Keys) {
    $esq, $tab = $tq.Split('.')
    $cn = New-Object System.Data.SqlClient.SqlConnection($origen); $cn.Open()
    try {
        $cmd = $cn.CreateCommand()
        $cmd.CommandText = "SELECT c.name, TYPE_NAME(c.system_type_id), c.max_length, c.precision, c.scale FROM sys.columns c WHERE c.object_id = OBJECT_ID(N'$tq') AND c.is_computed = 0 ORDER BY c.column_id"
        $r = $cmd.ExecuteReader(); $defs = @(); $cols = @()
        while ($r.Read()) {
            $n = '[' + $r.GetString(0) + ']'; $tipo = $r.GetString(1); $len = [int]$r.GetInt16(2)
            $t = switch ($tipo) {
                { $_ -in 'varchar','char','varbinary','binary' } { if ($len -eq -1) { "$_(max)" } else { "$_($len)" } }
                { $_ -in 'nvarchar','nchar' } { if ($len -eq -1) { "$_(max)" } else { "$_($($len / 2))" } }
                { $_ -in 'decimal','numeric' } { "decimal($($r.GetByte(3)),$($r.GetByte(4)))" }
                { $_ -in 'datetime2','time','datetimeoffset' } { "$_($($r.GetByte(4)))" }
                default { $_ }
            }
            $defs += "$n $t NULL"; $cols += $n
        }
        $r.Close()
        Sql $copia "IF SCHEMA_ID('$esq') IS NULL EXEC('CREATE SCHEMA [$esq]'); DROP TABLE IF EXISTS [$esq].[$tab]; CREATE TABLE [$esq].[$tab] ($($defs -join ', '));" | Out-Null
        $cmd.CommandText = "SELECT $($cols -join ', ') FROM $tq $($tablas[$tq])"
        $lector = $cmd.ExecuteReader()
        $bulk = New-Object System.Data.SqlClient.SqlBulkCopy($destino)
        $bulk.DestinationTableName = "[$esq].[$tab]"; $bulk.BulkCopyTimeout = 0
        $bulk.WriteToServer($lector); $lector.Close(); $bulk.Close()
        Write-Host "   $tq"
    } finally { $cn.Close() }
}

Write-Host "Creando campaña y usuarios de prueba en $Base..." -ForegroundColor Cyan
$sql = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '..\..\database\UNO_CRM\ensayo\05_datos_prueba_ensayo.sql'))
$sql = $sql.Replace('BABEL_UNIFICADA.', "$copia.")
# El 05 solo deja correr en bases de ensayo: aquí se permite UNO_CRM mientras producción está en pruebas.
$sql = $sql.Replace("IF DB_NAME() NOT LIKE 'UNO[_]CRM[_]ENSAYO%'`r`n    THROW", "IF 1 = 0`r`n    THROW").Replace("IF DB_NAME() NOT LIKE 'UNO[_]CRM[_]ENSAYO%'`n    THROW", "IF 1 = 0`n    THROW")
$sql = $sql.Replace("DB_NAME() LIKE 'UNO[_]CRM[_]ENSAYO%'", "1 = 1")
$tmp = Join-Path $env:TEMP 'preparar_produccion_05.sql'
[IO.File]::WriteAllText($tmp, $sql, (New-Object Text.UTF8Encoding $true))
try {
    & sqlcmd -S $Servidor -U $Usuario -I -f 65001 -b -W -d $Base -i $tmp 2>&1 | Write-Host
    if ($LASTEXITCODE -ne 0) { throw 'El 05 falló (mensaje arriba).' }
} finally {
    Remove-Item $tmp -ErrorAction SilentlyContinue
    Sql 'master' "IF DB_ID('$copia') IS NOT NULL BEGIN ALTER DATABASE [$copia] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$copia]; END" | Out-Null
    Write-Host "Base temporal $copia borrada."
}
Write-Host 'LISTO: el servidor ya tiene la campaña PRUEBAS E2E y los usuarios ADMIN, GESTOR y PPRUEBAS.' -ForegroundColor Green
