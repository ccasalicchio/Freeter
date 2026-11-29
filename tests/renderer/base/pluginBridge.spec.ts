/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createPluginBridge, isJsonValue, pluginBridgeLimits, PluginBridgeStorage, sanitizePluginSettings } from '@/base/pluginBridge';
import { PluginSettingDecl } from '@common/base/plugin';

/** in-memory storage of ONE widget (the bridge is created per widget) */
function memStorage(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: PluginBridgeStorage = {
    getJson: jest.fn(async (k: string) => data.get(k)),
    setJson: jest.fn(async (k: string, v: unknown) => { data.set(k, v); }),
    remove: jest.fn(async (k: string) => { data.delete(k); }),
    getKeys: jest.fn(async () => [...data.keys()]),
  };
  return { data, storage };
}

function setup(initial: Record<string, unknown> = {}, now?: () => number) {
  const { data, storage } = memStorage(initial);
  const bridge = createPluginBridge({ storage, getSettings: () => ({ label: 'Clicks' }), now });
  let nextId = 1;
  const call = (method: string, params?: unknown) => bridge.handleMessage({ type: 'request', id: nextId++, method, params });
  return { data, storage, bridge, call };
}

describe('plugin bridge', () => {
  it('should serve settings and the widget\'s own storage', async () => {
    const { call, data } = setup();
    expect(await call('settings.get', {})).toEqual({ type: 'response', id: 1, ok: true, result: { label: 'Clicks' } });
    expect(await call('storage.get', { key: 'count' })).toMatchObject({ ok: true, result: null });
    expect(await call('storage.set', { key: 'count', value: { n: 3, list: [1, 'a', null, true] } })).toMatchObject({ ok: true });
    expect(data.get('count')).toEqual({ n: 3, list: [1, 'a', null, true] });
    expect(await call('storage.get', { key: 'count' })).toMatchObject({ ok: true, result: { n: 3, list: [1, 'a', null, true] } });
    expect(await call('storage.keys')).toMatchObject({ ok: true, result: ['count'] });
    expect(await call('storage.remove', { key: 'count' })).toMatchObject({ ok: true });
    expect(data.has('count')).toBe(false);
  })

  it('should refuse a request that names another widget (no widget id is ever accepted)', async () => {
    const { call, storage } = setup({ count: 1 });
    for (const method of ['storage.get', 'storage.set', 'storage.remove', 'storage.keys', 'settings.get']) {
      const res = await call(method, { key: 'count', value: 2, widgetId: 'some-other-widget' });
      expect(res).toMatchObject({ ok: false, error: expect.stringMatching(/unknown parameter/) });
    }
    expect(storage.getJson).not.toHaveBeenCalled();
    expect(storage.setJson).not.toHaveBeenCalled();
  })

  it('should refuse unknown methods, including every other widget API module', async () => {
    const { call } = setup();
    for (const method of ['shell.openExternal', 'process.execFile', 'terminal.execCmdLines', 'fs.listDir', 'http.get', 'http.fetch', 'safeStorage.decrypt', 'widgets.getWidgetsInCurrentWorkflow', 'mcp.call', '__proto__', 'constructor', 'toString']) {
      expect(await call(method, {})).toMatchObject({ ok: false, error: expect.stringMatching(/unknown method/) });
    }
    expect(await call(42 as unknown as string)).toMatchObject({ ok: false, error: expect.stringMatching(/unknown method/) });
  })

  it('should refuse oversized requests and values', async () => {
    const { call, storage } = setup();
    const big = 'x'.repeat(pluginBridgeLimits.maxRequestBytes);
    expect(await call('storage.set', { key: 'k', value: big })).toMatchObject({ ok: false, error: expect.stringMatching(/request too large/) });
    const tooBigValue = 'x'.repeat(pluginBridgeLimits.maxValueBytes);
    expect(await call('storage.set', { key: 'k', value: tooBigValue })).toMatchObject({ ok: false, error: expect.stringMatching(/value too large/) });
    expect(storage.setJson).not.toHaveBeenCalled();
  })

  it('should refuse keys that are not plain file-name-safe identifiers', async () => {
    const { call, storage } = setup();
    for (const key of ['', '../app', '..', 'a/b', 'a\\b', 'a.b', 'a b', 'k'.repeat(65), 42, null]) {
      expect(await call('storage.get', { key })).toMatchObject({ ok: false, error: expect.stringMatching(/invalid key/) });
      expect(await call('storage.set', { key, value: 1 })).toMatchObject({ ok: false, error: expect.stringMatching(/invalid key/) });
    }
    expect(storage.getJson).not.toHaveBeenCalled();
  })

  it('should store JSON data only', async () => {
    const { call, storage } = setup();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const value of [undefined, NaN, Infinity, new Date(), new Map(), cyclic, { f: 1n }]) {
      const res = await call('storage.set', { key: 'k', value });
      expect(res?.ok).toBe(false);
    }
    expect(storage.setJson).not.toHaveBeenCalled();
    expect(isJsonValue({ a: [{ b: [null] }] })).toBe(true);
    let deep: unknown = 1;
    for (let i = 0; i < pluginBridgeLimits.maxValueDepth + 2; i++) {
      deep = [deep];
    }
    expect(isJsonValue(deep)).toBe(false);
  })

  it('should cap the number of keys', async () => {
    const initial = Object.fromEntries(Array.from({ length: pluginBridgeLimits.maxKeys }, (_, i) => [`k${i}`, i]));
    const { call } = setup(initial);
    expect(await call('storage.set', { key: 'one-more', value: 1 })).toMatchObject({ ok: false, error: expect.stringMatching(/too many keys/) });
    expect(await call('storage.set', { key: 'k0', value: 2 })).toMatchObject({ ok: true });
  })

  it('should rate-limit requests', async () => {
    let t = 1000;
    const { call } = setup({}, () => t);
    for (let i = 0; i < pluginBridgeLimits.maxRequestsPerSecond; i++) {
      expect((await call('settings.get'))?.ok).toBe(true);
    }
    expect(await call('settings.get')).toMatchObject({ ok: false, error: 'too many requests' });
    t += 1000;
    expect((await call('settings.get'))?.ok).toBe(true);
  })

  it('should ignore messages that are not requests and refuse malformed params', async () => {
    const { bridge, call } = setup();
    for (const data of [null, 'x', 42, [], { type: 'response', id: 1 }, { type: 'request' }, { type: 'request', id: -1, method: 'settings.get' }, { type: 'request', id: 1.5, method: 'settings.get' }]) {
      expect(await bridge.handleMessage(data)).toBeUndefined();
    }
    expect(await call('storage.get', 'count')).toMatchObject({ ok: false, error: 'invalid params' });
    expect(await call('storage.get', ['count'])).toMatchObject({ ok: false, error: 'invalid params' });
  })

  it('should report storage failures as errors', async () => {
    const { storage, call } = setup();
    (storage.getJson as jest.Mock).mockRejectedValueOnce(new Error('disk'));
    expect(await call('storage.get', { key: 'a' })).toMatchObject({ ok: false, error: 'disk' });
  })
})

