/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { HttpRequestConfig, HttpRequestOptions, HttpResponse } from '@common/base/http';

const tooLarge = 'response too large';

/** Reads a body, failing once it exceeds maxBytes (so a huge response is never buffered whole). */
async function readBodyCapped(res: Response, maxBytes: number | undefined): Promise<Buffer | undefined> {
  if (maxBytes === undefined) {
    return Buffer.from(await res.arrayBuffer());
  }
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    return undefined;
  }
  if (!res.body) {
    return Buffer.alloc(0);
  }
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

/**
 * Performs an HTTP request from the main process (no renderer CSP/CORS
 * limits). Shared by the widget `http` API (IPC controller), the MCP action
 * tools and the plugin http broker, so all send requests the same way. It
 * uses Node's fetch, which has no cookie jar: no cookies of any Electron
 * session are attached. Never throws: network errors and timeouts resolve to
 * `{ ok: false, status: 0, error }`.
 */
export async function performHttpRequest(config: HttpRequestConfig, options: HttpRequestOptions = {}): Promise<HttpResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? 30000);
  const doFetch = options.fetch ?? fetch;
  try {
    const res = await doFetch(config.url, {
      method: config.method ?? 'GET',
      headers: config.headers,
      body: config.body,
      signal: controller.signal,
      redirect: options.redirect ?? 'follow',
    });
    const headers = options.includeHeaders ? Object.fromEntries(res.headers.entries()) : undefined;
    const meta = { ok: res.ok, status: res.status, statusText: res.statusText, ...(headers ? { headers } : {}) };
    if (options.maxResponseBytes === undefined && config.binary !== true) {
      return { ...meta, body: await res.text() };
    }
    const buf = await readBodyCapped(res, options.maxResponseBytes);
    if (!buf) {
      return { ...meta, ok: false, body: '', error: tooLarge };
    }
    if (config.binary === true) {
      return { ...meta, body: '', bodyBase64: buf.toString('base64') };
    }
    return { ...meta, body: new TextDecoder().decode(buf) };
  } catch (err) {
    return {
      ok: false, status: 0, statusText: '', body: '',
      error: err instanceof Error ? err.message : String(err)
    };
  } finally {
    clearTimeout(timer);
  }
}
