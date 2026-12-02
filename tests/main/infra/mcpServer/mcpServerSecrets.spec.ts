/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { startMcpTestServer } from './startMcpTestServer';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { createObjectManager } from '@common/base/objectManager';
import { createFreeterMcpServer } from '@/infra/mcpServer/mcpServer';
import { vi } from 'vitest';

// mcpServer pulls in desktop notifications (electron), not needed here
vi.mock('electron', () => ({ Notification: { isSupported: () => false } }));

function createMemoryStorage(initial: Record<string, string> = {}): DataStorage {
  const items: Record<string, string> = { ...initial };
  return {
    getText: async key => items[key],
    setText: async (key, text) => {
      items[key] = text;
    },
    deleteItem: async key => {
      delete items[key];
    },
    clear: async () => {
      for (const key of Object.keys(items)) {
        delete items[key];
      }
    },
    getKeys: async () => Object.keys(items),
  }
}

function fixtureAppJson() {
  return JSON.stringify({
    ver: 2,
    obj: {
      entities: {
        projects: { P1: { id: 'P1', settings: { name: 'Alpha' }, workflowIds: ['W1'], currentWorkflowId: 'W1' } },
        workflows: { W1: { id: 'W1', settings: { name: 'Main' }, layout: [{ id: 'L1', widgetId: 'CI1', rect: { x: 0, y: 0, w: 2, h: 2 } }] } },
        widgets: {
          CI1: { id: 'CI1', type: 'github-ci', coreSettings: { name: 'CI' }, settings: { repo: 'a/b', token: '' } },
          QM1: { id: 'QM1', type: 'quick-menu', coreSettings: { name: 'Menu' }, settings: { entries: [] } },
          INBOX: { id: 'INBOX', type: 'alert-inbox', coreSettings: { name: 'Inbox' }, settings: { token: 'ingest-secret' } },
          // saved before headersJson became a declared secret: legacy plaintext
          JS1: { id: 'JS1', type: 'json-stat', coreSettings: { name: 'Stat' }, settings: { url: 'https://api.example/x', headersJson: '{"X-Api-Key":"legacy-plain"}', note: 'enc:v1:SOMECIPHER' } },
        },
      },
      ui: {
        projectSwitcher: { projectIds: ['P1'], currentProjectId: 'P1' },
        appConfig: { uiTheme: 'auto', mcp: { enabled: true, token: 'test-mcp-token' } }
      }
    }
  });
}

const mcpToken = 'test-mcp-token';

async function setup(encryptString = jest.fn((plainText: string) => `CIPHER(${plainText})`)) {
  const appDataStorage = createMemoryStorage({ app: fixtureAppJson() });
  const server = createFreeterMcpServer({
    appDataStorage,
    widgetDataStorageManager: createObjectManager(async () => createMemoryStorage(), async () => true),
    reloadRenderer: jest.fn(),
    safeStorageProvider: { encryptString, decryptString: jest.fn() },
    appVersion: '3.0.0-test',
    dataDir: '/data/freeter-data',
    httpRequest: jest.fn(),
    openExternalUrl: jest.fn(),
    showNotification: jest.fn(),
    backupNow: jest.fn(),
    execCmdLines: jest.fn(),
  });
  const { client } = await startMcpTestServer(server, { enabled: true, token: mcpToken }, mcpToken);
  const readAppJson = () => appDataStorage.getText('app');
  const readWidgets = async () => JSON.parse((await appDataStorage.getText('app'))!).obj.entities.widgets;
  return {
    client,
    encryptString,
    readAppJson,
    readWidgets,
    teardown: async () => {
      await client.close();
      server.stop();
    }
  };
}

