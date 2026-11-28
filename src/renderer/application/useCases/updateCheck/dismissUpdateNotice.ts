/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';

type Deps = {
  appStore: AppStore;
}

/** Hides the update notice until a newer version than the dismissed one is found. */
export function createDismissUpdateNoticeUseCase({
  appStore,
}: Deps) {
  const useCase = () => {
    const state = appStore.get();
    const version = state.ui.updateCheck.availableUpdate?.version;
    if (!version) {
      return;
    }
    appStore.set({
      ...state,
      ui: {
        ...state.ui,
        appConfig: {
          ...state.ui.appConfig,
          updates: { ...state.ui.appConfig.updates, dismissedVersion: version }
        }
      }
    });
  }

  return useCase;
}

export type DismissUpdateNoticeUseCase = ReturnType<typeof createDismissUpdateNoticeUseCase>;
