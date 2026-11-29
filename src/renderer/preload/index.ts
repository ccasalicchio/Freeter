/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { RendererGlobals } from '@/infra/interfaces/globals';
import { MainApi } from '@/infra/interfaces/mainApi';
import { contextBridge, ipcRenderer as electronIpcRenderer } from 'electron';
import { createPreloadMainApi } from '@/preload/mainApi';

const mainApi: MainApi = createPreloadMainApi(electronIpcRenderer);

let apiRequested = false;

const globals: RendererGlobals = {
  /**
   * For security reasons the MainApi object should not be stored in the global window object,
   * which can be accessed by any code running in the renderer process.
   * This function returns the MainApi object only once, to turn it into an isolated dependency
   * and make it unaccessible as a global var.
   */
  getMainApiOnce: () => {
    if (!apiRequested) {
      apiRequested = true;
      return mainApi;
    }
    return undefined;
  }
}

contextBridge.exposeInMainWorld('freeter', globals);
