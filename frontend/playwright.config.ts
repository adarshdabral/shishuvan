import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const apiURL = process.env.NEXT_PUBLIC_API_URL || '/api';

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
      url: 'http://localhost:5001/api/health/ready',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        PORT: '5001',
        CLIENT_URL: baseURL,
        ...(process.env.MONGODB_URI ? { MONGODB_URI: process.env.MONGODB_URI } : { E2E_DB_PORT: '27098' }),
        JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || 'e2e-access-secret-not-default-123456',
        JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'e2e-refresh-secret-not-default-123456',
        COOKIE_SECURE: 'false',
        CASHFREE_ENABLED: 'false',
      },
    },
    {
      command: process.env.CI ? 'npm run start -- -p 3000' : 'npm run dev -- -p 3000',
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        NEXT_PUBLIC_API_URL: apiURL,
        BACKEND_ORIGIN: process.env.BACKEND_ORIGIN || 'http://localhost:5001',
      },
    },
  ],
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'tablet-chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 5'], viewport: { width: 390, height: 844 } } },
  ],
});

