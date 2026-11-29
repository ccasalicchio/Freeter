/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WindowProvider } from '@/application/interfaces/windowProvider';
import { SwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { EntityId } from '@/base/entity';

type Deps = {
  windowProvider: WindowProvider;
  switchProjectUseCase: SwitchProjectUseCase;
}

/**
 * The project switcher's switch (T020): a project shows in one window at
 * most, so when another window shows it, that window is focused instead.
 */
export function createSwitchProjectInWindowUseCase({ windowProvider, switchProjectUseCase }: Deps) {
  return async function switchProjectInWindowUseCase(projectId: EntityId): Promise<void> {
    if (projectId && await windowProvider.focusProjectWindow(projectId)) {
      return;
    }
    switchProjectUseCase(projectId);
  }
}

export type SwitchProjectInWindowUseCase = ReturnType<typeof createSwitchProjectInWindowUseCase>;
