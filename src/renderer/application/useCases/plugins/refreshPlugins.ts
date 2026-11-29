/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { PluginProvider } from '@/application/interfaces/pluginProvider';
import { applyPluginsToState, CreatePluginWidgetType } from '@/base/plugins';
import { PluginInfo } from '@common/base/plugin';

type Deps = {
  appStore: AppStore;
  pluginProvider: PluginProvider;
  createPluginWidgetType: CreatePluginWidgetType;
}

/** Rescans the plugins directory (at startup and on Settings > Plugins "Reload plugins") and updates widget types and the palette. */
export function createRefreshPluginsUseCase({ appStore, pluginProvider, createPluginWidgetType }: Deps) {
  return async (list?: PluginInfo[]) => {
    let plugins: PluginInfo[];
    try {
      plugins = list ?? await pluginProvider.list();
    } catch {
      plugins = [];
    }
    appStore.set(applyPluginsToState(appStore.get(), plugins, createPluginWidgetType));
  }
}

export type RefreshPluginsUseCase = ReturnType<typeof createRefreshPluginsUseCase>;
