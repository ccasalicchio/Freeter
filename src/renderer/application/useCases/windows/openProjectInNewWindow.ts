/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { WindowProvider } from '@/application/interfaces/windowProvider';
import { DialogProvider } from '@/application/interfaces/dialogProvider';
import { EntityId } from '@/base/entity';

type Deps = {
  appStore: AppStore;
  windowProvider: WindowProvider;
  dialog: DialogProvider;
}

/**
 * Opens a project in a new window (T020), or focuses the window showing it.
 * With no project given (File > New Window): the first project no window
 * shows; when every project is open already, says so.
 */
export function createOpenProjectInNewWindowUseCase({ appStore, windowProvider, dialog }: Deps) {
  return async function openProjectInNewWindowUseCase(projectId: EntityId = ''): Promise<boolean> {
    const state = appStore.get();
    const { currentProjectId, projectIds } = state.ui.projectSwitcher;
    const candidates = projectIds.filter(id => {
      const prj = state.entities.projects[id];
      return !!prj && !prj.settings.isArchived && id !== currentProjectId;
    });
    if (projectId === '' && candidates.length === 0) {
      await dialog.showMessageBox({
        message: projectIds.length === 0
          ? 'Create a project first: a new window opens a project.'
          : 'Every project is open in a window already. Add a project to open another window.',
        type: 'info',
        buttons: ['OK']
      });
      return false;
    }
    const opened = await windowProvider.openProjectWindow(projectId, candidates);
    if (!opened && projectId === '') {
      await dialog.showMessageBox({
        message: 'Every project is open in a window already. Add a project to open another window.',
        type: 'info',
        buttons: ['OK']
      });
    }
    return opened;
  }
}

export type OpenProjectInNewWindowUseCase = ReturnType<typeof createOpenProjectInNewWindowUseCase>;
