/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ClearWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/clearWidgetDataStorage';
import { CopyWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/copyWidgetDataStorage';
import { DeleteInWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/deleteInWidgetDataStorage';
import { GetKeysFromWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/getKeysFromWidgetDataStorage';
import { GetTextFromWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/getTextFromWidgetDataStorage';
import { SetTextInWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/setTextInWidgetDataStorage';
import { Controller } from '@/controllers/controller';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';
import { IpcCopyWidgetDataStorageArgs, ipcCopyWidgetDataStorageChannel, IpcCopyWidgetDataStorageRes, IpcWidgetDataStorageClearArgs, ipcWidgetDataStorageClearChannel, IpcWidgetDataStorageClearRes, IpcWidgetDataStorageDeleteArgs, ipcWidgetDataStorageDeleteChannel, IpcWidgetDataStorageDeleteRes, IpcWidgetDataStorageGetKeysArgs, ipcWidgetDataStorageGetKeysChannel, IpcWidgetDataStorageGetKeysRes, IpcWidgetDataStorageGetTextArgs, ipcWidgetDataStorageGetTextChannel, IpcWidgetDataStorageGetTextRes, IpcWidgetDataStorageSetTextArgs, ipcWidgetDataStorageSetTextChannel, IpcWidgetDataStorageSetTextRes } from '@common/ipc/channels';

type Deps = {
  getTextFromWidgetDataStorageUseCase: GetTextFromWidgetDataStorageUseCase;
  setTextInWidgetDataStorageUseCase: SetTextInWidgetDataStorageUseCase;
  deleteInWidgetDataStorageUseCase: DeleteInWidgetDataStorageUseCase;
  clearWidgetDataStorageUseCase: ClearWidgetDataStorageUseCase;
  getKeysFromWidgetDataStorageUseCase: GetKeysFromWidgetDataStorageUseCase;
  copyWidgetDataStorageUseCase: CopyWidgetDataStorageUseCase;
  /** a window changed the widget's data (T020: the other windows re-read it) */
  onWidgetDataChanged?: (widgetId: string, event: IpcMainEvent) => void;
}

export function createWidgetDataStorageControllers({
  getTextFromWidgetDataStorageUseCase,
  setTextInWidgetDataStorageUseCase,
  clearWidgetDataStorageUseCase,
  deleteInWidgetDataStorageUseCase,
  getKeysFromWidgetDataStorageUseCase,
  copyWidgetDataStorageUseCase,
  onWidgetDataChanged,
}: Deps): [
    Controller<IpcWidgetDataStorageGetTextArgs, IpcWidgetDataStorageGetTextRes>,
    Controller<IpcWidgetDataStorageSetTextArgs, IpcWidgetDataStorageSetTextRes>,
    Controller<IpcWidgetDataStorageDeleteArgs, IpcWidgetDataStorageDeleteRes>,
    Controller<IpcWidgetDataStorageClearArgs, IpcWidgetDataStorageClearRes>,
    Controller<IpcWidgetDataStorageGetKeysArgs, IpcWidgetDataStorageGetKeysRes>,
    Controller<IpcCopyWidgetDataStorageArgs, IpcCopyWidgetDataStorageRes>
  ] {
  return [{
    channel: ipcWidgetDataStorageGetTextChannel,
    handle: async (_event, widgetId, key) => getTextFromWidgetDataStorageUseCase(widgetId, key)
  }, {
    channel: ipcWidgetDataStorageSetTextChannel,
    handle: async (event, widgetId, key, text) => {
      await setTextInWidgetDataStorageUseCase(widgetId, key, text);
      onWidgetDataChanged?.(widgetId, event);
    }
  }, {
    channel: ipcWidgetDataStorageDeleteChannel,
    handle: async (event, widgetId, key) => {
      await deleteInWidgetDataStorageUseCase(widgetId, key);
      onWidgetDataChanged?.(widgetId, event);
    }
  }, {
    channel: ipcWidgetDataStorageClearChannel,
    handle: async (event, widgetId) => {
      await clearWidgetDataStorageUseCase(widgetId);
      onWidgetDataChanged?.(widgetId, event);
    }
  }, {
    channel: ipcWidgetDataStorageGetKeysChannel,
    handle: async (_event, widgetId) => getKeysFromWidgetDataStorageUseCase(widgetId)
  }, {
    channel: ipcCopyWidgetDataStorageChannel,
    handle: async (event, srcWidgetId, destWidgetId) => {
      const res = await copyWidgetDataStorageUseCase(srcWidgetId, destWidgetId);
      onWidgetDataChanged?.(destWidgetId, event);
      return res;
    }
  }]
}
