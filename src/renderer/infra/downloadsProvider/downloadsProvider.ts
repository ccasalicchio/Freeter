/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  ipcDownloadChangedChannel, IpcDownloadChangedArgs,
  ipcDownloadsCancelChannel, IpcDownloadsCancelArgs, IpcDownloadsCancelRes,
  ipcDownloadsClearFinishedChannel, IpcDownloadsClearFinishedArgs, IpcDownloadsClearFinishedRes,
  ipcDownloadsListChannel, IpcDownloadsListArgs, IpcDownloadsListRes,
  ipcDownloadsOpenChannel, IpcDownloadsOpenArgs, IpcDownloadsOpenRes,
  ipcDownloadsRegisterWebviewChannel, IpcDownloadsRegisterWebviewArgs, IpcDownloadsRegisterWebviewRes,
  ipcDownloadsShowInFolderChannel, IpcDownloadsShowInFolderArgs, IpcDownloadsShowInFolderRes
} from '@common/ipc/channels';
import { DownloadInfo } from '@common/base/download';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { DownloadsProvider } from '@/application/interfaces/downloadsProvider';

export function createDownloadsProvider(): DownloadsProvider {
  // One IPC subscription for the renderer lifetime, fanned out locally: listeners come and
  // go with widgets (and webview restarts). Since B009, per-listener IPC subscriptions
  // would also unsubscribe correctly, but one shared listener keeps a single IPC handler
  // however many Webpage widgets are mounted.
  const listeners = new Set<(download: DownloadInfo) => void>();
  let subscribed = false;
  const subscribe = () => {
    if (subscribed) {
      return;
    }
    subscribed = true;
    electronIpcRenderer.on<IpcDownloadChangedArgs>(ipcDownloadChangedChannel, download => {
      listeners.forEach(listener => listener(download));
    });
  };

  return {
    registerWebview: (widgetId, webContentsId, savePolicy) => {
      const args: IpcDownloadsRegisterWebviewArgs = [widgetId, webContentsId, savePolicy];
      return electronIpcRenderer.invoke<IpcDownloadsRegisterWebviewArgs, IpcDownloadsRegisterWebviewRes>(ipcDownloadsRegisterWebviewChannel, ...args);
    },
    list: widgetId => electronIpcRenderer.invoke<IpcDownloadsListArgs, IpcDownloadsListRes>(ipcDownloadsListChannel, widgetId),
    cancel: id => electronIpcRenderer.invoke<IpcDownloadsCancelArgs, IpcDownloadsCancelRes>(ipcDownloadsCancelChannel, id),
    open: id => electronIpcRenderer.invoke<IpcDownloadsOpenArgs, IpcDownloadsOpenRes>(ipcDownloadsOpenChannel, id),
    showInFolder: id =>
      electronIpcRenderer.invoke<IpcDownloadsShowInFolderArgs, IpcDownloadsShowInFolderRes>(ipcDownloadsShowInFolderChannel, id),
    clearFinished: widgetId =>
      electronIpcRenderer.invoke<IpcDownloadsClearFinishedArgs, IpcDownloadsClearFinishedRes>(ipcDownloadsClearFinishedChannel, widgetId),
    onChanged: listener => {
      subscribe();
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }
  }
}
