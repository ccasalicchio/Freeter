/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { defineConfig } from '@playwright/test';

// End-to-end tests drive the real Electron app built by `yarn prod` (dist/main/main.js),
// see e2e/fixtures.ts. There is no browser project and no baseURL.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // every test launches its own app instance with its own temp profile, but real windows
  // are opened, so keep it serial and predictable
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
  },
});
