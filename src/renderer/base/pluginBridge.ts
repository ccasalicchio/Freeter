/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginSettingDecl } from '@common/base/plugin';
import { PluginHttpRequest, PluginHttpResponse } from '@common/base/pluginHttp';

/*
 * The host side of the plugin API. A plugin frame talks to its widget host over
 * a MessagePort that the host created for exactly one widget, so the widget a
 * request acts on is bound by construction: no request names a widget, and a
 * request carrying any parameter it doesn't declare (such as a `widgetId`) is
 * refused. The whole API is the allow-list below.
 */

export const pluginBridgeLimits = {
  /** max serialized size of one request */
  maxRequestBytes: 64 * 1024,
  /** max serialized size of one stored value */
  maxValueBytes: 32 * 1024,
  /** max number of keys a widget may store */
  maxKeys: 128,
  /** max nesting depth of a stored value */
  maxValueDepth: 16,
  /** max requests per rolling second */
  maxRequestsPerSecond: 100,
  /** max http.request calls per rolling second (main also limits per plugin, per minute) */
  maxHttpRequestsPerSecond: 10,
} as const;

/** Storage keys map 1:1 to file names in the widget's data dir (see fileDataStorage), so only this charset is allowed. */
export const rePluginStorageKey = /^[A-Za-z0-9_-]{1,64}$/;

export type PluginBridgeMethod = 'settings.get' | 'storage.get' | 'storage.set' | 'storage.remove' | 'storage.keys' | 'http.request';

const methodParams: Record<PluginBridgeMethod, readonly string[]> = {
  'settings.get': [],
  'storage.get': ['key'],
  'storage.set': ['key', 'value'],
  'storage.remove': ['key'],
  'storage.keys': [],
  // validated in full by main (allowed origins, methods, headers, limits)
  'http.request': ['url', 'method', 'headers', 'body', 'timeoutMs', 'responseType'],
};

export interface PluginBridgeRequest {
  type: 'request';
  id: number;
  method: string;
  params?: unknown;
}

export type PluginBridgeResponse =
  | { type: 'response'; id: number; ok: true; result: unknown }
  | { type: 'response'; id: number; ok: false; error: string };

/** The storage of the one widget this bridge serves (WidgetApi.dataStorage of that widget). */
export interface PluginBridgeStorage {
  getJson: (key: string) => Promise<unknown | undefined>;
  setJson: (key: string, value: unknown) => Promise<void>;
  remove: (key: string) => Promise<void>;
  getKeys: () => Promise<string[]>;
}

export interface PluginBridgeDeps {
  storage: PluginBridgeStorage;
  /** the widget's current (sanitized) plugin settings */
  getSettings: () => Record<string, unknown>;
  /**
   * The brokered http request of this widget's plugin (main performs it, only
   * to the plugin's approved origins); rejects with the reason it was refused.
   */
  httpRequest?: (request: PluginHttpRequest) => Promise<PluginHttpResponse>;
  now?: () => number;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    return false;
  }
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** JSON data only: plain objects, arrays, strings, finite numbers, booleans, null */
export function isJsonValue(v: unknown, depth = 0): boolean {
  if (depth > pluginBridgeLimits.maxValueDepth) {
    return false;
  }
  if (v === null || typeof v === 'string' || typeof v === 'boolean') {
    return true;
  }
  if (typeof v === 'number') {
    return Number.isFinite(v);
  }
  if (Array.isArray(v)) {
    return v.every(item => isJsonValue(item, depth + 1));
  }
  if (isPlainObject(v)) {
    return Object.values(v).every(item => isJsonValue(item, depth + 1));
  }
  return false;
}

function serializedSize(v: unknown): number | undefined {
  try {
    const s = JSON.stringify(v);
    return s === undefined ? undefined : s.length;
  } catch {
    return undefined; // cyclic, BigInt, ...
  }
}

/** Keeps only the declared settings, coerced to their declared types (defaults otherwise). */
export function sanitizePluginSettings(
  decls: readonly PluginSettingDecl[],
  settings: Record<string, unknown> | undefined
): Record<string, string | number | boolean> {
  const res: Record<string, string | number | boolean> = {};
  for (const d of decls) {
    const v = settings?.[d.key];
    if (d.type === 'string') {
      res[d.key] = typeof v === 'string' ? v.slice(0, 10_000) : d.default;
    } else if (d.type === 'number') {
      res[d.key] = typeof v === 'number' && Number.isFinite(v) ? v : d.default;
    } else {
      res[d.key] = typeof v === 'boolean' ? v : d.default;
    }
  }
  return res;
}

