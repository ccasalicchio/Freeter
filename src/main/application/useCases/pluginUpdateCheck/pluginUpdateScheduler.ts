/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginUpdateInfo, PluginUpdatesStatus } from '@common/base/plugin';

type Deps = {
  /** the npm plugins with a newer `latest` (no request when none is installed from npm) */
  check: () => Promise<PluginUpdateInfo[]>;
  onResult: (status: PluginUpdatesStatus) => void;
  /** first automatic check after app start */
  initialDelayMs?: number;
  intervalMs?: number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Automatic plugin update checks (Settings > General > Updates, "Check
 * plugins for updates"): once shortly after start, then every `intervalMs`,
 * like the app's own update check (updateCheckScheduler). Notify only: the
 * result is a list shown in Settings > Plugins; updating stays the manual
 * Update button (which re-verifies, re-asks consent and never downgrades).
 */
export function createPluginUpdateScheduler({
  check,
  onResult,
  initialDelayMs = 30 * 1000,
  intervalMs = 12 * 60 * 60 * 1000,
  now = Date.now,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
}: Deps) {
  let enabled = false;
  let timer: unknown = null;
  let lastAutoCheckAt: number | null = null;
  let lastStatus: PluginUpdatesStatus | null = null;

  function clear() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  async function runCheck() {
    timer = null;
    if (!enabled) {
      return;
    }
    lastAutoCheckAt = now();
    try {
      lastStatus = { checkedAt: now(), updates: await check() };
      onResult(lastStatus);
    } catch {
      // keep the schedule going regardless
    }
  }

  function schedule() {
    clear();
    if (!enabled) {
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
    configure(checkPlugins: boolean) {
      enabled = checkPlugins;
      schedule();
    },
    getStatus: () => lastStatus,
    dispose: clear,
  }
}

export type PluginUpdateScheduler = ReturnType<typeof createPluginUpdateScheduler>;
