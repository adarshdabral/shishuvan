import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const apiURL = process.env.NEXT_PUBLIC_API_URL || '/api';
const frontendPort = new URL(baseURL).port || '3000';
const backendPort = process.env.E2E_BACKEND_PORT || '5001';
const backendURL = `http://localhost:${backendPort}`;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node ../backend/scripts/startE2EStack.js',
      url: `${backendURL}/api/health/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        E2E_API_PORT: backendPort,
        CLIENT_URL: baseURL,
        ...(process.env.MONGODB_URI ? { MONGODB_URI: process.env.MONGODB_URI } : { E2E_DB_PORT: '27098' }),
        COOKIE_SECURE: 'false',
        NODE_ENV: 'test',
      },
    },
    {
      command: process.env.CI ? `npm run start -- -p ${frontendPort}` : `npm run dev -- -p ${frontendPort}`,
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        NEXT_PUBLIC_API_URL: apiURL,
        BACKEND_ORIGIN: process.env.BACKEND_ORIGIN || backendURL,
      },
    },
  ],
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'tablet-chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 5'], viewport: { width: 390, height: 844 } } },
  ],
});

