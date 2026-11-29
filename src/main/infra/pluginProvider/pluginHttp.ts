/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { HttpRequestConfig, HttpRequestOptions, HttpResponse } from '@common/base/http';
import { PluginHttpRequest, PluginHttpResponse } from '@common/base/pluginHttp';

/*
 * The HTTP broker of plugins. A plugin frame can't reach the network itself
 * (CSP connect-src 'none'); it asks its widget host over the MessagePort, the
 * host forwards {typeId, request} to main over IPC, and main performs the
 * request here, with Node's fetch (no cookie jar, so no cookies or other
 * credentials of any app or webview session can ride along).
 *
 * Main never takes the allowed origins from the renderer: it re-reads them
 * from the manifest of the plugin as approved (status 'enabled', hash
 * unchanged). The policy below is pure and unit-tested.
 */

export const pluginHttpLimits = {
  /** max entries of freeterWidget.http.allowedOrigins */
  maxAllowedOrigins: 10,
  maxUrlLength: 2048,
  maxHeaders: 32,
  maxHeaderValueLength: 4096,
  /** request body (the bridge also caps a whole request at 64 KB) */
  maxRequestBodyBytes: 60 * 1024,
  /** response body, compressed or not, as delivered by fetch */
  maxResponseBytes: 1024 * 1024,
  defaultTimeoutMs: 15_000,
  maxTimeoutMs: 30_000,
  maxRedirects: 5,
  /** per plugin (all its widgets together), rolling minute */
  maxRequestsPerMinute: 60,
  /** per plugin, in flight at once */
  maxConcurrent: 4,
} as const;

export interface PluginOriginPolicy {
  /**
   * e2e mode only (FREETER_E2E_USER_DATA): also accept `http://127.0.0.1:<port>`
   * origins, so the e2e suite can test against a local server. Never set in
   * normal runs; see docs/plugins.md.
   */
  allowLoopbackHttp?: boolean;
}

const allowedMethods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** RFC 9110 token */
const reHeaderName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/;

/** request headers a plugin may not set: hop-by-hop, framing and browser-owned ones */
const forbiddenRequestHeaders = new Set([
  'host', 'content-length', 'connection', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'keep-alive', 'expect',
  'cookie2', 'via', 'http2-settings',
]);
const forbiddenRequestHeaderPrefixes = ['proxy-', 'sec-'];

/** dropped when a redirect leaves the origin the plugin addressed (as browsers do for authorization) */
const credentialHeaders = ['authorization', 'cookie', 'proxy-authorization'];

/** never returned to the plugin */
const hiddenResponseHeaders = new Set(['set-cookie', 'set-cookie2']);

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function isLoopbackHttpOrigin(u: URL): boolean {
  return u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port !== '';
}

/**
 * An entry of allowedOrigins must already be a canonical origin: scheme +
 * host (+ non-default port), lowercase, punycode for IDNs, no path, slash,
 * query, userinfo, wildcard or trailing dot. Exact entries only: no
 * wildcards, because "*.example.com" would let any subdomain (including
 * user-content hosts) receive data, and the user approves what they read.
 */
export function isAllowedOriginEntry(entry: unknown, policy: PluginOriginPolicy = {}): entry is string {
  if (typeof entry !== 'string' || entry.length > 200 || entry.includes('*')) {
    return false;
  }
  let u: URL;
  try {
    u = new URL(entry);
  } catch {
    return false;
  }
  if (u.origin !== entry || u.hostname.endsWith('.') || u.hostname === '') {
    return false;
  }
  if (u.protocol === 'https:') {
    return true;
  }
  return policy.allowLoopbackHttp === true && isLoopbackHttpOrigin(u);
}

