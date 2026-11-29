/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** Outcome of one GitHub Releases API request. Never throws. */
export type ReleasesFetchOutcome =
  | { kind: 'ok'; releases: unknown }
  /** 403/429 rate limit; retryAt: epoch ms after which a retry may succeed */
  | { kind: 'rate-limited'; retryAt: number }
  | { kind: 'timeout' }
  | { kind: 'network' }
  | { kind: 'http'; status: number }
  | { kind: 'invalid-response' };

export interface ReleasesProvider {
  fetchReleases(): Promise<ReleasesFetchOutcome>;
}
