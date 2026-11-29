/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  IpcAppStateFlushDoneArgs, ipcAppStateFlushDoneChannel, IpcAppStateFlushDoneRes,
  IpcAppStateLoadArgs, ipcAppStateLoadChannel, IpcAppStateLoadRes,
  IpcAppStatePatchArgs, ipcAppStatePatchChannel, IpcAppStatePatchRes,
} from '@common/ipc/channels';
import { AppStateSync } from '@/application/appStateSync/appStateSync';

type Deps = {
  appStateSync: Pick<AppStateSync, 'load' | 'applyPatch'>;
  flushDone: (requestId: number) => void;
}

/** Multi-window app-state sync (T020): load, patch, flush answer */
export function createAppStateSyncControllers({ appStateSync, flushDone }: Deps): [
  Controller<IpcAppStateLoadArgs, IpcAppStateLoadRes>,
  Controller<IpcAppStatePatchArgs, IpcAppStatePatchRes>,
  Controller<IpcAppStateFlushDoneArgs, IpcAppStateFlushDoneRes>,
] {
  return [{
    channel: ipcAppStateLoadChannel,
    handle: async () => appStateSync.load()
  }, {
    channel: ipcAppStatePatchChannel,
    handle: async (event, patch) => appStateSync.applyPatch(patch, event.sender.id ?? -1)
  }, {
    channel: ipcAppStateFlushDoneChannel,
    handle: async (_event, requestId) => {
      if (typeof requestId === 'number') {
        flushDone(requestId);
      }
    }
  }]
}
