/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { test as base, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';
import type { Menu, MenuItem } from 'electron';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer, ServerResponse } from 'node:http';
import { makeTgz, packument, provenanceBundle, PublishedVersion, registryKeysJson, sha512Integrity, TarEntry } from '../tests/utils/tarball';

const repoRoot = resolve(__dirname, '..');
const mainEntry = join(repoRoot, 'dist', 'main', 'main.js');

/**
 * Launches the built app on the given profile dir. The `electronApp` fixture uses it; a
 * test that relaunches on the same profile calls it itself (and closes each app it launched,
 * `close()` quits the app through the regular quit path and waits for the process to exit).
 */
export function launchApp(profileDir: string, extraEnv: Record<string, string> = {}): Promise<ElectronApplication> {
  return electron.launch({
    args: [mainEntry, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    cwd: repoRoot,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      FREETER_E2E_USER_DATA: profileDir,
      ...extraEnv,
    },
  });
}

/** The primary window (the first one), once the renderer has loaded */
export async function primaryPage(electronApp: ElectronApplication): Promise<Page> {
  // firstWindow() is the first page Playwright noticed, not necessarily the primary: after a
  // relaunch the restored windows' pages can register first (seen on Linux CI). The primary
  // window is created before any other, so it has the lowest BrowserWindow id.
  await electronApp.firstWindow();
  const primaryId = await electronApp.evaluate(({ BrowserWindow }) => Math.min(...BrowserWindow.getAllWindows().map(w => w.id)));
  let page: Page | undefined;
  await expect.poll(async () => {
    for (const candidate of electronApp.windows()) {
      const id = await (await electronApp.browserWindow(candidate)).evaluate(w => w.id);
      if (id === primaryId) {
        page = candidate;
        return true;
      }
    }
    return false;
  }, { message: 'the primary window page' }).toBe(true);
  await page!.waitForLoadState('domcontentloaded');
  // the main screen is rendered once the renderer has loaded the app state
  await expect(page!.getByTestId('main-screen')).toBeVisible();
  return page!;
}

export { expect };

/**
 * A local npm registry stub (FREETER_E2E_NPM_REGISTRY, honoured only in e2e mode). It can't
 * produce real npm signatures, so it serves its own `/-/npm/v1/keys` with a test key and signs
 * every version with it (in e2e mode only, the app takes the keys from the stub; see pluginE2eMode).
 * It also serves `/-/v1/search` (packages with the freeter-plugin keyword) and, for versions
 * published with `provenance`, an attestation bundle.
 */
export interface NpmRegistryStub {
  origin: string;
  /**
   * publishes a version of a package; `integrity` overrides the computed dist.integrity (to
   * simulate a tampered tarball: the stub still signs it), `signature` breaks the signature
   */
  publish: (name: string, version: string, entries: TarEntry[], opts?: {
    publisher?: string; integrity?: string; signature?: PublishedVersion['signature'];
    keywords?: string[]; description?: string; provenance?: boolean;
  }) => void;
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
    const versions = new Map<string, (PublishedVersion & { provenance?: boolean })[]>();
    const requests: string[] = [];
    const latest = new Map<string, string>();
    let origin = '';
    const json = (res: ServerResponse, body: unknown) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    const latestOf = (name: string) => {
      const vs = versions.get(name)!;
      const tag = latest.get(name) ?? vs[vs.length - 1].version;
      return vs.find(v => v.version === tag)!;
    };
    const server = createServer((req, res) => {
      const url = decodeURIComponent(req.url ?? '');
      requests.push(url);
      if (url === '/-/npm/v1/keys') {
        json(res, registryKeysJson());
        return;
      }
      if (url.startsWith('/-/v1/search?')) {
        const q = new URL(req.url ?? '', origin).searchParams;
        const words = (q.get('text') ?? '').split(' ').filter(w => w && !w.startsWith('keywords:'));
        const from = Number(q.get('from') ?? 0);
        const size = Number(q.get('size') ?? 20);
        const hits = [...versions.keys()].map(n => ({ name: n, v: latestOf(n) }))
          .filter(({ v }) => v.keywords?.includes('freeter-plugin'))
          .filter(({ name, v }) => words.every(w => name.includes(w) || (v.description ?? '').includes(w)));
        json(res, {
          total: hits.length,
          objects: hits.slice(from, from + size).map(({ name, v }) => ({
            package: {
              name, version: v.version, description: v.description ?? '', keywords: v.keywords,
              date: '2026-01-01T00:00:00.000Z', publisher: { username: v.publisher ?? 'alice' },
              links: { npm: `https://www.npmjs.com/package/${name}`, repository: `git+https://github.com/e2e/${name.replace('/', '-')}.git` },
            },
          })),
        });
        return;
      }
      const att = /^\/-\/npm\/v1\/attestations\/(.+)@(\d+\.\d+\.\d+)$/.exec(url);
      if (att) {
        const v = versions.get(att[1])?.find(x => x.version === att[2] && x.provenance);
        if (v) {
          json(res, provenanceBundle(att[1], v.version, v.integrity ?? sha512Integrity(v.tgz), { repository: `https://github.com/e2e/${att[1]}` }));
          return;
        }
      }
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
        const { provenance, ...rest } = opts ?? {};
        versions.set(name, [...list.filter(v => v.version !== version), {
          version, tgz: makeTgz(entries), ...rest,
          ...(provenance ? { provenance, attestations: { url: `${origin}/-/npm/v1/attestations/${name}@${version}`, provenance: { predicateType: 'https://slsa.dev/provenance/v1' } } } : {}),
        }]);
        latest.delete(name);
      },
      setLatest: (name, version) => { latest.set(name, version); },
    });
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
  },

  electronApp: async ({ profileDir, npmRegistry }, use) => {
    // e2e mode only: "Install from npm" talks to the local stub
    const app = await launchApp(profileDir, { FREETER_E2E_NPM_REGISTRY: npmRegistry.origin });
    await use(app);
    await app.close();
  },

  page: async ({ electronApp }, use) => {
    await use(await primaryPage(electronApp));
  },
});

