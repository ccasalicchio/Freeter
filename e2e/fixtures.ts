/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { test as base, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';
import type { Menu, MenuItem } from 'electron';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { makeTgz, packument, TarEntry } from '../tests/utils/tarball';

const repoRoot = resolve(__dirname, '..');
const mainEntry = join(repoRoot, 'dist', 'main', 'main.js');

/** A local npm registry stub (FREETER_E2E_NPM_REGISTRY, honoured only in e2e mode). */
export interface NpmRegistryStub {
  origin: string;
  /** publishes a version of a package; `integrity` overrides the computed dist.integrity (to simulate tampering) */
  publish: (name: string, version: string, entries: TarEntry[], opts?: { publisher?: string; integrity?: string }) => void;
  /** sets dist-tags.latest (default: the last published version) */
  setLatest: (name: string, version: string) => void;
  /** paths requested so far */
  requests: string[];
}

type Fixtures = {
  /** Temp dir used as the app's whole profile (FREETER_E2E_USER_DATA); removed after the test */
  profileDir: string;
  npmRegistry: NpmRegistryStub;
  electronApp: ElectronApplication;
  /** The main app window, with the renderer loaded */
  page: Page;
};

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  profileDir: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'freeter-e2e-'));
    await use(dir);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  },

  // eslint-disable-next-line no-empty-pattern
  npmRegistry: async ({}, use) => {
    const versions = new Map<string, { version: string; tgz: Buffer; publisher?: string; integrity?: string }[]>();
    const requests: string[] = [];
    const latest = new Map<string, string>();
    let origin = '';
    const server = createServer((req, res) => {
      const url = decodeURIComponent(req.url ?? '');
      requests.push(url);
      const tarball = /^\/(.+)\/-\/[^/]+-(\d+\.\d+\.\d+)\.tgz$/.exec(url);
      if (tarball) {
        const v = versions.get(tarball[1])?.find(x => x.version === tarball[2]);
        if (v) {
          res.setHeader('content-type', 'application/octet-stream');
          res.end(v.tgz);
          return;
        }
      } else {
        const vs = versions.get(url.slice(1));
        if (vs) {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(packument(origin, url.slice(1), vs, latest.get(url.slice(1)))));
          return;
        }
      }
      res.statusCode = 404;
      res.end('{"error":"Not found"}');
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
    origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    await use({
      origin,
      requests,
      publish: (name, version, entries, opts) => {
        const list = versions.get(name) ?? [];
        versions.set(name, [...list.filter(v => v.version !== version), { version, tgz: makeTgz(entries), ...opts }]);
        latest.delete(name);
      },
      setLatest: (name, version) => { latest.set(name, version); },
    });
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
  },

  electronApp: async ({ profileDir, npmRegistry }, use) => {
    const app = await electron.launch({
      args: [mainEntry, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
      cwd: repoRoot,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        FREETER_E2E_USER_DATA: profileDir,
        // e2e mode only: "Install from npm" talks to the local stub
        FREETER_E2E_NPM_REGISTRY: npmRegistry.origin,
      },
    });
    await use(app);
    await app.close();
  },

  page: async ({ electronApp }, use) => {
    const page = await electronApp.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    // the main screen is rendered once the renderer has loaded the app state
    await expect(page.getByTestId('main-screen')).toBeVisible();
    await use(page);
  },
});

export { expect };

/**
 * Clicks an item of the native application menu by its label (ignoring '&' mnemonics).
 * Native menus are not part of the page, so this is done from the main process; the
 * click is forwarded to the renderer exactly like a real one. Waits for the menu, which
 * the renderer installs after it has initialised.
 */
export async function clickAppMenuItem(electronApp: ElectronApplication, label: string): Promise<void> {
  // poll only until the item exists, then click exactly once: clicking inside the
  // poll could click twice (e.g. two "New Window"s) when a poll round is retried
  await expect.poll(() => electronApp.evaluate(({ Menu }, wanted) => {
    const norm = (s: string) => s.replace(/&/g, '');
    const has = (menu: Menu | null): boolean =>
      (menu?.items ?? []).some(item => norm(item.label) === wanted || has(item.submenu ?? null));
    return has(Menu.getApplicationMenu());
  }, label), { message: `app menu item "${label}"` }).toBe(true);
  await electronApp.evaluate(({ Menu }, wanted) => {
    const norm = (s: string) => s.replace(/&/g, '');
    const find = (menu: Menu | null): MenuItem | undefined => {
      for (const item of menu?.items ?? []) {
        if (norm(item.label) === wanted) {
          return item;
        }
        const nested = find(item.submenu ?? null);
        if (nested) {
          return nested;
        }
      }
      return undefined;
    };
    find(Menu.getApplicationMenu())?.click();
  }, label);
}

/** The quick-actions toolbar (Settings, Export Profile, ...) lives in the top bar, which is hidden by default. */
export async function showTopBar(electronApp: ElectronApplication, page: Page): Promise<void> {
  const toolbar = page.getByRole('toolbar', { name: 'Quick Actions' });
  if (!await toolbar.isVisible()) {
    await clickAppMenuItem(electronApp, 'Show Top Bar');
  }
  await expect(toolbar).toBeVisible();
}
