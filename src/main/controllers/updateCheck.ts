/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  IpcUpdateCheckNowArgs, IpcUpdateCheckNowRes, ipcUpdateCheckNowChannel,
  IpcUpdateGetStatusArgs, IpcUpdateGetStatusRes, ipcUpdateGetStatusChannel,
  IpcUpdateSetConfigArgs, IpcUpdateSetConfigRes, ipcUpdateSetConfigChannel,
} from '@common/ipc/channels';
import { sanitizeUpdateCheckConfig, UpdateCheckConfig, UpdateCheckResult } from '@common/base/updateCheck';

type Deps = {
  checkForUpdates: (includePrereleases: boolean | null) => Promise<UpdateCheckResult>;
  getLastResult: () => UpdateCheckResult | null;
  configureScheduler: (config: UpdateCheckConfig) => void;
  /** pushes a result to the renderer (update-status-changed event) */
  onResult: (result: UpdateCheckResult) => void;
}

/** Notify-only update check. Arguments from the renderer are validated; nothing here downloads or installs. */
export function createUpdateCheckControllers({
  checkForUpdates,
  getLastResult,
  configureScheduler,
  onResult,
}: Deps): [
    Controller<IpcUpdateCheckNowArgs, IpcUpdateCheckNowRes>,
    Controller<IpcUpdateGetStatusArgs, IpcUpdateGetStatusRes>,
    Controller<IpcUpdateSetConfigArgs, IpcUpdateSetConfigRes>,
  ] {
  return [{
    channel: ipcUpdateCheckNowChannel,
    handle: async (_event, includePrereleases) => {
      const result = await checkForUpdates(typeof includePrereleases === 'boolean' ? includePrereleases : null);
      onResult(result);
      return result;
    }
  }, {
    channel: ipcUpdateGetStatusChannel,
    handle: async () => getLastResult()
  }, {
    channel: ipcUpdateSetConfigChannel,
    handle: async (_event, config) => {
      const cfg = sanitizeUpdateCheckConfig(config);
      if (cfg) {
        configureScheduler(cfg);
      }
    }
  }]
}
