/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcAppStateFlushDoneArgs, ipcAppStateFlushDoneChannel, IpcAppStateFlushDoneRes,
  IpcAppStateFlushRequestArgs, ipcAppStateFlushRequestChannel,
  IpcAppStateLoadArgs, ipcAppStateLoadChannel, IpcAppStateLoadRes,
  IpcAppStatePatchArgs, ipcAppStatePatchChannel, IpcAppStatePatchRes,
  IpcAppStateRemotePatchArgs, ipcAppStateRemotePatchChannel,
} from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { AppStateSyncProvider } from '@/application/interfaces/appStateSyncProvider';

export function createAppStateSyncProvider(): AppStateSyncProvider {
  return {
    load: () => electronIpcRenderer.invoke<IpcAppStateLoadArgs, IpcAppStateLoadRes>(ipcAppStateLoadChannel),
    sendPatch: patch => electronIpcRenderer.invoke<IpcAppStatePatchArgs, IpcAppStatePatchRes>(ipcAppStatePatchChannel, patch),
    onRemotePatch: listener => electronIpcRenderer.on<IpcAppStateRemotePatchArgs>(ipcAppStateRemotePatchChannel, listener),
    onFlushRequest: flush => electronIpcRenderer.on<IpcAppStateFlushRequestArgs>(ipcAppStateFlushRequestChannel, requestId => {
      flush()
        .catch(() => undefined)
        .finally(() => electronIpcRenderer.invoke<IpcAppStateFlushDoneArgs, IpcAppStateFlushDoneRes>(ipcAppStateFlushDoneChannel, requestId));
    }),
  }
}
