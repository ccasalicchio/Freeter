/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { HttpRequestConfig, HttpRequestOptions, HttpResponse } from '@common/base/http';
import {
  createPluginHttpBroker, filterResponseHeaders, headersForRedirect, isAllowedOriginEntry, matchAllowedOrigin,
  parseHttpManifestBlock, pluginHttpLimits, sanitizeRequestHeaders, validatePluginHttpRequest,
} from '@/infra/pluginProvider/pluginHttp';

const api = 'https://api.example.com';
const allowed = [api, 'https://cdn.example.org:8443'];

describe('isAllowedOriginEntry()', () => {
  it.each([
    'https://api.example.com',
    'https://cdn.example.org:8443',
    'https://xn--bcher-kva.example',
    'https://192.168.1.5:8123',
  ])('should accept the canonical https origin %s', o => {
    expect(isAllowedOriginEntry(o)).toBe(true);
  })

  it.each([
    ['a wildcard', 'https://*.example.com'],
    ['a trailing slash', 'https://api.example.com/'],
    ['a path', 'https://api.example.com/v1'],
    ['a query', 'https://api.example.com?x=1'],
    ['userinfo', 'https://user@api.example.com'],
    ['the default port spelled out', 'https://api.example.com:443'],
    ['uppercase', 'https://API.example.com'],
    ['a trailing dot', 'https://api.example.com.'],
    ['http', 'http://api.example.com'],
    ['ws', 'wss://api.example.com'],
    ['a unicode (non-punycode) IDN', 'https://bücher.example'],
    ['loopback http without the e2e policy', 'http://127.0.0.1:8080'],
    ['not a URL', 'api.example.com'],
    ['a file URL', 'file:///etc/passwd'],
    ['a data URL', 'data:text/plain,x'],
  ])('should refuse %s', (_name, o) => {
    expect(isAllowedOriginEntry(o)).toBe(false);
  })

  it('should refuse non-strings and overlong entries', () => {
    expect(isAllowedOriginEntry(42)).toBe(false);
    expect(isAllowedOriginEntry(`https://${'a'.repeat(200)}.com`)).toBe(false);
  })

  it('should accept http://127.0.0.1:<port> only under the e2e policy', () => {
    expect(isAllowedOriginEntry('http://127.0.0.1:8080', { allowLoopbackHttp: true })).toBe(true);
    expect(isAllowedOriginEntry('http://127.0.0.1', { allowLoopbackHttp: true })).toBe(false);
    expect(isAllowedOriginEntry('http://localhost:8080', { allowLoopbackHttp: true })).toBe(false);
    expect(isAllowedOriginEntry('http://10.0.0.1:8080', { allowLoopbackHttp: true })).toBe(false);
    expect(isAllowedOriginEntry('http://example.com:8080', { allowLoopbackHttp: true })).toBe(false);
  })
})