describe('MCP server: secret widget settings', () => {
  it('freeter_update_widget should write the secret keys encrypted', async () => {
    const { client, encryptString, readWidgets, teardown } = await setup();
    try {
      const res = await client.callTool({ name: 'freeter_update_widget', arguments: { widgetId: 'CI1', settings: { token: 'ghp_secret', branch: 'main' } } });
      expect(res.isError).toBeFalsy();

      const widgets = await readWidgets();
      expect(widgets.CI1.settings).toEqual({ repo: 'a/b', token: 'enc:v1:CIPHER(ghp_secret)', branch: 'main' });
      expect(encryptString).toHaveBeenCalledWith('ghp_secret');
    } finally {
      await teardown();
    }
  })

  it('freeter_create_widget should write the secret keys encrypted', async () => {
    const { client, readWidgets, teardown } = await setup();
    try {
      const res = await client.callTool({ name: 'freeter_create_widget', arguments: { workflowId: 'W1', type: 'github-prs', name: 'PRs', settings: { repo: 'a/b', token: 'ghp_new' } } });
      expect(res.isError).toBeFalsy();

      const widgets = await readWidgets();
      const created = Object.values(widgets as Record<string, { type: string; settings: Record<string, unknown> }>).find(w => w.type === 'github-prs');
      expect(created?.settings).toEqual({ repo: 'a/b', token: 'enc:v1:CIPHER(ghp_new)' });
    } finally {
      await teardown();
    }
  })

  it('freeter_create_widget should create an uptime-status widget with its Healthchecks key encrypted', async () => {
    const { client, readWidgets, teardown } = await setup();
    try {
      const res = await client.callTool({ name: 'freeter_create_widget', arguments: { workflowId: 'W1', type: 'uptime-status', name: 'Checks', settings: { provider: 'healthchecks', apiKey: 'hc_key' } } });
      expect(res.isError).toBeFalsy();

      const widgets = await readWidgets();
      const created = Object.values(widgets as Record<string, { type: string; settings: Record<string, unknown> }>).find(w => w.type === 'uptime-status');
      expect(created?.settings).toEqual({ provider: 'healthchecks', apiKey: 'enc:v1:CIPHER(hc_key)' });
    } finally {
      await teardown();
    }
  })

  it('freeter_create_widget should create the newly listed influxdb-stat and loki-logs widgets with their secrets encrypted', async () => {
    const { client, readWidgets, teardown } = await setup();
    try {
      const influx = await client.callTool({ name: 'freeter_create_widget', arguments: { workflowId: 'W1', type: 'influxdb-stat', name: 'Influx', settings: { baseUrl: 'http://i:8086', org: 'acme', token: 'influx_tok' } } });
      expect(influx.isError).toBeFalsy();
      const loki = await client.callTool({ name: 'freeter_create_widget', arguments: { workflowId: 'W1', type: 'loki-logs', name: 'Logs', settings: { baseUrl: 'http://l:3100', authType: 'basic', username: '1', password: 'loki_pw' } } });
      expect(loki.isError).toBeFalsy();
      const prom = await client.callTool({ name: 'freeter_create_widget', arguments: { workflowId: 'W1', type: 'prometheus-stat', name: 'Prom', settings: { baseUrl: 'http://p:9090', query: 'up', authType: 'bearer', token: 'prom_tok' } } });
      expect(prom.isError).toBeFalsy();

      const all = Object.values(await readWidgets() as Record<string, { type: string; settings: Record<string, unknown> }>);
      expect(all.find(w => w.type === 'influxdb-stat')?.settings).toEqual({ baseUrl: 'http://i:8086', org: 'acme', token: 'enc:v1:CIPHER(influx_tok)' });
      expect(all.find(w => w.type === 'loki-logs')?.settings).toEqual({ baseUrl: 'http://l:3100', authType: 'basic', username: '1', password: 'enc:v1:CIPHER(loki_pw)' });
      expect(all.find(w => w.type === 'prometheus-stat')?.settings).toMatchObject({ token: 'enc:v1:CIPHER(prom_tok)' });
    } finally {
      await teardown();
    }
  })

  it('freeter_create_widget should still refuse the deliberately excluded alert-inbox, password-vault and quick-menu types', async () => {
    const { client, teardown } = await setup();
    try {
      for (const type of ['alert-inbox', 'password-vault', 'quick-menu']) {
        const res = await client.callTool({ name: 'freeter_create_widget', arguments: { workflowId: 'W1', type, name: 'X' } });
        expect(res.isError).toBe(true);
      }
    } finally {
      await teardown();
    }
  })

  it('freeter_update_widget should refuse Quick Menu settings, but rename it', async () => {
    const { client, teardown, readWidgets } = await setup();
    try {
      const res = await client.callTool({ name: 'freeter_update_widget', arguments: {
        widgetId: 'QM1', settings: { entries: [{ kind: 'command', name: 'x', cmds: ['calc'] }] }
      } });
      expect(res.isError).toBe(true);
      expect((await readWidgets()).QM1.settings).toEqual({ entries: [] });

      const renamed = await client.callTool({ name: 'freeter_update_widget', arguments: { widgetId: 'QM1', name: 'Tools' } });
      expect(renamed.isError).toBeFalsy();
      expect((await readWidgets()).QM1.coreSettings.name).toBe('Tools');
    } finally {
      await teardown();
    }
  })

  it('freeter_get_widget should keep masking an encrypted token', async () => {
    const { client, teardown } = await setup();
    try {
      await client.callTool({ name: 'freeter_update_widget', arguments: { widgetId: 'CI1', settings: { token: 'ghp_secret' } } });
      const res = await client.callTool({ name: 'freeter_get_widget', arguments: { widgetId: 'CI1' } });
      const text = (res.content as { text: string }[])[0].text;
      expect(JSON.parse(text).settings.token).toBe('***');
      expect(text).not.toContain('CIPHER');
    } finally {
      await teardown();
    }
  })

  it('freeter_get_widget should mask a legacy plaintext declared secret and any enc:v1: ciphertext', async () => {
    const { client, teardown } = await setup();
    try {
      const res = await client.callTool({ name: 'freeter_get_widget', arguments: { widgetId: 'JS1' } });
      expect(res.isError).toBeFalsy();
      const text = (res.content as { text: string }[])[0].text;
      const settings = JSON.parse(text).settings;
      expect(settings.headersJson).toBe('***');
      expect(settings.note).toBe('***');
      expect(settings.url).toBe('https://api.example/x');
      expect(text).not.toContain('legacy-plain');
      expect(text).not.toContain('enc:v1:');
      expect(text).not.toContain(mcpToken);
    } finally {
      await teardown();
    }
  })

  it('should fail closed (write nothing) when the keychain can\'t encrypt', async () => {
    const { client, readAppJson, teardown } = await setup(jest.fn((_plainText: string): string => {
      throw new Error('keychain unavailable');
    }));
    try {
      const before = await readAppJson();
      const updateRes = await client.callTool({ name: 'freeter_update_widget', arguments: { widgetId: 'CI1', settings: { token: 'ghp_secret' } } });
      const createRes = await client.callTool({ name: 'freeter_create_widget', arguments: { workflowId: 'W1', type: 'github-prs', name: 'PRs', settings: { token: 'ghp_new' } } });

      expect(updateRes.isError).toBe(true);
      expect(createRes.isError).toBe(true);
      expect(await readAppJson()).toBe(before);
    } finally {
      await teardown();
    }
  })

  it('should leave the alert-inbox ingest token as plaintext', async () => {
    const { client, encryptString, readWidgets, teardown } = await setup();
    try {
      await client.callTool({ name: 'freeter_update_widget', arguments: { widgetId: 'INBOX', settings: { token: 'new-ingest-secret' } } });

      const widgets = await readWidgets();
      expect(widgets.INBOX.settings.token).toBe('new-ingest-secret');
      expect(encryptString).not.toHaveBeenCalled();
    } finally {
      await teardown();
    }
  })
})

