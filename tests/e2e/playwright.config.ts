import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './pruebas',
  workers: 1, // una prueba a la vez
  timeout: 300_000, // 5 min por prueba: alcanza para esperar varias veces el límite de inicios de sesión (1 min c/u)
  expect: { timeout: 10_000 }, // cada revisión espera máximo 10 s
  reporter: 'html',
  use: {
    baseURL: process.env.E2E_URL ?? 'https://127.0.0.1:51276', // tu aplicación local (o el servidor con $env:E2E_URL)
    channel: 'chrome',                  // el Chrome que ya tienes
    ignoreHTTPSErrors: true,            // el certificado es de desarrollo
    screenshot: 'only-on-failure',      // foto cuando algo falla
    actionTimeout: 15_000,              // cada clic o escritura espera máximo 15 s (si no, falla rápido)
    navigationTimeout: 30_000,
  },
});