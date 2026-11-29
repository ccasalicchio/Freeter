/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { appendFileSync, cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { ElectronApplication, Page } from '@playwright/test';
import { appMenuLabels, clickAppMenuItem, expect, launchApp, primaryPage, showTopBar, test } from './fixtures';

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
