/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * @fileoverview Storybook-only helpers: a `WidgetApi` whose modules do nothing
 * (or return canned data) so widgets can render in isolation, without the
 * Electron main process. Mirrors `setupWidgetSut` of the unit tests, minus Jest.
 */

import { action } from 'storybook/actions';
import { WidgetApi } from '@/base/widgetApi';
import { SharedState } from '@/base/state/shared';
import { HttpRequestConfig, HttpResponse } from '@common/base/http';

type Log = (name: string, ...args: unknown[]) => void;

/** logs a call into the Storybook Actions panel (a no-op where there is no Storybook channel, e.g. in unit tests) */
const logAction: Log = (name, ...args) => {
  try {
    action(name)(...args);
  } catch {
    // no channel available
  }
};

export interface MockWidgetApiOptions {
  /** in-memory widget data (`widgetApi.dataStorage`) */
  data?: Record<string, string>;
  /** answers every `http.request`; defaults to an empty 200 */
  respond?: (config: HttpRequestConfig) => HttpResponse | Promise<HttpResponse>;
  /** where API calls are reported; defaults to the Actions panel */
  log?: Log;
}

export function jsonResponse(body: unknown, status = 200): HttpResponse {
  return { ok: status >= 200 && status < 300, status, statusText: status === 200 ? 'OK' : '', body: JSON.stringify(body) };
}

export function createMockWidgetApi({ data = {}, respond, log = logAction }: MockWidgetApiOptions = {}): WidgetApi {
  const storage = new Map(Object.entries(data));
  return {
    updateActionBar: items => log('updateActionBar', items.map(i => i.title)),
    setContextMenuFactory: () => log('setContextMenuFactory'),
    exposeApi: () => log('exposeApi'),
    openSettings: () => log('openSettings'),
    clipboard: {
      writeBookmark: async (...a) => log('clipboard.writeBookmark', ...a),
      writeText: async text => log('clipboard.writeText', text),
      readText: async () => '',
    },
    dataStorage: {
      getText: async key => storage.get(key),
      setText: async (key, value) => { storage.set(key, value); log('dataStorage.setText', key); },
      getJson: async key => { const v = storage.get(key); return v === undefined ? undefined : JSON.parse(v); },
      setJson: async (key, value) => { storage.set(key, JSON.stringify(value)); log('dataStorage.setJson', key); },
      remove: async key => { storage.delete(key); },
      clear: async () => { storage.clear(); },
      getKeys: async () => [...storage.keys()],
    },
    process: {
      getProcessInfo: () => { throw new Error('process.getProcessInfo is not mocked'); },
      getSystemMetrics: async () => { throw new Error('process.getSystemMetrics is not mocked'); },
      execFile: async (...a) => { log('process.execFile', ...a); return { code: 0, stdout: '', stderr: '' }; },
    },
    http: {
      request: async config => {
        log('http.request', config.url);
        return respond ? respond(config) : { ok: true, status: 200, statusText: 'OK', body: '' };
      },
    },
    fs: { listDir: async () => ({ ok: true, entries: [] }) },
    notification: { show: (title, body) => log('notification.show', title, body) },
    shell: {
      openApp: async (...a) => log('shell.openApp', ...a),
      openExternalUrl: async url => log('shell.openExternalUrl', url),
      openPath: async path => { log('shell.openPath', path); return ''; },
    },
    terminal: { execCmdLines: lines => log('terminal.execCmdLines', lines) },
    snippetRunner: {
      getDefaultInterpreter: () => undefined,
      run: async () => ({ ok: true as const }),
      isCodeWrittenByMcp: async () => false,
    },
    downloads: {
      registerWebview: async () => undefined,
      list: async () => [],
      cancel: async () => undefined,
      open: async () => '',
      showInFolder: async () => true,
      clearFinished: async () => undefined,
      onChanged: () => () => undefined,
    },
    widgets: { getWidgetsInCurrentWorkflow: () => [] },
    safeStorage: {
      encryptString: async text => `enc:v1:${text}`,
      decryptString: async text => text.replace(/^enc:v1:/, ''),
    },
  };
}

export const emptySharedState: SharedState = { apps: { appIds: [], apps: {} } };
