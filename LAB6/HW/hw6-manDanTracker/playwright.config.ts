import { defineConfig, devices } from '@playwright/test';

/** Fictional DSN on a reserved .invalid host: every envelope is intercepted by the tests, nothing leaves the machine. */
export const E2E_DSN = 'https://e2epublickey@o0.ingest.example.invalid/4242';
export const E2E_PORT = 5262;

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${E2E_PORT}`,
    // CI installs Playwright's Chromium (`npx playwright install --with-deps chromium`); locally the installed Edge is used.
    ...(isCI ? {} : { channel: process.env.PW_CHANNEL ?? 'msedge' }),
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile-375', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, hasTouch: true } },
    { name: 'desktop-1280', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    // A production build with Sentry enabled (fictional DSN), served by `vite preview`.
    command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${E2E_PORT} --strictPort`,
    url: `http://127.0.0.1:${E2E_PORT}`,
    env: { VITE_SENTRY_DSN: E2E_DSN },
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
