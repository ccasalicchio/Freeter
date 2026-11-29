/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcFocusProjectWindowArgs, ipcFocusProjectWindowChannel, IpcFocusProjectWindowRes,
  IpcGetOtherWindowsProjectsArgs, ipcGetOtherWindowsProjectsChannel, IpcGetOtherWindowsProjectsRes,
  IpcGetWindowInfoArgs, ipcGetWindowInfoChannel, IpcGetWindowInfoRes,
  IpcOpenProjectWindowArgs, ipcOpenProjectWindowChannel, IpcOpenProjectWindowRes,
  IpcSetWindowProjectArgs, ipcSetWindowProjectChannel, IpcSetWindowProjectRes,
  IpcWidgetDataChangedArgs, ipcWidgetDataChangedChannel,
} from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { WindowProvider } from '@/application/interfaces/windowProvider';

export function createWindowProvider(): WindowProvider {
  return {
    getWindowInfo: () => electronIpcRenderer.invoke<IpcGetWindowInfoArgs, IpcGetWindowInfoRes>(ipcGetWindowInfoChannel),
    openProjectWindow: (projectId, candidateProjectIds) =>
      electronIpcRenderer.invoke<IpcOpenProjectWindowArgs, IpcOpenProjectWindowRes>(ipcOpenProjectWindowChannel, projectId, candidateProjectIds),
    setWindowProject: (projectId, projectName) =>
      electronIpcRenderer.invoke<IpcSetWindowProjectArgs, IpcSetWindowProjectRes>(ipcSetWindowProjectChannel, projectId, projectName),
    focusProjectWindow: projectId => electronIpcRenderer.invoke<IpcFocusProjectWindowArgs, IpcFocusProjectWindowRes>(ipcFocusProjectWindowChannel, projectId),
    getOtherWindowsProjects: () => electronIpcRenderer.invoke<IpcGetOtherWindowsProjectsArgs, IpcGetOtherWindowsProjectsRes>(ipcGetOtherWindowsProjectsChannel),
    onWidgetDataChanged: listener => electronIpcRenderer.on<IpcWidgetDataChangedArgs>(ipcWidgetDataChangedChannel, listener),
    closeWindow: () => window.close(),
  }
}
