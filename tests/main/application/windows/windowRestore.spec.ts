/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createRestoreSetTracker, parseRestoreSet, projectsToRemember, selectProjectsToRestore, serializeRestoreSet } from '@/application/windows/windowRestore';
import { createWindowRegistry, pickProjectToOpen, reserveProjectsToOpen } from '@/application/windows/windowRegistry';
import { vi } from 'vitest';

const appDoc = (opts: {
  projects?: Record<string, { settings: { isArchived?: boolean } }>;
  currentProjectId?: string;
  reopenWindowsOnStartup?: boolean;
} = {}) => JSON.stringify({
  version: 1,
  obj: {
    entities: {
      projects: opts.projects ?? {
        'P-A': { settings: {} },
        'P-B': { settings: {} },
        'P-C': { settings: { isArchived: true } },
        'P-D': { settings: { isArchived: false } },
      }
    },
    ui: {
      projectSwitcher: { currentProjectId: opts.currentProjectId ?? 'P-A' },
      appConfig: opts.reopenWindowsOnStartup === undefined ? {} : { reopenWindowsOnStartup: opts.reopenWindowsOnStartup },
    }
  }
});

describe('window restore on launch (T023)', () => {
  it('remembers the projects of the secondary windows, in order, not the primary\'s', () => {
    expect(projectsToRemember([
      { isPrimary: true, projectId: 'P-A', openedForProjectId: '' },
      { isPrimary: false, projectId: 'P-D', openedForProjectId: 'P-B' },
      { isPrimary: false, projectId: '', openedForProjectId: 'P-B' },
      { isPrimary: false, projectId: '', openedForProjectId: '' },
    ])).toEqual(['P-D', 'P-B']);
  })

  it('round-trips the saved set, and reads a missing or broken one as empty', () => {
    expect(parseRestoreSet(serializeRestoreSet(['P-B', 'P-D']))).toEqual(['P-B', 'P-D']);
    expect(parseRestoreSet(undefined)).toEqual([]);
    expect(parseRestoreSet('not json')).toEqual([]);
    expect(parseRestoreSet('{"projectIds":"P-B"}')).toEqual([]);
    expect(parseRestoreSet('{"projectIds":["P-B",3,""]}')).toEqual(['P-B']);
  })

  it('reopens the saved projects that still exist and are not archived', () => {
    expect(selectProjectsToRestore(['P-B', 'P-C', 'P-GONE', 'P-D', 'P-B'], appDoc())).toEqual(['P-B', 'P-D']);
  })

  it('never reopens the primary window\'s project', () => {
    expect(selectProjectsToRestore(['P-A', 'P-B'], appDoc({ currentProjectId: 'P-A' }))).toEqual(['P-B']);
  })

  it('reopens nothing when "Reopen windows on startup" is off; a missing setting is on', () => {
    expect(selectProjectsToRestore(['P-B'], appDoc({ reopenWindowsOnStartup: false }))).toEqual([]);
    expect(selectProjectsToRestore(['P-B'], appDoc({ reopenWindowsOnStartup: true }))).toEqual(['P-B']);
    expect(selectProjectsToRestore(['P-B'], appDoc())).toEqual(['P-B']);
  })

  it('reopens nothing without a readable app document', () => {
    expect(selectProjectsToRestore(['P-B'], undefined)).toEqual([]);
    expect(selectProjectsToRestore(['P-B'], '{oops')).toEqual([]);
    expect(selectProjectsToRestore(['toString'], appDoc())).toEqual([]);
  })

  describe('reserveProjectsToOpen (no race with "New Window")', () => {
    function setup() {
      const registry = createWindowRegistry<object>({ now: () => 0, isFocused: () => false });
      registry.add(1, {}, true);
      registry.setProject(1, 'P-A');
      registry.add(2, {}, false, 'P-B');
      return { registry, opening: new Set<string>() };
    }

    it('reserves every project to restore at once, skipping shown ones and duplicates', () => {
      const { registry, opening } = setup();
      expect(reserveProjectsToOpen(registry, opening, ['P-B', 'P-C', 'P-D', 'P-C', ''])).toEqual(['P-C', 'P-D']);
      expect(opening).toEqual(new Set(['P-C', 'P-D']));
    })

    it('a New Window request during the restore picks a project the restore does not open', () => {
      const { registry, opening } = setup();
      reserveProjectsToOpen(registry, opening, ['P-C', 'P-D']);
      // the restore opens P-C and P-D one by one; meanwhile File > New Window:
      expect(pickProjectToOpen(registry, opening, '', ['P-C', 'P-D', 'P-E'])).toEqual({ open: 'P-E' });
      // and opening a restored project explicitly focuses it instead of opening it twice
      expect(pickProjectToOpen(registry, opening, 'P-D', [])).toEqual({ existing: 'P-D' });
    })

    it('a project a New Window request is opening is not restored again', () => {
      const { registry, opening } = setup();
      expect(pickProjectToOpen(registry, opening, '', ['P-C'])).toEqual({ open: 'P-C' });
      expect(reserveProjectsToOpen(registry, opening, ['P-C', 'P-D'])).toEqual(['P-D']);
    })
  })
})