/** Validates freeterWidget.http; throws with a manifest error message. */
export function parseHttpManifestBlock(v: unknown, policy: PluginOriginPolicy = {}): string[] {
  if (v === undefined) {
    return [];
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    throw new Error('"freeterWidget.http" must be an object');
  }
  const extra = Object.keys(v).filter(k => k !== 'allowedOrigins');
  if (extra.length > 0) {
    throw new Error(`"freeterWidget.http.${extra[0].slice(0, 40)}" is not supported`);
  }
  const origins = (v as { allowedOrigins?: unknown }).allowedOrigins;
  if (origins === undefined) {
    return [];
  }
  if (!Array.isArray(origins) || origins.length > pluginHttpLimits.maxAllowedOrigins) {
    throw new Error(`"freeterWidget.http.allowedOrigins" must be an array of at most ${pluginHttpLimits.maxAllowedOrigins} origins`);
  }
  const res: string[] = [];
  origins.forEach((o, i) => {
    if (!isAllowedOriginEntry(o, policy)) {
      throw new Error(`"freeterWidget.http.allowedOrigins[${i}]" must be an exact https origin such as "https://api.example.com" (lowercase, no path, no trailing slash, no wildcard)`);
    }
    if (!res.includes(o)) {
      res.push(o);
    }
  });
  return res;
}

/**
 * The origin of `url` when the request may go there, otherwise undefined:
 * https (or e2e loopback http), no userinfo, origin exactly in the list.
 * `https://api.example.com:443/x` matches `https://api.example.com` (same
 * origin); `:8443`, `http://`, `api.example.com.evil.com` and
 * `api.example.com@evil.com` do not.
 */
export function matchAllowedOrigin(url: string, allowedOrigins: readonly string[], policy: PluginOriginPolicy = {}): string | undefined {
  if (typeof url !== 'string' || url.length > pluginHttpLimits.maxUrlLength) {
    return undefined;
  }
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  if (u.username || u.password) {
    return undefined;
  }
  if (u.protocol !== 'https:' && !(policy.allowLoopbackHttp === true && isLoopbackHttpOrigin(u))) {
    return undefined;
  }
  return allowedOrigins.includes(u.origin) ? u.origin : undefined;
}

export interface ValidatedPluginHttpRequest {
  url: string;
  method: typeof allowedMethods[number];
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  responseType: 'text' | 'base64';
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * The plugin's request headers, lowercased. The broker sends exactly these
 * (it adds none: no cookies, no authorization, no app headers); forbidden
 * ones are refused rather than silently dropped.
 */
export function sanitizeRequestHeaders(headers: unknown): Record<string, string> {
  if (headers === undefined) {
    return {};
  }
  if (!isPlainObject(headers)) {
    throw new Error('headers must be an object of strings');
  }
  const entries = Object.entries(headers);
  if (entries.length > pluginHttpLimits.maxHeaders) {
    throw new Error(`too many headers (max ${pluginHttpLimits.maxHeaders})`);
  }
  const res: Record<string, string> = {};
  for (const [rawName, value] of entries) {
    if (!reHeaderName.test(rawName)) {
      throw new Error(`invalid header name: ${rawName.slice(0, 64)}`);
    }
    const name = rawName.toLowerCase();
    if (forbiddenRequestHeaders.has(name) || forbiddenRequestHeaderPrefixes.some(p => name.startsWith(p))) {
      throw new Error(`header not allowed: ${name}`);
    }
    if (typeof value !== 'string' || value.length > pluginHttpLimits.maxHeaderValueLength || /[\r\n\0]/.test(value)) {
      throw new Error(`invalid value of header ${name}`);
    }
    res[name] = value;
  }
  return res;
}

export function validatePluginHttpRequest(params: unknown, allowedOrigins: readonly string[], policy: PluginOriginPolicy = {}): ValidatedPluginHttpRequest {
  if (!isPlainObject(params)) {
    throw new Error('invalid request');
  }
  const p = params as Partial<Record<keyof PluginHttpRequest, unknown>>;
  if (typeof p.url !== 'string') {
    throw new Error('url must be a string');
  }
  if (allowedOrigins.length === 0) {
    throw new Error('this plugin declares no allowed origins (freeterWidget.http.allowedOrigins)');
  }
  if (!matchAllowedOrigin(p.url, allowedOrigins, policy)) {
    throw new Error('url is not on an allowed origin');
  }
  const method = p.method === undefined ? 'GET' : typeof p.method === 'string' ? p.method.toUpperCase() : '';
  if (!(allowedMethods as readonly string[]).includes(method)) {
    throw new Error(`method not allowed (use ${allowedMethods.join(', ')})`);
  }
  let body: string | undefined;
  if (p.body !== undefined) {
    if (typeof p.body !== 'string') {
      throw new Error('body must be a string');
    }
    if (method === 'GET' || method === 'HEAD') {
      throw new Error(`a ${method} request can't have a body`);
    }
    if (Buffer.byteLength(p.body, 'utf8') > pluginHttpLimits.maxRequestBodyBytes) {
      throw new Error(`body too large (max ${pluginHttpLimits.maxRequestBodyBytes} bytes)`);
    }
    body = p.body;
  }
  let timeoutMs: number = pluginHttpLimits.defaultTimeoutMs;
  if (p.timeoutMs !== undefined) {
    if (typeof p.timeoutMs !== 'number' || !Number.isFinite(p.timeoutMs) || p.timeoutMs <= 0) {
      throw new Error('timeoutMs must be a positive number');
    }
    timeoutMs = Math.min(p.timeoutMs, pluginHttpLimits.maxTimeoutMs);
  }
  const responseType = p.responseType === undefined ? 'text' : p.responseType;
  if (responseType !== 'text' && responseType !== 'base64') {
    throw new Error('responseType must be "text" or "base64"');
  }
  return {
    url: p.url,
    method: method as ValidatedPluginHttpRequest['method'],
    headers: sanitizeRequestHeaders(p.headers),
    body,
    timeoutMs,
    responseType,
  };
}

/** Response headers passed back to the plugin (no set-cookie), capped. */
export function filterResponseHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  const res: Record<string, string> = {};
  let n = 0;
  for (const [k, v] of Object.entries(headers ?? {})) {
    const name = k.toLowerCase();
    if (hiddenResponseHeaders.has(name)) {
      continue;
    }
    if (++n > 64) {
      break;
    }
    res[name] = String(v).slice(0, 8192);
  }
  return res;
}

