/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createGithubReleasesProvider } from '@/infra/releasesProvider/githubReleasesProvider';

type MockRes = { status: number; headers?: Record<string, string>; body?: string };

function mockFetch(res: MockRes | (() => Promise<never>)) {
  return jest.fn(async (_url: string, _init: { method: string; headers: Record<string, string>; signal: AbortSignal }) => {
    if (typeof res === 'function') {
      return res();
    }
    const headers = new Map(Object.entries(res.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return {
      status: res.status,
      headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null },
      text: async () => res.body ?? '',
    };
  });
}

const now = 1_800_000_000_000;
const url = 'https://api.github.com/repos/ccasalicchio/Freeter/releases?per_page=20';

function setup(res: Parameters<typeof mockFetch>[0], opts: { timeoutMs?: number; maxBytes?: number } = {}) {
  const fetch = mockFetch(res);
  const provider = createGithubReleasesProvider({ fetch, url, userAgent: 'Freeter/3.0.0-alpha.1', now: () => now, ...opts });
  return { fetch, provider };
}

describe('githubReleasesProvider', () => {
  it('sends an unauthenticated GET with the Freeter user agent', async () => {
    const { fetch, provider } = setup({ status: 200, body: '[]' });
    await provider.fetchReleases();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetch.mock.calls[0];
    expect(calledUrl).toBe(url);
    expect(init.method).toBe('GET');
    expect((init as { credentials?: string }).credentials).toBe('omit');
    expect(init.headers['User-Agent']).toBe('Freeter/3.0.0-alpha.1');
    expect(init.headers['Accept']).toBe('application/vnd.github+json');
    expect(Object.keys(init.headers).map(k => k.toLowerCase())).not.toContain('authorization');
    expect(Object.keys(init.headers).map(k => k.toLowerCase())).not.toContain('cookie');
  })

  it('returns the parsed list on 200', async () => {
    const { provider } = setup({ status: 200, body: '[{"tag_name":"v3.0.0"}]' });
    expect(await provider.fetchReleases()).toEqual({ kind: 'ok', releases: [{ tag_name: 'v3.0.0' }] });
  })

  it('treats 404 (no releases yet) as an empty list', async () => {
    const { provider } = setup({ status: 404, body: '{"message":"Not Found"}' });
    expect(await provider.fetchReleases()).toEqual({ kind: 'ok', releases: [] });
  })

  it('maps a 403 with x-ratelimit-remaining 0 to rate-limited until the reset time', async () => {
    const reset = Math.floor(now / 1000) + 1200;
    const { provider } = setup({ status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } });
    expect(await provider.fetchReleases()).toEqual({ kind: 'rate-limited', retryAt: reset * 1000 });
  })

  it('maps a 429 with retry-after to rate-limited', async () => {
    const { provider } = setup({ status: 429, headers: { 'retry-after': '300' } });
    expect(await provider.fetchReleases()).toEqual({ kind: 'rate-limited', retryAt: now + 300_000 });
  })

  it('waits at least a minute, and at most two hours, after a rate limit', async () => {
    const { provider } = setup({ status: 429 });
    expect(await provider.fetchReleases()).toEqual({ kind: 'rate-limited', retryAt: now + 60_000 });
    const { provider: p2 } = setup({ status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(now / 1000) + 99999) } });
    expect(await p2.fetchReleases()).toEqual({ kind: 'rate-limited', retryAt: now + 2 * 60 * 60 * 1000 });
  })

  it('maps a 403 without rate-limit headers, and 5xx, to http errors', async () => {
    expect(await setup({ status: 403 }).provider.fetchReleases()).toEqual({ kind: 'http', status: 403 });
    expect(await setup({ status: 502 }).provider.fetchReleases()).toEqual({ kind: 'http', status: 502 });
  })

  it('refuses invalid JSON, non-list JSON and oversized bodies', async () => {
    expect(await setup({ status: 200, body: '<html>' }).provider.fetchReleases()).toEqual({ kind: 'invalid-response' });
    expect(await setup({ status: 200, body: '{"a":1}' }).provider.fetchReleases()).toEqual({ kind: 'invalid-response' });
    expect(await setup({ status: 200, body: '[' + ' '.repeat(200) + ']' }, { maxBytes: 100 }).provider.fetchReleases()).toEqual({ kind: 'invalid-response' });
    expect(await setup({ status: 200, headers: { 'content-length': '999999999' }, body: '[]' }).provider.fetchReleases()).toEqual({ kind: 'invalid-response' });
  })

  it('maps a thrown fetch to a network error', async () => {
    const { provider } = setup(() => Promise.reject(new Error('getaddrinfo ENOTFOUND api.github.com')));
    expect(await provider.fetchReleases()).toEqual({ kind: 'network' });
  })

  it('aborts after the timeout and reports it', async () => {
    const fetch = jest.fn((_url: string, init: { signal: AbortSignal }) => new Promise<never>((_, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const provider = createGithubReleasesProvider({ fetch, url, userAgent: 'Freeter/x', timeoutMs: 20 });
    expect(await provider.fetchReleases()).toEqual({ kind: 'timeout' });
  })
})
