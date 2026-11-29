/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { webContents } from 'electron';
import { DownloadGuestLike, DownloadItemLike } from '@/application/downloads/downloadManager';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';

/**
 * Resolves a renderer-supplied webContents id to a Webpage widget webview.
 * Anything else (the app window itself, other windows, popups, unknown ids)
 * is refused, so the renderer cannot hook arbitrary sessions.
 */
export function resolveWebviewGuest(event: IpcMainEvent, webContentsId: number): DownloadGuestLike | null {
  const guest = webContents.fromId(webContentsId);
  if (!guest || guest.isDestroyed() || guest.getType() !== 'webview') {
    return null;
  }
  const senderId = (event.sender as unknown as { id?: number }).id;
  if (senderId === undefined || guest.hostWebContents?.id !== senderId) {
    return null;
  }
  const session = guest.session;
  return {
    id: guest.id,
    sessionKey: session,
    session: {
      onWillDownload: listener => {
        session.on('will-download', (_event, item, wc) => listener(item as unknown as DownloadItemLike, wc?.id ?? -1));
      }
    },
    onDestroyed: listener => {
      guest.once('destroyed', listener);
    }
  };
}
