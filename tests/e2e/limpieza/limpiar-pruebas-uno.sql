-- =====================================================================
--  Limpieza de las pruebas Playwright en la BASE NUEVA (UNO_CRM_ENSAYO). SOLO base local o de ensayo.
--  Lo mismo que limpiar-pruebas.sql (base vieja) con los nombres nuevos:
--   * en la cuenta de prueba 1-99-9999-999999: gestiones "Prueba Playwright…" y lo que cuelga de ellas,
--     agenda, el teléfono 5599990099, domicilios "PRUEBA PLAYWRIGHT…"
--   * campañas "ZZ PLAYWRIGHT…" con todo lo suyo
--   * empleados PLAYWRIGHT … PRUEBA, sus usuarios, perfiles/puestos/opciones "PRUEBA PLAYWRIGHT…"
--  La auditoría NO se borra. Lo corre tests/e2e/pruebas/limpieza.ts.
-- =====================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() NOT LIKE 'UNO[_]CRM[_]ENSAYO%' AND DB_NAME() <> 'UNO_CRM'   -- UNO_CRM: solo mientras producción está en pruebas (16/12/2026)
    THROW 50999, 'La limpieza de pruebas solo corre en una base de ensayo (UNO_CRM_ENSAYO...).', 1;

DECLARE @IdCuenta bigint = (SELECT TOP 1 IdCuenta FROM cuentas.Cuenta WHERE NumeroCuenta = '1-99-9999-999999' ORDER BY IdCuenta DESC);
IF @IdCuenta IS NULL
BEGIN
    RAISERROR('No existe la cuenta de prueba 1-99-9999-999999 (corre ensayo\05_datos_prueba_ensayo.sql).', 16, 1);
    RETURN;
END;

DECLARE @Gestiones TABLE (IdGestion bigint PRIMARY KEY);
INSERT INTO @Gestiones SELECT IdGestion FROM gestion.Gestion
WHERE IdCuenta = @IdCuenta AND Comentario LIKE N'Prueba Playwright%';
DECLARE @Promesas TABLE (IdPromesa bigint PRIMARY KEY);
INSERT INTO @Promesas SELECT p.IdPromesa FROM gestion.Promesa p JOIN @Gestiones g ON g.IdGestion = p.IdGestion;

BEGIN TRANSACTION;
    DELETE np FROM gestion.NegociacionPago np JOIN gestion.Negociacion n ON n.IdNegociacion = np.IdNegociacion
        JOIN @Promesas p ON p.IdPromesa = n.IdPromesa;
    DELETE n FROM gestion.Negociacion n JOIN @Promesas p ON p.IdPromesa = n.IdPromesa;
    DELETE x FROM gestion.Promesa x JOIN @Promesas p ON p.IdPromesa = x.IdPromesa;
    DELETE x FROM gestion.PagoReportado x JOIN @Gestiones g ON g.IdGestion = x.IdGestion;
    DELETE x FROM gestion.GestionDato x JOIN @Gestiones g ON g.IdGestion = x.IdGestion;
    DELETE x FROM gestion.Gestion x JOIN @Gestiones g ON g.IdGestion = x.IdGestion;
    DELETE FROM cuentas.MoraFuenteIngreso WHERE IdCuenta = @IdCuenta;
    DELETE FROM gestion.Agenda WHERE IdCuenta = @IdCuenta;
    DELETE FROM gestion.CuentaEnUso WHERE IdCuenta = @IdCuenta;
    UPDATE g SET IdTelefono = NULL FROM gestion.Gestion g JOIN cuentas.Telefono t ON t.IdTelefono = g.IdTelefono
        WHERE t.IdCuenta = @IdCuenta AND t.Numero = '5599990099';
    DELETE FROM cuentas.Telefono WHERE IdCuenta = @IdCuenta AND Numero = '5599990099';
    DELETE FROM cuentas.Domicilio WHERE IdCuenta = @IdCuenta AND Calle LIKE N'PRUEBA PLAYWRIGHT%';
    DELETE FROM cuentas.Correo WHERE IdCuenta = @IdCuenta AND Correo LIKE N'%playwright%';
    DELETE FROM catalogos.OpcionLista WHERE Nombre LIKE N'PRUEBA PLAYWRIGHT%';
COMMIT;
DECLARE @NG int = (SELECT COUNT(*) FROM @Gestiones), @NP int = (SELECT COUNT(*) FROM @Promesas);
PRINT CONCAT('Limpieza Playwright: ', @NG, ' gestiones y ', @NP, ' promesas borradas.');