describe('restore set tracker: saved live (T023)', () => {
  /** open windows, a fake clock and the saved texts */
  function setup() {
    let open: string[] = [];
    let now = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    let nextId = 1;
    const saved: string[][] = [];
    const tracker = createRestoreSetTracker({
      getProjects: () => [...open],
      save: async text => { saved.push(parseRestoreSet(text)); },
      debounceMs: 500,
      sessionEndCancelMs: 60_000,
      setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; },
      clearTimeout: id => { timers.delete(id as number); },
    });
    const advance = async (ms: number) => {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && timers.has(id)) {
          timers.delete(id);
          t.fn();
        }
      }
      await Promise.resolve();
      await Promise.resolve();
    };
    return {
      tracker, saved, advance,
      openWindow: (id: string) => { open = [...open, id]; tracker.changed(); },
      closeWindow: (id: string) => { open = open.filter(x => x !== id); tracker.changed(); },
    };
  }

  it('saves the set as secondary windows open, debounced', async () => {
    const { saved, advance, openWindow } = setup();
    openWindow('P-B');
    openWindow('P-C');
    await advance(499);
    expect(saved).toEqual([]);
    await advance(1);
    expect(saved).toEqual([['P-B', 'P-C']]);
  })

  it('a window closed by hand leaves the set', async () => {
    const { saved, advance, openWindow, closeWindow } = setup();
    openWindow('P-B');
    openWindow('P-C');
    await advance(500);
    closeWindow('P-C');
    await advance(500);
    expect(saved.at(-1)).toEqual(['P-B']);
  })

  it('quitting saves the set at once and keeps it while the quit closes the windows', async () => {
    const { tracker, saved, advance, openWindow, closeWindow } = setup();
    openWindow('P-B');
    openWindow('P-C');
    await tracker.quitting();
    expect(saved).toEqual([['P-B', 'P-C']]);
    closeWindow('P-B');
    closeWindow('P-C');
    await advance(120_000);
    expect(saved).toEqual([['P-B', 'P-C']]);
    expect(tracker.isFrozen()).toBe(true);
  })

  it('a shutdown (session end) keeps the set while the windows close', async () => {
    const { tracker, saved, advance, openWindow, closeWindow } = setup();
    openWindow('P-B');
    await tracker.sessionEnding();
    closeWindow('P-B');
    await tracker.sessionEnded();
    await advance(120_000);
    expect(saved).toEqual([['P-B']]);
  })

  it('a cancelled shutdown unfreezes the set, and catches up with windows closed meanwhile', async () => {
    const { tracker, saved, advance, openWindow, closeWindow } = setup();
    openWindow('P-B');
    openWindow('P-C');
    await tracker.sessionEnding();
    closeWindow('P-C');
    await advance(59_999);
    expect(saved).toEqual([['P-B', 'P-C']]);
    await advance(1);
    expect(tracker.isFrozen()).toBe(false);
    expect(saved.at(-1)).toEqual(['P-B']);
  })

  it('does not rewrite an unchanged set, and retries after a failed save', async () => {
    let fail = true;
    const save = vi.fn(async () => { if (fail) { throw new Error('disk'); } });
    const onSaveError = vi.fn();
    const tracker = createRestoreSetTracker({
      getProjects: () => ['P-B'], save, debounceMs: 0, sessionEndCancelMs: 0,
      setTimeout: () => 0, clearTimeout: () => undefined, onSaveError,
    });
    await tracker.flush();
    expect(onSaveError).toHaveBeenCalledTimes(1);
    fail = false;
    await tracker.flush();
    await tracker.flush();
    expect(save).toHaveBeenCalledTimes(2);
  })
})
