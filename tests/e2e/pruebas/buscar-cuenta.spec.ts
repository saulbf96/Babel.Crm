import { test } from '@playwright/test';
import { entrar, abrirCuenta, cerrarCuenta } from './ayudantes';

test('busca una cuenta, la abre y la cierra', async ({ page }) => {
  await entrar(page);       // 1. Entrar
  await abrirCuenta(page);  // 2. Buscar la cuenta de prueba y revisar que se abrió
  await cerrarCuenta(page); // 3. Cerrarla (así queda libre para otros)
});
