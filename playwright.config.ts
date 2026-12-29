import { defineConfig } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Set CHROMIUM_PATH to use an already installed browser.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    // Expects `npm run build` and `npm run db:migrate` to have been run.
    command: `npm start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
