/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppState } from '@/base/state/app';
import { createFullAppStatePatch, diffAppState, getPatchKeys, rebaseOnRemotePatch } from '@/base/state/appStateSync';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureProjectA, fixtureProjectB } from '@tests/base/fixtures/project';
import { fixtureWidgetA } from '@tests/base/fixtures/widget';
import { fixtureWorkflowA } from '@tests/base/fixtures/workflow';

const primary = { windowLocal: false };
const secondary = { windowLocal: true };

function baseState(): AppState {
  const prjA = fixtureProjectA();
  const prjB = fixtureProjectB();
  return fixtureAppState({
    entities: {
      projects: { [prjA.id]: prjA, [prjB.id]: prjB },
      workflows: {},
      widgets: {},
      apps: {},
    },
    ui: {
      projectSwitcher: { currentProjectId: prjA.id, projectIds: [prjA.id, prjB.id], pos: 2 },
    }
  });
}

const renameProject = (state: AppState, id: string, name: string): AppState => ({
  ...state,
  entities: {
    ...state.entities,
    projects: {
      ...state.entities.projects,
      [id]: { ...state.entities.projects[id]!, settings: { ...state.entities.projects[id]!.settings, name } }
    }
  }
});

const switchProject = (state: AppState, id: string): AppState => ({
  ...state,
  ui: { ...state.ui, projectSwitcher: { ...state.ui.projectSwitcher, currentProjectId: id } }
});

