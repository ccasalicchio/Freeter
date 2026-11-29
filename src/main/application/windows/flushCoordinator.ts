/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

interface Deps {
  /** sends a flush request to the window's renderer; false when the window is gone */
  send: (windowId: number, requestId: number) => boolean;
  timeoutMs: number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

/**
 * Asks renderers to send their pending app-state patch now (T020) and waits
 * until each answered, or the timeout passed (a hung renderer can't block a
 * window close, a reload or quitting).
 */
export function createFlushCoordinator({ send, timeoutMs, setTimeout, clearTimeout }: Deps) {
  let nextRequestId = 1;
  const pending = new Map<number, () => void>();

  function flushOne(windowId: number): Promise<void> {
    return new Promise<void>(resolve => {
      const requestId = nextRequestId++;
      let timer: unknown = undefined;
      const done = () => {
        if (pending.delete(requestId)) {
          clearTimeout(timer);
          resolve();
        }
      };
      pending.set(requestId, done);
      timer = setTimeout(done, timeoutMs);
      if (!send(windowId, requestId)) {
        done();
      }
    });
  }

  return {
    flush: async (windowIds: number[]): Promise<void> => {
      await Promise.all(windowIds.map(flushOne));
    },
    /** a renderer answered a flush request */
    done: (requestId: number): void => {
      pending.get(requestId)?.();
    },
    pendingCount: () => pending.size,
  }
}

export type FlushCoordinator = ReturnType<typeof createFlushCoordinator>;
