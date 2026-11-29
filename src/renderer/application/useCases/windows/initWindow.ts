/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { WindowProvider } from '@/application/interfaces/windowProvider';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { WindowInfo } from '@common/base/windowInfo';

type Deps = {
  appStore: AppStore;
  windowProvider: WindowProvider;
  windowInfo: WindowInfo;
  switchProjectUseCase: SwitchProjectUseCase;
}

/**
 * Multi-window setup of this window (T020), once the app state has loaded:
 * a secondary window switches to the project it was opened for (closing if
 * that project is gone); every window reports the project it shows to main
 * (one window per project) and remounts widgets whose data another window
 * changed.
 */
export function createInitWindowUseCase({ appStore, windowProvider, windowInfo, switchProjectUseCase }: Deps) {
  return function initWindowUseCase(): void {
    if (windowInfo.isSecondary) {
      const { projectId } = windowInfo;
      if (!projectId || !appStore.get().entities.projects[projectId]) {
        windowProvider.closeWindow();
        return;
      }
      switchProjectUseCase(projectId);
    }

    appStore.subscribe(
      state => {
        const id = state.ui.projectSwitcher.currentProjectId;
        return [id, state.entities.projects[id]?.settings.name ?? ''] as const;
      },
      ([id, name]) => { void windowProvider.setWindowProject(id, name); },
      { fireImmediately: true }
    );

    windowProvider.onWidgetDataChanged(widgetId => {
      const state = appStore.get();
      if (!state.entities.widgets[widgetId]) {
        return;
      }
      const revs = state.ui.widgetDataRevs ?? {};
      appStore.set({
        ...state,
        ui: {
          ...state.ui,
          widgetDataRevs: { ...revs, [widgetId]: (revs[widgetId] ?? 0) + 1 }
        }
      });
    });
  }
}

export type InitWindowUseCase = ReturnType<typeof createInitWindowUseCase>;
