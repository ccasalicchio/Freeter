/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import Electron from 'electron';
import { AppMenuProvider } from '@/application/interfaces/appMenuProvider';
import { createElectronMenuFromMenuItemsIpc } from '@/infra/utils/menu';
import { IpcClickAppMenuActionArgs, ipcClickAppMenuActionChannel } from '@common/ipc/channels';

/**
 * The application menu is global, but each Freeter window (T020) builds its
 * own (its actions run in that window's renderer). The provider keeps every
 * window's menu and installs the focused window's one (`activate`, on focus),
 * so a menu click always reaches the window it was made in.
 */
export function createAppMenuProvider(): AppMenuProvider & { activate: (webContentsId: number) => void } {
  Electron.Menu.setApplicationMenu(null); // reset the default Electron menu

  const menus = new Map<number, Electron.Menu | null>();
  let installedFor: number | undefined;

  const install = (id: number | undefined) => {
    if (id === undefined || !menus.has(id)) {
      return;
    }
    installedFor = id;
    Electron.Menu.setApplicationMenu(menus.get(id) ?? null);
  }

  return {
    activate: (webContentsId) => install(webContentsId),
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
      if (!menus.has(id)) {
        (actionsTarget as unknown as Electron.WebContents).once?.('destroyed', () => {
          menus.delete(id);
          if (installedFor === id) {
            installedFor = undefined;
            install([...menus.keys()][0]);
          }
        });
      }
      menus.set(id, menu);
      const focusedId = Electron.BrowserWindow.getFocusedWindow()?.webContents.id;
      const focusedHasMenu = focusedId !== undefined && menus.has(focusedId);
      // install it when its window is focused; with no focused Freeter window,
      // only refresh the installed one (or install the first one)
      if (focusedHasMenu ? focusedId === id : (installedFor === undefined || installedFor === id)) {
        install(id);
      }
    },
    setAutoHide: (autoHide, windowTarget) => {
      const isVisible = !autoHide;
      const _win = windowTarget as unknown as Electron.BrowserWindow;
      _win.setAutoHideMenuBar(!isVisible);
      _win.setMenuBarVisibility(isVisible);
    }
  }
}
