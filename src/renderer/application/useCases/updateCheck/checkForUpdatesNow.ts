/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { UpdateCheckProvider } from '@/application/interfaces/updateCheckProvider';
import { setUpdateCheckChecking, setUpdateCheckResult } from '@/application/useCases/updateCheck/updateCheckState';

type Deps = {
  appStore: AppStore;
  updateCheckProvider: UpdateCheckProvider;
}

/** Settings → General "Check now" (with the channel currently selected there). */
export function createCheckForUpdatesNowUseCase({
  appStore,
  updateCheckProvider,
}: Deps) {
  const useCase = async (includePrereleases: boolean | null) => {
    if (appStore.get().ui.updateCheck.checking) {
      return;
    }
    setUpdateCheckChecking(appStore, true);
    try {
      const result = await updateCheckProvider.checkNow(includePrereleases);
      setUpdateCheckResult(appStore, result);
    } catch {
      setUpdateCheckResult(appStore, {
        status: 'error',
        reason: 'network',
        currentVersion: appStore.get().ui.updateCheck.lastResult?.currentVersion ?? '',
        checkedAt: Date.now()
      });
    } finally {
      setUpdateCheckChecking(appStore, false);
    }
  }

  return useCase;
}

export type CheckForUpdatesNowUseCase = ReturnType<typeof createCheckForUpdatesNowUseCase>;
