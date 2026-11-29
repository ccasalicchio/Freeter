/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';
import { IpcSetTrayMenuArgs, ipcSetTrayMenuChannel, IpcSetTrayMenuRes } from '@common/ipc/channels';
import { SetTrayMenuUseCase } from '@/application/useCases/tray/setTrayMenu';

type Deps = {
  setTrayMenuUseCase: SetTrayMenuUseCase;
  /** T020: only the primary window owns the tray menu */
  isTrayOwner?: (event: IpcMainEvent) => boolean;
}

export function createTrayMenuControllers({
  setTrayMenuUseCase,
  isTrayOwner = () => true,
}: Deps): [
    Controller<IpcSetTrayMenuArgs, IpcSetTrayMenuRes>,
  ] {
  return [{
    channel: ipcSetTrayMenuChannel,
    handle: async (event, items) => {
      const win = event.getSenderBrowserWindow();
      const { sender } = event;
      if (win && isTrayOwner(event)) {
        setTrayMenuUseCase(items, win, sender);
      }
    }
  }]
}