describe('appStateSync (renderer)', () => {
  describe('diffAppState', () => {
    it('returns null when nothing persisted changed', () => {
      const base = baseState();
      expect(diffAppState(base, base, primary)).toBeNull();
      // runtime-only ui
      expect(diffAppState(base, { ...base, ui: { ...base.ui, editMode: true } }, primary)).toBeNull();
    })

    it('sends only the changed entity', () => {
      const base = baseState();
      const patch = diffAppState(base, renameProject(base, 'P-A', 'New'), primary);
      expect(patch?.entities).toEqual({ projects: { set: { 'P-A': expect.objectContaining({ settings: expect.objectContaining({ name: 'New' }) }) } } });
      expect(patch?.ui).toBeUndefined();
    })

    it('sends deletions', () => {
      const base = baseState();
      const { ['P-B']: _removed, ...rest } = base.entities.projects;
      const patch = diffAppState(base, { ...base, entities: { ...base.entities, projects: rest } }, primary);
      expect(patch?.entities).toEqual({ projects: { del: ['P-B'] } });
    })

    it('ignores runtime-only widget fields (exposedApi), and never sends them', () => {
      const widget = fixtureWidgetA();
      const base = fixtureAppState({ ...baseState(), entities: { ...baseState().entities, widgets: { [widget.id]: widget } } });
      const withApi = { ...base, entities: { ...base.entities, widgets: { [widget.id]: { ...widget, exposedApi: { fn: () => 1 } } } } };
      expect(diffAppState(base, withApi, primary)).toBeNull();

      const renamed = { ...withApi, entities: { ...withApi.entities, widgets: { [widget.id]: { ...withApi.entities.widgets[widget.id], coreSettings: { name: 'W' } } } } };
      const patch = diffAppState(base, renamed, primary);
      expect(patch?.entities?.widgets?.set?.[widget.id]).not.toHaveProperty('exposedApi');
    })

    it('primary: sends its current project; secondary: never', () => {
      const base = baseState();
      const switched = switchProject(base, 'P-B');
      expect(diffAppState(base, switched, primary)?.ui).toEqual({ projectSwitcher: expect.objectContaining({ currentProjectId: 'P-B' }) });
      expect(diffAppState(base, switched, secondary)).toBeNull();
    })

    it('secondary: other projectSwitcher changes go with the base current project', () => {
      const base = baseState();
      const next = switchProject({ ...base, ui: { ...base.ui, projectSwitcher: { ...base.ui.projectSwitcher, projectIds: ['P-B', 'P-A'] } } }, 'P-B');
      expect(diffAppState(base, next, secondary)?.ui).toEqual({ projectSwitcher: { currentProjectId: 'P-A', projectIds: ['P-B', 'P-A'], pos: 2 } });
    })
  })

  it('createFullAppStatePatch holds every persisted collection and ui key', () => {
    const patch = createFullAppStatePatch(baseState());
    expect(patch.full).toBe(true);
    expect(Object.keys(patch.entities ?? {}).sort()).toEqual(['apps', 'projects', 'widgets', 'workflows']);
    expect(Object.keys(patch.ui ?? {}).sort()).toEqual(['appConfig', 'apps', 'editTogglePos', 'menuBar', 'projectSwitcher', 'shelf', 'topBar']);
  })

  it('getPatchKeys', () => {
    expect(getPatchKeys({ version: 2, entities: { projects: { set: { a: {} }, del: ['b'] } }, ui: { menuBar: true } }))
      .toEqual(['e:projects:a', 'e:projects:b', 'u:menuBar']);
  })

  describe('rebaseOnRemotePatch', () => {
    it('applies remote entities to the store and the base', () => {
      const base = baseState();
      const remote = renameProject(base, 'P-B', 'Remote B');
      const patch = diffAppState(base, remote, primary)!;
      const res = rebaseOnRemotePatch(base, base, patch, primary);
      expect(res.local.entities.projects['P-B']!.settings.name).toBe('Remote B');
      expect(res.base.entities.projects['P-B']!.settings.name).toBe('Remote B');
      expect(diffAppState(res.base, res.local, primary)).toBeNull();
    })

    it('keeps an unsent local change of the same entity (it reaches main later and wins there)', () => {
      const base = baseState();
      const local = renameProject(base, 'P-A', 'Local A');
      const patch = diffAppState(base, renameProject(renameProject(base, 'P-A', 'Remote A'), 'P-B', 'Remote B'), primary)!;
      const res = rebaseOnRemotePatch(local, base, patch, primary);
      expect(res.local.entities.projects['P-A']!.settings.name).toBe('Local A');
      expect(res.local.entities.projects['P-B']!.settings.name).toBe('Remote B');
      // only the local change is left to send
      expect(diffAppState(res.base, res.local, primary)?.entities).toEqual({ projects: { set: { 'P-A': expect.anything() } } });
    })

    it('keeps the local value when its own write is newer at main (isOwnNewer)', () => {
      const base = renameProject(baseState(), 'P-A', 'Own A'); // already sent: base = local
      const patch = diffAppState(baseState(), renameProject(baseState(), 'P-A', 'Older remote'), primary)!;
      const res = rebaseOnRemotePatch(base, base, patch, primary, key => key === 'e:projects:P-A');
      expect(res.local.entities.projects['P-A']!.settings.name).toBe('Own A');
    })

    it('applies remote deletions, and keeps the current project window-local', () => {
      const base = switchProject(baseState(), 'P-B');
      const { ['P-A']: _removed, ...rest } = base.entities.projects;
      const remote = switchProject({ ...base, entities: { ...base.entities, projects: rest }, ui: { ...base.ui, projectSwitcher: { ...base.ui.projectSwitcher, projectIds: ['P-B'] } } }, 'P-B');
      const patch = diffAppState(base, remote, primary)!;
      const res = rebaseOnRemotePatch(base, base, patch, secondary);
      expect(res.local.entities.projects['P-A']).toBeUndefined();
      expect(res.local.ui.projectSwitcher.currentProjectId).toBe('P-B');
      expect(res.lostCurrentProject).toBe(false);
    })

    it('a remote current project never switches this window', () => {
      const base = baseState(); // shows P-A
      const patch = diffAppState(base, switchProject(base, 'P-B'), primary)!;
      const res = rebaseOnRemotePatch(base, base, patch, primary);
      expect(res.local.ui.projectSwitcher.currentProjectId).toBe('P-A');
      // the primary re-sends its own current project, so main converges on it
      expect(diffAppState(res.base, res.local, primary)?.ui?.projectSwitcher).toEqual(expect.objectContaining({ currentProjectId: 'P-A' }));
    })

    it('a secondary window does not ping-pong the current project', () => {
      const base = switchProject(baseState(), 'P-A');
      const local = switchProject(base, 'P-B'); // the secondary shows P-B (window-local)
      const patch = diffAppState(base, { ...base, ui: { ...base.ui, menuBar: false } }, primary)!;
      const res = rebaseOnRemotePatch(local, base, patch, secondary);
      expect(res.local.ui.projectSwitcher.currentProjectId).toBe('P-B');
      expect(res.local.ui.menuBar).toBe(false);
      expect(diffAppState(res.base, res.local, secondary)).toBeNull();
    })

    it('reports when the current project was deleted by another window', () => {
      const base = switchProject(baseState(), 'P-B');
      const { ['P-B']: _removed, ...rest } = base.entities.projects;
      const patch = diffAppState(base, { ...base, entities: { ...base.entities, projects: rest }, ui: { ...base.ui, projectSwitcher: { ...base.ui.projectSwitcher, projectIds: ['P-A'] } } }, secondary)!;
      const res = rebaseOnRemotePatch(base, base, patch, secondary);
      expect(res.lostCurrentProject).toBe(true);
      expect(res.local.ui.projectSwitcher.currentProjectId).toBe('P-A');
    })

    it('the primary leaves no current project when another window deleted it (it picks a free one itself)', () => {
      const base = switchProject(baseState(), 'P-B');
      const { ['P-B']: _removed, ...rest } = base.entities.projects;
      const patch = diffAppState(base, { ...base, entities: { ...base.entities, projects: rest }, ui: { ...base.ui, projectSwitcher: { ...base.ui.projectSwitcher, projectIds: ['P-A'] } } }, secondary)!;
      const res = rebaseOnRemotePatch(base, base, patch, { ...primary, lostProjectFallback: 'none' });
      expect(res.lostCurrentProject).toBe(true);
      expect(res.local.ui.projectSwitcher.currentProjectId).toBe('');
    })

    it('keeps the local runtime fields of a remote widget', () => {
      const widget = fixtureWidgetA();
      const exposedApi = { fn: () => 1 };
      const state = fixtureAppState({ ...baseState(), entities: { ...baseState().entities, widgets: { [widget.id]: widget } } });
      const local = { ...state, entities: { ...state.entities, widgets: { [widget.id]: { ...widget, exposedApi } } } };
      const patch = { version: 2, entities: { widgets: { set: { [widget.id]: { ...widget, coreSettings: { name: 'Renamed' } } } } } };
      const res = rebaseOnRemotePatch(local, state, patch, primary);
      expect(res.local.entities.widgets[widget.id]!.coreSettings.name).toBe('Renamed');
      expect(res.local.entities.widgets[widget.id]!.exposedApi).toBe(exposedApi);
    })

    it('ignores the non-persisted widgetTypes collection', () => {
      const base = baseState();
      const res = rebaseOnRemotePatch(base, base, { version: 2, entities: { widgetTypes: { del: Object.keys(base.entities.widgetTypes) } } }, primary);
      expect(res.local.entities.widgetTypes).toEqual(base.entities.widgetTypes);
    })

    it('adds a remote workflow', () => {
      const base = baseState();
      const wfl = fixtureWorkflowA();
      const res = rebaseOnRemotePatch(base, base, { version: 2, entities: { workflows: { set: { [wfl.id]: wfl } } } }, primary);
      expect(res.local.entities.workflows[wfl.id]).toEqual(wfl);
    })
  })
})
