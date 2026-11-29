/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ChangeEventHandler, MouseEventHandler } from 'react';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { UseAppState } from '@/ui/hooks/appState';
import { SwitchProjectInWindowUseCase } from '@/application/useCases/windows/switchProjectInWindow';
import { ShowProjectSwitcherContextMenuUseCase } from '@/application/useCases/windows/showProjectSwitcherContextMenu';

type Deps = {
  useAppState: UseAppState;
  switchProjectUseCase: SwitchProjectUseCase;
  /** T020: focuses the window already showing the project, else switches */
  switchProjectInWindowUseCase?: SwitchProjectInWindowUseCase;
  /** T020: "Open in New Window" context menu */
  showProjectSwitcherContextMenuUseCase?: ShowProjectSwitcherContextMenuUseCase;
}

export function createProjectSwitcherViewModelHook({
  useAppState,
  switchProjectUseCase,
  switchProjectInWindowUseCase,
  showProjectSwitcherContextMenuUseCase,
}: Deps) {
  function useViewModel() {
    const [_currentProjectId, projectIds] = useAppState(state => ([state.ui.projectSwitcher.currentProjectId, state.ui.projectSwitcher.projectIds]));
    const allProjects = useAppState.useEntityList(state => state.entities.projects, projectIds);
    const projects = allProjects.filter(p => !p.settings.isArchived || p.id === _currentProjectId);
    const noProjects = projects.length === 0;
    const currentProjectId = projects.findIndex(item => item.id === _currentProjectId) > -1 ? _currentProjectId : '';

    const handleChange: ChangeEventHandler<HTMLSelectElement> = (event) => {
      if (switchProjectInWindowUseCase) {
        void switchProjectInWindowUseCase(event.target.value);
      } else {
        switchProjectUseCase(event.target.value);
      }
    }

    const handleContextMenu: MouseEventHandler<HTMLSelectElement> | undefined = showProjectSwitcherContextMenuUseCase
      ? (event) => {
        event.preventDefault();
        event.stopPropagation();
        showProjectSwitcherContextMenuUseCase();
      }
      : undefined;

    return {
      currentProjectId,
      projects,
      noProjects,
      handleChange,
      handleContextMenu,
    }
  }

  return useViewModel;
}

export type ProjectSwitcherViewModelHook = ReturnType<typeof createProjectSwitcherViewModelHook>;
export type ProjectSwitcherViewModel = ReturnType<ProjectSwitcherViewModelHook>;
