/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Reopening the secondary windows on launch (T023, docs/multi-window-plan.md).
 *
 * Main keeps the projects of the open secondary windows, in the order they
 * were opened, saved under `windowsRestoreStateKey` (main-only; each window's
 * geometry is already kept per project). The set is saved live, as windows
 * open, close by hand or switch projects, because a tray app is mostly ended
 * by an OS shutdown, not by Quit. Quitting or the session ending freezes it
 * first, so the windows closing then stay in the set.
 * On the next launch, after the primary window, the saved projects that still
 * exist and are not archived are reopened, unless the user turned off
 * Settings > General > "Reopen windows on startup".
 */

export const windowsRestoreStateKey = 'windows-restore';

interface WindowEntry {
  isPrimary: boolean;
  projectId: string;
  openedForProjectId: string;
}

/** the projects of the secondary windows, to reopen on the next launch */
export function projectsToRemember(entries: readonly WindowEntry[]): string[] {
  const ids = entries
    .filter(e => !e.isPrimary)
    .map(e => e.projectId || e.openedForProjectId)
    .filter(id => id !== '');
  return [...new Set(ids)];
}

export function serializeRestoreSet(projectIds: readonly string[]): string {
  return JSON.stringify({ projectIds });
}

export function parseRestoreSet(text: string | undefined): string[] {
  if (!text) {
    return [];
  }
  try {
    const ids = JSON.parse(text)?.projectIds;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && id !== '') : [];
  } catch {
    return [];
  }
}

interface PersistedAppDoc {
  obj?: {
    entities?: { projects?: Record<string, { settings?: { isArchived?: boolean } } | undefined> };
    ui?: {
      projectSwitcher?: { currentProjectId?: string };
      appConfig?: { reopenWindowsOnStartup?: boolean };
    };
  };
}

/**
 * The saved projects to reopen, given the persisted `app` document: none when
 * the setting is off (a missing setting is on); else those that still exist,
 * are not archived and are not the primary window's project (the primary
 * reports its project only once its renderer has loaded, so the registry can't
 * tell yet), without duplicates.
 */
export function selectProjectsToRestore(savedProjectIds: readonly string[], appDocText: string | undefined): string[] {
  let doc: PersistedAppDoc;
  try {
    doc = appDocText ? JSON.parse(appDocText) : {};
  } catch {
    return [];
  }
  if (doc?.obj?.ui?.appConfig?.reopenWindowsOnStartup === false) {
    return [];
  }
  const projects = doc?.obj?.entities?.projects ?? {};
  const primaryProjectId = doc?.obj?.ui?.projectSwitcher?.currentProjectId ?? '';
  const ids = savedProjectIds.filter(id => {
    const prj = Object.prototype.hasOwnProperty.call(projects, id) ? projects[id] : undefined;
    return !!prj && !prj.settings?.isArchived && id !== primaryProjectId;
  });
  return [...new Set(ids)];
}

interface RestoreSetTrackerDeps {
  /** the projects of the open secondary windows now */
  getProjects: () => string[];
  save: (text: string) => Promise<void>;
  /** live saves are debounced by this */
  debounceMs: number;
  /** a session end that did not happen (Windows: a shutdown was cancelled) unfreezes after this */
  sessionEndCancelMs: number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  onSaveError?: (err: unknown) => void;
}

/**
 * Saves the set of windows to reopen live (T023): `changed()` after a
 * secondary window opened, closed or switched project. `quitting()` and
 * `sessionEnded()` save it at once and freeze it: windows closed by the quit or
 * the shutdown are not taken out. `sessionEnding()` (Windows asks whether the
 * session may end) freezes it too, but unfreezes after `sessionEndCancelMs`
 * unless the session really ends, as a shutdown can still be cancelled.
 */
export function createRestoreSetTracker(deps: RestoreSetTrackerDeps) {
  let frozen = false;
  let permanentlyFrozen = false;
  let timer: unknown;
  let unfreezeTimer: unknown;
  let lastSaved: string | undefined;
  let chain: Promise<void> = Promise.resolve();

  const clearTimer = () => {
    if (timer !== undefined) {
      deps.clearTimeout(timer);
      timer = undefined;
    }
  };
  const clearUnfreezeTimer = () => {
    if (unfreezeTimer !== undefined) {
      deps.clearTimeout(unfreezeTimer);
      unfreezeTimer = undefined;
    }
  };

  const saveNow = (): Promise<void> => {
    clearTimer();
    const text = serializeRestoreSet(deps.getProjects());
    if (text !== lastSaved) {
      lastSaved = text;
      chain = chain.then(() => deps.save(text)).catch(err => {
        lastSaved = undefined; // retried on the next save
        deps.onSaveError?.(err);
      });
    }
    return chain;
  };

  const freeze = (permanently: boolean): Promise<void> => {
    permanentlyFrozen = permanentlyFrozen || permanently;
    if (permanently) {
      clearUnfreezeTimer();
    }
    if (frozen) {
      return chain;
    }
    // the set as it is now, before any window closes
    const saved = saveNow();
    frozen = true;
    return saved;
  };

  return {
    changed(): void {
      if (frozen) {
        return;
      }
      clearTimer();
      timer = deps.setTimeout(() => { timer = undefined; void saveNow(); }, deps.debounceMs);
    },
    /** the app quits (tray, app menu): saves the set now and keeps it */
    quitting: (): Promise<void> => freeze(true),
    /** the OS session ends (shutdown, restart, log-off) */
    sessionEnded: (): Promise<void> => freeze(true),
    /** Windows asks whether the session may end: freeze until it ends or the request is cancelled */
    sessionEnding(): Promise<void> {
      const saved = freeze(false);
      if (!permanentlyFrozen) {
        clearUnfreezeTimer();
        unfreezeTimer = deps.setTimeout(() => {
          unfreezeTimer = undefined;
          if (!permanentlyFrozen) {
            frozen = false;
            void saveNow(); // windows closed meanwhile were closed by hand
          }
        }, deps.sessionEndCancelMs);
      }
      return saved;
    },
    /** the pending save, if any, now (tests, quit) */
    flush: (): Promise<void> => (frozen ? chain : saveNow()),
    isFrozen: (): boolean => frozen,
  }
}

export type RestoreSetTracker = ReturnType<typeof createRestoreSetTracker>;