export interface PluginBridge {
  /** Handles one message from the plugin's port; undefined when the message is not a request at all (ignored). */
  handleMessage: (data: unknown) => Promise<PluginBridgeResponse | undefined>;
}

export function createPluginBridge({ storage, getSettings, httpRequest, now = () => Date.now() }: PluginBridgeDeps): PluginBridge {
  const recent: number[] = [];
  const recentHttp: number[] = [];

  function limited(list: number[], max: number): boolean {
    const t = now();
    while (list.length > 0 && t - list[0] >= 1000) {
      list.shift();
    }
    if (list.length >= max) {
      return true;
    }
    list.push(t);
    return false;
  }
  const rateLimited = () => limited(recent, pluginBridgeLimits.maxRequestsPerSecond);

  async function run(method: PluginBridgeMethod, params: Record<string, unknown>): Promise<unknown> {
    if (method === 'settings.get') {
      return getSettings();
    }
    if (method === 'http.request') {
      if (!httpRequest) {
        throw new Error('http is not available');
      }
      if (limited(recentHttp, pluginBridgeLimits.maxHttpRequestsPerSecond)) {
        throw new Error('too many http requests');
      }
      return httpRequest(params as unknown as PluginHttpRequest);
    }
    if (method === 'storage.keys') {
      return (await storage.getKeys()).filter(k => rePluginStorageKey.test(k));
    }
    const key = params.key;
    if (typeof key !== 'string' || !rePluginStorageKey.test(key)) {
      throw new Error('invalid key: use 1-64 characters of A-Z, a-z, 0-9, _ and -');
    }
    if (method === 'storage.get') {
      return (await storage.getJson(key)) ?? null;
    }
    if (method === 'storage.remove') {
      await storage.remove(key);
      return null;
    }
    // storage.set
    const value = params.value;
    if (value === undefined || !isJsonValue(value)) {
      throw new Error('invalid value: only JSON data (objects, arrays, strings, numbers, booleans, null) can be stored');
    }
    const size = serializedSize(value);
    if (size === undefined || size > pluginBridgeLimits.maxValueBytes) {
      throw new Error(`value too large (max ${pluginBridgeLimits.maxValueBytes} bytes)`);
    }
    const keys = await storage.getKeys();
    if (!keys.includes(key) && keys.length >= pluginBridgeLimits.maxKeys) {
      throw new Error(`too many keys (max ${pluginBridgeLimits.maxKeys})`);
    }
    await storage.setJson(key, value);
    return null;
  }

  return {
    handleMessage: async (data) => {
      if (!isPlainObject(data) || data.type !== 'request') {
        return undefined;
      }
      const id = data.id;
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0) {
        return undefined;
      }
      const fail = (error: string): PluginBridgeResponse => ({ type: 'response', id, ok: false, error });
      const size = serializedSize(data);
      if (size === undefined) {
        return fail('invalid request: not serializable');
      }
      if (size > pluginBridgeLimits.maxRequestBytes) {
        return fail(`request too large (max ${pluginBridgeLimits.maxRequestBytes} bytes)`);
      }
      if (rateLimited()) {
        return fail('too many requests');
      }
      const method = data.method;
      if (typeof method !== 'string' || !Object.prototype.hasOwnProperty.call(methodParams, method)) {
        return fail(`unknown method: ${String(method).slice(0, 64)}`);
      }
      const params = data.params === undefined ? {} : data.params;
      if (!isPlainObject(params)) {
        return fail('invalid params');
      }
      const allowed = methodParams[method as PluginBridgeMethod];
      const extra = Object.keys(params).filter(k => !allowed.includes(k));
      if (extra.length > 0) {
        return fail(`unknown parameter: ${extra[0].slice(0, 64)}`);
      }
      try {
        return { type: 'response', id, ok: true, result: await run(method as PluginBridgeMethod, params) };
      } catch (e) {
        return fail(e instanceof Error ? e.message : 'request failed');
      }
    }
  };
}
