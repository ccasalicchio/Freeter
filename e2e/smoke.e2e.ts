/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { createServer as createHttpServer, IncomingHttpHeaders, Server } from 'node:http';
import { ElectronApplication, Page } from '@playwright/test';
import { appMenuLabels, clickAppMenuItem, expect, launchApp, primaryPage, showTopBar, test } from './fixtures';
import { TarEntry } from '../tests/utils/tarball';

async function createProject(page: Page, name: string) {
  await page.getByRole('button', { name: 'Manage Projects' }).click();
  await page.getByRole('button', { name: 'Add Project' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Ok', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeHidden();
}

/** In edit mode the palette's widget list opens when the "Add Widget" tab is hovered; clicking an item adds it. */
async function addNoteWidget(page: Page) {
  await page.getByText('Add Widget', { exact: true }).hover();
  await page.getByTestId('palette-add').getByText('Note', { exact: true }).click();
}

/**
 * Adds a Note widget and types text into its editor. Widgets are inert in edit mode, so
 * edit mode is left first; notes open in rendered view and the action bar switches to the editor.
 */
async function addNoteWithText(page: Page, text: string) {
  await addNoteWidget(page);
  await page.getByRole('button', { name: 'Disable Edit Mode' }).click();
  // the widget's action bar only shows while the widget is hovered
  // (retried: the layout shifts when the palette closes, which can move the widget from under the cursor)
  await expect(async () => {
    await page.getByTestId('widget-layout-item').hover();
    await page.getByRole('button', { name: 'Switch to Editor' }).click({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  const editor = page.locator('.cm-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.type(text);
  await expect(editor).toContainText(text);
}

/** True once some file under dir (recursively) contains text. The Note widget saves debounced (3 s), so tests poll for it. */
function dirHasFileContaining(dir: string, text: string): boolean {
  if (!existsSync(dir)) {
    return false;
  }
  return readdirSync(dir, { withFileTypes: true }).some(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? dirHasFileContaining(path, text) : readFileSync(path, 'utf-8').includes(text);
  });
}

/**
 * Waits until every given text is on disk under the profile's data dir. Both the app state
 * (5 s debounce) and the Note widget (3 s debounce) save lazily, so reloading or exporting
 * straight after an edit would race the save.
 */
async function waitForPersisted(profileDir: string, ...texts: string[]) {
  for (const text of texts) {
    await expect.poll(() => dirHasFileContaining(join(profileDir, 'freeter-data'), text), { timeout: 20_000, message: `"${text}" persisted` }).toBe(true);
  }
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const currentProjectName = (page: Page) => page.getByRole('combobox').first().locator('option:checked');

async function openSettings(electronApp: ElectronApplication, page: Page) {
  await showTopBar(electronApp, page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'AI / MCP' })).toBeVisible();
}

test('app window opens, renderer loads and uses the isolated profile', async ({ electronApp, page, profileDir }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await expect(page.getByText("You don't have any projects.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Manage Projects' })).toBeVisible();

  expect(await electronApp.evaluate(({ app }) => app.getPath('userData'))).toBe(profileDir);
  await expect.poll(() => existsSync(join(profileDir, 'freeter-data', 'logs', 'freeter.log'))).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('create a project, see it in the switcher, then rename it', async ({ page }) => {
  await createProject(page, 'E2E Alpha');
  await expect(currentProjectName(page)).toHaveText('E2E Alpha');

  await page.getByRole('button', { name: 'Manage Projects' }).click();
  // the new project is already the selected one in the list (clicking its <a href=""> tab would navigate)
  await expect(page.getByRole('tab', { name: 'E2E Alpha' })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Name', { exact: true }).fill('E2E Beta');
  await page.getByRole('button', { name: 'Ok', exact: true }).click();

  await expect(currentProjectName(page)).toHaveText('E2E Beta');
  await expect(page.getByRole('option', { name: 'E2E Alpha' })).toHaveCount(0);
});

test('text boxes: the mouse selects their text, Ctrl+C / Ctrl+V copy and paste it', async ({ electronApp, page }) => {
  await page.getByRole('button', { name: 'Manage Projects' }).click();
  await page.getByRole('button', { name: 'Add Project' }).click();
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('select me please');
  await expect(name).toHaveCSS('user-select', 'text');

  // drag across the text from its left edge
  const box = (await name.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 3, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 3, y, { steps: 10 });
  await page.mouse.up();
  expect(await name.evaluate((e: HTMLInputElement) => e.value.slice(e.selectionStart ?? 0, e.selectionEnd ?? 0))).toBe('select me please');

  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => electronApp.evaluate(({ clipboard }) => clipboard.readText())).toBe('select me please');
  await page.keyboard.press('End');
  await page.keyboard.type(' / ');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(name).toHaveValue('select me please / select me please');
});

test('a long note scrolls inside its editor, with the wheel and by dragging its scrollbar', async ({ page }) => {
  await createProject(page, 'Scroll Project');
  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await addNoteWithText(page, 'first line');
  await page.keyboard.type(Array.from({ length: 80 }, (_, i) => `\nline ${i + 2}`).join(''));

  // the editor fits the widget: CodeMirror's scroller is the element that scrolls
  const scroller = page.locator('.cm-scroller');
  await expect.poll(() => scroller.evaluate(e => e.scrollHeight - e.clientHeight)).toBeGreaterThan(200);
  // a scrollbar wide enough to grab
  expect(await scroller.evaluate((e: HTMLElement) => e.offsetWidth - e.clientWidth)).toBeGreaterThanOrEqual(10);

  await scroller.evaluate(e => { e.scrollTop = 0; });
  const box = (await scroller.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => scroller.evaluate(e => e.scrollTop)).toBeGreaterThan(0);

  // drag the scrollbar thumb from the top down to the bottom
  await scroller.evaluate(e => { e.scrollTop = 0; });
  const x = box.x + box.width - 5;
  await page.mouse.move(x, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height - 4, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => scroller.evaluate(e => e.scrollTop + e.clientHeight >= e.scrollHeight - 30)).toBe(true);
});

test('Freeter 1 import: the window reloads by itself and shows the projects and the toolbar on the Shelf, with icons', async ({ electronApp, page, profileDir }) => {
  const v1File = join(profileDir, 'v1.freeterdata');
  writeFileSync(v1File, JSON.stringify({
    freeterVer: '1.2.1',
    projects: [{ id: 1, settings: { name: 'Demo' }, layout: { tabs: [{ id: 1, name: 'Main', widgets: [] }] } }],
    app: {
      timers: [{ name: 'Focus', mins: 25 }],
      links: [{ name: 'Example', urls: ['https://example.com'] }],
    }
  }));
  // the native open dialog can't be driven; answer it from the main process
  await electronApp.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
  }, v1File);
  await showTopBar(electronApp, page);
  await page.getByRole('button', { name: 'Import Profile / Freeter 1 Data' }).click();

  // no manual reload: main reloads the importing window
  await expect(page.getByRole('combobox').first().locator('option', { hasText: 'Demo' })).toHaveCount(1, { timeout: 20_000 });
  const shelfButtons = page.locator('li[tabindex="0"]');
  await expect(shelfButtons.filter({ hasText: /^Focus/ })).toHaveCount(1);
  await expect(shelfButtons.filter({ hasText: /^Links/ })).toHaveCount(1);
  // each toolbar button shows its icon before the name
  await expect(shelfButtons.filter({ hasText: /^Links/ }).locator('svg').first()).toBeVisible();
  if (process.env.FREETER_E2E_SHOT) {
    await page.screenshot({ path: process.env.FREETER_E2E_SHOT, clip: { x: 0, y: 0, width: 900, height: 70 } });
  }
});

test('Quick Menu: set up a link entry, pin the widget to the Shelf, and open the link from the Shelf', async ({ electronApp, page }) => {
  await createProject(page, 'Menu Project');
  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await page.getByText('Add Widget', { exact: true }).hover();
  await page.getByTestId('palette-add').getByText('Quick Menu', { exact: true }).click();

  // add a link entry in its settings
  await expect(async () => {
    await page.getByTestId('widget-layout-item').hover();
    await page.getByRole('button', { name: 'Widget Settings' }).click({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Add an entry' }).click();
  await page.getByLabel('Entry 1 name').fill('Docs');
  await page.getByLabel('Entry 1 kind').selectOption('link');
  await page.getByPlaceholder('https://...').fill('https://docs.example/e2e');
  await page.getByRole('button', { name: 'Ok', exact: true }).click();

  // "More Actions..." opens a native menu: pick its "Pin to Shelf" item from the main process
  await electronApp.evaluate(({ Menu }) => {
    const popup = Menu.prototype.popup;
    Menu.prototype.popup = function (this: Electron.Menu, options?: Electron.PopupOptions) {
      const pin = this.items.find(item => item.label === 'Pin to Shelf');
      if (pin) {
        pin.click();
      } else {
        popup.call(this, options);
      }
    };
  });
  await expect(async () => {
    await page.getByTestId('widget-layout-item').hover();
    await page.getByTestId('widget-layout-item').getByRole('button', { name: 'More Actions...' }).click({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });

  // the Shelf shows it; its menu opens the link (openExternal is recorded, not run)
  await electronApp.evaluate(({ shell }) => {
    (globalThis as { openedUrls?: string[] }).openedUrls = [];
    shell.openExternal = async (url: string) => {
      (globalThis as { openedUrls?: string[] }).openedUrls?.push(url);
    };
  });
  await page.getByRole('button', { name: 'Disable Edit Mode' }).click();
  await showTopBar(electronApp, page);
  const shelfItem = page.getByRole('listitem').filter({ hasText: 'Quick Menu' }).last();
  await expect(async () => {
    await shelfItem.hover();
    await shelfItem.getByRole('button', { name: 'Docs' }).click({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await expect.poll(() => electronApp.evaluate(() => (globalThis as { openedUrls?: string[] }).openedUrls))
    .toEqual(['https://docs.example/e2e']);
});

test('project icon: search "rocket" in the gallery, pick a Phosphor icon, save; it is still shown after a reload', async ({ page, profileDir }) => {
  await createProject(page, 'Icon Project');

  await page.getByRole('button', { name: 'Manage Projects' }).click();
  // the gallery loads the Phosphor icons lazily: search once they are in
  await expect(page.getByRole('status').filter({ hasText: /^\d+ icons$/ })).toBeVisible();
  await page.getByLabel('Search icons').fill('rocket');
  await page.getByLabel('Icon set').selectOption('Phosphor');
  await page.getByRole('option', { name: 'Rocket (Phosphor)', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Rocket (Phosphor)', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Ok', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeHidden();

  // the project switcher shows the glyph (a symbol injected from the lazily loaded Phosphor chunk)
  const switcherIcon = page.locator('svg:has(use[href="#ph-rocket"])').first();
  await expect(switcherIcon).toBeVisible();
  expect((await switcherIcon.boundingBox())?.width).toBeGreaterThan(0);
  await expect(page.locator('symbol#ph-rocket path')).toHaveCount(1);

  // the glyph id is stored in the profile; after a reload the icon is rendered again
  await waitForPersisted(profileDir, 'Icon Project', '"ph-rocket"');
  await page.reload();
  await expect(page.getByTestId('main-screen')).toBeVisible();
  await expect(page.locator('svg:has(use[href="#ph-rocket"])').first()).toBeVisible();
  await expect(page.locator('symbol#ph-rocket path')).toHaveCount(1);
});

test('add a Note widget in edit mode; its text survives a reload', async ({ page, profileDir }) => {
  await createProject(page, 'Notes Project');

  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await addNoteWithText(page, 'hello from e2e');

  // wait for the debounced saves to reach the disk, then reload the renderer
  await waitForPersisted(profileDir, 'hello from e2e', 'Notes Project', 'Note 1');
  await page.reload();

  // after the reload the note shows in its rendered view
  await expect(page.getByText('hello from e2e')).toBeVisible();
});

test('Settings: switch tabs, then Cancel closes it', async ({ electronApp, page }) => {
  await openSettings(electronApp, page);

  await page.getByRole('tab', { name: 'Appearance' }).click();
  await expect(page.getByRole('tab', { name: 'Appearance' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Backup' }).click();
  await expect(page.getByRole('tab', { name: 'Backup' })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'AI / MCP' })).toBeHidden();
});

test('Settings > AI: "Allow AI to trigger actions" persists on and off', async ({ electronApp, page }) => {
  const toggle = page.getByLabel('Allow AI to trigger actions');

  for (const wanted of [true, false]) {
    await openSettings(electronApp, page);
    await page.getByRole('tab', { name: 'AI / MCP' }).click();
    await expect(toggle).toBeChecked({ checked: !wanted });
    await toggle.setChecked(wanted);
    await page.getByRole('button', { name: 'Ok', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'AI / MCP' })).toBeHidden();

    // reopen: the setting was saved
    await openSettings(electronApp, page);
    await page.getByRole('tab', { name: 'AI / MCP' }).click();
    await expect(toggle).toBeChecked({ checked: wanted });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'AI / MCP' })).toBeHidden();
  }
});

test('export profile writes widget data and no MCP token', async ({ electronApp, page, profileDir }) => {
  const exportPath = join(profileDir, 'export.json');
  // the native save dialog can't be driven; answer it from the main process
  await electronApp.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, exportPath);

  await createProject(page, 'Export Project');
  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await addNoteWithText(page, 'export-marker-text');
  await waitForPersisted(profileDir, 'export-marker-text', 'Export Project', 'Note 1');

  // enable the MCP server so a token exists that must not leak into the export; it listens
  // on a free port of its own, never the default one a real Freeter 3 may be using
  await openSettings(electronApp, page);
  await page.getByRole('tab', { name: 'AI / MCP' }).click();
  await page.locator('#mcp-port').fill(String(await getFreePort()));
  await page.getByLabel('Enable the MCP server').check();
  const token = await page.locator('#mcp-token').inputValue();
  expect(token).toMatch(/^[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Ok', exact: true }).click();
  // the export is built from the persisted state, so the token must be on disk for the leak check to mean anything
  await waitForPersisted(profileDir, token);

  await page.getByRole('button', { name: 'Export Profile Backup' }).click();
  await expect.poll(() => existsSync(exportPath)).toBe(true);

  const text = readFileSync(exportPath, 'utf-8');
  expect(text).toContain('"widgetsData"');
  expect(text).toContain('export-marker-text');
  expect(text).not.toContain(token);
  expect(text.toLowerCase()).not.toMatch(/"token"\s*:\s*"[^"]+/);
});

test('plugins: enable the sample plugin after consent, add it, and it runs sandboxed', async ({ electronApp, page, profileDir }) => {
  // the plugins dir is <data dir>/plugins; the app is already running, so "Reload Plugins" picks it up
  const pluginDir = join(profileDir, 'freeter-data', 'plugins', 'counter');
  cpSync(resolve(__dirname, '..', 'packages', 'create-freeter-plugin', 'examples', 'counter'), pluginDir, { recursive: true });

  // the consent prompt is a native dialog shown by main: answer "Enable" and record what it said
  await electronApp.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { consentPrompts: string[] };
    g.consentPrompts = [];
    dialog.showMessageBox = (async (...args: unknown[]) => {
      const opts = args[args.length - 1] as { message: string; detail?: string };
      g.consentPrompts.push(`${opts.message}\n${opts.detail ?? ''}`);
      return { response: 0, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  });
  const consentPrompts = () => electronApp.evaluate(() => (globalThis as unknown as { consentPrompts: string[] }).consentPrompts);

  await openSettings(electronApp, page);
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await page.getByRole('button', { name: 'Reload Plugins' }).click();
  const item = page.getByTestId('plugin-item');
  await expect(item).toContainText('Counter (Sample Plugin)');
  await expect(item).toContainText('freeter-plugin-counter 1.0.0');
  await expect(item).toContainText(pluginDir);
  await expect(item).toContainText('Disabled');
  const enable = page.getByRole('checkbox', { name: 'Enable plugin Counter (Sample Plugin)' });
  await expect(enable).not.toBeChecked();
  expect(await consentPrompts()).toEqual([]);

  await enable.click();
  await expect(enable).toBeChecked();
  await expect(item).toContainText('Enabled');
  const prompts = await consentPrompts();
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain('third-party code');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();

  // add the plugin widget from the palette
  await createProject(page, 'Plugin Project');
  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await page.getByText('Add Widget', { exact: true }).hover();
  await page.getByTestId('palette-add').getByText('Counter (Sample Plugin)', { exact: true }).click();
  await page.getByRole('button', { name: 'Disable Edit Mode' }).click();

  // it renders inside the sandboxed frame and works
  const frameEl = page.getByTestId('plugin-frame');
  await expect(frameEl).toHaveAttribute('sandbox', 'allow-scripts');
  const frame = page.frameLocator('[data-testid="plugin-frame"]');
  await expect(frame.getByTestId('counter-value')).toHaveText('0');
  await expect(frame.getByText('Clicks')).toBeVisible();
  await frame.getByRole('button', { name: 'Add' }).click();
  await expect(frame.getByTestId('counter-value')).toHaveText('1');
  // the count went to this widget's own data storage
  const storedCounts = () => {
    const widgetsDir = join(profileDir, 'freeter-data', 'widgets');
    return existsSync(widgetsDir)
      ? readdirSync(widgetsDir).map(id => join(widgetsDir, id, 'count')).filter(existsSync).map(f => readFileSync(f, 'utf-8'))
      : [];
  };
  await expect.poll(storedCounts, { timeout: 10_000 }).toEqual(['1']);

  // inside the frame: no preload bridge, no access to the app page, no network
  const pluginFrame = page.frames().find(f => f.url().startsWith('freeter-plugin://'));
  expect(pluginFrame).toBeDefined();
  const probe = await pluginFrame!.evaluate(async () => {
    const w = window as unknown as Record<string, unknown>;
    let parentAccess = 'blocked';
    try {
      parentAccess = typeof (window.parent as unknown as Record<string, unknown>).freeter;
    } catch {
      parentAccess = 'blocked';
    }
    let fetchResult = 'blocked';
    try {
      await fetch('https://example.com/');
      fetchResult = 'allowed';
    } catch {
      fetchResult = 'blocked';
    }
    return {
      freeter: typeof w.freeter,
      electron: typeof w.electron,
      require: typeof w.require,
      process: typeof w.process,
      origin: window.origin,
      parentAccess,
      fetchResult,
      rtc: typeof w.RTCPeerConnection,
      api: typeof w.freeterPlugin,
    };
  });
  expect(probe).toEqual({
    freeter: 'undefined', electron: 'undefined', require: 'undefined', process: 'undefined',
    origin: 'null', parentAccess: 'blocked', fetchResult: 'blocked', rtc: 'undefined', api: 'object',
  });

  const nested = await pluginFrame!.evaluate(async () => {
    const probeFrame = async (setup: (f: HTMLIFrameElement) => void) => {
      const f = document.createElement('iframe');
      setup(f);
      document.body.appendChild(f);
      await new Promise(r => setTimeout(r, 300));
      try {
        const w = f.contentWindow as unknown as Record<string, unknown> | null;
        return w ? typeof w.RTCPeerConnection : 'nowindow';
      } catch (e) {
        return 'blocked: ' + String(e).slice(0, 60);
      }
    };
    return {
      blank: await probeFrame(() => undefined),
      srcdoc: await probeFrame(f => { f.srcdoc = '<p>x</p>'; }),
      aboutBlank: await probeFrame(f => { f.src = 'about:blank'; }),
    };
  });
  const procs = await electronApp.evaluate(({ webContents }) => {
    const wc = webContents.getAllWebContents().find(w => w.getURL().startsWith('freeter-file'));
    return wc ? wc.mainFrame.framesInSubtree.map(f => [f.url, f.osProcessId, f.processId]) : [];
  });
  // frames the plugin nests get their own opaque origin: their (unpatched) globals are out of reach
  for (const v of Object.values(nested)) {
    expect(v).toMatch(/^blocked: SecurityError/);
  }
  // the sandboxed plugin frame runs in another OS process than the app page (which holds the IPC bridge)
  const appProc = procs.find(([url]) => String(url).startsWith('freeter-file://'));
  const pluginProc = procs.find(([url]) => String(url).startsWith('freeter-plugin://'));
  expect(appProc && pluginProc).toBeTruthy();
  expect(pluginProc![1]).not.toBe(appProc![1]);
  // the frame can't navigate itself: to another plugin frame URL (allowed by the app CSP)
  // the main-process guard cancels it and the plugin keeps running...
  const logText = () => readFileSync(join(profileDir, 'freeter-data', 'logs', 'freeter.log'), 'utf-8');
  await pluginFrame!.evaluate(() => { window.location.href = 'freeter-plugin://io.freeter.example.counter/frame.html?v=self'; });
  await expect.poll(logText).toContain('blocked a subframe navigation to freeter-plugin://io.freeter.example.counter/frame.html?v=self');
  await expect(frame.getByTestId('counter-value')).toHaveText('1');
  // ...and a remote page is refused by the app CSP (frame-src) before it loads
  await pluginFrame!.evaluate(() => { window.location.href = 'https://example.com/'; });
  await expect.poll(logText).toContain('ERR_BLOCKED_BY_CSP url=https://example.com/');
  expect(page.frames().map(f => f.url()).filter(u => u.startsWith('https:'))).toEqual([]);

  // changing the plugin's code disables it until it is re-approved
  appendFileSync(join(pluginDir, 'index.js'), '\n// changed\n');
  await openSettings(electronApp, page);
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await page.getByRole('button', { name: 'Reload Plugins' }).click();
  await expect(item).toContainText('Changed since approval');
  await expect(enable).not.toBeChecked();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByTestId('plugin-frame')).toHaveCount(0);
  await expect(page.getByText(/changed since you enabled it/)).toBeVisible();
});

/** Replaces dialog.showMessageBox in main: answers "Enable" (button 0) and records what each prompt said. */
async function stubConsentDialog(electronApp: ElectronApplication) {
  await electronApp.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { consentPrompts: string[] };
    g.consentPrompts = [];
    dialog.showMessageBox = (async (...args: unknown[]) => {
      const opts = args[args.length - 1] as { message: string; detail?: string };
      g.consentPrompts.push(`${opts.message}\n${opts.detail ?? ''}`);
      return { response: 0, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  });
  return () => electronApp.evaluate(() => (globalThis as unknown as { consentPrompts: string[] }).consentPrompts);
}

/** Opens Settings > Plugins, reloads the list and enables the named plugin (consent answered by the stub). */
async function enablePlugin(electronApp: ElectronApplication, page: Page, widgetName: string, beforeEnable?: () => Promise<void>) {
  await openSettings(electronApp, page);
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await page.getByRole('button', { name: 'Reload Plugins' }).click();
  await beforeEnable?.();
  const enable = page.getByRole('checkbox', { name: `Enable plugin ${widgetName}` });
  await enable.click();
  await expect(enable).toBeChecked();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
}

async function addPluginWidget(page: Page, projectName: string, widgetName: string) {
  await createProject(page, projectName);
  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await page.getByText('Add Widget', { exact: true }).hover();
  await page.getByTestId('palette-add').getByText(widgetName, { exact: true }).click();
  await page.getByRole('button', { name: 'Disable Edit Mode' }).click();
}

interface TestServer { server: Server; port: number; origin: string; requests: { url: string; headers: IncomingHttpHeaders }[] }

/** A local http server on 127.0.0.1 (e2e mode lets plugins declare http://127.0.0.1:<port> origins). */
async function startTestServer(handler: (url: string, res: import('node:http').ServerResponse) => void): Promise<TestServer> {
  const requests: TestServer['requests'] = [];
  const server = createHttpServer((req, res) => {
    requests.push({ url: req.url ?? '', headers: req.headers });
    handler(req.url ?? '', res);
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as { port: number }).port;
  return { server, port, origin: `http://127.0.0.1:${port}`, requests };
}

test('plugins: http.request goes through the broker to allowed origins only, and the frame gets the theme', async ({ electronApp, page, profileDir }) => {
  const other = await startTestServer((_url, res) => { res.end('other server'); });
  const srv = await startTestServer((url, res) => {
    if (url === '/hello') {
      res.setHeader('content-type', 'text/plain');
      res.setHeader('set-cookie', 'sid=secret');
      res.end('hello from the test server');
    } else if (url === '/redirect-out') {
      res.statusCode = 302;
      res.setHeader('location', `${other.origin}/`);
      res.end();
    } else if (url === '/redirect-in') {
      res.statusCode = 302;
      res.setHeader('location', '/hello');
      res.end();
    } else if (url === '/big') {
      res.end('x'.repeat(2 * 1024 * 1024));
    } else {
      res.statusCode = 404;
      res.end('not found');
    }
  });
  try {
    // the http sample plugin, pointed at the local server (only e2e mode accepts a loopback http origin)
    const pluginDir = join(profileDir, 'freeter-data', 'plugins', 'http-status');
    cpSync(resolve(__dirname, '..', 'packages', 'create-freeter-plugin', 'examples', 'http-status'), pluginDir, { recursive: true });
    const pkgPath = join(pluginDir, 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    pkg.freeterWidget.http.allowedOrigins = [srv.origin];
    pkg.freeterWidget.settings[0].default = `${srv.origin}/hello`;
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));

    const consentPrompts = await stubConsentDialog(electronApp);
    await enablePlugin(electronApp, page, 'HTTP Status (Sample Plugin)', async () => {
      await expect(page.getByTestId('plugin-web-access')).toHaveText(`Web access: ${srv.origin}`);
    });
    const prompts = await consentPrompts();
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain(`It can send web requests, through Freeter, only to:\n  • ${srv.origin}`);

    // a long widget name (27 characters) used to make the Add Widget hover menu
    // flicker: opening it widened the palette and moved the tab from under the pointer
    await createProject(page, 'Http Project');
    await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
    const addTab = page.getByText('Add Widget', { exact: true });
    const tabBox = await addTab.boundingBox();
    await addTab.hover();
    const longItem = page.getByTestId('palette-add').getByText('HTTP Status (Sample Plugin)', { exact: true });
    await expect(longItem).toBeVisible();
    await expect(longItem).toHaveAttribute('title', 'HTTP Status (Sample Plugin)');
    // the open menu doesn't move the tab, and stays open while the pointer rests on the tab
    expect(await addTab.boundingBox()).toEqual(tabBox);
    await page.waitForTimeout(500);
    await expect(longItem).toBeVisible();
    expect(await addTab.boundingBox()).toEqual(tabBox);
    // a name longer than the menu's max width is cut with an ellipsis, not widening anything
    const clipped = await longItem.evaluate(el => {
      const s = getComputedStyle(el);
      return { overflow: s.overflow, textOverflow: s.textOverflow, whiteSpace: s.whiteSpace };
    });
    expect(clipped).toEqual({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
    // plain hover-and-click, no retries
    await longItem.click();
    await page.getByRole('button', { name: 'Disable Edit Mode' }).click();
    const frame = page.frameLocator('[data-testid="plugin-frame"]');
    await expect(frame.getByTestId('http-body')).toHaveText('hello from the test server');
    await expect(frame.getByTestId('http-status')).toHaveText('200 OK');
    // the broker adds no cookies or credentials of any app session
    const hello = srv.requests.find(r => r.url === '/hello');
    expect(hello?.headers.cookie).toBeUndefined();
    expect(hello?.headers.authorization).toBeUndefined();

    const pluginFrame = page.frames().find(f => f.url().startsWith('freeter-plugin://'));
    expect(pluginFrame).toBeDefined();
    const results = await pluginFrame!.evaluate(async ({ origin, otherOrigin }) => {
      type Res = { status: number; body?: string; url: string; headers: Record<string, string> };
      const api = (window as unknown as { freeterPlugin: { http: { request: (r: unknown) => Promise<Res> } } }).freeterPlugin;
      const attempt = async (req: unknown) => {
        try {
          const r = await api.http.request(req);
          return { ok: true, status: r.status, body: r.body, url: r.url, setCookie: r.headers['set-cookie'] ?? null };
        } catch (e) {
          return { ok: false, error: (e as Error).message };
        }
      };
      let direct = 'blocked';
      try {
        await fetch(`${origin}/hello`);
        direct = 'allowed';
      } catch {
        direct = 'blocked';
      }
      return {
        allowed: await attempt({ url: `${origin}/hello` }),
        otherOrigin: await attempt({ url: `${otherOrigin}/` }),
        otherPort: await attempt({ url: `${origin.replace(/:\d+$/, ':1')}/` }),
        userinfo: await attempt({ url: `${origin}@example.com/` }),
        redirectOut: await attempt({ url: `${origin}/redirect-out` }),
        redirectIn: await attempt({ url: `${origin}/redirect-in` }),
        big: await attempt({ url: `${origin}/big` }),
        forbiddenHeader: await attempt({ url: `${origin}/hello`, headers: { host: 'evil.example' } }),
        extraParam: await attempt({ url: `${origin}/hello`, typeId: 'io.freeter.example.counter' }),
        direct,
      };
    }, { origin: srv.origin, otherOrigin: other.origin });
    expect(results.allowed).toEqual({ ok: true, status: 200, body: 'hello from the test server', url: `${srv.origin}/hello`, setCookie: null });
    expect(results.otherOrigin).toEqual({ ok: false, error: 'url is not on an allowed origin' });
    expect(results.otherPort).toEqual({ ok: false, error: 'url is not on an allowed origin' });
    expect(results.userinfo).toEqual({ ok: false, error: 'url is not on an allowed origin' });
    expect(results.redirectOut).toEqual({ ok: false, error: 'redirect to a non-allowed origin refused' });
    expect(results.redirectIn).toMatchObject({ ok: true, status: 200, url: `${srv.origin}/hello` });
    expect(results.big).toEqual({ ok: false, error: 'response too large' });
    expect(results.forbiddenHeader).toEqual({ ok: false, error: 'header not allowed: host' });
    expect(results.extraParam).toEqual({ ok: false, error: 'unknown parameter: typeId' });
    expect(results.direct).toBe('blocked');
    // the refused cross-origin request never reached the other server
    expect(other.requests).toEqual([]);
    // requests are logged with plugin id, method, origin and status, never the path
    const log = readFileSync(join(profileDir, 'freeter-data', 'logs', 'freeter.log'), 'utf-8');
    expect(log).toContain(`plugin http io.freeter.example.http-status GET ${srv.origin} -> 200`);
    expect(log).toContain('redirect to a non-allowed origin refused');
    expect(log).not.toContain('/redirect-out');

    // theme: read-only CSS custom properties, colour scheme and font on the frame's <html>
    const appBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--freeter-background').trim());
    const themeOf = () => pluginFrame!.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      const api = (window as unknown as { freeterPlugin: { getTheme: () => { colorScheme: string } | null } }).freeterPlugin;
      return {
        background: s.getPropertyValue('--freeter-background').trim(),
        text: s.getPropertyValue('--freeter-text').trim(),
        accent: s.getPropertyValue('--freeter-accent').trim(),
        font: s.getPropertyValue('--freeter-font-family').trim(),
        colorScheme: s.colorScheme,
        sdk: api.getTheme()?.colorScheme ?? null,
      };
    });
    const t1 = await themeOf();
    expect(t1.background).toBe(appBg);
    expect(t1.text).not.toBe('');
    expect(t1.accent).not.toBe('');
    expect(t1.font).toMatch(/sans-serif/);
    expect(['light', 'dark']).toContain(t1.colorScheme);
    expect(t1.sdk).toBe(t1.colorScheme);
    // a theme change reaches the frame through the port
    await page.evaluate(() => document.documentElement.style.setProperty('--freeter-background', '#010203'));
    await expect.poll(async () => (await themeOf()).background).toBe('#010203');
    expect((await themeOf()).colorScheme).toBe('dark');
  } finally {
    srv.server.close();
    other.server.close();
  }
});

test('plugins: WebRTC hardening (no WebRTC in any realm plugin code runs in; no UDP candidates)', async ({ electronApp, page, profileDir }) => {
  // a probe plugin: re-run in a nested srcdoc frame (the CSP allows its own hash), it reports what WebRTC can do there
  const pluginDir = join(profileDir, 'freeter-data', 'plugins', 'rtc-probe');
  mkdirSync(pluginDir, { recursive: true });
  writeFileSync(join(pluginDir, 'package.json'), JSON.stringify({
    name: 'rtc-probe', version: '1.0.0', freeterPlugin: true,
    // a 58-character name: also proves the palette truncates names that don't fit
    freeterWidget: { typeId: 'io.freeter.test.rtc-probe', name: 'RTC Probe With A Deliberately Long Widget Name For Palette' },
  }));
  writeFileSync(join(pluginDir, 'index.js'), [
    '(function () {',
    '  if (window.name.indexOf("rtc-probe-") === 0) {',
    '    var r = { name: window.name, rtc: typeof RTCPeerConnection };',
    '    try { new RTCPeerConnection({ iceServers: [] }); r.created = true; } catch (e) { r.error = String(e).slice(0, 80); }',
    '    parent.postMessage({ rtcProbe: r }, "*");',
    '    return;',
    '  }',
    '  window.rtcProbeResults = [];',
    '  window.addEventListener("message", function (e) { if (e.data && e.data.rtcProbe) { window.rtcProbeResults.push(e.data.rtcProbe); } });',
    '  document.getElementById("root").textContent = "rtc probe";',
    '})();',
  ].join('\n'));
  await stubConsentDialog(electronApp);
  const probeName = 'RTC Probe With A Deliberately Long Widget Name For Palette';
  await enablePlugin(electronApp, page, probeName);
  await createProject(page, 'Rtc Project');
  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  const addTab = page.getByText('Add Widget', { exact: true });
  const tabBox = await addTab.boundingBox();
  await addTab.hover();
  const probeItem = page.getByTestId('palette-add').getByText(probeName, { exact: true });
  await expect(probeItem).toBeVisible();
  const fit = await probeItem.evaluate(el => ({
    truncated: el.scrollWidth > el.clientWidth,
    menuWidth: (el.closest('ul') as HTMLElement).getBoundingClientRect().width,
    title: el.getAttribute('title'),
  }));
  expect(fit.truncated).toBe(true);
  expect(fit.menuWidth).toBeLessThanOrEqual(320);
  expect(fit.title).toBe(probeName);
  expect(await addTab.boundingBox()).toEqual(tabBox);
  await probeItem.click();
  await page.getByRole('button', { name: 'Disable Edit Mode' }).click();
  await expect(page.frameLocator('[data-testid="plugin-frame"]').getByText('rtc probe')).toBeVisible();
  const pluginFrame = page.frames().find(f => f.url().startsWith('freeter-plugin://'))!;
  expect(await pluginFrame.evaluate(() => typeof (window as unknown as Record<string, unknown>).RTCPeerConnection)).toBe('undefined');

  // the plugin re-runs its own bundle (allowed by its CSP hash) in nested srcdoc frames:
  // alone (no SDK client, so the native RTCPeerConnection would be back), and after the SDK client
  await pluginFrame.evaluate(() => {
    const scripts = Array.from(document.scripts, s => s.textContent ?? '');
    const [sdk, own] = [scripts[0], scripts[scripts.length - 1]];
    const nest = (name: string, html: string) => {
      const f = document.createElement('iframe');
      f.name = name;
      f.srcdoc = html;
      document.body.appendChild(f);
    };
    const end = '</' + 'script>';
    nest('rtc-probe-alone', `<script>${own}${end}`);
    nest('rtc-probe-sdk', `<script>${sdk}${end}<script>${own}${end}`);
  });
  await expect.poll(() => page.frames().filter(f => f.name().startsWith('rtc-probe-')).length).toBe(2);
  await expect.poll(() => pluginFrame.evaluate(() => (window as unknown as { rtcProbeResults: unknown[] }).rtcProbeResults.length)).toBe(1);
  await page.waitForTimeout(1000);
  // the bundle alone refuses to run (pluginBundleGuard); after the SDK client it runs, without WebRTC
  expect(await pluginFrame.evaluate(() => (window as unknown as { rtcProbeResults: unknown[] }).rtcProbeResults)).toEqual([
    { name: 'rtc-probe-sdk', rtc: 'undefined', error: expect.stringMatching(/TypeError/) },
  ]);

  // defence in depth: the app windows use the WebRTC IP policy disable_non_proxied_udp, which also
  // applies to the out-of-process plugin frames. The test drives the native API in the nested frame
  // (where no plugin code could run): it gathers no ICE candidates at all (no UDP, no local IPs).
  const policy = await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.webContents.getWebRTCIPHandlingPolicy()));
  expect(policy.length).toBeGreaterThan(0);
  expect(policy.every(p => p === 'disable_non_proxied_udp')).toBe(true);
  const nested = page.frames().find(f => f.name() === 'rtc-probe-alone')!;
  const gather = () => nested.evaluate(() => new Promise<string[]>(resolve => {
    const pc = new RTCPeerConnection({ iceServers: [] });
    const cands: string[] = [];
    pc.createDataChannel('x');
    const done = () => { pc.close(); resolve(cands); };
    pc.onicecandidate = e => { if (e.candidate) { cands.push(e.candidate.candidate); } else { done(); } };
    void pc.createOffer().then(o => pc.setLocalDescription(o));
    setTimeout(done, 5000);
  }));
  expect(await gather()).toEqual([]);
  // for comparison only (not asserted, it depends on the machine's interfaces): the default policy gathers candidates
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.webContents.setWebRTCIPHandlingPolicy('default')));
  console.log(`WebRTC candidates with the default policy: ${(await gather()).length}`);
});

test('plugins: install from npm (local registry stub), enable, update, refuse a tampered tarball, uninstall', async ({ electronApp, page, profileDir, npmRegistry }) => {
  const counterCode = readFileSync(resolve(__dirname, '..', 'packages', 'create-freeter-plugin', 'examples', 'counter', 'index.js'), 'utf-8');
  const pkg = (name: string, version: string) => ({
    name, version, main: 'index.js', freeterPlugin: true,
    scripts: { postinstall: 'node -e "require(\'fs\').writeFileSync(\'pwned\', \'1\')"' },
    dependencies: { 'left-pad': '1.3.0' },
    freeterWidget: { typeId: 'io.freeter.test.npm-demo', name: 'Npm Demo' },
  });
  const entries = (name: string, version: string): TarEntry[] => [
    { path: 'package/package.json', data: JSON.stringify(pkg(name, version), null, 2) },
    { path: 'package/index.js', data: counterCode },
    { path: 'package/README.md', data: '# demo' },
  ];
  npmRegistry.publish('freeter-plugin-npm-demo', '1.0.0', entries('freeter-plugin-npm-demo', '1.0.0'), { publisher: 'e2e-publisher' });
  npmRegistry.publish('freeter-plugin-tampered', '1.0.0', entries('freeter-plugin-tampered', '1.0.0'), {
    integrity: 'sha512-' + Buffer.alloc(64, 7).toString('base64'),
  });
  const consentPrompts = await stubConsentDialog(electronApp);
  const pluginsDir = join(profileDir, 'freeter-data', 'plugins');
  const status = page.getByTestId('plugin-npm-status');
  const install = async (name: string) => {
    await page.getByLabel('npm package').fill(name);
    await page.getByRole('button', { name: 'Install', exact: true }).click();
  };

  await openSettings(electronApp, page);
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await page.getByRole('button', { name: 'Install from npm…' }).click();

  // a tarball that doesn't match the registry's sha512 is refused, and nothing is written
  await install('freeter-plugin-tampered');
  await expect(status).toHaveText(/integrity check failed/);
  expect(existsSync(join(pluginsDir, 'freeter-plugin-tampered'))).toBe(false);

  // a good one is installed disabled, with only package.json and its bundle; no scripts ran
  await install('freeter-plugin-npm-demo');
  await expect(status).toHaveText('Installed freeter-plugin-npm-demo 1.0.0. Enable it to use it.');
  const item = page.getByTestId('plugin-item');
  await expect(item).toContainText('Npm Demo');
  await expect(item).toContainText('Disabled');
  await expect(item).toContainText('From npm: freeter-plugin-npm-demo 1.0.0, published by e2e-publisher');
  expect(readdirSync(join(pluginsDir, 'freeter-plugin-npm-demo')).sort()).toEqual(['index.js', 'package.json']);
  expect(existsSync(join(pluginsDir, 'freeter-plugin-npm-demo', 'pwned'))).toBe(false);
  expect(readdirSync(pluginsDir).filter(n => n.startsWith('.'))).toEqual([]);
  expect(await consentPrompts()).toEqual([]);

  // normal consent, which names the npm package, version and publisher
  const enable = page.getByRole('checkbox', { name: 'Enable plugin Npm Demo' });
  await enable.click();
  await expect(enable).toBeChecked();
  const prompts = await consentPrompts();
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain('Installed from npm: freeter-plugin-npm-demo 1.0.0, published by e2e-publisher');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await addPluginWidget(page, 'Npm Project', 'Npm Demo');
  await expect(page.frameLocator('[data-testid="plugin-frame"]').getByTestId('counter-value')).toHaveText('0');

  // Update re-downloads the latest version; its new code needs re-approval
  // ...published by someone else: a possible account takeover, flagged until re-approved
  npmRegistry.publish('freeter-plugin-npm-demo', '1.1.0', entries('freeter-plugin-npm-demo', '1.1.0'), { publisher: 'new-owner' });
  await openSettings(electronApp, page);
  await page.getByRole('tab', { name: 'Plugins' }).click();
  await page.getByRole('button', { name: 'Update plugin Npm Demo' }).click();
  await expect(status).toHaveText('Updated freeter-plugin-npm-demo to 1.1.0. Review it and enable it again. '
    + 'Publisher changed from e2e-publisher to new-owner: this can mean the package was taken over.');
  await expect(item).toContainText('Changed since approval');
  await expect(item).toContainText('From npm: freeter-plugin-npm-demo 1.1.0');
  await expect(page.getByTestId('plugin-publisher-changed')).toHaveText('⚠ Publisher changed from e2e-publisher to new-owner — this can mean the package was taken over.');
  await expect(enable).not.toBeChecked();
  // re-enabling: the consent dialog leads with the warning, Cancel is the default button
  const dialogOpts = () => electronApp.evaluate(() => (globalThis as unknown as { lastDialog?: unknown }).lastDialog);
  await electronApp.evaluate(({ dialog }) => {
    const prev = dialog.showMessageBox;
    dialog.showMessageBox = (async (...args: unknown[]) => {
      (globalThis as unknown as { lastDialog?: unknown }).lastDialog = args[args.length - 1];
      return (prev as (...a: unknown[]) => Promise<unknown>)(...args);
    }) as unknown as typeof dialog.showMessageBox;
  });
  await enable.click();
  await expect(enable).toBeChecked();
  const opts = await dialogOpts() as { message: string; buttons: string[]; defaultId: number; cancelId: number };
  expect(opts.message).toMatch(/^⚠ Publisher changed from e2e-publisher to new-owner — this can mean the package was taken over\./);
  expect(opts.buttons[opts.defaultId]).toBe('Cancel');
  expect(opts.cancelId).toBe(opts.defaultId);
  // approved: the warning is acknowledged
  await expect(page.getByTestId('plugin-publisher-changed')).toHaveCount(0);

  // never downgrade: the stub's latest goes back to 1.0.0
  npmRegistry.setLatest('freeter-plugin-npm-demo', '1.0.0');
  await page.getByRole('button', { name: 'Update plugin Npm Demo' }).click();
  await expect(status).toHaveText('refusing to downgrade freeter-plugin-npm-demo: the registry\'s latest is 1.0.0, older than the installed 1.1.0');

  // Uninstall (main asks; the stub answers the first button) deletes the folder and the approval
  await page.getByRole('button', { name: 'Uninstall plugin Npm Demo' }).click();
  await expect(status).toHaveText('Uninstalled freeter-plugin-npm-demo.');
  await expect(item).toHaveCount(0);
  expect(existsSync(join(pluginsDir, 'freeter-plugin-npm-demo'))).toBe(false);
  const approvals = JSON.parse(readFileSync(join(profileDir, 'plugin-approvals.json'), 'utf-8'));
  expect(approvals.approved).toEqual({});
  expect((await consentPrompts()).at(-1)).toMatch(/Uninstall the plugin "Npm Demo"/);
  // the app only ever talked to the stub registry
  expect(npmRegistry.requests).toContain('/freeter-plugin-npm-demo/-/freeter-plugin-npm-demo-1.1.0.tgz');
  const log = readFileSync(join(profileDir, 'freeter-data', 'logs', 'freeter.log'), 'utf-8');
  expect(log).toContain('plugin npm install freeter-plugin-npm-demo@1.0.0 (publisher e2e-publisher)');
  expect(log).toContain('integrity mismatch, refused');
});

test('plugins: npm registry signatures, Browse plugins, and the update notice', async ({ profileDir, npmRegistry }) => {
  // two launches on the same profile
  test.setTimeout(120_000);
  const counterCode = readFileSync(resolve(__dirname, '..', 'packages', 'create-freeter-plugin', 'examples', 'counter', 'index.js'), 'utf-8');
  const entries = (name: string, version: string, typeId: string): TarEntry[] => [
    { path: 'package/package.json', data: JSON.stringify({
      name, version, main: 'index.js', freeterPlugin: true, keywords: ['freeter-plugin'], freeterWidget: { typeId, name: 'Signed Demo' },
    }, null, 2) },
    { path: 'package/index.js', data: counterCode },
  ];
  const demo = 'freeter-plugin-signed-demo';
  npmRegistry.publish(demo, '1.0.0', entries(demo, '1.0.0', 'io.freeter.test.signed-demo'), {
    publisher: 'e2e-publisher', keywords: ['freeter-plugin'], description: 'A signed <b>demo</b> plugin', provenance: true,
  });
  // listed in the catalogue too, but its registry signature doesn't match
  npmRegistry.publish('freeter-plugin-badsig', '1.0.0', entries('freeter-plugin-badsig', '1.0.0', 'io.freeter.test.badsig'), {
    signature: 'bad', keywords: ['freeter-plugin'], description: 'tampered demo',
  });
  // not a Freeter plugin: never listed
  npmRegistry.publish('left-pad-demo', '1.0.0', entries('left-pad-demo', '1.0.0', 'io.freeter.test.leftpad'), { description: 'demo' });
  const env = { FREETER_E2E_NPM_REGISTRY: npmRegistry.origin, FREETER_E2E_PLUGIN_UPDATE_DELAY_MS: '500' };
  const pluginsDir = join(profileDir, 'freeter-data', 'plugins');
  const logPath = join(profileDir, 'freeter-data', 'logs', 'freeter.log');
  const readLog = () => existsSync(logPath) ? readFileSync(logPath, 'utf-8') : '';

  const first = await launchApp(profileDir, env);
  try {
    const page = await primaryPage(first);
    // the first automatic update check ran with no npm plugin installed: no registry request at all
    await expect.poll(readLog, { message: 'the first plugin update check', timeout: 30_000 }).toContain('plugin update check: 0 npm plugin(s), 0 update(s) available');
    expect(npmRegistry.requests).toEqual([]);

    await openSettings(first, page);
    await page.getByRole('tab', { name: 'Plugins' }).click();
    const status = page.getByTestId('plugin-npm-status');

    // a tampered registry signature is refused before the tarball is downloaded
    await page.getByRole('button', { name: 'Install from npm…' }).click();
    await page.getByLabel('npm package').fill('freeter-plugin-badsig');
    await page.getByRole('button', { name: 'Install', exact: true }).click();
    await expect(status).toHaveText(/registry signature check failed: the signature of freeter-plugin-badsig@1.0.0 does not match its integrity/);
    expect(existsSync(join(pluginsDir, 'freeter-plugin-badsig'))).toBe(false);
    expect(npmRegistry.requests).toContain('/-/npm/v1/keys');
    expect(npmRegistry.requests.some(r => r.endsWith('freeter-plugin-badsig-1.0.0.tgz'))).toBe(false);

    // Browse plugins lists the stub's freeter-plugin packages, as text
    await page.getByRole('button', { name: 'Browse plugins…' }).click();
    await page.getByLabel('Search npm plugins').fill('demo');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const results = page.getByTestId('plugin-catalogue-item');
    await expect(results).toHaveCount(2);
    await expect(page.getByTestId('plugin-catalogue-status')).toHaveText('Showing 2 of 2 plugins.');
    const demoResult = results.filter({ hasText: demo });
    await expect(demoResult).toContainText('A signed <b>demo</b> plugin');
    await expect(demoResult).toContainText('Published by e2e-publisher');
    await expect(page.getByTestId('plugin-catalogue').locator('b, a[href]')).toHaveCount(0);
    expect(npmRegistry.requests.some(r => r.startsWith('/-/v1/search?text=keywords:freeter-plugin+demo&size=20&from=0'))).toBe(true);

    // ...and installs one through the regular flow: signature checked, installed disabled
    await page.getByRole('button', { name: `Install ${demo}` }).click();
    await expect(status).toHaveText(`Installed ${demo} 1.0.0. Enable it to use it.`);
    await expect(page.getByRole('button', { name: `Install ${demo}` })).toBeDisabled();
    const item = page.getByTestId('plugin-item');
    await expect(item).toContainText('Disabled');
    await expect(item).toContainText(`From npm: ${demo} 1.0.0, published by e2e-publisher`);
    await expect(page.getByTestId('plugin-npm-signature')).toHaveText('npm registry signature: verified');
    const claim = `Unverified provenance claim: built by GitHub Actions from https://github.com/e2e/${demo}@0123456789abcdef0123456789abcdef01234567`
      + ' (Freeter did not verify its Sigstore signature)';
    await expect(page.getByTestId('plugin-provenance')).toHaveText(claim);
    expect(readdirSync(join(pluginsDir, demo)).sort()).toEqual(['index.js', 'package.json']);

    // the consent dialog names the signature and the (unverified) provenance claim
    const consentPrompts = await stubConsentDialog(first);
    const enable = page.getByRole('checkbox', { name: 'Enable plugin Signed Demo' });
    await enable.click();
    await expect(enable).toBeChecked();
    const prompt = (await consentPrompts())[0];
    expect(prompt).toContain('npm registry signature: verified.');
    expect(prompt).toContain(`Unverified provenance claim: built by GitHub Actions from https://github.com/e2e/${demo}@`);
    expect(npmRegistry.requests).toContain(`/-/npm/v1/attestations/${demo}@1.0.0`);
    await expect(page.getByTestId('plugins-update-count')).toHaveCount(0);
  } finally {
    await first.close();
  }

  // the registry publishes a newer version: after the next start's check, a notice (never an install)
  npmRegistry.publish(demo, '1.1.0', entries(demo, '1.1.0', 'io.freeter.test.signed-demo'), {
    publisher: 'e2e-publisher', keywords: ['freeter-plugin'], description: 'A signed demo plugin',
  });
  const requestsBefore = npmRegistry.requests.length;
  const relaunched = await launchApp(profileDir, env);
  try {
    const page = await primaryPage(relaunched);
    await expect.poll(readLog, { message: 'the plugin update check after the relaunch', timeout: 30_000 })
      .toContain(`plugin update check: 1 npm plugin(s), 1 update(s) available (${demo} 1.0.0 -> 1.1.0)`);
    await openSettings(relaunched, page);
    await expect(page.getByTestId('plugins-update-count')).toHaveText('1');
    await page.getByRole('tab', { name: 'Plugins' }).click();
    await expect(page.getByTestId('plugin-update-available')).toHaveText('Update available: 1.0.0 → 1.1.0');
    const item = page.getByTestId('plugin-item');
    await expect(item).toContainText(`From npm: ${demo} 1.0.0`);
    await expect(page.getByRole('checkbox', { name: 'Enable plugin Signed Demo' })).toBeChecked();
    // only metadata was read: nothing downloaded or installed
    const since = npmRegistry.requests.slice(requestsBefore);
    expect(since).toContain(`/${demo}`);
    expect(since.some(r => r.endsWith('.tgz'))).toBe(false);
    expect(JSON.parse(readFileSync(join(pluginsDir, demo, 'package.json'), 'utf-8')).version).toBe('1.0.0');

    // the manual Update re-verifies and installs it (re-approval needed); the notice clears
    await page.getByRole('button', { name: 'Update plugin Signed Demo' }).click();
    await expect(page.getByTestId('plugin-npm-status')).toHaveText(`Updated ${demo} to 1.1.0. Review it and enable it again.`);
    await expect(page.getByTestId('plugin-update-available')).toHaveCount(0);
    await expect(page.getByTestId('plugins-update-count')).toHaveCount(0);
    await expect(item).toContainText('Changed since approval');
  } finally {
    await relaunched.close();
  }
});

test('File > New Window: two windows edit different projects, and both edits survive a reload', async ({ electronApp, page, profileDir }) => {
  await createProject(page, 'Window One Project');
  await createProject(page, 'Window Two Project');
  // the primary window keeps showing the first project
  await expect(currentProjectName(page)).toHaveText('Window One Project');

  // a new window opens the first project no window shows
  const [second] = await Promise.all([
    electronApp.waitForEvent('window'),
    clickAppMenuItem(electronApp, 'New Window', page),
  ]);
  await second.waitForLoadState('domcontentloaded');
  await expect(second.getByTestId('main-screen')).toBeVisible();
  await expect(currentProjectName(second)).toHaveText('Window Two Project');
  await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.getTitle()).sort()))
    .toContain('Freeter 3 — Window Two Project');

  // edit the app state (add a widget) and widget data (its text) in both windows
  await second.getByRole('button', { name: 'Enable Edit Mode' }).click();
  // each window's menu shows its own state (T025): only window 2 is in edit mode
  await expect.poll(() => appMenuLabels(electronApp, second)).toContain('Disable Edit Mode');
  expect(await appMenuLabels(electronApp, page)).toContain('Enable Edit Mode');
  expect(await appMenuLabels(electronApp, page)).not.toContain('Disable Edit Mode');
  // ...and on Windows/Linux no application menu is set: Electron would show it in every window
  expect(await electronApp.evaluate(({ Menu }) => process.platform === 'darwin' || Menu.getApplicationMenu() === null)).toBe(true);
  await addNoteWithText(second, 'edited-in-window-2');
  await page.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await addNoteWithText(page, 'edited-in-window-1');

  await waitForPersisted(profileDir, 'edited-in-window-1', 'edited-in-window-2');
  // both new widgets are in the saved app state (neither window overwrote the other)
  await expect.poll(() => {
    const doc = JSON.parse(readFileSync(join(profileDir, 'freeter-data', 'app'), 'utf-8'));
    const widgets = Object.values(doc.obj.entities.widgets) as { type: string }[];
    return widgets.filter(w => w.type === 'note').length;
  }, { timeout: 20_000, message: 'both Note widgets saved' }).toBe(2);

  // each window still shows its own project after a reload, with its edit
  await page.reload();
  await second.reload();
  await expect(currentProjectName(page)).toHaveText('Window One Project');
  await expect(currentProjectName(second)).toHaveText('Window Two Project');
  await expect(page.getByText('edited-in-window-1')).toBeVisible();
  await expect(second.getByText('edited-in-window-2')).toBeVisible();

  // the primary window still persists its current project
  const doc = JSON.parse(readFileSync(join(profileDir, 'freeter-data', 'app'), 'utf-8'));
  const names = (Object.values(doc.obj.entities.projects) as { id: string; settings: { name: string } }[]);
  expect(names.find(p => p.id === doc.obj.ui.projectSwitcher.currentProjectId)?.settings.name).toBe('Window One Project');

  // an edit made right before closing the secondary window is not lost: the window sends it
  // before it closes (closed at once, well inside the save debounce)
  // ...including note text, which the Note widget saves on its own 3 s debounce
  // after the reload the note is back in rendered view: switch it to the editor
  await expect(async () => {
    await second.getByTestId('widget-layout-item').first().hover();
    await second.getByRole('button', { name: 'Switch to Editor' }).click({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  const secondEditor = second.locator('.cm-content:visible').first();
  await secondEditor.click();
  await second.keyboard.press('Control+End');
  await second.keyboard.type(' +typed-right-before-close');
  await second.getByRole('button', { name: 'Enable Edit Mode' }).click();
  await addNoteWidget(second);
  await electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find(w => w.getTitle().includes('Window Two Project'))?.close();
  });
  // closing the secondary window really closes it (the primary hides to the tray instead)
  await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
  const afterClose = JSON.parse(readFileSync(join(profileDir, 'freeter-data', 'app'), 'utf-8'));
  expect((Object.values(afterClose.obj.entities.widgets) as { type: string }[]).filter(w => w.type === 'note')).toHaveLength(3);
  const widgetsDir = join(profileDir, 'freeter-data', 'widgets');
  const noteTexts = readdirSync(widgetsDir).map(id => join(widgetsDir, id, 'note')).filter(existsSync).map(f => readFileSync(f, 'utf-8'));
  expect(noteTexts).toContain('edited-in-window-2 +typed-right-before-close');
});

const windowTitles = (electronApp: ElectronApplication) =>
  electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.getTitle()).sort());

/** Opens File > New Window from `page`'s window and returns the new window, loaded */
async function openNewWindow(electronApp: ElectronApplication, page: Page): Promise<Page> {
  const [win] = await Promise.all([
    electronApp.waitForEvent('window'),
    clickAppMenuItem(electronApp, 'New Window', page),
  ]);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.getByTestId('main-screen')).toBeVisible();
  return win;
}

test('windows open at quit come back on the next launch; a window closed by hand does not', async ({ profileDir }) => {
  const first = await launchApp(profileDir);
  try {
    const page = await primaryPage(first);
    await createProject(page, 'Restore One');
    await createProject(page, 'Restore Two');
    await createProject(page, 'Restore Three');
    await expect(currentProjectName(page)).toHaveText('Restore One');

    const second = await openNewWindow(first, page);
    await expect(currentProjectName(second)).toHaveText('Restore Two');
    const third = await openNewWindow(first, page);
    await expect(currentProjectName(third)).toHaveText('Restore Three');
    await expect.poll(() => windowTitles(first)).toContain('Freeter 3 — Restore Three');

    // closed by hand (through its close handlers, as a user would): not reopened
    await first.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find(w => w.getTitle().includes('Restore Three'))?.close();
    });
    await expect.poll(() => first.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(2);
    // the set is saved live (most sessions of a tray app end with a shutdown, not Quit)
    const savedNow = () => {
      try {
        return JSON.parse(readFileSync(join(profileDir, 'freeter-data', 'windows-restore'), 'utf-8')).projectIds.length;
      } catch {
        return -1;
      }
    };
    await expect.poll(savedNow, { message: 'the closed window left the saved set' }).toBe(1);
  } finally {
    // quits the app (the regular quit path, like the tray's or the app menu's Quit)
    await first.close();
  }

  // the window still open at quit is the one saved to be reopened
  const doc = JSON.parse(readFileSync(join(profileDir, 'freeter-data', 'app'), 'utf-8'));
  const projectId = (name: string) =>
    (Object.values(doc.obj.entities.projects) as { id: string; settings: { name: string } }[]).find(p => p.settings.name === name)?.id;
  const saved = JSON.parse(readFileSync(join(profileDir, 'freeter-data', 'windows-restore'), 'utf-8'));
  expect(saved.projectIds).toEqual([projectId('Restore Two')]);

  // relaunch on the same profile: the second window comes back with its project
  const relaunched = await launchApp(profileDir);
  try {
    const page = await primaryPage(relaunched);
    await expect.poll(() => windowTitles(relaunched)).toContain('Freeter 3 — Restore Two');
    await expect.poll(() => relaunched.windows().length).toBe(2);
    const restored = relaunched.windows().find(w => w !== page)!;
    await expect(restored.getByTestId('main-screen')).toBeVisible();
    await expect(currentProjectName(restored)).toHaveText('Restore Two');
    await expect(currentProjectName(page)).toHaveText('Restore One');
    // the primary gets the focus back once the restore is done
    await expect.poll(() => relaunched.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.getTitle() ?? '')).toBe('Freeter 3');
  } finally {
    await relaunched.close();
  }
});
