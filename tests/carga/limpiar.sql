-- =====================================================================
--  Limpieza de la prueba de carga k6 (SOLO base local o copia de pruebas).
--  Borra:
--   * la campaña ZZ CARGA K6 con TODO lo suyo (cuentas, teléfonos, gestiones, promesas,
--     negociaciones, pagos, agenda, recesos, notas, demográficos)
--   * los empleados CARGA K6 ... (preparados) y CARGA KSEIS ... (los que dieron de alta los admins simulados)
--     y sus usuarios
--   * los perfiles "K6 PERFIL ..." que crearon los admins simulados
--  La auditoría (log.Auditoria) NO se borra.
--  Correr:  sqlcmd -S localhost -E -I -f 65001 -b -d BABEL_UNIFICADA -i limpiar.sql
-- =====================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @Campanas TABLE (IdCartera tinyint PRIMARY KEY, IdCliente tinyint, IdDepartamento tinyint);
INSERT INTO @Campanas SELECT IdCartera, IdCliente, IdDepartamento FROM cart.Cartera WHERE Nombre = 'ZZ CARGA K6';

DECLARE @Empleados TABLE (IdEmpleado int PRIMARY KEY);
INSERT INTO @Empleados SELECT IdEmpleado FROM rh.Empleado WHERE Nombre = 'CARGA' AND Paterno IN ('K6', 'KSEIS');
DECLARE @Usuarios TABLE (IdUsuario int PRIMARY KEY);
INSERT INTO @Usuarios SELECT u.IdUsuario FROM seg.Usuario u JOIN @Empleados e ON e.IdEmpleado = u.IdEmpleado;

-- Seguridad: los empleados de carga solo pudieron trabajar en la campaña de carga.
IF EXISTS (SELECT 1 FROM ope.Gestion g JOIN @Empleados e ON e.IdEmpleado = g.IdEmpleado
           WHERE g.IdCartera NOT IN (SELECT IdCartera FROM @Campanas))
BEGIN
    RAISERROR('Hay gestiones de usuarios de carga en OTRA campaña: no se borra nada (revisar a mano).', 16, 1);
    RETURN;
END;

BEGIN TRANSACTION;
    -- Operación de la campaña de carga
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
    DELETE x FROM ope.Cuenta x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.Receso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.RecesoProgramadoPerfil x JOIN ope.RecesoProgramado r ON r.IdProgramado = x.IdProgramado JOIN @Campanas k ON k.IdCartera = r.IdCartera;
    DELETE x FROM ope.RecesoProgramadoTermino x JOIN ope.RecesoProgramado r ON r.IdProgramado = x.IdProgramado JOIN @Campanas k ON k.IdCartera = r.IdCartera;
    DELETE x FROM ope.RecesoProgramado x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM ope.AgenteOperativo x JOIN @Campanas k ON k.IdCartera = x.IdCartera;

    -- Empleados y usuarios de carga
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

    -- Perfiles que crearon los admins simulados (solo si ya nadie los usa)
    DECLARE @Perfiles TABLE (IdPerfil int PRIMARY KEY);
    INSERT INTO @Perfiles SELECT p.IdPerfil FROM seg.Perfil p WHERE p.Nombre LIKE 'K6 PERFIL%'
        AND NOT EXISTS (SELECT 1 FROM seg.Usuario u WHERE u.IdPerfil = p.IdPerfil)
        AND NOT EXISTS (SELECT 1 FROM rh.Puesto pu WHERE pu.IdPerfil = p.IdPerfil);
    DELETE x FROM ope.RecesoProgramadoPerfil x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;
    DELETE x FROM seg.PerfilPermiso x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;
    DELETE x FROM seg.Perfil x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;

    -- La campaña en sí
    DELETE x FROM adm.CargaCuenta x JOIN adm.CargaAsignacion c ON c.IdCarga = x.IdCarga JOIN @Campanas k ON k.IdCartera = c.IdCartera;
    DELETE x FROM adm.CargaAsignacionDetalle x JOIN adm.CargaAsignacion c ON c.IdCarga = x.IdCarga JOIN @Campanas k ON k.IdCartera = c.IdCartera;
    DELETE x FROM adm.CargaAsignacion x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM cart.LayoutCampo x JOIN cart.LayoutCampana l ON l.IdLayout = x.IdLayout JOIN @Campanas k ON k.IdCartera = l.IdCartera;
    DELETE x FROM cart.LayoutCampana x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM cat.OpcionGestion x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    WHILE EXISTS (SELECT 1 FROM cat.TipoGestion x JOIN @Campanas k ON k.IdCartera = x.IdCarteraOrigen)
        DELETE x FROM cat.TipoGestion x JOIN @Campanas k ON k.IdCartera = x.IdCarteraOrigen
        WHERE NOT EXISTS (SELECT 1 FROM cat.TipoGestion h WHERE h.IdPadre = x.IdTipoGestion);
    DELETE x FROM cat.TipoReceso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM rh.EmpleadoCarteraAcceso x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM rh.EmpleadoCartera x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
    DELETE x FROM rh.MovimientoBaja x JOIN @Campanas k ON k.IdCartera = x.IdCartera;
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

DECLARE @NE int = (SELECT COUNT(*) FROM @Empleados), @NC int = (SELECT COUNT(*) FROM @Campanas);
PRINT CONCAT('Limpieza de carga: ', @NE, ' empleados y ', @NC, ' campaña(s) borrados.');
