-- =====================================================================
--  BABEL_UNIFICADA - 26. Quitar SP obsoletos de seguridad (28/11/2026).
--  - seg.USP_FORZAR_CAMBIO: el botón "Forzar cambio" se quitó de Usuarios
--    (lo cubre "Restablecer contraseña", decisión del usuario).
--  - seg.USP_DEBE_CAMBIAR: lo reemplazó seg.USP_ESTADO_CONTRASENA.
--  La columna seg.Usuario.DebeCambiarContrasena SE QUEDA (la usan Alta,
--  Restablecer, reactivar y el login).
--  Idempotente. Correr con: sqlcmd -S localhost -E -I -f 65001 -i <script>
-- =====================================================================
USE BABEL_UNIFICADA;
GO
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO
DROP PROCEDURE IF EXISTS seg.USP_FORZAR_CAMBIO;
DROP PROCEDURE IF EXISTS seg.USP_DEBE_CAMBIAR;
GO
SELECT name AS QuedanEnSeg FROM sys.procedures
WHERE schema_id = SCHEMA_ID('seg') AND name IN ('USP_FORZAR_CAMBIO', 'USP_DEBE_CAMBIAR');
GO
