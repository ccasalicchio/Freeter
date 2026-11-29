/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/*
 * The brokered HTTP API of plugins (`freeterPlugin.http.request`). A plugin
 * frame has no network of its own (CSP connect-src 'none'); the main process
 * performs the request, only to the https origins the plugin's manifest
 * declares in `freeterWidget.http.allowedOrigins` and the user approved. See
 * docs/plugins.md and src/main/infra/pluginProvider/pluginHttp.ts.
 */

/** What a plugin passes to http.request (validated again by main). */
export interface PluginHttpRequest {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** 'text' (default) returns `body`; 'base64' returns `bodyBase64` (images etc.) */
  responseType?: 'text' | 'base64';
}

export interface PluginHttpResponse {
  ok: boolean;
  status: number;
  statusText: string;
  /** the final URL (after allowed redirects) */
  url: string;
  /** response headers, lowercase names; set-cookie is never included */
  headers: Record<string, string>;
  body?: string;
  bodyBase64?: string;
}

/** The IPC result: a refused or failed request carries only an error message. */
export type PluginHttpResult = { ok: true; response: PluginHttpResponse } | { ok: false; error: string };
