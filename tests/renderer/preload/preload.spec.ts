/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { EventEmitter } from 'node:events';
import type { RendererGlobals } from '@/infra/interfaces/globals';

const fakeIpcRenderer = new EventEmitter();
const exposed: Record<string, unknown> = {};

vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: vi.fn(),
    send: vi.fn(),
    on: (channel: string, l: (...args: unknown[]) => void) => fakeIpcRenderer.on(channel, l),
    once: (channel: string, l: (...args: unknown[]) => void) => fakeIpcRenderer.once(channel, l),
    removeListener: (channel: string, l: (...args: unknown[]) => void) => fakeIpcRenderer.removeListener(channel, l),
  },
  contextBridge: {
    exposeInMainWorld: (key: string, api: unknown) => { exposed[key] = api; }
  }
}));

async function getApi() {
  await import('@/preload/index');
  const api = (exposed['freeter'] as RendererGlobals).getMainApiOnce();
  if (!api) {
    throw new Error('no api');
  }
  return api.electronIpcRenderer;
}

const fakeEvent = {};

describe('preload MainApi (B009)', () => {
  let ipc: Awaited<ReturnType<typeof getApi>>;
  beforeAll(async () => {
    ipc = await getApi();
  })
  afterEach(() => fakeIpcRenderer.removeAllListeners());

  it('forwards messages without the Electron event', () => {
    const listener = vi.fn();
    ipc.on('chan', listener);
    fakeIpcRenderer.emit('chan', fakeEvent, 1, 'a');
    expect(listener).toHaveBeenCalledWith(1, 'a');
  })

  it('removeListener unregisters the listener from ipcRenderer', () => {
    const listener = vi.fn();
    ipc.on('chan', listener);
    expect(fakeIpcRenderer.listenerCount('chan')).toBe(1);

    ipc.removeListener('chan', listener);

    expect(fakeIpcRenderer.listenerCount('chan')).toBe(0);
    fakeIpcRenderer.emit('chan', fakeEvent, 1);
    expect(listener).not.toHaveBeenCalled();
  })

  it('the function returned by on() unregisters the listener', () => {
    const listener = vi.fn();
    const unsubscribe = ipc.on('chan', listener);

    unsubscribe();
    unsubscribe(); // idempotent

    expect(fakeIpcRenderer.listenerCount('chan')).toBe(0);
  })

  it('does not leak listeners over repeated subscribe/unsubscribe cycles', () => {
    for (let i = 0; i < 50; i++) {
      const listener = () => undefined;
      ipc.on('chan', listener);
      ipc.removeListener('chan', listener);
    }
    expect(fakeIpcRenderer.listenerCount('chan')).toBe(0);
  })

  it('removes a listener from one channel only, when it is registered on two', () => {
    const listener = vi.fn();
    ipc.on('chan-a', listener);
    ipc.on('chan-b', listener);

    ipc.removeListener('chan-a', listener);

    expect(fakeIpcRenderer.listenerCount('chan-a')).toBe(0);
    expect(fakeIpcRenderer.listenerCount('chan-b')).toBe(1);
  })

  it('removeListener cancels a pending once() listener', () => {
    const listener = vi.fn();
    ipc.once('chan', listener);
    ipc.removeListener('chan', listener);
    fakeIpcRenderer.emit('chan', fakeEvent, 1);
    expect(listener).not.toHaveBeenCalled();
    expect(fakeIpcRenderer.listenerCount('chan')).toBe(0);
  })

  it('does not hand out the real ipcRenderer from on()', () => {
    const res = ipc.on('chan', () => undefined) as unknown;
    expect(typeof res).toBe('function');
    expect(res).not.toHaveProperty('send');
  })
})
