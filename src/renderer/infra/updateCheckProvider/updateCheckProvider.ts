/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcUpdateCheckNowArgs, IpcUpdateCheckNowRes, ipcUpdateCheckNowChannel,
  IpcUpdateGetStatusArgs, IpcUpdateGetStatusRes, ipcUpdateGetStatusChannel,
  IpcUpdateSetConfigArgs, IpcUpdateSetConfigRes, ipcUpdateSetConfigChannel,
  IpcUpdateStatusChangedArgs, ipcUpdateStatusChangedChannel,
} from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { UpdateCheckProvider } from '@/application/interfaces/updateCheckProvider';

export function createUpdateCheckProvider(): UpdateCheckProvider {
  return {
    checkNow: async (includePrereleases) => electronIpcRenderer.invoke<IpcUpdateCheckNowArgs, IpcUpdateCheckNowRes>(
      ipcUpdateCheckNowChannel,
      includePrereleases
    ),
    getStatus: async () => electronIpcRenderer.invoke<IpcUpdateGetStatusArgs, IpcUpdateGetStatusRes>(
      ipcUpdateGetStatusChannel
    ),
    setConfig: async (config) => electronIpcRenderer.invoke<IpcUpdateSetConfigArgs, IpcUpdateSetConfigRes>(
      ipcUpdateSetConfigChannel,
      config
    ),
    onStatusChanged: (listener) => {
      electronIpcRenderer.on<IpcUpdateStatusChangedArgs>(ipcUpdateStatusChangedChannel, listener);
    },
  }
}
