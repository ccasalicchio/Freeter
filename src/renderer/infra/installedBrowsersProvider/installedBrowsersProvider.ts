/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IpcListInstalledBrowsersArgs, ipcListInstalledBrowsersChannel, IpcListInstalledBrowsersRes } from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { InstalledBrowsersProvider } from '@/application/interfaces/installedBrowsersProvider';

export function createInstalledBrowsersProvider(): InstalledBrowsersProvider {
  return {
    listInstalled: async () => electronIpcRenderer.invoke<IpcListInstalledBrowsersArgs, IpcListInstalledBrowsersRes>(
      ipcListInstalledBrowsersChannel
    ),
  }
}
