/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WindowProvider } from '@/application/interfaces/windowProvider';
import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { createSwitchProjectInWindowUseCase } from '@/application/useCases/windows/switchProjectInWindow';
import { createOpenProjectInNewWindowUseCase } from '@/application/useCases/windows/openProjectInNewWindow';
import { createInitWindowUseCase } from '@/application/useCases/windows/initWindow';
import { createEnsureFreeCurrentProjectUseCase } from '@/application/useCases/windows/ensureFreeCurrentProject';
import { createShowProjectSwitcherContextMenuUseCase } from '@/application/useCases/windows/showProjectSwitcherContextMenu';
import { AppState } from '@/base/state/app';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureProjectA, fixtureProjectB, fixtureProjectC, fixtureProjectSettingsC } from '@tests/base/fixtures/project';
import { fixtureWidgetA } from '@tests/base/fixtures/widget';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { MenuItems } from '@common/base/menu';

function mockWindowProvider(overrides: Partial<WindowProvider> = {}): WindowProvider & { widgetDataListener?: (id: string) => void } {
  const provider: WindowProvider & { widgetDataListener?: (id: string) => void } = {
    getWindowInfo: vi.fn(async () => ({ isSecondary: false, projectId: '' })),
    openProjectWindow: vi.fn(async () => true),
    setWindowProject: vi.fn(async () => undefined),
    focusProjectWindow: vi.fn(async () => false),
    getOtherWindowsProjects: vi.fn(async () => []),
    onWidgetDataChanged: vi.fn(l => { provider.widgetDataListener = l; return () => undefined; }),
    closeWindow: vi.fn(),
    ...overrides,
  };
  return provider;
}

function state(currentProjectId = 'P-A'): AppState {
  const a = fixtureProjectA();
  const b = fixtureProjectB();
  const c = fixtureProjectC({ settings: fixtureProjectSettingsC({ isArchived: true }) });
  const w = fixtureWidgetA();
  return fixtureAppState({
    entities: { projects: { [a.id]: a, [b.id]: b, [c.id]: c }, widgets: { [w.id]: w } },
    ui: { projectSwitcher: { currentProjectId, projectIds: [a.id, b.id, c.id], pos: 2 } }
  });
}

const dialog = (): DialogProvider => ({
  showMessageBox: vi.fn(async () => ({ response: 0, checkboxChecked: false })),
  showOpenFileDialog: vi.fn(),
  showSaveFileDialog: vi.fn(),
  showOpenDirDialog: vi.fn(),
}) as unknown as DialogProvider;