/**
 * The webContents id of the page's window, for the menu helpers below. Without a page,
 * the helpers use the active Freeter window (the focused one, else the last focused).
 */
async function windowIdOf(electronApp: ElectronApplication, page?: Page): Promise<number | undefined> {
  if (!page) {
    return undefined;
  }
  const win = await electronApp.browserWindow(page);
  return win.evaluate(w => w.webContents.id);
}

type MenuHook = { freeterE2E?: { getWindowMenu: (webContentsId?: number) => Menu | null } };

/**
 * The labels of a window's app menu items (ignoring '&' mnemonics), nested items included.
 * Each window has its own menu (T025): on Windows/Linux it is the window's own menu bar,
 * so there is no application menu to read; main exposes the menus to e2e tests instead.
 */
export async function appMenuLabels(electronApp: ElectronApplication, page?: Page): Promise<string[]> {
  const id = await windowIdOf(electronApp, page);
  return electronApp.evaluate((_electron, webContentsId) => {
    const labels: string[] = [];
    const walk = (menu: Menu | null) => {
      for (const item of menu?.items ?? []) {
        labels.push(item.label.replace(/&/g, ''));
        walk(item.submenu ?? null);
      }
    };
    walk((globalThis as unknown as MenuHook).freeterE2E?.getWindowMenu(webContentsId) ?? null);
    return labels;
  }, id);
}

/**
 * Clicks an item of a window's native app menu by its label (ignoring '&' mnemonics):
 * the window of `page`, else the active window. Native menus are not part of the page,
 * so this is done from the main process; the click is forwarded to the renderer exactly
 * like a real one. Waits for the menu, which the renderer installs after it has initialised.
 */
export async function clickAppMenuItem(electronApp: ElectronApplication, label: string, page?: Page): Promise<void> {
  // poll only until the item exists, then click exactly once: clicking inside the
  // poll could click twice (e.g. two "New Window"s) when a poll round is retried
  await expect.poll(async () => (await appMenuLabels(electronApp, page)).includes(label), { message: `app menu item "${label}"` }).toBe(true);
  const id = await windowIdOf(electronApp, page);
  await electronApp.evaluate((_electron, [wanted, webContentsId]) => {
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
    find((globalThis as unknown as MenuHook).freeterE2E?.getWindowMenu(webContentsId) ?? null)?.click();
  }, [label, id] as const);
}

/** The quick-actions toolbar (Settings, Export Profile, ...) lives in the top bar, which is hidden by default. */
export async function showTopBar(electronApp: ElectronApplication, page: Page): Promise<void> {
  const toolbar = page.getByRole('toolbar', { name: 'Quick Actions' });
  if (!await toolbar.isVisible()) {
    await clickAppMenuItem(electronApp, 'Show Top Bar', page);
  }
  await expect(toolbar).toBeVisible();
}
