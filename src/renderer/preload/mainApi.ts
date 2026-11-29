/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MainApi } from '@/infra/interfaces/mainApi';
import type { IpcRenderer, IpcRendererEvent } from 'electron';

type IpcRendererListener = (...args: unknown[]) => void;
type ElectronIpcRendererListener = (event: IpcRendererEvent, ...args: unknown[]) => void;

export type PreloadIpcRenderer = Pick<IpcRenderer, 'invoke' | 'on' | 'once' | 'removeListener' | 'send'>;

/**
 * Builds the MainApi exposed to the renderer through the context bridge.
 *
 * Listeners are wrapped to drop the Electron event (security: the event gives
 * access to ipcRenderer). `on`/`once` return an unsubscribe function that
 * removes exactly the wrapper registered with Electron: that is the reliable
 * path, as functions crossing the context bridge arrive here as proxies, so
 * the renderer's function passed again to `removeListener` may not be the
 * same object (the renderer side, infra/mainApi, maps listeners to the
 * returned unsubscribe functions). `removeListener` by identity is kept for
 * callers in the same world (and tests), keyed per channel.
 */
export function createPreloadMainApi(ipcRenderer: PreloadIpcRenderer): MainApi {
  const wrappersByChannel = new Map<string, Map<IpcRendererListener, ElectronIpcRendererListener[]>>();

  const addWrapper = (channel: string, listener: IpcRendererListener, wrapper: ElectronIpcRendererListener) => {
    let byListener = wrappersByChannel.get(channel);
    if (!byListener) {
      byListener = new Map();
      wrappersByChannel.set(channel, byListener);
    }
    const wrappers = byListener.get(listener);
    if (wrappers) {
      wrappers.push(wrapper);
    } else {
      byListener.set(listener, [wrapper]);
    }
  }

  const takeWrapper = (channel: string, listener: IpcRendererListener, wrapper?: ElectronIpcRendererListener) => {
    const byListener = wrappersByChannel.get(channel);
    const wrappers = byListener?.get(listener);
    if (!byListener || !wrappers) {
      return undefined;
    }
    const idx = wrapper ? wrappers.indexOf(wrapper) : wrappers.length - 1;
    if (idx < 0) {
      return undefined;
    }
    const [taken] = wrappers.splice(idx, 1);
    if (wrappers.length === 0) {
      byListener.delete(listener);
      if (byListener.size === 0) {
        wrappersByChannel.delete(channel);
      }
    }
    return taken;
  }

  const api: MainApi['electronIpcRenderer'] = {
    invoke: ((channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args)) as MainApi['electronIpcRenderer']['invoke'],

    // the Electron event is dropped; returns an unsubscribe function (never the real ipcRenderer)
    on: ((channel: string, listener: IpcRendererListener) => {
      const wrapper: ElectronIpcRendererListener = (_, ...args) => listener(...args);
      addWrapper(channel, listener, wrapper);
      ipcRenderer.on(channel, wrapper);
      let subscribed = true;
      return () => {
        if (subscribed) {
          subscribed = false;
          takeWrapper(channel, listener, wrapper);
          ipcRenderer.removeListener(channel, wrapper);
        }
      };
    }) as MainApi['electronIpcRenderer']['on'],

    once: ((channel: string, listener: IpcRendererListener) => {
      const wrapper: ElectronIpcRendererListener = (_, ...args) => {
        takeWrapper(channel, listener, wrapper);
        listener(...args);
      };
      addWrapper(channel, listener, wrapper);
      ipcRenderer.once(channel, wrapper);
      return () => {
        if (takeWrapper(channel, listener, wrapper)) {
          ipcRenderer.removeListener(channel, wrapper);
        }
      };
    }) as MainApi['electronIpcRenderer']['once'],

    removeListener: ((channel: string, listener: IpcRendererListener) => {
      const wrapper = takeWrapper(channel, listener);
      if (wrapper) {
        ipcRenderer.removeListener(channel, wrapper);
      }
      return api;
    }) as MainApi['electronIpcRenderer']['removeListener'],

    send: ((channel: string, ...args: unknown[]) => ipcRenderer.send(channel, ...args)) as MainApi['electronIpcRenderer']['send'],
  }

  return { electronIpcRenderer: api };
}
