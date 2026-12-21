-- =====================================================================
--  Limpieza de las pruebas Playwright (SOLO base local de desarrollo).
--  Borra de la cuenta de prueba 1-99-9999-999999 las gestiones cuyo
--  comentario empieza con 'Prueba Playwright', y todo lo que cuelga de
--  ellas (promesas, negociaciones, pagos reportados, datos capturados).
--  No toca ninguna otra cuenta ni ninguna gestión real.
--  Lo corre tests/e2e/pruebas/limpieza.ts con sqlcmd -I -f 65001 -b.
-- =====================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @IdCuenta bigint = (SELECT IdCuenta FROM ope.Cuenta WHERE NumeroCuenta = '1-99-9999-999999');
IF @IdCuenta IS NULL
BEGIN
    RAISERROR('No existe la cuenta de prueba 1-99-9999-999999.', 16, 1);
    RETURN;
END;

DECLARE @Gestiones TABLE (IdGestion bigint PRIMARY KEY);
INSERT INTO @Gestiones (IdGestion)
SELECT IdGestion FROM ope.Gestion
WHERE IdCuenta = @IdCuenta AND Comentario LIKE N'Prueba Playwright%';

DECLARE @Promesas TABLE (IdPromesa bigint PRIMARY KEY);
INSERT INTO @Promesas (IdPromesa)
SELECT p.IdPromesa FROM ope.Promesa p JOIN @Gestiones g ON g.IdGestion = p.IdGestion;

BEGIN TRANSACTION;
    DELETE np FROM ope.NegociacionPago np
        JOIN ope.Negociacion n ON n.IdNegociacion = np.IdNegociacion
        JOIN @Promesas p ON p.IdPromesa = n.IdPromesa;
    DELETE n FROM ope.Negociacion n JOIN @Promesas p ON p.IdPromesa = n.IdPromesa;
    DELETE x FROM ope.Promesa x JOIN @Promesas p ON p.IdPromesa = x.IdPromesa;
    DELETE x FROM ope.PagoReportado x JOIN @Gestiones g ON g.IdGestion = x.IdGestion;
    DELETE x FROM ope.GestionDato x JOIN @Gestiones g ON g.IdGestion = x.IdGestion;
    DELETE x FROM ope.MoraFuenteIngreso x JOIN @Gestiones g ON g.IdGestion = x.IdGestion;
    DELETE x FROM ope.Gestion x JOIN @Gestiones g ON g.IdGestion = x.IdGestion;
COMMIT;

DECLARE @NG int = (SELECT COUNT(*) FROM @Gestiones), @NP int = (SELECT COUNT(*) FROM @Promesas);
PRINT CONCAT('Limpieza Playwright: ', @NG, ' gestiones y ', @NP, ' promesas borradas.');


-- ---------------------------------------------------------------------------------
-- Campañas de prueba "ZZ PLAYWRIGHT…" (campana-propia.spec.ts): TODO lo que tengan.
-- Primero la operación (cuentas, gestiones, cargas, layout); la campaña en sí al final,
-- después de borrar al empleado de prueba (su departamento es el de la campaña).
-- ---------------------------------------------------------------------------------
DECLARE @Campanas TABLE (IdCartera tinyint PRIMARY KEY, IdCliente tinyint, IdDepartamento tinyint);
INSERT INTO @Campanas SELECT IdCartera, IdCliente, IdDepartamento FROM cart.Cartera WHERE Nombre LIKE 'ZZ PLAYWRIGHT%';
DECLARE @Cargas TABLE (IdCarga bigint PRIMARY KEY);
INSERT INTO @Cargas SELECT c.IdCarga FROM adm.CargaAsignacion c JOIN @Campanas k ON k.IdCartera = c.IdCartera;