describe('parseHttpManifestBlock()', () => {
  it('should default to no origins', () => {
    expect(parseHttpManifestBlock(undefined)).toEqual([]);
    expect(parseHttpManifestBlock({})).toEqual([]);
  })

  it('should return the origins, de-duplicated', () => {
    expect(parseHttpManifestBlock({ allowedOrigins: [api, api, 'https://b.example.com'] })).toEqual([api, 'https://b.example.com']);
  })

  it('should refuse bad shapes, unknown keys, too many and bad entries', () => {
    expect(() => parseHttpManifestBlock([])).toThrow(/must be an object/);
    expect(() => parseHttpManifestBlock({ allowedOrigins: api })).toThrow(/array/);
    expect(() => parseHttpManifestBlock({ allowedOrigins: [api], allowAll: true })).toThrow(/allowAll" is not supported/);
    const many = Array.from({ length: pluginHttpLimits.maxAllowedOrigins + 1 }, (_, i) => `https://h${i}.example.com`);
    expect(() => parseHttpManifestBlock({ allowedOrigins: many })).toThrow(/at most 10/);
    expect(() => parseHttpManifestBlock({ allowedOrigins: [api, 'https://*.example.com'] })).toThrow(/allowedOrigins\[1\]/);
  })
})

describe('matchAllowedOrigin()', () => {
  it('should match urls on an allowed origin', () => {
    expect(matchAllowedOrigin('https://api.example.com/v1/items?q=1#x', allowed)).toBe(api);
    expect(matchAllowedOrigin('https://cdn.example.org:8443/a.png', allowed)).toBe('https://cdn.example.org:8443');
  })

  it('should treat the default port as the same origin', () => {
    expect(matchAllowedOrigin('https://api.example.com:443/x', allowed)).toBe(api);
    expect(matchAllowedOrigin('https://API.Example.COM/x', allowed)).toBe(api);
  })

  it.each([
    ['another port', 'https://api.example.com:8443/'],
    ['the allowed port of another origin', 'https://api.example.com:8443/'],
    ['the default port of an origin allowed only on 8443', 'https://cdn.example.org/'],
    ['http', 'http://api.example.com/'],
    ['a suffix trick', 'https://api.example.com.evil.com/'],
    ['a prefix trick', 'https://evilapi.example.com/'],
    ['a subdomain', 'https://x.api.example.com/'],
    ['userinfo pointing elsewhere', 'https://api.example.com@evil.com/'],
    ['userinfo on the allowed host', 'https://user:pw@api.example.com/'],
    ['a trailing-dot host', 'https://api.example.com./'],
    ['a relative url', '/v1/items'],
    ['a protocol-relative url', '//api.example.com/'],
    ['a websocket', 'wss://api.example.com/'],
    ['a non-string', 42 as unknown as string],
  ])('should refuse %s', (_name, url) => {
    expect(matchAllowedOrigin(url, allowed)).toBeUndefined();
  })

  it('should refuse overlong urls', () => {
    expect(matchAllowedOrigin(`${api}/${'a'.repeat(pluginHttpLimits.maxUrlLength)}`, allowed)).toBeUndefined();
  })

  it('should match loopback http only under the e2e policy', () => {
    const lo = ['http://127.0.0.1:8080'];
    expect(matchAllowedOrigin('http://127.0.0.1:8080/x', lo)).toBeUndefined();
    expect(matchAllowedOrigin('http://127.0.0.1:8080/x', lo, { allowLoopbackHttp: true })).toBe('http://127.0.0.1:8080');
    expect(matchAllowedOrigin('http://127.0.0.1:9090/x', lo, { allowLoopbackHttp: true })).toBeUndefined();
  })
})

describe('sanitizeRequestHeaders()', () => {
  it('should keep the plugin\'s own headers, lowercased, including its own authorization and cookie', () => {
    expect(sanitizeRequestHeaders({ Accept: 'application/json', Authorization: 'Bearer plugin-token', Cookie: 'a=b' }))
      .toEqual({ accept: 'application/json', authorization: 'Bearer plugin-token', cookie: 'a=b' });
    expect(sanitizeRequestHeaders(undefined)).toEqual({});
  })

  const forbidden = ['Host', 'Content-Length', 'Connection', 'Transfer-Encoding', 'TE', 'Upgrade', 'Keep-Alive', 'Expect', 'Proxy-Authorization', 'Sec-Fetch-Site'];
  it.each(forbidden)('should refuse the forbidden header %s', name => {
    expect(() => sanitizeRequestHeaders({ [name]: 'x' })).toThrow(/not allowed/);
  })

  it('should refuse header injection, bad names, non-strings and too many headers', () => {
    expect(() => sanitizeRequestHeaders({ 'x-a': 'v\r\nHost: evil' })).toThrow(/invalid value/);
    expect(() => sanitizeRequestHeaders({ 'x a': 'v' })).toThrow(/invalid header name/);
    expect(() => sanitizeRequestHeaders({ 'x-a': 1 })).toThrow(/invalid value/);
    expect(() => sanitizeRequestHeaders(['x'])).toThrow(/object/);
    const many = Object.fromEntries(Array.from({ length: pluginHttpLimits.maxHeaders + 1 }, (_, i) => [`x-${i}`, 'v']));
    expect(() => sanitizeRequestHeaders(many)).toThrow(/too many headers/);
  })
})

describe('headersForRedirect()', () => {
  const h = { authorization: 'Bearer t', cookie: 'a=b', 'proxy-authorization': 'p', accept: '*/*', 'content-type': 'application/json' };

  it('should keep the plugin\'s credentials on a same-origin redirect', () => {
    expect(headersForRedirect(h, api, api, false)).toEqual(h);
  })

  it('should strip authorization and cookie on a cross-origin redirect', () => {
    expect(headersForRedirect(h, api, 'https://cdn.example.org:8443', false)).toEqual({ accept: '*/*', 'content-type': 'application/json' });
  })

  it('should drop content-* headers when the body is dropped', () => {
    expect(headersForRedirect(h, api, api, true)).not.toHaveProperty('content-type');
  })
})

describe('filterResponseHeaders()', () => {
  it('should never pass set-cookie to the plugin', () => {
    expect(filterResponseHeaders({ 'Set-Cookie': 'sid=1', 'content-type': 'text/plain', 'set-cookie2': 'x' })).toEqual({ 'content-type': 'text/plain' });
  })
})

describe('validatePluginHttpRequest()', () => {
  it('should apply defaults', () => {
    expect(validatePluginHttpRequest({ url: `${api}/x` }, allowed)).toEqual({
      url: `${api}/x`, method: 'GET', headers: {}, body: undefined, timeoutMs: pluginHttpLimits.defaultTimeoutMs, responseType: 'text',
    });
  })

  it('should cap the timeout and normalise the method', () => {
    const r = validatePluginHttpRequest({ url: api, method: 'post', body: '{}', timeoutMs: 999_999, responseType: 'base64' }, allowed);
    expect(r).toMatchObject({ method: 'POST', body: '{}', timeoutMs: pluginHttpLimits.maxTimeoutMs, responseType: 'base64' });
  })

  it('should refuse a plugin without allowed origins', () => {
    expect(() => validatePluginHttpRequest({ url: api }, [])).toThrow(/declares no allowed origins/);
  })

  it('should refuse other origins, methods, bodies and options', () => {
    expect(() => validatePluginHttpRequest({ url: 'https://evil.example/' }, allowed)).toThrow(/not on an allowed origin/);
    expect(() => validatePluginHttpRequest({ url: 42 }, allowed)).toThrow(/url must be a string/);
    expect(() => validatePluginHttpRequest({ url: api, method: 'CONNECT' }, allowed)).toThrow(/method not allowed/);
    expect(() => validatePluginHttpRequest({ url: api, method: 'TRACE' }, allowed)).toThrow(/method not allowed/);
    expect(() => validatePluginHttpRequest({ url: api, body: 'x' }, allowed)).toThrow(/GET request can't have a body/);
    expect(() => validatePluginHttpRequest({ url: api, method: 'POST', body: {} }, allowed)).toThrow(/body must be a string/);
    expect(() => validatePluginHttpRequest({ url: api, method: 'POST', body: 'x'.repeat(pluginHttpLimits.maxRequestBodyBytes + 1) }, allowed)).toThrow(/body too large/);
    expect(() => validatePluginHttpRequest({ url: api, timeoutMs: -1 }, allowed)).toThrow(/timeoutMs/);
    expect(() => validatePluginHttpRequest({ url: api, responseType: 'json' }, allowed)).toThrow(/responseType/);
    expect(() => validatePluginHttpRequest('https://api.example.com', allowed)).toThrow(/invalid request/);
  })
})

type Reply = Partial<HttpResponse> & { status: number };

function setupBroker(replies: Reply[] | ((config: HttpRequestConfig) => Reply), origins: string[] | undefined = allowed) {
  const calls: { config: HttpRequestConfig; options: HttpRequestOptions }[] = [];
  const logs: string[] = [];
  let t = 1_000_000;
  const queue = Array.isArray(replies) ? [...replies] : undefined;
  const request = jest.fn(async (config: HttpRequestConfig, options: HttpRequestOptions): Promise<HttpResponse> => {
    calls.push({ config, options });
    const r = queue ? queue.shift() : (replies as (c: HttpRequestConfig) => Reply)(config);
    if (!r) {
      throw new Error('no reply');
    }
    return { ok: r.status >= 200 && r.status < 300, statusText: '', body: '', headers: {}, ...r };
  });
  const broker = createPluginHttpBroker({
    getApprovedOrigins: async id => id === 'com.example.w' ? origins : undefined,
    request,
    log: (_level, msg) => logs.push(msg),
    now: () => t,
  });
  return { broker, calls, logs, request, advance: (ms: number) => { t += ms; } };
}

describe('PluginHttpBroker', () => {
  it('should perform an allowed request through the helper with manual redirects and the size cap', async () => {
    const { broker, calls, logs } = setupBroker([{ status: 200, body: '{"a":1}', headers: { 'content-type': 'application/json', 'set-cookie': 'sid=1' } }]);
    const res = await broker.request('com.example.w', { url: `${api}/v1/items?token=secret`, headers: { Authorization: 'Bearer mine' } });
    expect(res).toEqual({ ok: true, status: 200, statusText: '', url: `${api}/v1/items?token=secret`, headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
    expect(calls).toHaveLength(1);
    expect(calls[0].options).toEqual({ redirect: 'manual', maxResponseBytes: pluginHttpLimits.maxResponseBytes, includeHeaders: true });
    // exactly the plugin's headers: nothing added by the broker
    expect(calls[0].config.headers).toEqual({ authorization: 'Bearer mine' });
    // logs id, method, origin and status; never the path, query or body
    expect(logs).toEqual(['plugin http com.example.w GET https://api.example.com -> 200']);
    expect(logs.join()).not.toMatch(/secret|items|a":1/);
  })

  it('should refuse a plugin that is not enabled (no approved origins)', async () => {
    const { broker, request } = setupBroker([{ status: 200 }]);
    await expect(broker.request('com.example.other', { url: api })).rejects.toThrow(/not enabled/);
    expect(request).not.toHaveBeenCalled();
  })

  it('should refuse a non-allowed origin before any request, and log the refusal without the url', async () => {
    const { broker, request, logs } = setupBroker([{ status: 200 }]);
    await expect(broker.request('com.example.w', { url: 'https://evil.example/steal?d=secret' })).rejects.toThrow(/not on an allowed origin/);
    expect(request).not.toHaveBeenCalled();
    expect(logs[0]).toMatch(/refused/);
    expect(logs.join()).not.toMatch(/secret|evil/);
  })

  it('should follow a redirect to an allowed origin, stripping the plugin\'s credentials cross-origin', async () => {
    const { broker, calls } = setupBroker([
      { status: 302, headers: { location: 'https://cdn.example.org:8443/file' } },
      { status: 200, body: 'ok' },
    ]);
    const res = await broker.request('com.example.w', { url: `${api}/x`, headers: { authorization: 'Bearer t', accept: '*/*' } });
    expect(res.url).toBe('https://cdn.example.org:8443/file');
    expect(calls[1].config.headers).toEqual({ accept: '*/*' });
  })

  it('should keep credentials on a same-origin relative redirect', async () => {
    const { broker, calls } = setupBroker([{ status: 307, headers: { location: '/v2/x' } }, { status: 200 }]);
    await broker.request('com.example.w', { url: `${api}/v1/x`, method: 'PUT', body: 'b', headers: { authorization: 'Bearer t' } });
    expect(calls[1].config).toMatchObject({ url: `${api}/v2/x`, method: 'PUT', body: 'b', headers: { authorization: 'Bearer t' } });
  })

  it('should turn a 303 (and a POST 301/302) into a GET without body', async () => {
    const { broker, calls } = setupBroker([{ status: 303, headers: { location: '/done' } }, { status: 200 }]);
    await broker.request('com.example.w', { url: api, method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
    expect(calls[1].config).toMatchObject({ method: 'GET', body: undefined, headers: {} });
  })

  it.each([
    ['another host', 'https://evil.example/'],
    ['another port of the allowed host', 'https://api.example.com:8443/'],
    ['http on the allowed host', 'http://api.example.com/'],
    ['userinfo trick', 'https://api.example.com@evil.example/'],
    ['suffix trick', 'https://api.example.com.evil.example/'],
    ['protocol-relative to another host', '//evil.example/x'],
  ])('should refuse a redirect to %s', async (_name, location) => {
    const { broker, calls, logs } = setupBroker([{ status: 301, headers: { location } }, { status: 200 }]);
    await expect(broker.request('com.example.w', { url: api })).rejects.toThrow(/redirect to a non-allowed origin refused/);
    expect(calls).toHaveLength(1);
    expect(logs[0]).toMatch(/301 redirect to a non-allowed origin refused/);
  })

  it('should stop after too many redirects', async () => {
    const { broker, calls } = setupBroker(() => ({ status: 302, headers: { location: '/again' } }));
    await expect(broker.request('com.example.w', { url: api })).rejects.toThrow(/too many redirects/);
    expect(calls).toHaveLength(pluginHttpLimits.maxRedirects + 1);
  })

  it('should return a 3xx without Location as is', async () => {
    const { broker } = setupBroker([{ status: 304 }]);
    expect((await broker.request('com.example.w', { url: api })).status).toBe(304);
  })

  it('should resolve HTTP error statuses and reject network errors and oversize responses', async () => {
    const { broker } = setupBroker([
      { status: 404, body: 'nope' },
      { status: 0, error: 'getaddrinfo ENOTFOUND' },
      { status: 200, ok: false, error: 'response too large' },
    ]);
    expect(await broker.request('com.example.w', { url: api })).toMatchObject({ ok: false, status: 404, body: 'nope' });
    await expect(broker.request('com.example.w', { url: api })).rejects.toThrow(/request failed: getaddrinfo/);
    await expect(broker.request('com.example.w', { url: api })).rejects.toThrow(/response too large/);
  })

  it('should return base64 bodies for responseType base64', async () => {
    const { broker, calls } = setupBroker([{ status: 200, bodyBase64: 'iVBO' }]);
    const res = await broker.request('com.example.w', { url: api, responseType: 'base64' });
    expect(res.bodyBase64).toBe('iVBO');
    expect(res.body).toBeUndefined();
    expect(calls[0].config.binary).toBe(true);
  })

  it('should rate-limit per plugin, per rolling minute', async () => {
    const { broker, advance } = setupBroker(() => ({ status: 200 }));
    for (let i = 0; i < pluginHttpLimits.maxRequestsPerMinute; i++) {
      await broker.request('com.example.w', { url: api });
    }
    await expect(broker.request('com.example.w', { url: api })).rejects.toThrow(/too many requests/);
    advance(60_001);
    await expect(broker.request('com.example.w', { url: api })).resolves.toMatchObject({ status: 200 });
  })

  it('should cap the requests a plugin has in flight', async () => {
    const pending: ((r: HttpResponse) => void)[] = [];
    const broker = createPluginHttpBroker({
      getApprovedOrigins: async () => allowed,
      request: () => new Promise<HttpResponse>(resolve => { pending.push(resolve); }),
      log: () => undefined,
    });
    const inFlight = Array.from({ length: pluginHttpLimits.maxConcurrent }, () => broker.request('com.example.w', { url: api }));
    await vi.waitFor(() => expect(pending.length).toBe(pluginHttpLimits.maxConcurrent));
    await expect(broker.request('com.example.w', { url: api })).rejects.toThrow(/in flight/);
    pending.forEach(r => r({ ok: true, status: 200, statusText: '', body: '' }));
    await Promise.all(inFlight);
    const next = broker.request('com.example.w', { url: api });
    await vi.waitFor(() => expect(pending.length).toBe(pluginHttpLimits.maxConcurrent + 1));
    pending[pending.length - 1]({ ok: true, status: 200, statusText: '', body: '' });
    await expect(next).resolves.toMatchObject({ status: 200 });
  })

  it('should give up when the overall deadline passes across redirects', async () => {
    let t = 0;
    const broker = createPluginHttpBroker({
      getApprovedOrigins: async () => allowed,
      request: async () => { t += 600; return { ok: false, status: 302, statusText: '', body: '', headers: { location: '/n' } }; },
      log: () => undefined,
      now: () => t,
    });
    await expect(broker.request('com.example.w', { url: api, timeoutMs: 1000 })).rejects.toThrow(/timed out/);
  })
})
