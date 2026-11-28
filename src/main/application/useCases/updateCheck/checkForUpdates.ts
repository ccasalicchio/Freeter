/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReleasesFetchOutcome, ReleasesProvider } from '@/application/interfaces/releasesProvider';
import { resolveIncludePrereleases, selectAvailableUpdate, UpdateCheckResult } from '@common/base/updateCheck';

type Deps = {
  releasesProvider: ReleasesProvider;
  appVersion: string;
  log: (level: 'info' | 'warn', message: string) => void;
  now?: () => number;
  /** repeated checks within this window reuse the last API response */
  minFetchIntervalMs?: number;
}

/**
 * Notify-only update check. Throttles the network (one request per
 * `minFetchIntervalMs`, concurrent callers share the in-flight request),
 * backs off until the rate-limit reset after a 403/429, and keeps the last
 * result for `getLastResult` (no network). Logs the outcome only: versions
 * and the failure kind, never response bodies or headers.
 */
export function createCheckForUpdatesUseCase({
  releasesProvider,
  appVersion,
  log,
  now = Date.now,
  minFetchIntervalMs = 60 * 1000,
}: Deps) {
  let lastFetch: { at: number; releases: unknown } | null = null;
  let blockedUntil = 0;
  let inFlight: Promise<ReleasesFetchOutcome> | null = null;
  let lastResult: UpdateCheckResult | null = null;

  async function getReleases(): Promise<ReleasesFetchOutcome> {
    const t = now();
    if (t < blockedUntil) {
      return { kind: 'rate-limited', retryAt: blockedUntil };
    }
    if (lastFetch && t - lastFetch.at < minFetchIntervalMs) {
      return { kind: 'ok', releases: lastFetch.releases };
    }
    if (!inFlight) {
      inFlight = releasesProvider.fetchReleases().then(outcome => {
        if (outcome.kind === 'ok') {
          lastFetch = { at: now(), releases: outcome.releases };
        } else if (outcome.kind === 'rate-limited') {
          blockedUntil = outcome.retryAt;
        }
        return outcome;
      }).finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  async function checkForUpdates(includePrereleasesSetting: boolean | null): Promise<UpdateCheckResult> {
    const includePrereleases = resolveIncludePrereleases(includePrereleasesSetting, appVersion);
    const channel = includePrereleases ? 'pre-releases' : 'stable';
    const outcome = await getReleases();
    const checkedAt = now();
    let result: UpdateCheckResult;
    if (outcome.kind === 'ok') {
      const update = selectAvailableUpdate(outcome.releases, includePrereleases, appVersion);
      if (update) {
        result = { status: 'update-available', currentVersion: appVersion, checkedAt, update };
        log('info', `update check: ${update.version} available (current ${appVersion}, channel ${channel})`);
      } else {
        result = { status: 'up-to-date', currentVersion: appVersion, checkedAt };
        log('info', `update check: up to date (current ${appVersion}, channel ${channel})`);
      }
    } else if (outcome.kind === 'rate-limited') {
      result = { status: 'error', currentVersion: appVersion, checkedAt, reason: 'rate-limited', retryAt: outcome.retryAt };
      log('warn', `update check: GitHub rate limit, retry after ${new Date(outcome.retryAt).toISOString()}`);
    } else {
      result = { status: 'error', currentVersion: appVersion, checkedAt, reason: outcome.kind };
      log('warn', `update check failed: ${outcome.kind}${outcome.kind === 'http' ? ` ${outcome.status}` : ''}`);
    }
    // a failed check keeps showing an update found earlier
    if (!(result.status === 'error' && lastResult?.status === 'update-available')) {
      lastResult = result;
    }
    return result;
  }

  return {
    checkForUpdates,
    getLastResult: () => lastResult,
  }
}

export type CheckForUpdatesUseCase = ReturnType<typeof createCheckForUpdatesUseCase>;
