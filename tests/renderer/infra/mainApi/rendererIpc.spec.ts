/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { EventEmitter } from 'node:events';
import { createRendererIpc } from '@/infra/mainApi/rendererIpc';
import { createPreloadMainApi, PreloadIpcRenderer } from '@/preload/mainApi';
import { MainApi } from '@/infra/interfaces/mainApi';

type Ipc = MainApi['electronIpcRenderer'];

/**
 * Simulates the context bridge: every function argument crossing it arrives
 * on the other side as a NEW proxy, so identity is not preserved.
 */
function bridge(api: Ipc): Ipc {
  const proxyArgs = (args: unknown[]) => args.map(a => typeof a === 'function' ? (...xs: unknown[]) => (a as (...ys: unknown[]) => unknown)(...xs) : a);
  return {
    invoke: ((...args: unknown[]) => (api.invoke as (...ys: unknown[]) => unknown)(...proxyArgs(args))) as Ipc['invoke'],
    send: ((...args: unknown[]) => (api.send as (...ys: unknown[]) => unknown)(...proxyArgs(args))) as Ipc['send'],
    on: ((...args: unknown[]) => (api.on as (...ys: unknown[]) => unknown)(...proxyArgs(args))) as Ipc['on'],
    once: ((...args: unknown[]) => (api.once as (...ys: unknown[]) => unknown)(...proxyArgs(args))) as Ipc['once'],
    removeListener: ((...args: unknown[]) => (api.removeListener as (...ys: unknown[]) => unknown)(...proxyArgs(args))) as Ipc['removeListener'],
  }
}

function setup() {
  const emitter = new EventEmitter();
  const electronIpc = {
    invoke: vi.fn(),
    send: vi.fn(),
    on: (ch: string, l: (...args: unknown[]) => void) => emitter.on(ch, l),
    once: (ch: string, l: (...args: unknown[]) => void) => emitter.once(ch, l),
    removeListener: (ch: string, l: (...args: unknown[]) => void) => emitter.removeListener(ch, l),
  } as unknown as PreloadIpcRenderer;
  const preloadApi = createPreloadMainApi(electronIpc).electronIpcRenderer;
  const ipc = createRendererIpc(bridge(preloadApi));
  return { emitter, ipc, preloadApi };
}

describe('renderer ipc wrapper (B009)', () => {
  it('preload removeListener alone misses when identity is lost over the bridge', () => {
    const { emitter, preloadApi } = setup();
    const bridged = bridge(preloadApi);
    const listener = () => undefined;
    bridged.on('chan', listener);
    bridged.removeListener('chan', listener);
    // this is why the renderer-world wrapper exists
    expect(emitter.listenerCount('chan')).toBe(1);
  })

  it('removeListener unregisters across the bridge', () => {
    const { emitter, ipc } = setup();
    const listener = vi.fn();
    ipc.on('chan', listener);
    emitter.emit('chan', {}, 'x');
    expect(listener).toHaveBeenCalledWith('x');

    ipc.removeListener('chan', listener);

    expect(emitter.listenerCount('chan')).toBe(0);
  })

  it('the returned unsubscribe unregisters, and is idempotent', () => {
    const { emitter, ipc } = setup();
    const unsub = ipc.on('chan', () => undefined);
    unsub();
    unsub();
    expect(emitter.listenerCount('chan')).toBe(0);
  })

  it('no leak over many subscribe/unsubscribe cycles', () => {
    const { emitter, ipc } = setup();
    for (let i = 0; i < 100; i++) {
      const l = () => undefined;
      ipc.on('chan', l);
      ipc.removeListener('chan', l);
    }
    expect(emitter.listenerCount('chan')).toBe(0);
  })

  it('once: fires once, and can be removed before firing', () => {
    const { emitter, ipc } = setup();
    const a = vi.fn();
    ipc.once('chan', a);
    emitter.emit('chan', {}, 1);
    emitter.emit('chan', {}, 2);
    expect(a).toHaveBeenCalledTimes(1);

    const b = vi.fn();
    ipc.once('chan', b);
    ipc.removeListener('chan', b);
    emitter.emit('chan', {}, 3);
    expect(b).not.toHaveBeenCalled();
    expect(emitter.listenerCount('chan')).toBe(0);
  })

  it('removing a listener on one channel keeps it on another', () => {
    const { emitter, ipc } = setup();
    const l = vi.fn();
    ipc.on('a', l);
    ipc.on('b', l);
    ipc.removeListener('a', l);
    expect(emitter.listenerCount('a')).toBe(0);
    expect(emitter.listenerCount('b')).toBe(1);
  })
})
