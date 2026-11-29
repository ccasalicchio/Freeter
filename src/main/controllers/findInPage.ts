/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  ipcFindInPageChannel, IpcFindInPageArgs, IpcFindInPageRes,
  ipcStopFindInPageChannel, IpcStopFindInPageArgs, IpcStopFindInPageRes
} from '@common/ipc/channels';
import { BrowserWindow } from 'electron';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';

type Deps = {
  /** the window that sent the request (T020: any Freeter window) */
  getBrowserWindow: (event: IpcMainEvent) => BrowserWindow | null;
}

export function createFindInPageControllers({ getBrowserWindow }: Deps): [
  Controller<IpcFindInPageArgs, IpcFindInPageRes>,
  Controller<IpcStopFindInPageArgs, IpcStopFindInPageRes>,
] {
  return [{
    channel: ipcFindInPageChannel,
    handle: async (event, text, forward, findNext) => {
      const win = getBrowserWindow(event);
      if (win && text) {
        win.webContents.findInPage(text, { forward, findNext });
      }
    }
  }, {
    channel: ipcStopFindInPageChannel,
    handle: async (event) => {
      getBrowserWindow(event)?.webContents.stopFindInPage('clearSelection');
    }
  }]
}
