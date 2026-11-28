/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { isAllowedReleaseUrl } from '@common/base/updateCheck';

type Deps = {
  appStore: AppStore;
  shellProvider: ShellProvider;
}

/**
 * Update notice "Download": opens the release page in the default browser,
 * where the user downloads and runs the installer themselves. Only a
 * validated https://github.com/ccasalicchio/Freeter/releases/... URL is
 * ever opened; anything else is refused.
 */
export function createOpenUpdateReleasePageUseCase({
  appStore,
  shellProvider,
}: Deps) {
  const useCase = () => {
    const url = appStore.get().ui.updateCheck.availableUpdate?.releaseUrl;
    if (!isAllowedReleaseUrl(url)) {
      return false;
    }
    shellProvider.openExternal(url as string);
    return true;
  }

  return useCase;
}

export type OpenUpdateReleasePageUseCase = ReturnType<typeof createOpenUpdateReleasePageUseCase>;
