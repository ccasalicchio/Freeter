/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isEncryptedSecret } from '@common/base/secretSetting';

/**
 * Secret settings keys per widget type: a copy of the renderer widget types'
 * `secretSettings` (src/renderer/widgets/<type>/index.ts) — keep in sync.
 * Values of these keys are stored as OS-keychain ciphertext (`enc:v1:…`).
 * NOTE: alert-inbox's `ingestToken` is deliberately absent: it is a generated
 * ingest secret matched in plaintext by findWidgetByIngestToken (it is still
 * stripped from profile exports, see exportOnlyBlankedSettingsByWidgetType).
 */
export const secretSettingsByWidgetType: Readonly<Record<string, readonly string[]>> = {
  'github-ci': ['token'],
  'github-prs': ['token'],
  'grafana-alerts': ['token'],
  'grafana-panel': ['token'],
  'prometheus-stat': ['password', 'token'],
  'json-stat': ['password', 'token', 'headersJson'],
  'uptime-status': ['apiKey'],
  'loki-logs': ['password', 'token'],
  'influxdb-stat': ['token'],
};

/**
 * Plaintext secrets that are not encrypted at rest but must never be written
 * to a profile export / backup either. They are regenerable on the restoring
 * machine (the widget shows "generate a token" when empty).
 */
export const exportOnlyBlankedSettingsByWidgetType: Readonly<Record<string, readonly string[]>> = {
  'alert-inbox': ['ingestToken'],
};

interface StateDocLike {
  obj?: {
    entities?: { widgets?: Record<string, { type?: unknown; settings?: Record<string, unknown> } | undefined> };
    ui?: { appConfig?: { mcp?: Record<string, unknown> } };
  };
}

/**
 * Returns a copy of a persisted app state doc (`{ver, obj}`) that is safe to
 * write into a profile export or auto-backup:
 * - a declared secret setting holding a non-empty plaintext value (saved before
 *   secrets were encrypted, or by the keychain-unavailable fallback) is blanked;
 *   `enc:v1:` ciphertext is kept — it is bound to this machine's OS keychain
 *   (DPAPI / Keychain / libsecret) and can't be decrypted anywhere else;
 * - the alert-inbox ingest tokens are blanked;
 * - every commander's "Allow AI to run these command-lines" opt-in is off:
 *   the record of MCP-written command lines stays on this machine (not
 *   exported), so a restore elsewhere must not bring back runnable lines;
 * - the MCP server bearer token is blanked and the server exported as disabled
 *   (re-enabling it in Settings > AI generates a new token), with the
 *   "Allow AI to trigger actions" toggle off.
 * The input is not modified.
 */
export function sanitizeAppStateForExport<T>(stateDoc: T): T {
  const copy = structuredClone(stateDoc) as T & StateDocLike;
  const widgets = copy?.obj?.entities?.widgets;
  if (widgets && typeof widgets === 'object') {
    for (const widget of Object.values(widgets)) {
      const settings = widget?.settings;
      if (!settings || typeof settings !== 'object' || typeof widget.type !== 'string') {
        continue;
      }
      for (const key of secretSettingsByWidgetType[widget.type] ?? []) {
        // fail closed: anything but ciphertext or "not set" is treated as plaintext
        const value = settings[key];
        if (key in settings && value !== '' && !isEncryptedSecret(value)) {
          settings[key] = '';
        }
      }
      for (const key of exportOnlyBlankedSettingsByWidgetType[widget.type] ?? []) {
        if (key in settings) {
          settings[key] = '';
        }
      }
      if (widget.type === 'commander' && 'allowAiRun' in settings) {
        settings.allowAiRun = false;
      }
    }
  }
  const mcp = copy?.obj?.ui?.appConfig?.mcp;
  if (mcp && typeof mcp === 'object') {
    mcp.token = '';
    mcp.enabled = false;
    mcp.allowActions = false;
  }
  return copy;
}
