"""
Prepara la base para la prueba de carga (k6). SOLO base local o una copia: NUNCA producción.

Crea (si no existen):
  * la campaña  ZZ CARGA K6
  * N cuentas   K6-000001 ... con 1 o 2 teléfonos cada una
  * gestores    K6G001 ... (perfil Gestor)        - uno por usuario simulado
  * admins      K6A001 ... (perfil Administrador) - uno por usuario simulado
Todos con la contraseña de $env:CARGA_CONTRASENA, sin cambio obligatorio y desbloqueados.
Todo se borra con limpiar.sql.

Uso (PowerShell):
  $env:CARGA_CONTRASENA = 'La que quieras, p. ej. Carga!2026x'
  python preparar.py                 # 60 usuarios de cada tipo y 3,000 cuentas
  python preparar.py 120 5000        # 120 usuarios de cada tipo y 5,000 cuentas
"""
import base64
import hashlib
import os
import secrets
import subprocess
import sys
import tempfile

SERVIDOR = os.environ.get('CARGA_SQL_SERVIDOR', 'localhost')
BASE = os.environ.get('CARGA_SQL_BASE', 'BABEL_UNIFICADA')
if SERVIDOR.lower() not in ('localhost', '.', '(local)', '127.0.0.1') and os.environ.get('CARGA_PERMITIR_SERVIDOR') != '1':
    sys.exit(f'El servidor {SERVIDOR} no es local. Si es una COPIA de pruebas, pon $env:CARGA_PERMITIR_SERVIDOR = "1".')

contrasena = os.environ.get('CARGA_CONTRASENA')
if not contrasena:
    sys.exit('Falta $env:CARGA_CONTRASENA (la contraseña que tendrán los usuarios de carga).')

usuarios = int(sys.argv[1]) if len(sys.argv) > 1 else 60
cuentas = int(sys.argv[2]) if len(sys.argv) > 2 else 3000
if not (1 <= usuarios <= 500) or not (100 <= cuentas <= 200_000):
    sys.exit('Usuarios: 1 a 500. Cuentas: 100 a 200,000.')

# Mismo formato que HashContrasenasPbkdf2 del servidor: PBKDF2$SHA256$<iteraciones>$<salt>$<clave>
salt = secrets.token_bytes(16)
clave = hashlib.pbkdf2_hmac('sha256', contrasena.encode('utf-8'), salt, 100_000, 32)
hash_ = f"PBKDF2$SHA256$100000${base64.b64encode(salt).decode()}${base64.b64encode(clave).decode()}"