/** The headers of the next hop: credentials stay with the origin the plugin addressed. */
export function headersForRedirect(headers: Record<string, string>, fromOrigin: string, toOrigin: string, dropBody: boolean): Record<string, string> {
  const res = { ...headers };
  if (fromOrigin !== toOrigin) {
    for (const h of credentialHeaders) {
      delete res[h];
    }
  }
  if (dropBody) {
    for (const h of Object.keys(res)) {
      if (h.startsWith('content-')) {
        delete res[h];
      }
    }
  }
  return res;
}

export interface PluginHttpBrokerDeps {
  /** the allowed origins of the plugin as approved now; undefined unless it is enabled and unchanged */
  getApprovedOrigins: (typeId: string) => Promise<string[] | undefined>;
  /** the main-process http helper (performHttpRequest) */
  request: (config: HttpRequestConfig, options: HttpRequestOptions) => Promise<HttpResponse>;
  log: (level: 'info' | 'warn', message: string) => void;
  policy?: PluginOriginPolicy;
  now?: () => number;
}

export interface PluginHttpBroker {
  /** Performs a plugin's request; rejects with a message the plugin may see. */
  request: (typeId: string, params: unknown) => Promise<PluginHttpResponse>;
}

export function createPluginHttpBroker({ getApprovedOrigins, request, log, policy = {}, now = () => Date.now() }: PluginHttpBrokerDeps): PluginHttpBroker {
  const recent = new Map<string, number[]>();
  const inFlight = new Map<string, number>();

  function takeRateSlot(typeId: string): boolean {
    const t = now();
    const list = (recent.get(typeId) ?? []).filter(x => t - x < 60_000);
    if (list.length >= pluginHttpLimits.maxRequestsPerMinute) {
      recent.set(typeId, list);
      return false;
    }
    list.push(t);
    recent.set(typeId, list);
    return true;
  }

  async function perform(typeId: string, req: ValidatedPluginHttpRequest, allowedOrigins: string[]): Promise<PluginHttpResponse> {
    const deadline = now() + req.timeoutMs;
    let url = req.url;
    let method: string = req.method;
    let headers = req.headers;
    let body = req.body;
    let origin = new URL(url).origin;
    for (let hop = 0; ; hop++) {
      const remaining = deadline - now();
      if (remaining <= 0) {
        throw new Error('request timed out');
      }
      const res = await request(
        { url, method, headers, body, timeoutMs: remaining, binary: req.responseType === 'base64' },
        { redirect: 'manual', maxResponseBytes: pluginHttpLimits.maxResponseBytes, includeHeaders: true }
      );
      if (res.status === 0) {
        log('warn', `plugin http ${typeId} ${method} ${origin} -> failed (${(res.error ?? 'network error').slice(0, 120)})`);
        throw new Error(res.error === 'response too large' ? res.error : `request failed: ${(res.error ?? 'network error').slice(0, 200)}`);
      }
      const location = res.headers?.['location'];
      if (redirectStatuses.has(res.status) && location) {
        if (hop >= pluginHttpLimits.maxRedirects) {
          log('warn', `plugin http ${typeId} ${method} ${origin} -> refused (too many redirects)`);
          throw new Error('too many redirects');
        }
        let next: URL;
        try {
          next = new URL(location, url);
        } catch {
          throw new Error('invalid redirect');
        }
        const nextOrigin = matchAllowedOrigin(next.href, allowedOrigins, policy);
        if (!nextOrigin) {
          log('warn', `plugin http ${typeId} ${method} ${origin} -> ${res.status} redirect to a non-allowed origin refused`);
          throw new Error('redirect to a non-allowed origin refused');
        }
        const toGet = res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST');
        if (toGet) {
          method = method === 'HEAD' ? 'HEAD' : 'GET';
          body = undefined;
        }
        headers = headersForRedirect(headers, origin, nextOrigin, toGet);
        url = next.href;
        origin = nextOrigin;
        continue;
      }
      if (res.error) {
        log('warn', `plugin http ${typeId} ${method} ${origin} -> ${res.status} (${res.error.slice(0, 120)})`);
        throw new Error(res.error);
      }
      log('info', `plugin http ${typeId} ${method} ${origin} -> ${res.status}`);
      const out: PluginHttpResponse = {
        ok: res.ok, status: res.status, statusText: res.statusText, url,
        headers: filterResponseHeaders(res.headers),
      };
      if (req.responseType === 'base64') {
        out.bodyBase64 = res.bodyBase64 ?? '';
      } else {
        out.body = res.body;
      }
      return out;
    }
  }

  return {
    request: async (typeId, params) => {
      const allowedOrigins = await getApprovedOrigins(typeId);
      if (!allowedOrigins) {
        throw new Error('this plugin is not enabled');
      }
      let req: ValidatedPluginHttpRequest;
      try {
        req = validatePluginHttpRequest(params, allowedOrigins, policy);
      } catch (e) {
        // the message names no URL (it may carry secrets): only why it was refused
        log('warn', `plugin http ${typeId} -> refused (${(e as Error).message.slice(0, 120)})`);
        throw e;
      }
      const origin = new URL(req.url).origin;
      if ((inFlight.get(typeId) ?? 0) >= pluginHttpLimits.maxConcurrent) {
        log('warn', `plugin http ${typeId} ${req.method} ${origin} -> refused (too many requests in flight)`);
        throw new Error(`too many requests in flight (max ${pluginHttpLimits.maxConcurrent})`);
      }
      if (!takeRateSlot(typeId)) {
        log('warn', `plugin http ${typeId} ${req.method} ${origin} -> refused (rate limit)`);
        throw new Error(`too many requests (max ${pluginHttpLimits.maxRequestsPerMinute} per minute)`);
      }
      inFlight.set(typeId, (inFlight.get(typeId) ?? 0) + 1);
      try {
        return await perform(typeId, req, allowedOrigins);
      } finally {
        inFlight.set(typeId, (inFlight.get(typeId) ?? 1) - 1);
      }
    }
  };
}
