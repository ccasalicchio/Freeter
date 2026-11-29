/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { WindowProvider } from '@/application/interfaces/windowProvider';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { nearestFreeProjectId } from '@/base/windowProjects';

type Deps = {
  appStore: AppStore;
  windowProvider: Pick<WindowProvider, 'getOtherWindowsProjects'>;
  switchProjectUseCase: SwitchProjectUseCase;
}

/**
 * The primary window's fallback for its own current project (one window per
 * project, T020): when the project is missing (its saved project is gone at
 * load, or another window deleted it) or another window shows or is opening
 * it, switches to the first project no other window shows ('' when every
 * project is taken). Keeps a current project that exists and is free.
 */
export function createEnsureFreeCurrentProjectUseCase({ appStore, windowProvider, switchProjectUseCase }: Deps) {
  return async function ensureFreeCurrentProjectUseCase(): Promise<void> {
    const taken = new Set(await windowProvider.getOtherWindowsProjects());
    const state = appStore.get();
    const { currentProjectId, projectIds } = state.ui.projectSwitcher;
    const existing = projectIds.filter(id => !!state.entities.projects[id]);
    if (currentProjectId !== '' && existing.includes(currentProjectId) && !taken.has(currentProjectId)) {
      return;
    }
    const next = nearestFreeProjectId(existing, 0, taken);
    if (next !== currentProjectId) {
      switchProjectUseCase(next);
    }
  }
}

export type EnsureFreeCurrentProjectUseCase = ReturnType<typeof createEnsureFreeCurrentProjectUseCase>;
