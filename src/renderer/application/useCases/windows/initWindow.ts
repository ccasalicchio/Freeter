/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { WindowProvider } from '@/application/interfaces/windowProvider';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { EnsureFreeCurrentProjectUseCase } from '@/application/useCases/windows/ensureFreeCurrentProject';
import { WindowInfo } from '@common/base/windowInfo';

type Deps = {
  appStore: AppStore;
  windowProvider: WindowProvider;
  windowInfo: WindowInfo;
  switchProjectUseCase: SwitchProjectUseCase;
  ensureFreeCurrentProjectUseCase: EnsureFreeCurrentProjectUseCase;
}

/**
 * Multi-window setup of this window (T020), once the app state has loaded:
 * a secondary window switches to the project it was opened for (closing if
 * that project is gone); every window reports the project it shows to main
 * (one window per project) and remounts widgets whose data another window
 * changed. The primary window's saved project may be gone, or open in
 * another window (e.g. one the launch restore opened): it then falls back to a
 * project no other window shows.
 */
export function createInitWindowUseCase({ appStore, windowProvider, windowInfo, switchProjectUseCase, ensureFreeCurrentProjectUseCase }: Deps) {
  return function initWindowUseCase(): void {
    if (windowInfo.isSecondary) {
      const { projectId } = windowInfo;
      if (!projectId || !appStore.get().entities.projects[projectId]) {
        windowProvider.closeWindow();
        return;
      }
      switchProjectUseCase(projectId);
    } else {
      void ensureFreeCurrentProjectUseCase();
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