describe('plugin bridge: http.request', () => {
  function setupHttp(now?: () => number) {
    const { storage } = memStorage();
    const httpRequest = jest.fn(async () => ({ ok: true, status: 200, statusText: 'OK', url: 'https://api.example.com/', headers: {}, body: 'hi' }));
    const bridge = createPluginBridge({ storage, getSettings: () => ({}), httpRequest, now });
    let nextId = 1;
    const call = (params?: unknown) => bridge.handleMessage({ type: 'request', id: nextId++, method: 'http.request', params });
    return { httpRequest, call };
  }

  it('should forward the request (and only it) to the broker', async () => {
    const { call, httpRequest } = setupHttp();
    const req = { url: 'https://api.example.com/', method: 'POST', headers: { a: 'b' }, body: 'x', timeoutMs: 100, responseType: 'text' };
    expect(await call(req)).toMatchObject({ ok: true, result: { status: 200, body: 'hi' } });
    expect(httpRequest).toHaveBeenCalledWith(req);
  })

  it('should refuse undeclared parameters such as a typeId or widgetId', async () => {
    const { call, httpRequest } = setupHttp();
    expect(await call({ url: 'https://api.example.com/', typeId: 'com.other.plugin' })).toMatchObject({ ok: false, error: 'unknown parameter: typeId' });
    expect(await call({ url: 'https://api.example.com/', allowedOrigins: ['*'] })).toMatchObject({ ok: false, error: 'unknown parameter: allowedOrigins' });
    expect(httpRequest).not.toHaveBeenCalled();
  })

  it('should pass the broker\'s refusal back as an error', async () => {
    const { call, httpRequest } = setupHttp();
    httpRequest.mockRejectedValueOnce(new Error('url is not on an allowed origin'));
    expect(await call({ url: 'https://evil.example/' })).toMatchObject({ ok: false, error: 'url is not on an allowed origin' });
  })

  it('should have its own, lower rate limit', async () => {
    const { call } = setupHttp(() => 5000);
    for (let i = 0; i < pluginBridgeLimits.maxHttpRequestsPerSecond; i++) {
      expect(await call({ url: 'https://api.example.com/' })).toMatchObject({ ok: true });
    }
    expect(await call({ url: 'https://api.example.com/' })).toMatchObject({ ok: false, error: 'too many http requests' });
  })

  it('should refuse http when the host has no broker', async () => {
    const { call } = setup();
    expect(await call('http.request', { url: 'https://api.example.com/' })).toMatchObject({ ok: false, error: 'http is not available' });
  })
})

describe('sanitizePluginSettings()', () => {
  const decls: PluginSettingDecl[] = [
    { key: 'label', label: 'Label', type: 'string', default: 'Clicks' },
    { key: 'step', label: 'Step', type: 'number', default: 1 },
    { key: 'on', label: 'On', type: 'boolean', default: false },
  ];

  it('should keep declared keys with the declared types and drop everything else', () => {
    expect(sanitizePluginSettings(decls, { label: 'X', step: 5, on: true, secret: 'enc:v1:abc', name: 'W' })).toEqual({ label: 'X', step: 5, on: true });
    expect(sanitizePluginSettings(decls, { label: 5, step: 'five', on: 'yes' })).toEqual({ label: 'Clicks', step: 1, on: false });
    expect(sanitizePluginSettings(decls, undefined)).toEqual({ label: 'Clicks', step: 1, on: false });
  })
})
