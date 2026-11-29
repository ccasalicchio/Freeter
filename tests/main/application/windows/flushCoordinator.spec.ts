/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { createFlushCoordinator } from '@/application/windows/flushCoordinator';

function setup(sendResult = true) {
  const sent: [number, number][] = [];
  const coordinator = createFlushCoordinator({
    send: (windowId, requestId) => { sent.push([windowId, requestId]); return sendResult; },
    timeoutMs: 1000,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: h => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
  return { coordinator, sent };
}

describe('flushCoordinator', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('resolves once every window answered', async () => {
    const { coordinator, sent } = setup();
    let done = false;
    const flushing = coordinator.flush([1, 2]).then(() => { done = true; });
    expect(sent.map(([w]) => w)).toEqual([1, 2]);
    coordinator.done(sent[0][1]);
    await Promise.resolve();
    expect(done).toBe(false);
    coordinator.done(sent[1][1]);
    await flushing;
    expect(done).toBe(true);
    expect(coordinator.pendingCount()).toBe(0);
  })

  it('a window that never answers times out', async () => {
    const { coordinator } = setup();
    const flushing = coordinator.flush([1]);
    vi.advanceTimersByTime(1000);
    await flushing;
    expect(coordinator.pendingCount()).toBe(0);
  })

  it('a window that is gone resolves at once', async () => {
    const { coordinator } = setup(false);
    await coordinator.flush([1]);
    expect(coordinator.pendingCount()).toBe(0);
  })

  it('ignores unknown and repeated answers', async () => {
    const { coordinator, sent } = setup();
    const flushing = coordinator.flush([1]);
    coordinator.done(12345);
    coordinator.done(sent[0][1]);
    coordinator.done(sent[0][1]);
    await flushing;
  })
})
