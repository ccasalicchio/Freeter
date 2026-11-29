/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { BrowserWindow as ElectronBrowserWindow } from 'electron';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { setTextOnlyIfChanged } from '@common/infra/dataStorage/setTextOnlyIfChanged';
import { withJson } from '@common/infra/dataStorage/withJson';
import { windowStateDataStoragKey } from '@common/data/stateStorage';
import { ipcAppStateFlushRequestChannel } from '@common/ipc/channels';
import { WindowInfo } from '@common/base/windowInfo';
import { createWindowStore } from '@/data/windowStore';
import { createWindowStateStorage } from '@/data/windowStateStorage';
import { createGetWindowStateUseCase } from '@/application/useCases/browserWindow/getWindowState';
import { createSetWindowStateUseCase } from '@/application/useCases/browserWindow/setWindowState';
import { createRendererWindow } from '@/infra/browserWindow/browserWindow';
import { createWindowRegistry, pickProjectToOpen, RegisteredWindow, reserveProjectsToOpen } from '@/application/windows/windowRegistry';
import { createRestoreSetTracker, projectsToRemember, windowsRestoreStateKey } from '@/application/windows/windowRestore';
import { createFlushCoordinator } from '@/application/windows/flushCoordinator';
import { WindowStore } from '@/application/interfaces/store';
import { logToFile } from '@/infra/logger/fileLog';

interface Deps {
  preload: string;
  /** the renderer's index.html url */
  url: string;
  icon: string | undefined;
  uaOriginal: string;
  devTools: boolean;
  /** main-process app DataStorage: window geometry is kept there, one key per window */
  appDataStorage: DataStorage;
  /** a Freeter window got the focus (app menu switch) */
  onFocus: (webContentsId: number) => void;
}

const flushTimeoutMs = 2000;
/** live saves of the windows to reopen (T023) */
const restoreSetDebounceMs = 500;
/** Windows: a session end that was asked about but did not come is a cancelled shutdown */
const sessionEndCancelMs = 60_000;

/** the key of a secondary window's geometry: per project, so a project's window reopens where it was */
export const secondaryWindowStateKey = (projectId: string) => `window-prj-${projectId.replace(/[^A-Za-z0-9_-]/g, '_')}`;

export function showWindow(win: ElectronBrowserWindow): void {
  if (win.isDestroyed()) {
    return;
  }
  if (!win.isVisible()) {
    win.show();
  }
  if (win.isMinimized()) {
    win.restore();
  }
  win.focus();
}

/**
 * Freeter's windows (T020, docs/multi-window-plan.md): the primary window and
 * secondary per-project windows, their geometry, flush-before-close, and
 * fan-out to all windows.
 */