describe('multi-window use cases (T020)', () => {
  describe('switchProjectInWindow', () => {
    it('focuses the window showing the project instead of switching', async () => {
      const windowProvider = mockWindowProvider({ focusProjectWindow: vi.fn(async () => true) });
      const switchProjectUseCase = vi.fn();
      await createSwitchProjectInWindowUseCase({ windowProvider, switchProjectUseCase })('P-B');
      expect(switchProjectUseCase).not.toHaveBeenCalled();
    })

    it('switches when no other window shows it', async () => {
      const windowProvider = mockWindowProvider();
      const switchProjectUseCase = vi.fn();
      await createSwitchProjectInWindowUseCase({ windowProvider, switchProjectUseCase })('P-B');
      expect(switchProjectUseCase).toHaveBeenCalledWith('P-B');
    })
  })

  describe('openProjectInNewWindow', () => {
    it('opens the given project', async () => {
      const [appStore] = await fixtureAppStore(state());
      const windowProvider = mockWindowProvider();
      expect(await createOpenProjectInNewWindowUseCase({ appStore, windowProvider, dialog: dialog() })('P-B')).toBe(true);
      expect(windowProvider.openProjectWindow).toHaveBeenCalledWith('P-B', ['P-B']);
    })

    it('New Window: candidates are the non-archived projects other than this window\'s', async () => {
      const [appStore] = await fixtureAppStore(state());
      const windowProvider = mockWindowProvider();
      await createOpenProjectInNewWindowUseCase({ appStore, windowProvider, dialog: dialog() })();
      expect(windowProvider.openProjectWindow).toHaveBeenCalledWith('', ['P-B']);
    })

    it('New Window with no project left: says so, opens nothing', async () => {
      const [appStore] = await fixtureAppStore(state());
      const d = dialog();
      const windowProvider = mockWindowProvider({ openProjectWindow: vi.fn(async () => false) });
      expect(await createOpenProjectInNewWindowUseCase({ appStore, windowProvider, dialog: d })()).toBe(false);
      expect(d.showMessageBox).toHaveBeenCalledTimes(1);
    })

    it('New Window with only the current project: says so without asking main', async () => {
      const [appStore] = await fixtureAppStore(fixtureAppState({
        entities: { projects: { 'P-A': fixtureProjectA() } },
        ui: { projectSwitcher: { currentProjectId: 'P-A', projectIds: ['P-A'], pos: 2 } }
      }));
      const d = dialog();
      const windowProvider = mockWindowProvider();
      await createOpenProjectInNewWindowUseCase({ appStore, windowProvider, dialog: d })();
      expect(windowProvider.openProjectWindow).not.toHaveBeenCalled();
      expect(d.showMessageBox).toHaveBeenCalledTimes(1);
    })
  })

  describe('initWindow', () => {
    it('secondary: switches to its project and reports it', async () => {
      const [appStore] = await fixtureAppStore(state());
      const windowProvider = mockWindowProvider();
      const switchProjectUseCase = vi.fn((id: string) => {
        const s = appStore.get();
        appStore.set({ ...s, ui: { ...s.ui, projectSwitcher: { ...s.ui.projectSwitcher, currentProjectId: id } } });
      });
      createInitWindowUseCase({ appStore, windowProvider, windowInfo: { isSecondary: true, projectId: 'P-B' }, switchProjectUseCase, ensureFreeCurrentProjectUseCase: vi.fn(async () => undefined) })();
      expect(switchProjectUseCase).toHaveBeenCalledWith('P-B');
      expect(windowProvider.setWindowProject).toHaveBeenLastCalledWith('P-B', 'Project B');
    })

    it('secondary: closes when its project is gone', async () => {
      const [appStore] = await fixtureAppStore(state());
      const windowProvider = mockWindowProvider();
      createInitWindowUseCase({ appStore, windowProvider, windowInfo: { isSecondary: true, projectId: 'P-X' }, switchProjectUseCase: vi.fn(), ensureFreeCurrentProjectUseCase: vi.fn(async () => undefined) })();
      expect(windowProvider.closeWindow).toHaveBeenCalled();
    })

    it('primary: reports its project and the changes of it', async () => {
      const [appStore] = await fixtureAppStore(state());
      const windowProvider = mockWindowProvider();
      createInitWindowUseCase({ appStore, windowProvider, windowInfo: { isSecondary: false, projectId: '' }, switchProjectUseCase: vi.fn(), ensureFreeCurrentProjectUseCase: vi.fn(async () => undefined) })();
      expect(windowProvider.setWindowProject).toHaveBeenLastCalledWith('P-A', 'Project A');
      appStore.set({ ...appStore.get(), ui: { ...appStore.get().ui, projectSwitcher: { ...appStore.get().ui.projectSwitcher, currentProjectId: 'P-B' } } });
      expect(windowProvider.setWindowProject).toHaveBeenLastCalledWith('P-B', 'Project B');
    })

    it('primary: makes sure its project exists and no other window shows it; a secondary does not', async () => {
      const [appStore] = await fixtureAppStore(state());
      const ensureFreeCurrentProjectUseCase = vi.fn(async () => undefined);
      createInitWindowUseCase({ appStore, windowProvider: mockWindowProvider(), windowInfo: { isSecondary: false, projectId: '' }, switchProjectUseCase: vi.fn(), ensureFreeCurrentProjectUseCase })();
      expect(ensureFreeCurrentProjectUseCase).toHaveBeenCalledTimes(1);
      const ensureInSecondary = vi.fn(async () => undefined);
      createInitWindowUseCase({ appStore, windowProvider: mockWindowProvider(), windowInfo: { isSecondary: true, projectId: 'P-B' }, switchProjectUseCase: vi.fn(), ensureFreeCurrentProjectUseCase: ensureInSecondary })();
      expect(ensureInSecondary).not.toHaveBeenCalled();
    })

    it('bumps the data revision of a widget another window changed', async () => {
      const [appStore] = await fixtureAppStore(state());
      const windowProvider = mockWindowProvider();
      createInitWindowUseCase({ appStore, windowProvider, windowInfo: { isSecondary: false, projectId: '' }, switchProjectUseCase: vi.fn(), ensureFreeCurrentProjectUseCase: vi.fn(async () => undefined) })();
      const widgetId = fixtureWidgetA().id;
      windowProvider.widgetDataListener?.(widgetId);
      windowProvider.widgetDataListener?.(widgetId);
      windowProvider.widgetDataListener?.('unknown-widget');
      expect(appStore.get().ui.widgetDataRevs).toEqual({ [widgetId]: 2 });
    })
  })

  describe('ensureFreeCurrentProject (the primary\'s own fallback)', () => {
    async function run(currentProjectId: string, taken: string[]) {
      const [appStore] = await fixtureAppStore(state(currentProjectId));
      const windowProvider = mockWindowProvider({ getOtherWindowsProjects: vi.fn(async () => taken) });
      const switchProjectUseCase = vi.fn();
      await createEnsureFreeCurrentProjectUseCase({ appStore, windowProvider, switchProjectUseCase })();
      return switchProjectUseCase;
    }

    it('keeps a current project that exists and no other window shows', async () => {
      expect(await run('P-A', ['P-B'])).not.toHaveBeenCalled();
    })

    it('a missing saved project (gone at load): the first project no other window shows or is opening', async () => {
      expect(await run('P-GONE', ['P-A'])).toHaveBeenCalledWith('P-B');
    })

    it('no project after another window deleted it: never one another window shows', async () => {
      expect(await run('', ['P-A', 'P-B'])).toHaveBeenCalledWith('P-C');
    })

    it('a current project another window shows: moves off it', async () => {
      expect(await run('P-A', ['P-A'])).toHaveBeenCalledWith('P-B');
    })

    it('every project taken: no project', async () => {
      expect(await run('P-GONE', ['P-A', 'P-B', 'P-C'])).toHaveBeenCalledWith('');
      expect(await run('', ['P-A', 'P-B', 'P-C'])).not.toHaveBeenCalled();
    })
  })

  it('project switcher context menu: Open in New Window > the other non-archived projects', async () => {
    const [appStore] = await fixtureAppStore(state());
    const showContextMenuUseCase = vi.fn();
    const openProjectInNewWindowUseCase = vi.fn(async () => true);
    createShowProjectSwitcherContextMenuUseCase({ appStore, showContextMenuUseCase, openProjectInNewWindowUseCase })();
    const items = showContextMenuUseCase.mock.calls[0][0] as MenuItems;
    expect(items[0].label).toBe('Open in New Window');
    expect(items[0].submenu?.map(i => i.label)).toEqual(['Project B']);
    await items[0].submenu?.[0].doAction?.();
    expect(openProjectInNewWindowUseCase).toHaveBeenCalledWith('P-B');
  })
})
