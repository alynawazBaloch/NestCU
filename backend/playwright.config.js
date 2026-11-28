import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

// Force NODE_ENV to test mode
process.env.NODE_ENV = 'test';

// Always load backend/.env.test with override: true, NEVER the real .env
const testEnvPath = path.resolve(__dirname, '.env.test');
dotenv.config({ path: testEnvPath, override: true });

const testPort = process.env.PORT || 5001;

export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${testPort}`,
  },
  webServer: {
    command: 'node src/server.js',
    url: `http://127.0.0.1:${testPort}`,
    reuseExistingServer: false,
    timeout: 30000,
    env: {
      NODE_ENV: 'test',
      PORT: String(testPort),
    },
  },
  reporter: [['html', { outputFolder: 'playwright-report', open: 'never' }], ['list']],
});