-- ---------------------------------------------------------------- Campañas "ZZ PLAYWRIGHT…"
DECLARE @Campanas TABLE (IdCampana smallint PRIMARY KEY, IdCliente smallint, IdDepartamento smallint);
INSERT INTO @Campanas SELECT IdCampana, IdCliente, IdDepartamento FROM campanas.Campana WHERE Nombre LIKE 'ZZ PLAYWRIGHT%';
DECLARE @Cargas TABLE (IdCarga int PRIMARY KEY);
INSERT INTO @Cargas SELECT c.IdCarga FROM cargas.Carga c JOIN @Campanas k ON k.IdCampana = c.IdCampana;

BEGIN TRANSACTION;
    DELETE x FROM gestion.NegociacionPago x JOIN gestion.Negociacion n ON n.IdNegociacion = x.IdNegociacion JOIN @Campanas k ON k.IdCampana = n.IdCampana;
    DELETE x FROM gestion.Negociacion x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.Promesa x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.PagoReportado x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.GestionDato x JOIN gestion.Gestion g ON g.IdGestion = x.IdGestion JOIN @Campanas k ON k.IdCampana = g.IdCampana;
    DELETE x FROM gestion.Gestion x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.Agenda x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.CuentaEnUso x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.BlocNota x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM cuentas.MoraFuenteIngreso x JOIN cuentas.Cuenta c ON c.IdCuenta = x.IdCuenta JOIN @Campanas k ON k.IdCampana = c.IdCampana;
    DELETE x FROM cuentas.EvolucionCuenta x JOIN cuentas.Cuenta c ON c.IdCuenta = x.IdCuenta JOIN @Campanas k ON k.IdCampana = c.IdCampana;
    DELETE x FROM cuentas.Aval x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM cuentas.Correo x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM cuentas.Domicilio x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM cuentas.Telefono x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM cuentas.Cuenta x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM cargas.CargaCuenta x JOIN @Cargas c ON c.IdCarga = x.IdCarga;
    DELETE x FROM cargas.Carga x JOIN @Cargas c ON c.IdCarga = x.IdCarga;
    DELETE x FROM campanas.LayoutCampo x JOIN campanas.Layout l ON l.IdLayout = x.IdLayout JOIN @Campanas k ON k.IdCampana = l.IdCampana;
    DELETE x FROM campanas.Layout x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM catalogos.OpcionLista x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    -- "Lista propia" que dejó una prueba a medias (si falla antes de "volver a la general"): sin esto no se
    -- puede borrar la campaña y la limpieza tumbaba todas las pruebas que siguen (16/12/2026, servidor).
    DELETE x FROM catalogos.ListaPropia x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    UPDATE x SET IdPadre = NULL FROM catalogos.ResultadoGestion x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM catalogos.ResultadoGestion x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.Receso x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM gestion.RecesoProgramadoPerfil x JOIN gestion.RecesoProgramado r ON r.IdProgramado = x.IdProgramado JOIN @Campanas k ON k.IdCampana = r.IdCampana;
    DELETE x FROM gestion.RecesoProgramadoTermino x JOIN gestion.RecesoProgramado r ON r.IdProgramado = x.IdProgramado JOIN @Campanas k ON k.IdCampana = r.IdCampana;
    DELETE x FROM gestion.RecesoProgramado x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM catalogos.TipoReceso x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
COMMIT;

-- Recesos programados de prueba en cualquier campaña (llevan su propio nombre "PRUEBA PLAYWRIGHT…", 12/12/2026).
DECLARE @Programados TABLE (IdProgramado int PRIMARY KEY);
INSERT INTO @Programados SELECT IdProgramado FROM gestion.RecesoProgramado WHERE Nombre LIKE 'PRUEBA PLAYWRIGHT%';
UPDATE r SET IdProgramado = NULL FROM gestion.Receso r JOIN @Programados p ON p.IdProgramado = r.IdProgramado;
DELETE x FROM gestion.RecesoProgramadoPerfil x JOIN @Programados p ON p.IdProgramado = x.IdProgramado;
DELETE x FROM gestion.RecesoProgramadoTermino x JOIN @Programados p ON p.IdProgramado = x.IdProgramado;
DELETE x FROM gestion.RecesoProgramado x JOIN @Programados p ON p.IdProgramado = x.IdProgramado;

-- ---------------------------------------------------------------- Empleados, usuarios, perfiles y puestos de prueba
DECLARE @Empleados TABLE (IdEmpleado int PRIMARY KEY);
INSERT INTO @Empleados SELECT IdEmpleado FROM personal.Empleado
WHERE Nombre = 'PLAYWRIGHT' AND Paterno IN ('AUTOMATICO', 'CAMPANA', 'MATRIZ', 'PERSONAL') AND Materno = 'PRUEBA';
DECLARE @Usuarios TABLE (IdUsuario int PRIMARY KEY);
INSERT INTO @Usuarios SELECT u.IdUsuario FROM seguridad.Usuario u JOIN @Empleados e ON e.IdEmpleado = u.IdEmpleado;

