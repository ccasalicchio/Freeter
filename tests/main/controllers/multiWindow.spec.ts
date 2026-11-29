/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { createWidgetDataStorageControllers } from '@/controllers/widgetDataStorage';
import { createWindowsControllers } from '@/controllers/windows';
import { createAppStateSyncControllers } from '@/controllers/appStateSync';
import { createTrayMenuControllers } from '@/controllers/trayMenu';
import { createGlobalShortcutControllers } from '@/controllers/globalShortcut';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';
import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';

const eventFrom = (id: number, win: BrowserWindow | null = null): IpcMainEvent =>
  fixtureIpcMainEvent({ sender: { id, send: () => undefined }, getSenderBrowserWindow: () => win });

describe('multi-window controllers (T020)', () => {
  describe('widget data storage', () => {
    function setup() {
      const onWidgetDataChanged = vi.fn();
      const [, setText, del, clear, , copy] = createWidgetDataStorageControllers({
        getTextFromWidgetDataStorageUseCase: vi.fn(async () => ''),
        setTextInWidgetDataStorageUseCase: vi.fn(async () => undefined),
        deleteInWidgetDataStorageUseCase: vi.fn(async () => undefined),
        clearWidgetDataStorageUseCase: vi.fn(async () => undefined),
        getKeysFromWidgetDataStorageUseCase: vi.fn(async () => []),
        copyWidgetDataStorageUseCase: vi.fn(async () => true),
        onWidgetDataChanged,
      });
      return { onWidgetDataChanged, setText, del, clear, copy };
    }

    it('reports every change with the writer, after it was written', async () => {
      const { onWidgetDataChanged, setText, del, clear, copy } = setup();
      const event = eventFrom(5);
      await setText.handle(event, 'w1', 'k', 't');
      await del.handle(event, 'w2', 'k');
      await clear.handle(event, 'w3');
      expect(await copy.handle(event, 'w3', 'w4')).toBe(true);
      expect(onWidgetDataChanged.mock.calls).toEqual([['w1', event], ['w2', event], ['w3', event], ['w4', event]]);
    })
  })

  describe('windows', () => {
    function setup() {
      const deps = {
        getWindowInfo: vi.fn(() => ({ isSecondary: true, projectId: 'P-B' })),
        openProjectWindow: vi.fn(async () => true),
        setWindowProject: vi.fn(),
        focusProjectWindow: vi.fn(() => true),
        getOtherWindowsProjects: vi.fn(() => ['P-B']),
      };
      const [info, open, setProject, focus, others] = createWindowsControllers(deps);
      return { deps, info, open, setProject, focus, others };
    }

    it('window info is per sender', async () => {
      const { deps, info } = setup();
      expect(await info.handle(eventFrom(3))).toEqual({ isSecondary: true, projectId: 'P-B' });
      expect(deps.getWindowInfo).toHaveBeenCalledWith(3);
    })

    it('open: validates the arguments', async () => {
      const { deps, open } = setup();
      expect(await open.handle(eventFrom(1), 'P-A', ['P-A'])).toBe(true);
      expect(deps.openProjectWindow).toHaveBeenCalledWith('P-A', ['P-A']);
      expect(await open.handle(eventFrom(1), 1 as unknown as string, [])).toBe(false);
      expect(await open.handle(eventFrom(1), '', [2] as unknown as string[])).toBe(false);
      expect(deps.openProjectWindow).toHaveBeenCalledTimes(1);
    })

    it('set project: per sender, the name capped', async () => {
      const { deps, setProject } = setup();
      await setProject.handle(eventFrom(4), 'P-A', 'x'.repeat(500));
      expect(deps.setWindowProject).toHaveBeenCalledWith(4, 'P-A', 'x'.repeat(200));
    })

    it('focus: never for an empty project, and not the sender itself', async () => {
      const { deps, focus } = setup();
      expect(await focus.handle(eventFrom(4), '')).toBe(false);
      expect(await focus.handle(eventFrom(4), 'P-A')).toBe(true);
      expect(deps.focusProjectWindow).toHaveBeenCalledWith('P-A', 4);
    })

    it('other windows\' projects: excludes the sender', async () => {
      const { deps, others } = setup();
      expect(await others.handle(eventFrom(6))).toEqual(['P-B']);
      expect(deps.getOtherWindowsProjects).toHaveBeenCalledWith(6);
    })
  })

  describe('app state sync', () => {
    it('applies a patch with the sender id, and forwards flush answers', async () => {
      const appStateSync = { load: vi.fn(async () => 'text'), applyPatch: vi.fn(async () => 3) };
      const flushDone = vi.fn();
      const [load, patch, done] = createAppStateSyncControllers({ appStateSync, flushDone });
      expect(await load.handle(eventFrom(1))).toBe('text');
      expect(await patch.handle(eventFrom(9), { version: 2 })).toBe(3);
      expect(appStateSync.applyPatch).toHaveBeenCalledWith({ version: 2 }, 9);
      await done.handle(eventFrom(9), 42);
      await done.handle(eventFrom(9), 'x' as unknown as number);
      expect(flushDone.mock.calls).toEqual([[42]]);
    })
  })

  it('tray menu: only the tray owner (primary window) sets it', async () => {
    const setTrayMenuUseCase = vi.fn(async () => undefined);
    const win = {} as BrowserWindow;
    const [ctrl] = createTrayMenuControllers({ setTrayMenuUseCase, isTrayOwner: e => e.sender.id === 1 });
    await ctrl.handle(eventFrom(2, win), []);
    expect(setTrayMenuUseCase).not.toHaveBeenCalled();
    await ctrl.handle(eventFrom(1, win), []);
    expect(setTrayMenuUseCase).toHaveBeenCalledTimes(1);
  })

  it('main shortcut: the resolved target window, refused without one', async () => {
    const setMainShortcutUseCase = vi.fn(async () => true);
    const active = {} as BrowserWindow;
    const [ctrl] = createGlobalShortcutControllers({ setMainShortcutUseCase, resolveTarget: e => e.sender.id === 1 ? active : null });
    expect(await ctrl.handle(eventFrom(2), 'Ctrl+X')).toBe(false);
    expect(await ctrl.handle(eventFrom(1), 'Ctrl+X')).toBe(true);
    expect(setMainShortcutUseCase).toHaveBeenCalledWith('Ctrl+X', active);
  })
})
