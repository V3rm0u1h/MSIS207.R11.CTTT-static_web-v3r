import { defineConfig } from '@playwright/test';

/**
 * E2E against local stand-ins only: Firebase Auth Emulator (:9241, project
 * demo-lab6-hw3), the API dev stack (:4241, in-memory MongoDB, local Pusher
 * :6241, local R2/S3 + CDN :7241, local Sentry ingest :8241) and Vite (:5241).
 * Locally the installed Microsoft Edge is used; CI sets E2E_BROWSER=chrome.
 */
const channel = process.env['E2E_BROWSER'] ?? 'msedge';

export default defineConfig({
  testDir: 'e2e',
  // 'github' turns each failure into a check-run annotation, readable without access to the job log.
  reporter: process.env['CI'] ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  workers: 1,
  timeout: 60_000,
  retries: process.env['CI'] ? 1 : 0,
  use: {
    baseURL: 'http://127.0.0.1:5241',
    channel,
    headless: true,
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
  },
  webServer: [
    { command: 'npm run emulators', url: 'http://127.0.0.1:9241', reuseExistingServer: !process.env['CI'], timeout: 180_000 },
    { command: 'npm run api:stack', url: 'http://127.0.0.1:4241/api/health', reuseExistingServer: !process.env['CI'], timeout: 120_000 },
    { command: 'npm run dev:stack -- --host 127.0.0.1', url: 'http://127.0.0.1:5241', reuseExistingServer: !process.env['CI'], timeout: 60_000 },
  ],
});
