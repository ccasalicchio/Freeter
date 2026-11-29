/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/*
 * Types of the Freeter plugin SDK: the `window.freeterPlugin` object that
 * Freeter installs in every plugin frame (implementation: freeter-plugin-client.js,
 * injected by Freeter; plugins don't bundle it).
 *
 * A plugin runs in a sandboxed iframe with an opaque origin and a strict CSP:
 * no direct network (fetch/XHR/WebSocket), no remote scripts, images or fonts,
 * no eval, no popups, no nested frames. This object is its only way to talk to
 * Freeter. Web requests go through `http.request`, which Freeter performs only
 * to the origins in package.json `freeterWidget.http.allowedOrigins`.
 */

/** JSON data that can be stored (max 32 KB serialized per key, max 128 keys per widget). */
export type FreeterJsonValue = null | boolean | number | string | FreeterJsonValue[] | { [key: string]: FreeterJsonValue };

/** Settings declared in package.json freeterWidget.settings, by key, with their current values. */
export type FreeterPluginSettings = Record<string, string | number | boolean>;

export interface FreeterPluginStorage {
  /** The value stored under `key` for this widget instance, or null. Keys: 1-64 chars of A-Z a-z 0-9 _ - */
  get(key: string): Promise<FreeterJsonValue>;
  set(key: string, value: FreeterJsonValue): Promise<null>;
  remove(key: string): Promise<null>;
  keys(): Promise<string[]>;
}

/** A brokered web request. `url` must be on one of the manifest's allowedOrigins (https). */
export interface FreeterHttpRequest {
  url: string;
  /** GET (default), HEAD, POST, PUT, PATCH or DELETE */
  method?: string;
  /** Sent as is; Freeter adds no cookies or credentials. Host, Content-Length, Connection, Proxy-*, Sec-* etc. are refused. */
  headers?: Record<string, string>;
  /** Request body (string, max 60 KB); not for GET/HEAD */
  body?: string;
  /** Default 15000, max 30000 (the whole request, redirects included) */
  timeoutMs?: number;
  /** 'text' (default) fills `body`; 'base64' fills `bodyBase64` (e.g. for a data: image) */
  responseType?: 'text' | 'base64';
}

export interface FreeterHttpResponse {
  ok: boolean;
  status: number;
  statusText: string;
  /** The final URL, after redirects (only redirects to allowed origins are followed) */
  url: string;
  /** Lowercase names; set-cookie is never included */
  headers: Record<string, string>;
  body?: string;
  bodyBase64?: string;
}

export interface FreeterPluginHttp {
  /**
   * Freeter performs the request in its main process. Rejects when it is
   * refused (origin not allowed, limits: 1 MB response, 60 requests/minute,
   * 4 at once) or fails (network, timeout). HTTP error statuses resolve.
   */
  request(request: FreeterHttpRequest | string): Promise<FreeterHttpResponse>;
}

/**
 * The app's current theme, read-only. The SDK also sets it on the frame's
 * <html>: `--freeter-<name>` custom properties for each `vars` entry plus
 * `--freeter-font-family`, `--freeter-font-size`, `--freeter-color-scheme`,
 * and the `color-scheme` property.
 */
export interface FreeterPluginTheme {
  /**
   * background, component-background, component-border, text, accent,
   * input-background, input-color, input-border, button-background,
   * button-color, button-hover-background
   */
  readonly vars: Readonly<Record<string, string>>;
  readonly colorScheme: 'light' | 'dark';
  readonly fontFamily: string;
  readonly fontSize: string;
}

export interface FreeterPluginApi {
  /** SDK protocol version */
  readonly version: 1;
  /** The widget instance's settings (only the keys the manifest declares). */
  getSettings(): Promise<FreeterPluginSettings>;
  /** Called with the settings on connect and whenever the user changes them. Returns an unsubscribe function. */
  onSettingsChange(listener: (settings: FreeterPluginSettings) => void): () => void;
  /** Persistent storage of this widget instance only. */
  readonly storage: FreeterPluginStorage;
  /** The current theme, or null before the widget host connected. */
  getTheme(): FreeterPluginTheme | null;
  /** Called with the theme on connect and whenever the user changes it. Returns an unsubscribe function. */
  onThemeChange(listener: (theme: FreeterPluginTheme) => void): () => void;
  /** Brokered web requests to the manifest's allowedOrigins only. */
  readonly http: FreeterPluginHttp;
}

declare global {
  interface Window {
    readonly freeterPlugin: FreeterPluginApi;
  }
}
