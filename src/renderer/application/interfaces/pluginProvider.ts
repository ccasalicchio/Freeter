/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginInfo, PluginUpdatesStatus } from '@common/base/plugin';
import { PluginHttpRequest, PluginHttpResult } from '@common/base/pluginHttp';
import { IpcPluginsNpmRes, IpcPluginsNpmSearchRes } from '@common/ipc/channels';

export type PluginNpmResult = IpcPluginsNpmRes;
export type PluginNpmSearchResult = IpcPluginsNpmSearchRes;

/** Plugin discovery and consent, owned by the main process (see docs/plugins.md). */
export interface PluginProvider {
  list: () => Promise<PluginInfo[]>;
  /** enabling asks the user for consent first (a native dialog shown by main) */
  setEnabled: (typeId: string, enabled: boolean) => Promise<PluginInfo[]>;
  /** the plugins directory (created if missing) */
  getPluginsDir: () => Promise<string>;
  /** a plugin's brokered http request (main checks the plugin's approved origins) */
  httpRequest: (typeId: string, request: PluginHttpRequest) => Promise<PluginHttpResult>;
  /** installs a plugin from npm (disabled until the user enables it) */
  npmInstall: (name: string, version: string) => Promise<PluginNpmResult>;
  /** re-downloads an npm-installed plugin: latest ('') or an exact newer version */
  npmUpdate: (typeId: string, version: string) => Promise<PluginNpmResult>;
  /** deletes an npm-installed plugin (main asks the user first) */
  npmUninstall: (typeId: string) => Promise<PluginNpmResult>;
  /** searches npm for freeter-plugin packages (main sanitises and rate-limits) */
  npmSearch: (query: string, from: number) => Promise<PluginNpmSearchResult>;
  /** the last plugin update check main ran (no network) */
  getUpdatesStatus: () => Promise<PluginUpdatesStatus | null>;
  /** plugin update checks pushed by main; returns an unsubscribe function */
  onUpdatesChanged: (listener: (status: PluginUpdatesStatus) => void) => () => void;
}