sql = f"""
SET NOCOUNT ON;
SET XACT_ABORT ON;
DECLARE @Usuarios int = {usuarios}, @Cuentas int = {cuentas}, @Hash varchar(200) = '{hash_}';

-- 1. Campaña
IF NOT EXISTS (SELECT 1 FROM cart.Cartera WHERE Nombre = 'ZZ CARGA K6')
    EXEC cart.USP_GUARDA_CAMPANA @Nombre = 'ZZ CARGA K6';
DECLARE @IdCartera tinyint = (SELECT IdCartera FROM cart.Cartera WHERE Nombre = 'ZZ CARGA K6');
UPDATE cart.Cartera SET Activo = 1 WHERE IdCartera = @IdCartera;

-- 2. Cuentas y teléfonos
;WITH N AS (SELECT TOP (@Cuentas) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n
            FROM sys.all_objects a CROSS JOIN sys.all_objects b)
INSERT INTO ope.Cuenta (IdCartera, NumeroCuenta, NombreCliente, Saldo)
SELECT @IdCartera, CONCAT('K6-', RIGHT(CONCAT('000000', n), 6)), CONCAT('CLIENTE CARGA ', RIGHT(CONCAT('000000', n), 6)),
       1000 + (n * 37 % 49000)
FROM N
WHERE NOT EXISTS (SELECT 1 FROM ope.Cuenta c WHERE c.IdCartera = @IdCartera AND c.NumeroCuenta = CONCAT('K6-', RIGHT(CONCAT('000000', n), 6)));

INSERT INTO ope.Telefono (IdCuenta, IdCartera, Numero, Tipo, Origen)
SELECT c.IdCuenta, @IdCartera, CONCAT('55', RIGHT(CONCAT('00000000', c.IdCuenta), 8)), 'CELULAR', 'CARGA K6'
FROM ope.Cuenta c
WHERE c.IdCartera = @IdCartera AND NOT EXISTS (SELECT 1 FROM ope.Telefono t WHERE t.IdCuenta = c.IdCuenta);
INSERT INTO ope.Telefono (IdCuenta, IdCartera, Numero, Tipo, Origen)
SELECT c.IdCuenta, @IdCartera, CONCAT('56', RIGHT(CONCAT('00000000', c.IdCuenta), 8)), 'CASA', 'CARGA K6'
FROM ope.Cuenta c
WHERE c.IdCartera = @IdCartera AND c.IdCuenta % 2 = 0
  AND (SELECT COUNT(*) FROM ope.Telefono t WHERE t.IdCuenta = c.IdCuenta) = 1;

-- 3. Usuarios de carga (con el mismo procedimiento del Alta de empleados)
DECLARE @Puesto tinyint = (SELECT TOP 1 IdPuesto FROM rh.Puesto WHERE Activo = 1 AND Eliminado = 0 ORDER BY IdPuesto);
DECLARE @Sexo tinyint = (SELECT TOP 1 IdSexo FROM cat.Sexo ORDER BY IdSexo);
DECLARE @Gestor tinyint = (SELECT IdPerfil FROM seg.Perfil WHERE Nombre = 'Gestor');
DECLARE @Admin tinyint = (SELECT IdPerfil FROM seg.Perfil WHERE Nombre = 'Administrador');
DECLARE @i int = 1, @k int, @Num varchar(3), @Letra char(1), @Perfil tinyint, @Tipo varchar(10), @Materno varchar(100);
WHILE @i <= @Usuarios
BEGIN
    SET @Num = RIGHT(CONCAT('000', @i), 3);
    SET @k = 0;
    WHILE @k < 2
    BEGIN
        SELECT @Letra = IIF(@k = 0, 'G', 'A'), @Perfil = IIF(@k = 0, @Gestor, @Admin), @Tipo = IIF(@k = 0, 'GESTOR', 'ADMIN');
        IF NOT EXISTS (SELECT 1 FROM seg.Usuario WHERE Usuario = CONCAT('K6', @Letra, @Num))
        BEGIN
            SET @Materno = CONCAT(@Tipo, ' ', @Num);
            EXEC rh.USP_ALTA_EMPLEADO @IdCartera = @IdCartera, @IdPuesto = @Puesto, @IdSexo = @Sexo, @AplicaHorario = 0,
                 @Nombre = 'CARGA', @Paterno = 'K6', @Materno = @Materno, @ConfirmarHomonimo = 1,
                 @UsuarioBase = 'K6', @HashContrasena = @Hash, @IdPerfil = @Perfil;
            -- El alta genera el usuario (K6, K62, ...): se renombra al de su número
            UPDATE u SET Usuario = CONCAT('K6', @Letra, @Num)
            FROM seg.Usuario u JOIN rh.Empleado e ON e.IdEmpleado = u.IdEmpleado
            WHERE e.Nombre = 'CARGA' AND e.Paterno = 'K6' AND e.Materno = @Materno;
        END;
        SET @k += 1;
    END;
    SET @i += 1;
END;

UPDATE u SET HashContrasena = @Hash, DebeCambiarContrasena = 0, Bloqueado = 0, Activo = 1
FROM seg.Usuario u JOIN rh.Empleado e ON e.IdEmpleado = u.IdEmpleado
WHERE e.Nombre = 'CARGA' AND e.Paterno = 'K6' AND (e.Materno LIKE 'GESTOR %' OR e.Materno LIKE 'ADMIN %');

SELECT
    (SELECT COUNT(*) FROM ope.Cuenta WHERE IdCartera = @IdCartera) AS Cuentas,
    (SELECT COUNT(*) FROM ope.Telefono WHERE IdCartera = @IdCartera) AS Telefonos,
    (SELECT COUNT(*) FROM seg.Usuario WHERE Usuario LIKE 'K6G[0-9][0-9][0-9]') AS Gestores,
    (SELECT COUNT(*) FROM seg.Usuario WHERE Usuario LIKE 'K6A[0-9][0-9][0-9]') AS Administradores;
"""

with tempfile.NamedTemporaryFile('w', suffix='.sql', delete=False, encoding='utf-8') as f:
    f.write(sql)
    ruta = f.name
try:
    print(f'Preparando {usuarios} gestores, {usuarios} administradores y {cuentas} cuentas en {SERVIDOR}/{BASE}...')
    r = subprocess.run(['sqlcmd', '-S', SERVIDOR, '-E', '-I', '-b', '-f', '65001', '-d', BASE, '-W', '-i', ruta])
    sys.exit(r.returncode)
finally:
    os.remove(ruta)
