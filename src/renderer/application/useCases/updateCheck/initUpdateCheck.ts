/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { UpdateCheckProvider } from '@/application/interfaces/updateCheckProvider';
import { setUpdateCheckResult } from '@/application/useCases/updateCheck/updateCheckState';

type Deps = {
  appStore: AppStore;
  updateCheckProvider: UpdateCheckProvider;
}

/**
 * On app load: listen for results pushed by main, hand main the saved
 * settings (it schedules the checks), and pick up the result main already
 * has (no network, e.g. after a renderer reload).
 */
export function createInitUpdateCheckUseCase({
  appStore,
  updateCheckProvider,
}: Deps) {
  const useCase = async () => {
    updateCheckProvider.onStatusChanged(result => setUpdateCheckResult(appStore, result));
    const { checkAutomatically, includePrereleases, checkPlugins } = appStore.get().ui.appConfig.updates;
    try {
      await updateCheckProvider.setConfig({ checkAutomatically, includePrereleases, checkPlugins: checkPlugins !== false });
      const status = await updateCheckProvider.getStatus();
      if (status) {
        setUpdateCheckResult(appStore, status);
      }
    } catch {
      // the update check is best-effort
    }
  }

  return useCase;
}

export type InitUpdateCheckUseCase = ReturnType<typeof createInitUpdateCheckUseCase>;
