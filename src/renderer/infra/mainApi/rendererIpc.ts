/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MainApi } from '@/infra/interfaces/mainApi';

type Ipc = MainApi['electronIpcRenderer'];
type AnyListener = (...args: never[]) => void;

/**
 * Renderer-world wrapper of the preload's ipc api (B009). Functions crossing
 * the context bridge are proxied, so `removeListener(ch, fn)` can't rely on
 * the preload seeing the same `fn` object it got in `on(ch, fn)`. Here, in the
 * renderer world, identity is real: listeners are mapped to the unsubscribe
 * functions the preload returned, and `removeListener` calls those.
 */
export function createRendererIpc(ipc: Ipc): Ipc {
  const unsubsByChannel = new Map<string, Map<AnyListener, (() => void)[]>>();

  const add = (channel: string, listener: AnyListener, unsub: () => void) => {
    let byListener = unsubsByChannel.get(channel);
    if (!byListener) {
      byListener = new Map();
      unsubsByChannel.set(channel, byListener);
    }
    byListener.set(listener, [...(byListener.get(listener) ?? []), unsub]);
  }
  const remove = (channel: string, listener: AnyListener, unsub?: () => void) => {
    const byListener = unsubsByChannel.get(channel);
    const unsubs = byListener?.get(listener);
    if (!byListener || !unsubs) {
      return undefined;
    }
    const idx = unsub ? unsubs.indexOf(unsub) : unsubs.length - 1;
    if (idx < 0) {
      return undefined;
    }
    const [taken] = unsubs.splice(idx, 1);
    if (unsubs.length === 0) {
      byListener.delete(listener);
      if (byListener.size === 0) {
        unsubsByChannel.delete(channel);
      }
    }
    return taken;
  }
  const subscribe = (kind: 'on' | 'once', channel: string, listener: AnyListener) => {
    let unsub: () => void = () => undefined;
    const onceListener = kind === 'once'
      ? ((...args: never[]) => { remove(channel, listener, unsub); listener(...args); })
      : listener;
    const preloadUnsub = ipc[kind](channel, onceListener);
    unsub = () => {
      remove(channel, listener, unsub);
      preloadUnsub();
    };
    add(channel, listener, unsub);
    return unsub;
  }

  const wrapped: Ipc = {
    invoke: ((channel: string, ...args: unknown[]) => ipc.invoke(channel, ...args)) as Ipc['invoke'],
    send: ((channel: string, ...args: unknown[]) => ipc.send(channel, ...args)) as Ipc['send'],
    on: ((channel: string, listener: AnyListener) => subscribe('on', channel, listener)) as Ipc['on'],
    once: ((channel: string, listener: AnyListener) => subscribe('once', channel, listener)) as Ipc['once'],
    removeListener: ((channel: string, listener: AnyListener) => {
      remove(channel, listener)?.();
      return wrapped;
    }) as Ipc['removeListener'],
  }
  return wrapped;
}
