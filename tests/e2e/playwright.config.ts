import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './pruebas',
  workers: 1, // una prueba a la vez
  reporter: 'html',
  use: {
    baseURL: 'https://127.0.0.1:51276', // tu aplicación local
    channel: 'chrome',                  // el Chrome que ya tienes
    ignoreHTTPSErrors: true,            // el certificado es de desarrollo
    screenshot: 'only-on-failure',      // foto cuando algo falla
  },
});