/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { parseRestoreSet, projectsToRemember, selectProjectsToRestore, serializeRestoreSet } from '@/application/windows/windowRestore';
import { createWindowRegistry, pickProjectToOpen, reserveProjectsToOpen } from '@/application/windows/windowRegistry';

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
