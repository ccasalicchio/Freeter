/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { UpdateCheckConfig, UpdateCheckResult } from '@common/base/updateCheck';

type Deps = {
  check: (includePrereleases: boolean | null) => Promise<UpdateCheckResult>;
  onResult: (result: UpdateCheckResult) => void;
  /** first automatic check after app start */
  initialDelayMs?: number;
  intervalMs?: number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Automatic update checks: once shortly after start, then every
 * `intervalMs`. Lives in main so renderer reloads (e.g. after MCP edits)
 * re-applying the same config don't trigger extra requests: the next check
 * is computed from the last automatic one.
 */
export function createUpdateCheckScheduler({
  check,
  onResult,
  initialDelayMs = 60 * 1000,
  intervalMs = 6 * 60 * 60 * 1000,
  now = Date.now,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
}: Deps) {
  let config: UpdateCheckConfig | null = null;
  let timer: unknown = null;
  let lastAutoCheckAt: number | null = null;

  function clear() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  async function runCheck() {
    timer = null;
    if (!config?.checkAutomatically) {
      return;
    }
    lastAutoCheckAt = now();
    try {
      onResult(await check(config.includePrereleases));
    } catch {
      // the check never throws; keep the schedule going regardless
    }
  }

  function schedule() {
    clear();
    if (!config?.checkAutomatically) {
      return;
    }
    const delay = lastAutoCheckAt === null
      ? initialDelayMs
      : Math.max(lastAutoCheckAt + intervalMs - now(), initialDelayMs);
    timer = setTimer(() => {
      void runCheck().then(schedule);
    }, delay);
  }

  return {
    configure(newConfig: UpdateCheckConfig) {
      config = newConfig;
      schedule();
    },
    dispose: clear,
  }
}

export type UpdateCheckScheduler = ReturnType<typeof createUpdateCheckScheduler>;
