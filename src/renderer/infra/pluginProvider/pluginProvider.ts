/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcPluginsGetDirArgs, ipcPluginsGetDirChannel, IpcPluginsGetDirRes,
  IpcPluginsListArgs, ipcPluginsListChannel, IpcPluginsListRes,
  IpcPluginsSetEnabledArgs, ipcPluginsSetEnabledChannel, IpcPluginsSetEnabledRes,
  IpcPluginsHttpRequestArgs, ipcPluginsHttpRequestChannel, IpcPluginsHttpRequestRes,
} from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { PluginProvider } from '@/application/interfaces/pluginProvider';

export function createPluginProvider(): PluginProvider {
  return {
    list: () => electronIpcRenderer.invoke<IpcPluginsListArgs, IpcPluginsListRes>(ipcPluginsListChannel),
    setEnabled: (typeId, enabled) => {
      const args: IpcPluginsSetEnabledArgs = [typeId, enabled];
      return electronIpcRenderer.invoke<IpcPluginsSetEnabledArgs, IpcPluginsSetEnabledRes>(ipcPluginsSetEnabledChannel, ...args);
    },
    getPluginsDir: () => electronIpcRenderer.invoke<IpcPluginsGetDirArgs, IpcPluginsGetDirRes>(
      ipcPluginsGetDirChannel
    ),
    httpRequest: (typeId, request) => {
      const args: IpcPluginsHttpRequestArgs = [typeId, request];
      return electronIpcRenderer.invoke<IpcPluginsHttpRequestArgs, IpcPluginsHttpRequestRes>(ipcPluginsHttpRequestChannel, ...args);
    },
  }
}
