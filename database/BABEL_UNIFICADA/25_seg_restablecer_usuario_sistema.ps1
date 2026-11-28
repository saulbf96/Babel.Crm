<#
  BABEL_UNIFICADA - 25. Restablecer contraseña de un usuario del sistema (28/11/2026).

  Para usuarios SIN empleado (ADMIN, ROOT), que no se pueden restablecer desde
  la pantalla Usuarios (seg.USP_RESTABLECER_CONTRASENA exige empleado/cartera).
  Hace lo mismo que ese SP:
  - genera una contraseña temporal única que cumple la política (o usa -Contrasena),
  - la anterior pasa a seg.HistorialContrasena,
  - desbloquea, limpia log.AccesoBloqueo y obliga a cambiarla al entrar,
  - deja auditoría RESTABLECE_CONTRASENA.
  La contraseña se muestra UNA sola vez en consola; no se guarda en ningún archivo.

  Uso:
    powershell -ExecutionPolicy Bypass -File database\BABEL_UNIFICADA\25_seg_restablecer_usuario_sistema.ps1 -Usuario ADMIN
#>
param(
    [Parameter(Mandatory = $true)][string]$Usuario,
    [string]$Contrasena,
    [string]$Servidor = 'localhost'
)
$ErrorActionPreference = 'Stop'
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()

function Get-Aleatorio([string]$juego) {
    $b = New-Object byte[] 4
    $rng.GetBytes($b)
    return $juego[[BitConverter]::ToUInt32($b, 0) % $juego.Length]
}

if (-not $Contrasena) {
    # Igual que GeneradorContrasena: 10 caracteres, sin I/l/1/O/0.
    $may = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; $min = 'abcdefghijkmnpqrstuvwxyz'
    $num = '23456789'; $esp = '#$%&*+-=?@'
    $todos = $may + $min + $num + $esp
    $chars = @((Get-Aleatorio $may), (Get-Aleatorio $min), (Get-Aleatorio $num), (Get-Aleatorio $esp))
    while ($chars.Count -lt 10) { $chars += (Get-Aleatorio $todos) }
    $Contrasena = -join ($chars | Sort-Object { $b = New-Object byte[] 4; $rng.GetBytes($b); [BitConverter]::ToUInt32($b, 0) })
}

$c = $Contrasena
if ($c.Length -lt 8 -or $c.Length -gt 30 -or $c -cnotmatch '[A-Z]' -or $c -cnotmatch '[a-z]' -or $c -notmatch '\d' -or $c -notmatch '[^\p{L}\p{N}\s]') {
    throw 'La contraseña no cumple la política: 8-30 caracteres, mayúscula, minúscula, número y carácter especial.'
}

# Mismo formato que HashContrasenasPbkdf2 del backend.
$salt = New-Object byte[] 16
$rng.GetBytes($salt)
$kdf = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($c, $salt, 100000, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
$hash = 'PBKDF2$SHA256$100000$' + [Convert]::ToBase64String($salt) + '$' + [Convert]::ToBase64String($kdf.GetBytes(32))
$kdf.Dispose()

$cn = New-Object System.Data.SqlClient.SqlConnection "Server=$Servidor;Database=BABEL_UNIFICADA;Integrated Security=True;TrustServerCertificate=True;Encrypt=False;"
$cn.Open()
try {
    $cmd = $cn.CreateCommand()
    $cmd.CommandText = @'
SET XACT_ABORT ON;
DECLARE @IdUsuario int = (SELECT IdUsuario FROM seg.Usuario WHERE Usuario = @Usuario AND Activo = 1);
IF @IdUsuario IS NULL BEGIN SELECT 0; RETURN; END
BEGIN TRAN;
INSERT INTO seg.HistorialContrasena (IdUsuario, HashContrasena)
SELECT IdUsuario, HashContrasena FROM seg.Usuario WHERE IdUsuario = @IdUsuario;
UPDATE seg.Usuario
   SET HashContrasena = @Hash, DebeCambiarContrasena = 1, Bloqueado = 0, FechaCambioContrasena = SYSDATETIME()
 WHERE IdUsuario = @IdUsuario;
DELETE FROM log.AccesoBloqueo WHERE Usuario = @Usuario;
INSERT INTO log.Auditoria (Usuario, Accion, Entidad, IdEntidad, Detalle)
VALUES ('SCRIPT_25', 'RESTABLECE_CONTRASENA', 'seg.Usuario', CAST(@IdUsuario AS varchar(20)),
        'Contraseña temporal nueva por script (cambio obligatorio al entrar)');
COMMIT;
SELECT 1;
'@
    [void]$cmd.Parameters.Add('@Usuario', [Data.SqlDbType]::VarChar, 50)
    [void]$cmd.Parameters.Add('@Hash', [Data.SqlDbType]::VarChar, 200)
    $cmd.Parameters['@Usuario'].Value = $Usuario.ToUpperInvariant()
    $cmd.Parameters['@Hash'].Value = $hash
    if ([int]$cmd.ExecuteScalar() -ne 1) { throw "No existe un usuario activo '$Usuario'." }
    Write-Host "Usuario:              $($Usuario.ToUpperInvariant())"
    Write-Host "Contraseña temporal:  $c"
    Write-Host '(Se pedirá cambiarla al entrar. Esta contraseña no se guarda en ningún lado.)'
}
finally { $cn.Close() }
