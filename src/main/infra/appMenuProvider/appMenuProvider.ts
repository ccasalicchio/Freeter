/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import Electron from 'electron';
import { AppMenuProvider } from '@/application/interfaces/appMenuProvider';
import { createElectronMenuFromMenuItemsIpc } from '@/infra/utils/menu';
import { IpcClickAppMenuActionArgs, ipcClickAppMenuActionChannel } from '@common/ipc/channels';
import { createWindowMenus } from '@/application/windows/windowMenus';

/**
 * Each Freeter window (T020) builds its own app menu, and its actions run in
 * that window's renderer. On Windows/Linux every window gets its own menu bar
 * (T025); on macOS the application menu is the focused window's menu
 * (`activate`, on focus). See `createWindowMenus`.
 */
export function createAppMenuProvider(): AppMenuProvider & {
  activate: (webContentsId: number) => void;
  /** a window's menu (e2e tests click its items) */
  getMenu: (webContentsId: number) => Electron.Menu | null;
} {
  Electron.Menu.setApplicationMenu(null); // reset the default Electron menu

  const windowMenus = createWindowMenus<Electron.Menu>({
    perWindow: process.platform !== 'darwin',
    setApplicationMenu: menu => Electron.Menu.setApplicationMenu(menu),
    setWindowMenu: (id, menu) => {
      const wc = Electron.webContents.fromId(id);
      const win = wc && !wc.isDestroyed() ? Electron.BrowserWindow.fromWebContents(wc) : null;
      if (win && !win.isDestroyed()) {
        win.setMenu(menu);
      }
    },
    getFocusedId: () => Electron.BrowserWindow.getFocusedWindow()?.webContents.id,
  });

  return {
    activate: (webContentsId) => windowMenus.activate(webContentsId),
    getMenu: (webContentsId) => windowMenus.get(webContentsId),
    setMenu: (items, actionsTarget) => {
      const menu = items.length > 0
        ? createElectronMenuFromMenuItemsIpc(items, actionId => {
          type ElectronSend = typeof actionsTarget.send;
          type SendIpcClickAppMenuAction = (channel: Parameters<ElectronSend>[0], ...args: IpcClickAppMenuActionArgs) => void;
          (<SendIpcClickAppMenuAction>actionsTarget.send)(ipcClickAppMenuActionChannel, actionId);
        })
        : null;
      const id = actionsTarget.id;
      if (id === undefined) {
        Electron.Menu.setApplicationMenu(menu);
        return;
      }
      if (!windowMenus.has(id)) {
        (actionsTarget as unknown as Electron.WebContents).once?.('destroyed', () => windowMenus.remove(id));
      }
      windowMenus.set(id, menu);
    },
    setAutoHide: (autoHide, windowTarget) => {
      const isVisible = !autoHide;
      const _win = windowTarget as unknown as Electron.BrowserWindow;
      _win.setAutoHideMenuBar(!isVisible);
      _win.setMenuBarVisibility(isVisible);
    }
  }
}
