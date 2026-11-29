/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginProvider } from '@/application/interfaces/pluginProvider';
import { RefreshPluginsUseCase } from '@/application/useCases/plugins/refreshPlugins';

type Deps = {
  pluginProvider: PluginProvider;
  refreshPluginsUseCase: RefreshPluginsUseCase;
}

/**
 * Enables or disables a plugin. Main owns the consent: enabling shows its own
 * warning dialog and records the hash of the code the user approved.
 */
export function createSetPluginEnabledUseCase({ pluginProvider, refreshPluginsUseCase }: Deps) {
  return async (typeId: string, enabled: boolean) => {
    const list = await pluginProvider.setEnabled(typeId, enabled);
    await refreshPluginsUseCase(list);
  }
}

export type SetPluginEnabledUseCase = ReturnType<typeof createSetPluginEnabledUseCase>;
