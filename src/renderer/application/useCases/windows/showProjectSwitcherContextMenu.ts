/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { ShowContextMenuUseCase } from '@/application/useCases/contextMenu/showContextMenu';
import { OpenProjectInNewWindowUseCase } from '@/application/useCases/windows/openProjectInNewWindow';
import { MenuItem } from '@common/base/menu';

type Deps = {
  appStore: AppStore;
  showContextMenuUseCase: ShowContextMenuUseCase;
  openProjectInNewWindowUseCase: OpenProjectInNewWindowUseCase;
}

/** Project switcher context menu (T020): "Open in New Window" > each project */
export function createShowProjectSwitcherContextMenuUseCase({ appStore, showContextMenuUseCase, openProjectInNewWindowUseCase }: Deps) {
  return function showProjectSwitcherContextMenuUseCase(): void {
    const state = appStore.get();
    const { currentProjectId, projectIds } = state.ui.projectSwitcher;
    const projectItems: MenuItem[] = projectIds
      .map(id => state.entities.projects[id])
      .filter((prj): prj is NonNullable<typeof prj> => !!prj && !prj.settings.isArchived && prj.id !== currentProjectId)
      .map(prj => ({
        label: prj.settings.name,
        doAction: async () => { await openProjectInNewWindowUseCase(prj.id); }
      }));
    showContextMenuUseCase([{
      label: 'Open in New Window',
      enabled: projectItems.length > 0,
      submenu: projectItems.length > 0 ? projectItems : undefined
    }]);
  }
}

export type ShowProjectSwitcherContextMenuUseCase = ReturnType<typeof createShowProjectSwitcherContextMenuUseCase>;
