/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { ElectronApplication, Page } from '@playwright/test';
import { clickAppMenuItem, expect, showTopBar, test } from './fixtures';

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

test('File > New Window: two windows edit different projects, and both edits survive a reload', async ({ electronApp, page, profileDir }) => {
  await createProject(page, 'Window One Project');
  await createProject(page, 'Window Two Project');
  // the primary window keeps showing the first project
  await expect(currentProjectName(page)).toHaveText('Window One Project');

  // a new window opens the first project no window shows
  const [second] = await Promise.all([
    electronApp.waitForEvent('window'),
    clickAppMenuItem(electronApp, 'New Window'),
  ]);
  await second.waitForLoadState('domcontentloaded');
  await expect(second.getByTestId('main-screen')).toBeVisible();
  await expect(currentProjectName(second)).toHaveText('Window Two Project');
  await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.getTitle()).sort()))
    .toContain('Freeter 3 — Window Two Project');

  // edit the app state (add a widget) and widget data (its text) in both windows
  await second.getByRole('button', { name: 'Enable Edit Mode' }).click();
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