describe('MCP server: app info and theme', () => {
  it('freeter_get_app_info should report version, theme, data dir and current project/workflow without secrets', async () => {
    const { client, teardown } = await setup();
    try {
      const res = await client.callTool({ name: 'freeter_get_app_info', arguments: {} });
      expect(res.isError).toBeFalsy();
      const text = (res.content as { text: string }[])[0].text;
      const info = JSON.parse(text);
      expect(info.version).toBe('3.0.0-test');
      expect(info.dataDir).toBe('/data/freeter-data');
      expect(info.theme.id).toBe('auto');
      expect(info.currentProject).toEqual({ id: 'P1', name: 'Alpha' });
      expect(info.currentWorkflow).toEqual({ id: 'W1', name: 'Main' });
      expect(text).not.toContain(mcpToken);
      expect(text).not.toContain('ingest-secret');
    } finally {
      await teardown();
    }
  })

  it('freeter_set_theme should switch the theme and be undoable', async () => {
    const { client, readAppJson, teardown } = await setup();
    try {
      const res = await client.callTool({ name: 'freeter_set_theme', arguments: { themeId: 'dracula' } });
      expect(res.isError).toBeFalsy();
      expect(JSON.parse((await readAppJson())!).obj.ui.appConfig.uiTheme).toBe('dracula');

      await client.callTool({ name: 'freeter_undo', arguments: {} });
      expect(JSON.parse((await readAppJson())!).obj.ui.appConfig.uiTheme).toBe('auto');
    } finally {
      await teardown();
    }
  })

  it('freeter_set_theme should reject unknown ids listing the valid ones and write nothing', async () => {
    const { client, readAppJson, teardown } = await setup();
    try {
      const before = await readAppJson();
      const res = await client.callTool({ name: 'freeter_set_theme', arguments: { themeId: 'neon' } });
      expect(res.isError).toBe(true);
      const text = (res.content as { text: string }[])[0].text;
      expect(text).toContain('neon');
      expect(text).toContain('high-contrast');
      expect(text).toContain('auto');
      expect(await readAppJson()).toBe(before);
    } finally {
      await teardown();
    }
  })
});
