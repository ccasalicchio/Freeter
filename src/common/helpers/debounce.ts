/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export type DebouncedFunc<TArgs extends unknown[] = unknown[]> = (
  (...args: TArgs) => void
) & {
  cancel: () => void;
  /** Runs the pending call now (if any); resolves when it has finished */
  flush: () => Promise<void>;
}

/**
 * Pending debounced calls of this JS context. A window that is about to close,
 * reload or quit runs them all (flushPendingDebounced), so e.g. a note's
 * 3 s-debounced save isn't lost when a secondary window is closed right after
 * typing.
 */
const pending = new Set<() => Promise<void>>();

export async function flushPendingDebounced(): Promise<void> {
  const flushers = Array.from(pending);
  await Promise.allSettled(flushers.map(f => f()));
}

export function debounce<TArgs extends unknown[] = unknown[]>(
  func: (...args: TArgs) => unknown,
  msec: number
) {
  let timer: ReturnType<typeof setTimeout>;
  let pendingArgs: TArgs | null = null;
  const run = async () => {
    clearTimeout(timer);
    pending.delete(run);
    if (pendingArgs === null) {
      return;
    }
    const args = pendingArgs;
    pendingArgs = null;
    await func(...args);
  };
  const debouncedFunc: DebouncedFunc<TArgs> = (...args) => {
    clearTimeout(timer);
    pendingArgs = args;
    pending.add(run);
    timer = setTimeout(() => { void run(); }, msec);
  };

  debouncedFunc.cancel = () => {
    clearTimeout(timer);
    pendingArgs = null;
    pending.delete(run);
  };
  debouncedFunc.flush = run;

  return debouncedFunc;
}
