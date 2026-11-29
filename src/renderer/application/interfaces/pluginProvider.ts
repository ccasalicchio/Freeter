/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginInfo } from '@common/base/plugin';

/** Plugin discovery and consent, owned by the main process (see docs/plugins.md). */
export interface PluginProvider {
  list: () => Promise<PluginInfo[]>;
  /** enabling asks the user for consent first (a native dialog shown by main) */
  setEnabled: (typeId: string, enabled: boolean) => Promise<PluginInfo[]>;
  /** the plugins directory (created if missing) */
  getPluginsDir: () => Promise<string>;
}
