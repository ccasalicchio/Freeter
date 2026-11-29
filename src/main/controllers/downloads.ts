/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';
import { DownloadGuestLike, DownloadManager } from '@/application/downloads/downloadManager';
import { isDownloadSavePolicy } from '@common/base/download';
import {
  ipcDownloadsCancelChannel, IpcDownloadsCancelArgs, IpcDownloadsCancelRes,
  ipcDownloadsClearFinishedChannel, IpcDownloadsClearFinishedArgs, IpcDownloadsClearFinishedRes,
  ipcDownloadsListChannel, IpcDownloadsListArgs, IpcDownloadsListRes,
  ipcDownloadsOpenChannel, IpcDownloadsOpenArgs, IpcDownloadsOpenRes,
  ipcDownloadsRegisterWebviewChannel, IpcDownloadsRegisterWebviewArgs, IpcDownloadsRegisterWebviewRes,
  ipcDownloadsShowInFolderChannel, IpcDownloadsShowInFolderArgs, IpcDownloadsShowInFolderRes
} from '@common/ipc/channels';

type Deps = {
  downloadManager: DownloadManager;
  /** returns the guest only when it is a webview hosted by the window that sent the event */
  resolveGuest: (event: IpcMainEvent, webContentsId: number) => DownloadGuestLike | null;
}

const maxIdLength = 200;
function isId(val: unknown): val is string {
  return typeof val === 'string' && val.length > 0 && val.length <= maxIdLength;
}

export function createDownloadsControllers({ downloadManager, resolveGuest }: Deps): [
  Controller<IpcDownloadsRegisterWebviewArgs, IpcDownloadsRegisterWebviewRes>,
  Controller<IpcDownloadsListArgs, IpcDownloadsListRes>,
  Controller<IpcDownloadsCancelArgs, IpcDownloadsCancelRes>,
  Controller<IpcDownloadsOpenArgs, IpcDownloadsOpenRes>,
  Controller<IpcDownloadsShowInFolderArgs, IpcDownloadsShowInFolderRes>,
  Controller<IpcDownloadsClearFinishedArgs, IpcDownloadsClearFinishedRes>,
] {
  return [{
    channel: ipcDownloadsRegisterWebviewChannel,
    handle: async (event, widgetId, webContentsId, savePolicy) => {
      if (!isId(widgetId) || !Number.isInteger(webContentsId)) {
        return;
      }
      const guest = resolveGuest(event, webContentsId);
      if (guest) {
        // anything unexpected falls back to the safer "ask" policy
        downloadManager.registerGuest(guest, widgetId, isDownloadSavePolicy(savePolicy) ? savePolicy : 'ask');
      }
    }
  }, {
    channel: ipcDownloadsListChannel,
    handle: async (_event, widgetId) => isId(widgetId) ? downloadManager.list(widgetId) : []
  }, {
    channel: ipcDownloadsCancelChannel,
    handle: async (_event, id) => {
      if (isId(id)) {
        downloadManager.cancel(id);
      }
    }
  }, {
    channel: ipcDownloadsOpenChannel,
    handle: async (_event, id) => isId(id) ? downloadManager.open(id) : 'The file is not available.'
  }, {
    channel: ipcDownloadsShowInFolderChannel,
    handle: async (_event, id) => isId(id) ? downloadManager.showInFolder(id) : false
  }, {
    channel: ipcDownloadsClearFinishedChannel,
    handle: async (_event, widgetId) => {
      if (isId(widgetId)) {
        downloadManager.clearFinished(widgetId);
      }
    }
  }]
}