BEGIN TRANSACTION;
    DELETE x FROM ope.NegociacionPago x JOIN ope.Negociacion n ON n.IdNegociacion = x.IdNegociacion JOIN @Campanas k ON k.IdCartera = n.IdCartera;
    DELETE x FROM ope.Negociacion x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.Promesa x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.PagoReportado x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.MoraFuenteIngreso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.GestionDato x JOIN ope.Gestion g ON g.IdGestion = x.IdGestion JOIN @Campanas k ON k.IdCartera = g.IdCartera;
    DELETE x FROM ope.Gestion x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.AgendaLlamada x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.CuentaEnUso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.Nota x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.BlocNota x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.DatoCuenta x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.Demografico x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.EvolucionCuenta x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.Telefono x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM adm.CargaCuenta x JOIN @Cargas c ON c.IdCarga = x.IdCarga;
    DELETE x FROM adm.CargaAsignacionDetalle x JOIN @Cargas c ON c.IdCarga = x.IdCarga;
    DELETE x FROM ope.Cuenta x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM adm.CargaAsignacion x JOIN @Cargas c ON c.IdCarga = x.IdCarga;
    DELETE x FROM cart.LayoutCampo x JOIN cart.LayoutCampana l ON l.IdLayout = x.IdLayout JOIN @Campanas k ON k.IdCartera = l.IdCartera;
    DELETE x FROM cart.LayoutCampana x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM cat.OpcionGestion x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    WHILE EXISTS (SELECT 1 FROM cat.TipoGestion x JOIN @Campanas k ON k.IdCartera = x.IdCarteraOrigen)
        DELETE x FROM cat.TipoGestion x JOIN @Campanas k ON k.IdCartera = x.IdCarteraOrigen
        WHERE NOT EXISTS (SELECT 1 FROM cat.TipoGestion h WHERE h.IdPadre = x.IdTipoGestion);
    DELETE x FROM ope.Receso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.RecesoProgramadoPerfil x JOIN ope.RecesoProgramado r ON r.IdProgramado = x.IdProgramado JOIN @Campanas k ON k.IdCartera = r.IdCartera;
    DELETE x FROM ope.RecesoProgramadoTermino x JOIN ope.RecesoProgramado r ON r.IdProgramado = x.IdProgramado JOIN @Campanas k ON k.IdCartera = r.IdCartera;
    DELETE x FROM ope.RecesoProgramado x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM cat.TipoReceso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
COMMIT;

-- ---------------------------------------------------------------------------------
-- Lo demás que crean las pruebas (07/12/2026). Todo marcado para no tocar nada real:
--  * en la cuenta de prueba: agenda, el teléfono 5599990099, domicilios "PRUEBA PLAYWRIGHT…"
--  * opciones de configuración "PRUEBA PLAYWRIGHT…" (lugares de pago, razones, fuentes)
--  * el empleado de prueba PLAYWRIGHT AUTOMATICO PRUEBA y su usuario (ciclo-usuario.spec.ts)
-- La auditoría (log.Auditoria) NO se borra.
-- ---------------------------------------------------------------------------------
DECLARE @Empleados TABLE (IdEmpleado int PRIMARY KEY);
INSERT INTO @Empleados (IdEmpleado)
SELECT IdEmpleado FROM rh.Empleado WHERE Nombre = 'PLAYWRIGHT' AND Paterno IN ('AUTOMATICO', 'CAMPANA', 'MATRIZ', 'PERSONAL') AND Materno = 'PRUEBA';
DECLARE @Usuarios TABLE (IdUsuario int PRIMARY KEY);
INSERT INTO @Usuarios (IdUsuario) SELECT u.IdUsuario FROM seg.Usuario u JOIN @Empleados e ON e.IdEmpleado = u.IdEmpleado;

IF EXISTS (SELECT 1 FROM ope.Gestion g JOIN @Empleados e ON e.IdEmpleado = g.IdEmpleado)
BEGIN
    RAISERROR('El empleado de prueba tiene gestiones: no se borra (revisar a mano).', 16, 1);
    RETURN;
END;

