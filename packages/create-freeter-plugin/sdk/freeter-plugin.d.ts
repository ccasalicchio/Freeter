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
 * no network (fetch/XHR/WebSocket), no remote scripts, images or fonts, no eval,
 * no popups, no nested frames. This object is its only way to talk to Freeter.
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

export interface FreeterPluginApi {
  /** SDK protocol version */
  readonly version: 1;
  /** The widget instance's settings (only the keys the manifest declares). */
  getSettings(): Promise<FreeterPluginSettings>;
  /** Called with the settings on connect and whenever the user changes them. Returns an unsubscribe function. */
  onSettingsChange(listener: (settings: FreeterPluginSettings) => void): () => void;
  /** Persistent storage of this widget instance only. */
  readonly storage: FreeterPluginStorage;
}

declare global {
  interface Window {
    readonly freeterPlugin: FreeterPluginApi;
  }
}
