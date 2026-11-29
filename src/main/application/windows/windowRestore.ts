/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Reopening the secondary windows on launch (T023, docs/multi-window-plan.md).
 *
 * On quit, main saves the projects of the open secondary windows, in the order
 * they were opened, under `windowsRestoreStateKey` (main-only; each window's
 * geometry is already kept per project). A window closed by hand is no longer
 * open at quit, so it is not reopened; quitting (tray, app menu) keeps the set.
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
