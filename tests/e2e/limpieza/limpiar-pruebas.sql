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
