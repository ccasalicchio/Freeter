/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  IpcFocusProjectWindowArgs, ipcFocusProjectWindowChannel, IpcFocusProjectWindowRes,
  IpcGetOtherWindowsProjectsArgs, ipcGetOtherWindowsProjectsChannel, IpcGetOtherWindowsProjectsRes,
  IpcGetWindowInfoArgs, ipcGetWindowInfoChannel, IpcGetWindowInfoRes,
  IpcOpenProjectWindowArgs, ipcOpenProjectWindowChannel, IpcOpenProjectWindowRes,
  IpcSetWindowProjectArgs, ipcSetWindowProjectChannel, IpcSetWindowProjectRes,
} from '@common/ipc/channels';
import { WindowInfo } from '@common/base/windowInfo';

export interface WindowsControllerDeps {
  getWindowInfo: (webContentsId: number) => WindowInfo;
  openProjectWindow: (projectId: string, candidateProjectIds: readonly string[]) => Promise<boolean>;
  setWindowProject: (webContentsId: number, projectId: string, projectName: string) => void;
  focusProjectWindow: (projectId: string, exceptWebContentsId: number) => boolean;
  getOtherWindowsProjects: (exceptWebContentsId: number) => string[];
}

const isString = (v: unknown): v is string => typeof v === 'string';
const maxNameLength = 200;

/** Freeter windows (T020): window info, open/focus project windows */
export function createWindowsControllers(deps: WindowsControllerDeps): [
  Controller<IpcGetWindowInfoArgs, IpcGetWindowInfoRes>,
  Controller<IpcOpenProjectWindowArgs, IpcOpenProjectWindowRes>,
  Controller<IpcSetWindowProjectArgs, IpcSetWindowProjectRes>,
  Controller<IpcFocusProjectWindowArgs, IpcFocusProjectWindowRes>,
  Controller<IpcGetOtherWindowsProjectsArgs, IpcGetOtherWindowsProjectsRes>,
] {
  return [{
    channel: ipcGetWindowInfoChannel,
    handle: async (event) => deps.getWindowInfo(event.sender.id ?? -1)
  }, {
    channel: ipcOpenProjectWindowChannel,
    handle: async (_event, projectId, candidateProjectIds) => {
      if (!isString(projectId) || !Array.isArray(candidateProjectIds) || !candidateProjectIds.every(isString)) {
        return false;
      }
      return deps.openProjectWindow(projectId, candidateProjectIds);
    }
  }, {
    channel: ipcSetWindowProjectChannel,
    handle: async (event, projectId, projectName) => {
      if (isString(projectId) && isString(projectName)) {
        deps.setWindowProject(event.sender.id ?? -1, projectId, projectName.slice(0, maxNameLength));
      }
    }
  }, {
    channel: ipcFocusProjectWindowChannel,
    handle: async (event, projectId) => isString(projectId) && projectId !== '' && deps.focusProjectWindow(projectId, event.sender.id ?? -1)
  }, {
    channel: ipcGetOtherWindowsProjectsChannel,
    handle: async (event) => deps.getOtherWindowsProjects(event.sender.id ?? -1)
  }]
}
