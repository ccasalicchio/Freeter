/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AvailableUpdate, UpdateCheckResult } from '@common/base/updateCheck';

export interface UpdateCheckState {
  /** a manual "Check now" is running */
  checking: boolean;
  /** the latest result (success or error) */
  lastResult: UpdateCheckResult | null;
  /**
   * the newest update found by the last successful check; kept through a
   * later failed check, cleared by an up-to-date result
   */
  availableUpdate: AvailableUpdate | null;
}

export function createUpdateCheckState(): UpdateCheckState {
  return { checking: false, lastResult: null, availableUpdate: null };
}

/** Applies a check result to the state (pure). */
export function applyUpdateCheckResult(state: UpdateCheckState, result: UpdateCheckResult): UpdateCheckState {
  return {
    ...state,
    lastResult: result,
    availableUpdate: result.status === 'update-available'
      ? result.update
      : result.status === 'up-to-date' ? null : state.availableUpdate,
  };
}

/** Human-readable status line for Settings → General. */
export function describeUpdateCheckResult(result: UpdateCheckResult | null, checking: boolean, now: number = Date.now()): string {
  if (checking) {
    return 'Checking for updates…';
  }
  if (!result) {
    return 'Not checked yet.';
  }
  if (result.status === 'update-available') {
    return `Freeter ${result.update.version} is available (you have ${result.currentVersion}).`;
  }
  if (result.status === 'up-to-date') {
    return `You have the latest version (${result.currentVersion}).`;
  }
  if (result.reason === 'rate-limited') {
    const mins = result.retryAt ? Math.max(1, Math.ceil((result.retryAt - now) / 60000)) : 0;
    return `GitHub is rate-limiting update checks${mins ? `; try again in ${mins} min` : ''}.`;
  }
  if (result.reason === 'timeout') {
    return 'The update check timed out.';
  }
  if (result.reason === 'network') {
    return 'Could not reach GitHub to check for updates.';
  }
  return 'The update check failed.';
}
