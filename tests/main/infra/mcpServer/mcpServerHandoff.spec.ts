/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

// Fixes from the 2026-12-02 MCP dashboard-cleanup handoff: UTF-8 charset,
// overlap-checked layout writes, bulk reads, glyph validation, backups.

import { startMcpTestServer } from './startMcpTestServer';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { createObjectManager } from '@common/base/objectManager';
import { createFreeterMcpServer } from '@/infra/mcpServer/mcpServer';
import { withUtf8Charset } from '@/infra/mcpServer/utf8Charset';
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

const mcpToken = 'test-mcp-token';

function fixtureAppJson(opts: { allowActions?: boolean } = {}) {
  return JSON.stringify({
    ver: 2,
    obj: {
      entities: {
        projects: { P1: { id: 'P1', settings: { name: 'Varejão' }, workflowIds: ['W1'], currentWorkflowId: 'W1' } },
        workflows: {
          W1: {
            id: 'W1', settings: { name: 'Main' }, layout: [
              { id: 'L1', widgetId: 'A', rect: { x: 0, y: 0, w: 2, h: 2 } },
              { id: 'L2', widgetId: 'B', rect: { x: 2, y: 0, w: 2, h: 2 } },
              { id: 'L3', widgetId: 'V', rect: { x: 0, y: 2, w: 2, h: 2 } },
            ]
          }
        },
        widgets: {
          A: { id: 'A', type: 'link-opener', coreSettings: { name: 'Links A' }, settings: { urls: ['https://a.example'], iconMode: 'glyph', glyph: 'link' } },
          B: { id: 'B', type: 'github-ci', coreSettings: { name: 'CI B' }, settings: { repo: 'a/b', token: 'ghp_plain_legacy' } },
          V: { id: 'V', type: 'password-vault', coreSettings: { name: 'Vault' }, settings: { entries: 'enc:v1:XYZ' } },
        },
      },
      ui: {
        projectSwitcher: { projectIds: ['P1'], currentProjectId: 'P1' },
        appConfig: { uiTheme: 'auto', mcp: { enabled: true, token: mcpToken, allowActions: opts.allowActions === true } }
      }
    }
  });
}

async function setup(opts: { allowActions?: boolean } = {}) {
  const appDataStorage = createMemoryStorage({ app: fixtureAppJson(opts) });
  const backupNow = jest.fn(async (_opts?: { distinctName?: boolean }) => ({ written: true as const, fileName: 'freeter-backup-x.json' }));
  const server = createFreeterMcpServer({
    appDataStorage,
    widgetDataStorageManager: createObjectManager(async () => createMemoryStorage(), async () => true),
    reloadRenderer: jest.fn(),
    safeStorageProvider: { encryptString: jest.fn((t: string) => `CIPHER(${t})`), decryptString: jest.fn() },
    appVersion: '3.0.0-test',
    dataDir: '/data/freeter-data',
    httpRequest: jest.fn(),
    openExternalUrl: jest.fn(),
    showNotification: jest.fn(),
    backupNow,
    execCmdLines: jest.fn(),
  });
  const { client, port } = await startMcpTestServer(server, { enabled: true, token: mcpToken, allowActions: opts.allowActions === true }, mcpToken);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name, arguments: args }) as { content: { type: string; text: string }[]; isError?: boolean };
    return { text: res.content.map(c => c.text).join('\n'), isError: res.isError === true };
  };
  const readState = async () => JSON.parse((await appDataStorage.getText('app'))!).obj;
  return {
    client, port, call, readState, backupNow,
    teardown: async () => {
      await client.close();
      server.stop();
    }
  };
}

describe('withUtf8Charset', () => {
  it('adds charset=utf-8 to JSON, SSE and text types without one', () => {
    expect(withUtf8Charset('application/json')).toBe('application/json; charset=utf-8');
    expect(withUtf8Charset('text/event-stream')).toBe('text/event-stream; charset=utf-8');
    expect(withUtf8Charset('text/plain')).toBe('text/plain; charset=utf-8');
  });

  it('keeps an existing charset and leaves other types alone', () => {
    expect(withUtf8Charset('application/json; charset=iso-8859-1')).toBe('application/json; charset=iso-8859-1');
    expect(withUtf8Charset('application/octet-stream')).toBe('application/octet-stream');
    expect(withUtf8Charset('image/png')).toBe('image/png');
  });
});

describe('MCP server: UTF-8 responses', () => {
  const initBody = JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'raw', version: '1' } }
  });

  it('declares charset=utf-8 on the transport\'s SSE responses, and the text is UTF-8', async () => {
    const t = await setup();
    try {
      const res = await fetch(`http://127.0.0.1:${t.port}/mcp`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${mcpToken}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: initBody,
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toMatch(/^text\/event-stream; charset=utf-8$/i);
      await res.text();
      // a tool result with non-ASCII text survives the round trip
      const { text } = await t.call('freeter_list_projects');
      expect(text).toContain('Varejão');
    } finally {
      await t.teardown();
    }
  });

  it('declares charset=utf-8 on our own JSON responses (401)', async () => {
    const t = await setup();
    try {
      const res = await fetch(`http://127.0.0.1:${t.port}/mcp`, {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong', 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: initBody,
      });
      expect(res.status).toBe(401);
      expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    } finally {
      await t.teardown();
    }
  });
});

