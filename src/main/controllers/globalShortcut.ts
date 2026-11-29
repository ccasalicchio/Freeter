/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';
import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { ipcSetMainShortcutChannel, IpcSetMainShortcutRes, IpcSetMainShortcutArgs } from '@common/ipc/channels';
import { SetMainShortcutUseCase } from '@/application/useCases/globalShortcut/setMainShortcut';

type Deps = {
  setMainShortcutUseCase: SetMainShortcutUseCase;
  /**
   * T020: the window the main shortcut shows/hides, for a request of this
   * sender (null: the sender may not set it). Default: the sender's window.
   */
  resolveTarget?: (event: IpcMainEvent) => BrowserWindow | null;
}

export function createGlobalShortcutControllers({
  setMainShortcutUseCase,
  resolveTarget = event => event.getSenderBrowserWindow(),
}: Deps): [
    Controller<IpcSetMainShortcutArgs, IpcSetMainShortcutRes>,
  ] {
  return [{
    channel: ipcSetMainShortcutChannel,
    handle: async (event, accelerator) => {
      const win = resolveTarget(event);
      if (win) {
        return setMainShortcutUseCase(accelerator, win);
      }
      return false;
    }
  }]
}