export function createAppWindows({ preload, url, icon, uaOriginal, devTools, appDataStorage, onFocus }: Deps) {
  const registry = createWindowRegistry<ElectronBrowserWindow>({
    now: () => Date.now(),
    isFocused: win => !win.isDestroyed() && win.isFocused()
  });
  const flusher = createFlushCoordinator({
    send: (id, requestId) => {
      const entry = registry.get(id);
      if (!entry || entry.win.isDestroyed()) {
        return false;
      }
      entry.win.webContents.send(ipcAppStateFlushRequestChannel, requestId);
      return true;
    },
    timeoutMs: flushTimeoutMs,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
  const windowStateDataStorage = setTextOnlyIfChanged(withJson(appDataStorage));

  // T023: the windows to reopen on the next launch, saved live (most sessions of a
  // tray app end with an OS shutdown, not Quit)
  const restoreSet = createRestoreSetTracker({
    getProjects: () => projectsToRemember(registry.getAll().filter(e => !e.win.isDestroyed())),
    save: text => appDataStorage.setText(windowsRestoreStateKey, text),
    debounceMs: restoreSetDebounceMs,
    sessionEndCancelMs,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
    onSaveError: err => logToFile('warn', `saving the windows to reopen failed: ${err instanceof Error ? err.message : String(err)}`),
  });

  function loadWindowStore(stateKey: string): Promise<WindowStore> {
    return new Promise(resolve => {
      const [store] = createWindowStore({
        stateStorage: createWindowStateStorage(windowStateDataStorage, stateKey)
      }, {
        h: 0, w: 0, x: 0, y: 0, isFull: false, isMaxi: false, isMini: false
      }, () => resolve(store));
    });
  }

  async function openWindow(isPrimary: boolean, projectId: string): Promise<ElectronBrowserWindow> {
    const windowStore = await loadWindowStore(isPrimary ? windowStateDataStoragKey : secondaryWindowStateKey(projectId));
    logToFile('info', isPrimary ? 'creating app window' : 'creating a project window');
    let id = -1;
    const win = createRendererWindow(
      preload,
      url,
      icon,
      uaOriginal,
      {
        getWindowStateUseCase: createGetWindowStateUseCase({ windowStore }),
        setWindowStateUseCase: createSetWindowStateUseCase({ windowStore })
      },
      {
        devTools,
        hideOnClose: isPrimary,
        // a secondary window sends its last edits before it closes
        beforeClose: isPrimary ? undefined : () => flusher.flush([id]),
      }
    );
    id = win.webContents.id;
    registry.add(id, win, isPrimary, isPrimary ? '' : projectId);
    win.on('focus', () => {
      registry.markFocused(id);
      onFocus(id);
    });
    win.on('closed', () => {
      registry.remove(id);
      if (!isPrimary) {
        // closed by hand: not reopened (ignored once quitting or the session ends)
        restoreSet.changed();
      }
    });
    // Windows: a shutdown, restart or log-off closes the windows without a quit
    win.on('query-session-end', () => { void restoreSet.sessionEnding(); });
    win.on('session-end', () => { void restoreSet.sessionEnded(); });
    if (!isPrimary) {
      restoreSet.changed();
    }
    return win;
  }

  /** projects whose window is being opened (not in the registry yet) */
  const opening = new Set<string>();

  const liveEntries = () => registry.getAll().filter(e => !e.win.isDestroyed());

  return {
    registry,

    openPrimary: () => openWindow(true, ''),

    getPrimaryWindow: (): ElectronBrowserWindow | null => {
      const win = registry.getPrimary()?.win;
      return win && !win.isDestroyed() ? win : null;
    },

    getWindowInfo: (webContentsId: number): WindowInfo => registry.getWindowInfo(webContentsId),

    /**
     * Opens the project in a new window, or focuses the window showing it.
     * With projectId '', the first of `candidateProjectIds` that no window shows.
     */
    async openProjectWindow(projectId: string, candidateProjectIds: readonly string[]): Promise<boolean> {
      const pick = pickProjectToOpen(registry, opening, projectId, candidateProjectIds);
      if (!pick) {
        return false;
      }
      if ('existing' in pick) {
        const existing = registry.findByProject(pick.existing);
        if (existing) {
          showWindow(existing.win);
        }
        return true;
      }
      try {
        // the opener may have just created the project (e.g. Add Project, then New
        // Window): its patch is still in the 300 ms save debounce, and a window that
        // loads state without its project closes itself. Flush every window first.
        await flusher.flush(liveEntries().map(e => e.id));
        await openWindow(false, pick.open);
      } finally {
        opening.delete(pick.open);
      }
      return true;
    },

    /**
     * Reopens the secondary windows of the last session (T023), one by one,
     * after reserving all their projects (a New Window request meanwhile skips them)
     */
    async restoreProjectWindows(projectIds: readonly string[]): Promise<void> {
      const reserved = reserveProjectsToOpen(registry, opening, projectIds);
      for (const projectId of reserved) {
        try {
          await openWindow(false, projectId);
        } catch (err) {
          logToFile('error', `reopening a project window failed: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
          opening.delete(projectId);
        }
      }
      // the reopened windows show on top: give the focus back to the primary
      // (unless the user has it hidden or minimized)
      const primary = registry.getPrimary()?.win;
      if (reserved.length > 0 && primary && !primary.isDestroyed() && primary.isVisible() && !primary.isMinimized()) {
        primary.focus();
      }
    },

    /** the app quits: saves the windows to reopen now, and keeps them as windows close */
    freezeRestoreSet: (): Promise<void> => restoreSet.quitting(),
    /** the OS session ends (Linux/macOS: powerMonitor 'shutdown') */
    sessionEnded: (): Promise<void> => restoreSet.sessionEnded(),

    /** the projects of the open secondary windows: what the next launch reopens (T023) */
    getProjectsToRestore: (): string[] => projectsToRemember(liveEntries()),

    setWindowProject(webContentsId: number, projectId: string, projectName: string): void {
      const entry = registry.get(webContentsId);
      if (!entry) {
        return;
      }
      const changed = entry.projectId !== projectId;
      registry.setProject(webContentsId, projectId);
      if (!entry.isPrimary && changed) {
        restoreSet.changed();
      }
      if (!entry.isPrimary && !entry.win.isDestroyed()) {
        entry.win.setTitle(projectName ? `Freeter 3 — ${projectName}` : 'Freeter 3');
      }
    },

    /** focuses the window (other than the sender) showing the project; false if there is none */
    focusProjectWindow(projectId: string, exceptWebContentsId: number): boolean {
      const entry = registry.findByProject(projectId, exceptWebContentsId);
      if (!entry || entry.win.isDestroyed()) {
        return false;
      }
      showWindow(entry.win);
      return true;
    },

    /** the projects the windows other than the sender show, or are being opened for */
    getOtherWindowsProjects: (exceptWebContentsId: number): string[] =>
      [...new Set([...registry.projectsOfOtherWindows(exceptWebContentsId), ...opening])],

    /** the focused Freeter window, else the last focused one, else the primary */
    getActiveWindow: (): ElectronBrowserWindow | null => {
      const win = registry.getActive()?.win;
      return win && !win.isDestroyed() ? win : null;
    },

    /** sends to the renderer of every window (except `exceptWebContentsId`); returns the ids sent to */
    broadcast(channel: string, args: unknown[], exceptWebContentsId?: number): number[] {
      const sentTo: number[] = [];
      for (const entry of liveEntries()) {
        if (entry.id !== exceptWebContentsId) {
          entry.win.webContents.send(channel, ...args);
          sentTo.push(entry.id);
        }
      }
      return sentTo;
    },

    flushAll: (): Promise<void> => flusher.flush(liveEntries().map(e => e.id)),
    flushDone: (requestId: number) => flusher.done(requestId),

    /** reloads every window, after their pending edits were sent (when `flushFirst`) */
    async reloadAll(flushFirst: boolean, exceptWebContentsId?: number): Promise<void> {
      if (flushFirst) {
        await flusher.flush(liveEntries().map(e => e.id));
      }
      for (const entry of liveEntries()) {
        if (entry.id !== exceptWebContentsId) {
          entry.win.webContents.reload();
        }
      }
    },

    isFreeterWindow: (win: ElectronBrowserWindow): boolean => registry.has(win),
  }
}

export type AppWindows = ReturnType<typeof createAppWindows>;
export type AppWindowEntry = RegisteredWindow<ElectronBrowserWindow>;
