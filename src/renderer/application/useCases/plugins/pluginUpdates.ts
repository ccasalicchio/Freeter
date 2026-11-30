/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { PluginProvider } from '@/application/interfaces/pluginProvider';
import { PluginUpdatesStatus } from '@common/base/plugin';

function setPluginUpdates(appStore: AppStore, status: PluginUpdatesStatus) {
  const state = appStore.get();
  appStore.set({
    ...state,
    ui: {
      ...state.ui,
      plugins: { ...state.ui.plugins, updates: Array.isArray(status?.updates) ? status.updates : [] },
    }
  });
}

/**
 * On app load: listen for the plugin update checks main runs (it schedules
 * them, see pluginUpdateScheduler) and pick up the last one (no network).
 * Notify only: Settings > Plugins shows "Update available"; updating is the
 * manual Update.
 */
export function createInitPluginUpdatesUseCase({ appStore, pluginProvider }: { appStore: AppStore; pluginProvider: PluginProvider }) {
  return async () => {
    pluginProvider.onUpdatesChanged(status => setPluginUpdates(appStore, status));
    try {
      const status = await pluginProvider.getUpdatesStatus();
      if (status) {
        setPluginUpdates(appStore, status);
      }
    } catch {
      // best-effort
    }
  }
}

export type InitPluginUpdatesUseCase = ReturnType<typeof createInitPluginUpdatesUseCase>;
