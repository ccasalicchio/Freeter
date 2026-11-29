/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcPluginsGetDirArgs, ipcPluginsGetDirChannel, IpcPluginsGetDirRes,
  IpcPluginsListArgs, ipcPluginsListChannel, IpcPluginsListRes,
  IpcPluginsSetEnabledArgs, ipcPluginsSetEnabledChannel, IpcPluginsSetEnabledRes,
} from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { PluginProvider } from '@/application/interfaces/pluginProvider';

export function createPluginProvider(): PluginProvider {
  return {
    list: () => electronIpcRenderer.invoke<IpcPluginsListArgs, IpcPluginsListRes>(ipcPluginsListChannel),
    setEnabled: (typeId, enabled) => electronIpcRenderer.invoke<IpcPluginsSetEnabledArgs, IpcPluginsSetEnabledRes>(
      ipcPluginsSetEnabledChannel, typeId, enabled
    ),
    getPluginsDir: () => electronIpcRenderer.invoke<IpcPluginsGetDirArgs, IpcPluginsGetDirRes>(ipcPluginsGetDirChannel),
  }
}
