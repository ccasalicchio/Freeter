/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { UpdateCheckResult } from '@common/base/updateCheck';
import { applyUpdateCheckResult } from '@/base/updateCheck';

/** Stores an update-check result in the (non-persisted) ui.updateCheck state. */
export function setUpdateCheckResult(appStore: AppStore, result: UpdateCheckResult) {
  const state = appStore.get();
  appStore.set({
    ...state,
    ui: {
      ...state.ui,
      updateCheck: applyUpdateCheckResult(state.ui.updateCheck, result)
    }
  });
}

export function setUpdateCheckChecking(appStore: AppStore, checking: boolean) {
  const state = appStore.get();
  appStore.set({
    ...state,
    ui: {
      ...state.ui,
      updateCheck: { ...state.ui.updateCheck, checking }
    }
  });
}