BEGIN TRANSACTION;
    DELETE FROM ope.AgendaLlamada WHERE IdCuenta = @IdCuenta;
    DELETE FROM ope.Telefono WHERE IdCuenta = @IdCuenta AND Numero = '5599990099';
    DELETE FROM ope.Demografico WHERE IdCuenta = @IdCuenta AND Calle LIKE N'PRUEBA PLAYWRIGHT%';
    DELETE FROM cat.OpcionGestion WHERE Nombre LIKE N'PRUEBA PLAYWRIGHT%';

    DELETE x FROM ope.CuentaEnUso x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM ope.Receso x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM ope.BlocNota x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM ope.Nota x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM ope.AgendaLlamada x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM ope.AgenteOperativo x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM ope.NotaRapida x JOIN @Usuarios u ON u.IdUsuario = x.IdUsuario;
    DELETE x FROM seg.HistorialContrasena x JOIN @Usuarios u ON u.IdUsuario = x.IdUsuario;
    DELETE x FROM seg.Usuario x JOIN @Usuarios u ON u.IdUsuario = x.IdUsuario;
    DELETE x FROM rh.MovimientoBaja x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM rh.EmpleadoCarteraAcceso x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM rh.EmpleadoCartera x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM rh.Empleado x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;

    -- Perfiles de prueba "PRUEBA PLAYWRIGHT…" (solo los que ya nadie usa)
    DECLARE @Perfiles TABLE (IdPerfil int PRIMARY KEY);
    INSERT INTO @Perfiles SELECT p.IdPerfil FROM seg.Perfil p WHERE p.Nombre LIKE 'PRUEBA PLAYWRIGHT%'
        AND NOT EXISTS (SELECT 1 FROM seg.Usuario u WHERE u.IdPerfil = p.IdPerfil)
        AND NOT EXISTS (SELECT 1 FROM rh.Puesto pu WHERE pu.IdPerfil = p.IdPerfil);
    DELETE x FROM ope.RecesoProgramadoPerfil x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;
    DELETE x FROM seg.PerfilPermiso x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;
    DELETE x FROM seg.Perfil x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;

    -- Puestos de prueba "PRUEBA PLAYWRIGHT…" (solo si nadie los usa)
    DELETE p FROM rh.Puesto p WHERE p.Nombre LIKE 'PRUEBA PLAYWRIGHT%'
        AND NOT EXISTS (SELECT 1 FROM rh.Empleado e WHERE e.IdPuesto = p.IdPuesto)
        AND NOT EXISTS (SELECT 1 FROM seg.Usuario u WHERE u.IdPuesto = p.IdPuesto);

    -- La campaña de prueba en sí (ya sin nada colgando)
    DELETE x FROM rh.EmpleadoCarteraAcceso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM rh.EmpleadoCartera x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM rh.MovimientoBaja x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.AgenteOperativo x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM cart.Cartera x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM cart.Cliente x JOIN @Campanas k ON k.IdCliente = x.IdCliente
        WHERE NOT EXISTS (SELECT 1 FROM cart.Cartera c WHERE c.IdCliente = x.IdCliente);
    DELETE x FROM rh.Departamento x JOIN @Campanas k ON k.IdDepartamento = x.IdDepartamento
        WHERE NOT EXISTS (SELECT 1 FROM cart.Cartera c WHERE c.IdDepartamento = x.IdDepartamento)
          AND NOT EXISTS (SELECT 1 FROM rh.Empleado e WHERE e.IdDepartamento = x.IdDepartamento)
          AND NOT EXISTS (SELECT 1 FROM rh.EmpleadoCartera e WHERE e.IdDepartamento = x.IdDepartamento)
          AND NOT EXISTS (SELECT 1 FROM seg.Usuario u WHERE u.IdDepartamento = x.IdDepartamento)
          AND NOT EXISTS (SELECT 1 FROM ope.AgenteOperativo a WHERE a.IdAreaDep = x.IdDepartamento);
COMMIT;

DECLARE @NE int = (SELECT COUNT(*) FROM @Empleados);
DECLARE @NC int = (SELECT COUNT(*) FROM @Campanas);
PRINT CONCAT('Limpieza Playwright: ', @NE, ' empleados de prueba y ', @NC, ' campañas de prueba borrados.');
