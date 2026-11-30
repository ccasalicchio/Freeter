/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcPluginsGetDirArgs, ipcPluginsGetDirChannel, IpcPluginsGetDirRes,
  IpcPluginsListArgs, ipcPluginsListChannel, IpcPluginsListRes,
  IpcPluginsSetEnabledArgs, ipcPluginsSetEnabledChannel, IpcPluginsSetEnabledRes,
  IpcPluginsHttpRequestArgs, ipcPluginsHttpRequestChannel, IpcPluginsHttpRequestRes,
  IpcPluginsNpmInstallArgs, ipcPluginsNpmInstallChannel, IpcPluginsNpmInstallRes,
  IpcPluginsNpmUpdateArgs, ipcPluginsNpmUpdateChannel, IpcPluginsNpmUpdateRes,
  IpcPluginsNpmUninstallArgs, ipcPluginsNpmUninstallChannel, IpcPluginsNpmUninstallRes,
  IpcPluginsNpmSearchArgs, ipcPluginsNpmSearchChannel, IpcPluginsNpmSearchRes,
  IpcPluginsUpdatesGetStatusArgs, ipcPluginsUpdatesGetStatusChannel, IpcPluginsUpdatesGetStatusRes,
  IpcPluginsUpdatesChangedArgs, ipcPluginsUpdatesChangedChannel,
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
    npmInstall: (name, version) => {
      const args: IpcPluginsNpmInstallArgs = [name, version];
      return electronIpcRenderer.invoke<IpcPluginsNpmInstallArgs, IpcPluginsNpmInstallRes>(ipcPluginsNpmInstallChannel, ...args);
    },
    npmUpdate: (typeId, version) => {
      const args: IpcPluginsNpmUpdateArgs = [typeId, version];
      return electronIpcRenderer.invoke<IpcPluginsNpmUpdateArgs, IpcPluginsNpmUpdateRes>(ipcPluginsNpmUpdateChannel, ...args);
    },
    npmUninstall: typeId => {
      const args: IpcPluginsNpmUninstallArgs = [typeId];
      return electronIpcRenderer.invoke<IpcPluginsNpmUninstallArgs, IpcPluginsNpmUninstallRes>(ipcPluginsNpmUninstallChannel, ...args);
    },
    npmSearch: (query, from) => {
      const args: IpcPluginsNpmSearchArgs = [query, from];
      return electronIpcRenderer.invoke<IpcPluginsNpmSearchArgs, IpcPluginsNpmSearchRes>(ipcPluginsNpmSearchChannel, ...args);
    },
    getUpdatesStatus: () => electronIpcRenderer.invoke<IpcPluginsUpdatesGetStatusArgs, IpcPluginsUpdatesGetStatusRes>(
      ipcPluginsUpdatesGetStatusChannel
    ),
    onUpdatesChanged: listener =>
      electronIpcRenderer.on<IpcPluginsUpdatesChangedArgs>(ipcPluginsUpdatesChangedChannel, listener),
  }
}
