/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { HttpRequestConfig, HttpResponse } from '@common/base/http';

/**
 * Performs an HTTP request from the main process (no renderer CSP/CORS
 * limits). Shared by the widget `http` API (IPC controller) and the MCP
 * action tools, so both send requests the same way. Never throws: network
 * errors and timeouts resolve to `{ ok: false, status: 0, error }`.
 */
export async function performHttpRequest(config: HttpRequestConfig): Promise<HttpResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? 30000);
  try {
    const res = await fetch(config.url, {
      method: config.method ?? 'GET',
      headers: config.headers,
      body: config.body,
      signal: controller.signal
    });
    if (config.binary === true) {
      const buf = await res.arrayBuffer();
      return {
        ok: res.ok, status: res.status, statusText: res.statusText,
        body: '', bodyBase64: Buffer.from(buf).toString('base64')
      };
    }
    const body = await res.text();
    return { ok: res.ok, status: res.status, statusText: res.statusText, body };
  } catch (err) {
    return {
      ok: false, status: 0, statusText: '', body: '',
      error: err instanceof Error ? err.message : String(err)
    };
  } finally {
    clearTimeout(timer);
  }
}