IF EXISTS (SELECT 1 FROM gestion.Gestion g JOIN @Empleados e ON e.IdEmpleado = g.IdEmpleado)
BEGIN
    RAISERROR('El empleado de prueba tiene gestiones: no se borra (revisar a mano).', 16, 1);
    RETURN;
END;

BEGIN TRANSACTION;
    DELETE x FROM gestion.CuentaEnUso x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM gestion.Receso x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM gestion.BlocNota x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM gestion.Agenda x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM gestion.NotaRapida x JOIN @Usuarios u ON u.IdUsuario = x.IdUsuario;
    DELETE x FROM seguridad.HistorialContrasena x JOIN @Usuarios u ON u.IdUsuario = x.IdUsuario;
    DELETE x FROM seguridad.Usuario x JOIN @Usuarios u ON u.IdUsuario = x.IdUsuario;
    -- "Quién" (IdEmpleado...) en otros registros: se suelta para poder borrar al empleado de prueba.
    UPDATE x SET IdEmpleadoRegistra = NULL FROM personal.MovimientoPersonal x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoRegistra;
    UPDATE x SET IdEmpleado = NULL FROM campanas.Layout x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    UPDATE x SET IdEmpleado = NULL FROM cargas.Carga x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    UPDATE x SET IdEmpleadoAplica = NULL FROM cargas.Carga x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoAplica;
    UPDATE x SET IdEmpleado = NULL FROM gestion.RecesoProgramado x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    UPDATE x SET IdEmpleado = NULL FROM gestion.RecesoProgramadoTermino x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    UPDATE x SET IdEmpleadoAnula = NULL FROM gestion.Gestion x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoAnula;
    UPDATE x SET IdEmpleadoAutoriza = NULL FROM gestion.Gestion x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoAutoriza;
    UPDATE x SET IdEmpleadoCancela = NULL FROM gestion.Promesa x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoCancela;
    UPDATE x SET IdEmpleadoAutoriza = NULL FROM gestion.Promesa x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoAutoriza;
    UPDATE x SET IdEmpleadoCancela = NULL FROM gestion.Negociacion x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoCancela;
    UPDATE x SET IdEmpleadoAutoriza = NULL FROM gestion.Negociacion x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleadoAutoriza;
    DELETE x FROM personal.MovimientoPersonal x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    DELETE x FROM personal.EmpleadoCampana x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;
    UPDATE c SET IdEmpleadoAsignado = NULL FROM cuentas.Cuenta c JOIN @Empleados e ON e.IdEmpleado = c.IdEmpleadoAsignado;
    DELETE x FROM personal.Empleado x JOIN @Empleados e ON e.IdEmpleado = x.IdEmpleado;

    DECLARE @Perfiles TABLE (IdPerfil int PRIMARY KEY);
    INSERT INTO @Perfiles SELECT p.IdPerfil FROM seguridad.Perfil p WHERE p.Nombre LIKE 'PRUEBA PLAYWRIGHT%'
        AND NOT EXISTS (SELECT 1 FROM seguridad.Usuario u WHERE u.IdPerfil = p.IdPerfil)
        AND NOT EXISTS (SELECT 1 FROM personal.Puesto pu WHERE pu.IdPerfil = p.IdPerfil);
    DELETE x FROM gestion.RecesoProgramadoPerfil x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;
    DELETE x FROM seguridad.PerfilPermiso x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;
    DELETE x FROM seguridad.Perfil x JOIN @Perfiles p ON p.IdPerfil = x.IdPerfil;

    DELETE p FROM personal.Puesto p WHERE p.Nombre LIKE 'PRUEBA PLAYWRIGHT%'
        AND NOT EXISTS (SELECT 1 FROM personal.Empleado e WHERE e.IdPuesto = p.IdPuesto);

    -- La campaña de prueba en sí (ya sin nada colgando)
    DELETE x FROM personal.EmpleadoCampana x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM personal.MovimientoPersonal x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM campanas.Campana x JOIN @Campanas k ON k.IdCampana = x.IdCampana;
    DELETE x FROM campanas.Cliente x JOIN @Campanas k ON k.IdCliente = x.IdCliente
        WHERE NOT EXISTS (SELECT 1 FROM campanas.Campana c WHERE c.IdCliente = x.IdCliente);
    DELETE x FROM personal.Departamento x JOIN @Campanas k ON k.IdDepartamento = x.IdDepartamento
        WHERE NOT EXISTS (SELECT 1 FROM campanas.Campana c WHERE c.IdDepartamento = x.IdDepartamento)
          AND NOT EXISTS (SELECT 1 FROM personal.Empleado e WHERE e.IdDepartamento = x.IdDepartamento);
COMMIT;
DECLARE @NE int = (SELECT COUNT(*) FROM @Empleados), @NC int = (SELECT COUNT(*) FROM @Campanas);
PRINT CONCAT('Limpieza Playwright: ', @NE, ' empleados de prueba y ', @NC, ' campañas de prueba borrados.');
