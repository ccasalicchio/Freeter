/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Freeter's windows (T020, docs/multi-window-plan.md): one primary window (the
 * first; hides to the tray on close, owns the tray and the main shortcut) and
 * any number of secondary windows, each showing one project. A project is
 * shown by at most one window.
 */

export interface RegisteredWindow<W> {
  /** the window's webContents id */
  id: number;
  win: W;
  isPrimary: boolean;
  /** the project the window shows ('' = none reported yet) */
  projectId: string;
  /** for a secondary window: the project it was opened for */
  openedForProjectId: string;
  lastFocusedAt: number;
}

export function createWindowRegistry<W>(deps: { now: () => number; isFocused: (win: W) => boolean }) {
  const windows = new Map<number, RegisteredWindow<W>>();

  const list = () => [...windows.values()];

  return {
    add(id: number, win: W, isPrimary: boolean, openedForProjectId = ''): RegisteredWindow<W> {
      const entry: RegisteredWindow<W> = { id, win, isPrimary, projectId: openedForProjectId, openedForProjectId, lastFocusedAt: deps.now() };
      windows.set(id, entry);
      return entry;
    },
    remove(id: number): void {
      windows.delete(id);
    },
    get(id: number): RegisteredWindow<W> | undefined {
      return windows.get(id);
    },
    has(win: W): boolean {
      return list().some(e => e.win === win);
    },
    getAll(): RegisteredWindow<W>[] {
      return list();
    },
    getPrimary(): RegisteredWindow<W> | undefined {
      return list().find(e => e.isPrimary);
    },
    /**
     * A window's role, and for a secondary window the project it shows now
     * (after a reload it reopens that one, not the one it was opened for)
     */
    getWindowInfo(id: number): { isSecondary: boolean; projectId: string } {
      const entry = windows.get(id);
      if (!entry || entry.isPrimary) {
        return { isSecondary: false, projectId: '' };
      }
      return { isSecondary: true, projectId: entry.projectId || entry.openedForProjectId };
    },
    isPrimary(id: number): boolean {
      return !!windows.get(id)?.isPrimary;
    },
    markFocused(id: number): void {
      const entry = windows.get(id);
      if (entry) {
        entry.lastFocusedAt = deps.now();
      }
    },
    /** the focused window, else the last focused one, else the primary */
    getActive(): RegisteredWindow<W> | undefined {
      const all = list();
      const focused = all.find(e => deps.isFocused(e.win));
      if (focused) {
        return focused;
      }
      return [...all].sort((a, b) => b.lastFocusedAt - a.lastFocusedAt)[0] ?? this.getPrimary();
    },
    setProject(id: number, projectId: string): void {
      const entry = windows.get(id);
      if (entry) {
        entry.projectId = projectId;
      }
    },
    /** the window showing the project, other than `exceptId` */
    findByProject(projectId: string, exceptId?: number): RegisteredWindow<W> | undefined {
      if (!projectId) {
        return undefined;
      }
      return list().find(e => e.id !== exceptId && e.projectId === projectId);
    },
    /** the projects the windows other than `exceptId` show */
    projectsOfOtherWindows(exceptId: number): string[] {
      return list().filter(e => e.id !== exceptId && e.projectId !== '').map(e => e.projectId);
    },
    /** the first of the projects no window shows */
    firstProjectInNoWindow(projectIds: readonly string[]): string | undefined {
      const shown = new Set(list().map(e => e.projectId));
      return projectIds.find(id => !shown.has(id));
    },
  }
}

export type WindowRegistry<W> = ReturnType<typeof createWindowRegistry<W>>;

/**
 * Picks the project a "new window" request should open, reserving it in
 * `opening` until the window is registered: opening a window awaits I/O
 * before it is in the registry, so without the reservation two quick
 * File > New Window clicks would both pick the same project (the duplicate
 * window then focuses the other one and closes itself).
 * Returns { open } for a project to open now, { existing } when that project
 * is already shown or being opened, or null when no candidate is left.
 */
export function pickProjectToOpen<W>(
  registry: Pick<WindowRegistry<W>, 'firstProjectInNoWindow' | 'findByProject'>,
  opening: Set<string>,
  projectId: string,
  candidateProjectIds: readonly string[]
): { open: string } | { existing: string } | null {
  const target = projectId || registry.firstProjectInNoWindow(candidateProjectIds.filter(id => !opening.has(id)));
  if (!target) {
    return null;
  }
  if (opening.has(target) || registry.findByProject(target)) {
    return { existing: target };
  }
  opening.add(target);
  return { open: target };
}

/**
 * Reserves, at once, every project the launch restore (T023) will open, so a
 * "new window" request made while they open one by one skips them, and a
 * restored project is never opened twice. Returns the projects reserved (the
 * ones no window shows or is opening); the caller releases each in `opening`
 * once its window is registered.
 */
export function reserveProjectsToOpen<W>(
  registry: Pick<WindowRegistry<W>, 'firstProjectInNoWindow' | 'findByProject'>,
  opening: Set<string>,
  projectIds: readonly string[]
): string[] {
  const reserved: string[] = [];
  for (const id of projectIds) {
    const pick = id ? pickProjectToOpen(registry, opening, id, []) : null;
    if (pick && 'open' in pick) {
      reserved.push(pick.open);
    }
  }
  return reserved;
}
