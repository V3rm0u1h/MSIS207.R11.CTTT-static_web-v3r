import path from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Playwright E2E suite (CI gate 4). Boots the Sprint 1 Social Feed
 * (LAB6/EXERCISE/ex0) on its own local stack, read-only: Firebase Auth
 * Emulator :9201, API + in-memory Mongo + local Pusher :4201/:6201, Vite :5201.
 * Locally the installed Edge is used; CI sets AUDIT_BROWSER=chrome (preinstalled on runners).
 */
const ex0 = path.resolve(import.meta.dirname, '..', 'ex0');
const channel = process.env.AUDIT_BROWSER === 'chrome' ? 'chrome' : 'msedge';

export default defineConfig({
  testDir: 'e2e',
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  workers: 1,
  timeout: 180_000,
  use: { channel, headless: true },
  webServer: [
    { command: 'npm run emulators', cwd: ex0, url: 'http://127.0.0.1:9201', reuseExistingServer: true, timeout: 240_000 },
    { command: 'npm --prefix server run dev:stack', cwd: ex0, url: 'http://127.0.0.1:4201/api/health', reuseExistingServer: true, timeout: 180_000 },
    { command: 'npm run dev:stack', cwd: ex0, url: 'http://localhost:5201', reuseExistingServer: true, timeout: 120_000 },
  ],
});