describe('MCP server: layout writes', () => {
  it('freeter_resize_widget refuses an overlap and names the widget', async () => {
    const t = await setup();
    try {
      const res = await t.call('freeter_resize_widget', { widgetId: 'A', rect: { x: 1, y: 0, w: 2, h: 2 } });
      expect(res.isError).toBe(true);
      expect(res.text).toMatch(/overlaps widget "CI B" \(id B\)/);
    } finally {
      await t.teardown();
    }
  });

  it('freeter_set_layout swaps two widgets', async () => {
    const t = await setup();
    try {
      const res = await t.call('freeter_set_layout', { workflowId: 'W1', items: [
        { widgetId: 'A', rect: { x: 2, y: 0, w: 2, h: 2 } },
        { widgetId: 'B', rect: { x: 0, y: 0, w: 2, h: 2 } },
      ] });
      expect(res.isError).toBe(false);
      const layout = (await t.readState()).entities.workflows.W1.layout;
      expect(layout.find((i: { widgetId: string }) => i.widgetId === 'A').rect).toEqual({ x: 2, y: 0, w: 2, h: 2 });
      expect(layout.find((i: { widgetId: string }) => i.widgetId === 'B').rect).toEqual({ x: 0, y: 0, w: 2, h: 2 });
    } finally {
      await t.teardown();
    }
  });

  it('freeter_create_widget places the widget at the given rect, or refuses an overlap', async () => {
    const t = await setup();
    try {
      const ok = await t.call('freeter_create_widget', { workflowId: 'W1', type: 'note', name: 'Placed', rect: { x: 4, y: 0, w: 2, h: 3 } });
      expect(ok.isError).toBe(false);
      const id = /id ([^)]+)\)/.exec(ok.text)?.[1];
      const layout = (await t.readState()).entities.workflows.W1.layout;
      expect(layout.find((i: { widgetId: string }) => i.widgetId === id).rect).toEqual({ x: 4, y: 0, w: 2, h: 3 });
      const bad = await t.call('freeter_create_widget', { workflowId: 'W1', type: 'note', name: 'Clash', rect: { x: 0, y: 0, w: 1, h: 1 } });
      expect(bad.isError).toBe(true);
      expect(bad.text).toMatch(/overlaps widget "Links A"/);
    } finally {
      await t.teardown();
    }
  });
});

describe('MCP server: bulk read with masked secrets', () => {
  it('freeter_list_widgets returns ids, names and rects only by default', async () => {
    const t = await setup();
    try {
      const list = JSON.parse((await t.call('freeter_list_widgets', { workflowId: 'W1' })).text);
      expect(list.map((w: { id: string }) => w.id)).toEqual(['A', 'B', 'V']);
      expect(list[0].settings).toBeUndefined();
    } finally {
      await t.teardown();
    }
  });

  it('with includeSettings, returns settings with secrets masked and never a vault\'s', async () => {
    const t = await setup();
    try {
      const { text } = await t.call('freeter_list_widgets', { workflowId: 'W1', includeSettings: true });
      expect(text).not.toContain('ghp_plain_legacy');
      expect(text).not.toContain('enc:v1:XYZ');
      const list = JSON.parse(text);
      expect(list[0].settings).toEqual({ urls: ['https://a.example'], iconMode: 'glyph', glyph: 'link' });
      expect(list[1].settings).toEqual({ repo: 'a/b', token: '***' });
      expect(list[2].settings).toBeNull();
    } finally {
      await t.teardown();
    }
  });
});

describe('MCP server: glyph ids', () => {
  it('freeter_update_widget and freeter_create_widget refuse an unknown glyph and accept real ones', async () => {
    const t = await setup();
    try {
      const bad = await t.call('freeter_update_widget', { widgetId: 'A', settings: { glyph: 'tb-not-real' } });
      expect(bad.isError).toBe(true);
      expect(bad.text).toMatch(/not a glyph of the icon gallery/);
      expect((await t.readState()).entities.widgets.A.settings.glyph).toBe('link');
      for (const glyph of ['cloud', 'tb-bolt', 'ph-rocket-fill']) {
        expect((await t.call('freeter_update_widget', { widgetId: 'A', settings: { glyph } })).isError).toBe(false);
      }
      expect((await t.readState()).entities.widgets.A.settings.glyph).toBe('ph-rocket-fill');
      const badCreate = await t.call('freeter_create_widget', { workflowId: 'W1', type: 'link-opener', name: 'L', settings: { iconMode: 'glyph', glyph: 'nope' } });
      expect(badCreate.isError).toBe(true);
    } finally {
      await t.teardown();
    }
  });

  it('freeter_list_glyphs searches the gallery', async () => {
    const t = await setup();
    try {
      const res = JSON.parse((await t.call('freeter_list_glyphs', { query: 'hourglass' })).text);
      expect(res.glyphs.map((g: { id: string }) => g.id)).toContain('tb-hourglass');
      expect(res.glyphs.map((g: { id: string }) => g.id)).toContain('ph-hourglass');
    } finally {
      await t.teardown();
    }
  });
});
