/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReleasesFetchOutcome, ReleasesProvider } from '@/application/interfaces/releasesProvider';

type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; signal: AbortSignal; redirect: 'follow' | 'error'; credentials: 'omit' }) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

type Deps = {
  /**
   * in the app: `fetch` of a dedicated in-memory session (system proxy, but
   * no cookies or handlers of the app sessions); a mock in tests
   */
  fetch: FetchFn;
  url: string;
  /** `Freeter/<version>`: no user or machine identifiers */
  userAgent: string;
  timeoutMs?: number;
  /** response bodies above this are refused */
  maxBytes?: number;
  now?: () => number;
}

const minRetryMs = 60 * 1000;
const maxRetryMs = 2 * 60 * 60 * 1000;

/**
 * Unauthenticated `GET /repos/{owner}/{repo}/releases`. Maps every failure
 * mode to a typed outcome; honours GitHub's rate-limit headers
 * (`x-ratelimit-remaining`/`x-ratelimit-reset`, `retry-after`).
 */
export function createGithubReleasesProvider({
  fetch,
  url,
  userAgent,
  timeoutMs = 15000,
  maxBytes = 2 * 1024 * 1024,
  now = Date.now,
}: Deps): ReleasesProvider {
  function retryAtFrom(headers: { get(name: string): string | null }): number {
    const t = now();
    const retryAfter = Number(headers.get('retry-after'));
    const reset = Number(headers.get('x-ratelimit-reset'));
    let at = t + minRetryMs;
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      at = t + retryAfter * 1000;
    } else if (Number.isFinite(reset) && reset > 0) {
      at = reset * 1000;
    }
    return Math.min(Math.max(at, t + minRetryMs), t + maxRetryMs);
  }

  return {
    fetchReleases: async (): Promise<ReleasesFetchOutcome> => {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: {
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': userAgent,
          },
          signal: controller.signal,
          redirect: 'follow',
          // never send cookies/auth, even if a session had any
          credentials: 'omit',
        });
        const { status, headers } = res;
        if (status === 429 || (status === 403 && (headers.get('x-ratelimit-remaining') === '0' || headers.get('retry-after') !== null))) {
          return { kind: 'rate-limited', retryAt: retryAtFrom(headers) };
        }
        if (status === 404) {
          // no releases published (yet): nothing to update to
          return { kind: 'ok', releases: [] };
        }
        if (status < 200 || status >= 300) {
          return { kind: 'http', status };
        }
        const len = Number(headers.get('content-length'));
        if (Number.isFinite(len) && len > maxBytes) {
          return { kind: 'invalid-response' };
        }
        const text = await res.text();
        if (text.length > maxBytes) {
          return { kind: 'invalid-response' };
        }
        let releases: unknown;
        try {
          releases = JSON.parse(text);
        } catch {
          return { kind: 'invalid-response' };
        }
        if (!Array.isArray(releases)) {
          return { kind: 'invalid-response' };
        }
        return { kind: 'ok', releases };
      } catch {
        return timedOut ? { kind: 'timeout' } : { kind: 'network' };
      } finally {
        clearTimeout(timer);
      }
    }
  }
}
