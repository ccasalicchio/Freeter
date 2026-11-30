/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { UpdateCheckProvider } from '@/application/interfaces/updateCheckProvider';
import { UpdatesConfig } from '@/base/appConfig';

type Deps = {
  updateCheckProvider: UpdateCheckProvider;
}

/** Settings OK: hand the update-check settings to main (which reschedules). */
export function createApplyUpdatesConfigUseCase({
  updateCheckProvider,
}: Deps) {
  const useCase = async (config: UpdatesConfig) => {
    try {
      await updateCheckProvider.setConfig({
        checkAutomatically: config.checkAutomatically,
        includePrereleases: config.includePrereleases,
        checkPlugins: config.checkPlugins !== false,
      });
    } catch {
      // best-effort
    }
  }

  return useCase;
}

export type ApplyUpdatesConfigUseCase = ReturnType<typeof createApplyUpdatesConfigUseCase>;
