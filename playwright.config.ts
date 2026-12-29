import { defineConfig } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Set CHROMIUM_PATH to use an already installed browser.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: [
    { command: 'node e2e/stub-openai.mjs', url: 'http://localhost:3199', reuseExistingServer: false },
    {
      // Expects `npm run build` and `npm run db:migrate` to have been run.
      command: `npm start -- --port ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      env: {
        // Never the real service: these values win over .env.
        OPENAI_BASE_URL: 'http://localhost:3199/v1',
        OPENAI_API_KEY: 'stub',
        IP_HASH_SECRET: 'e2e',
        LIMIT_IP_PER_DAY: '1000000',
        DAILY_SPEND_CAP_USD: '1000000',
      },
    },
  ],
});
