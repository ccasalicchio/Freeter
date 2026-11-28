/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorage } from '@common/application/interfaces/dataStorage';
import { ObjectManager } from '@common/base/objectManager';
import { buildProfileBackup, exportProfile, importProfile } from '@/application/useCases/profile/profile';

// sentinel secrets: none of these may appear anywhere in an export
const legacyGithubToken = 'ghp_LEGACY_PLAINTEXT_SENTINEL';
const fallbackPromPassword = 'PROM_FALLBACK_PLAINTEXT_SENTINEL';
const legacyHeadersJson = '{"X-Api-Key": "HEADERS_PLAINTEXT_SENTINEL"}';
const ingestToken = 'INGEST_TOKEN_SENTINEL';
const mcpToken = 'MCP_BEARER_SENTINEL';
const plaintextSentinels = [legacyGithubToken, fallbackPromPassword, 'HEADERS_PLAINTEXT_SENTINEL', ingestToken, mcpToken];

const jsonStatCipher = 'enc:v1:Q0lQSEVSLUpTT04=';
const jsonStatHeadersCipher = 'enc:v1:Q0lQSEVSLUhFQURFUlM=';

function createMemDataStorage(init: Record<string, string> = {}): DataStorage & { items: Record<string, string> } {
  const items: Record<string, string> = { ...init };
  return {
    items,
    getText: async key => items[key],
    setText: async (key, text) => { items[key] = text; },
    deleteItem: async key => { delete items[key]; },
    clear: async () => {
      for (const key of Object.keys(items)) {
        delete items[key];
      }
    },
    getKeys: async () => Object.keys(items),
  };
}

type MemDataStorage = ReturnType<typeof createMemDataStorage>;
function createMemStorageManager(init: Record<string, Record<string, string>> = {}): ObjectManager<DataStorage> & { storages: Record<string, MemDataStorage> } {
  const storages: Record<string, MemDataStorage> = {};
  for (const [id, data] of Object.entries(init)) {
    storages[id] = createMemDataStorage(data);
  }
  return {
    storages,
    getObject: async id => {
      if (!storages[id]) {
        storages[id] = createMemDataStorage();
      }
      return storages[id];
    },
    copyObjectData: async () => false,
  };
}

/** a persisted `app` doc in the real `{ver, obj}` shape written by stateStorage */
function fixtureAppState() {
  return {
    ver: 2,
    obj: {
      entities: {
        apps: {},
        projects: { P1: { id: 'P1', settings: { name: 'Alpha' }, workflowIds: ['W1'], currentWorkflowId: 'W1' } },
        workflows: {
          W1: {
            id: 'W1', settings: { name: 'Main' },
            layout: ['GH', 'JS', 'PROM', 'AI', 'NOTE'].map((widgetId, i) => ({ id: `L${i}`, widgetId, rect: { x: 0, y: i, w: 2, h: 1 } }))
          }
        },
        widgets: {
          // saved before #31: plaintext token
          GH: { id: 'GH', type: 'github-ci', coreSettings: { name: 'CI' }, settings: { repo: 'owner/repo', token: legacyGithubToken, refreshSecs: 60 } },
          // saved after #31: ciphertext (non-portable, may be exported)
          JS: {
            id: 'JS', type: 'json-stat', coreSettings: { name: 'Stat' },
            settings: { url: 'https://example.com/stats', authType: 'bearer', username: '', password: '', token: jsonStatCipher, headersJson: jsonStatHeadersCipher }
          },
          // keychain-unavailable fallback: plaintext password
          PROM: {
            id: 'PROM', type: 'prometheus-stat', coreSettings: { name: 'Prom' },
            settings: { url: 'https://prom.example.com', query: 'up', authType: 'basic', username: 'bob', password: fallbackPromPassword, token: '' }
          },
          AI: { id: 'AI', type: 'alert-inbox', coreSettings: { name: 'Alerts' }, settings: { ingestToken, maxAlerts: 50 } },
          NOTE: { id: 'NOTE', type: 'note', coreSettings: { name: 'Note' }, settings: {} },
          // legacy plaintext Extra Headers
          JS2: {
            id: 'JS2', type: 'json-stat', coreSettings: { name: 'Stat 2' },
            settings: { url: 'https://example.com/other', authType: 'none', username: '', password: '', token: '', headersJson: legacyHeadersJson }
          },
        }
      },
      ui: {
        appConfig: {
          mainHotkey: 'CmdOrCtrl+Shift+F',
          mcp: { enabled: true, port: 39587, token: mcpToken, allowExternal: false },
          autoBackup: { enabled: true, folder: 'C:\\backups', onClose: true }
        },
        projectSwitcher: { projectIds: ['P1'], currentProjectId: 'P1' },
        shelf: { widgetList: [] }
      }
    }
  };
}

function setup() {
  const appJson = JSON.stringify(fixtureAppState());
  const appDataStorage = createMemDataStorage({ app: appJson });
  const widgetDataStorageManager = createMemStorageManager({ NOTE: { note: 'my note text' } });
  return { appJson, appDataStorage, widgetDataStorageManager };
}

type Backup = NonNullable<Awaited<ReturnType<typeof buildProfileBackup>>>;
function appStateOf(backup: Backup) {
  return backup.appSettings as ReturnType<typeof fixtureAppState>;
}

describe('buildProfileBackup', () => {
  it('should include widget data (note text) read from the persisted {ver, obj} state', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    expect(backup!.widgetsData).toEqual([{ id: 'NOTE', data: { note: 'my note text' } }]);
  });

  it('should not contain any plaintext secret anywhere in the serialized backup', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    const text = JSON.stringify(backup);
    for (const secret of plaintextSentinels) {
      expect(text).not.toContain(secret);
    }
  })

  it('should blank a pre-#31 legacy plaintext token', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    expect(appStateOf(backup!).obj.entities.widgets.GH.settings).toEqual({ repo: 'owner/repo', token: '', refreshSecs: 60 });
  })

  it('should blank a plaintext password left by the keychain-unavailable fallback, keeping the non-secret fields', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    expect(appStateOf(backup!).obj.entities.widgets.PROM.settings).toEqual({
      url: 'https://prom.example.com', query: 'up', authType: 'basic', username: 'bob', password: '', token: ''
    });
  })

  it('should blank legacy plaintext json-stat Extra Headers', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    expect(appStateOf(backup!).obj.entities.widgets.JS2.settings.headersJson).toBe('');
  })

  it('should export encrypted (enc:v1:) secrets unchanged', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    const js = appStateOf(backup!).obj.entities.widgets.JS.settings;
    expect(js.token).toBe(jsonStatCipher);
    expect(js.headersJson).toBe(jsonStatHeadersCipher);
    expect(js.url).toBe('https://example.com/stats');
  })

  it('should blank the alert-inbox ingest token', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    expect(appStateOf(backup!).obj.entities.widgets.AI.settings).toEqual({ ingestToken: '', maxAlerts: 50 });
  })

  it('should strip the MCP bearer token and export the MCP server as disabled, keeping port and other config', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    const appConfig = appStateOf(backup!).obj.ui.appConfig;
    expect(appConfig.mcp).toEqual({ enabled: false, port: 39587, token: '', allowExternal: false, allowActions: false });
    expect(appConfig.autoBackup).toEqual({ enabled: true, folder: 'C:\\backups', onClose: true });
    expect(appConfig.mainHotkey).toBe('CmdOrCtrl+Shift+F');
  })

  it('should keep the rest of the state intact', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();

    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    const fixture = fixtureAppState();
    const state = appStateOf(backup!);
    expect(state.ver).toBe(fixture.ver);
    expect(state.obj.entities.projects).toEqual(fixture.obj.entities.projects);
    expect(state.obj.entities.workflows).toEqual(fixture.obj.entities.workflows);
    expect(state.obj.entities.widgets.NOTE).toEqual(fixture.obj.entities.widgets.NOTE);
    expect(state.obj.ui.projectSwitcher).toEqual(fixture.obj.ui.projectSwitcher);
  })

  it('should not modify the live persisted app state', async () => {
    const { appJson, appDataStorage, widgetDataStorageManager } = setup();

    await buildProfileBackup(appDataStorage, widgetDataStorageManager);

    expect(appDataStorage.items.app).toBe(appJson);
  })

  it('should fail closed (no backup) when the app state can\'t be parsed', async () => {
    const appDataStorage = createMemDataStorage({ app: `{"obj": {"token": "${mcpToken}"` });

    const backup = await buildProfileBackup(appDataStorage, createMemStorageManager());

    expect(backup).toBeNull();
  })
})

describe('exportProfile', () => {
  it('should write a file containing no plaintext secret (pre-#31 token, fallback password, ingest/MCP tokens)', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();
    const writeFile = jest.fn(async (_path: string, _data: string) => undefined);

    const res = await exportProfile(appDataStorage, widgetDataStorageManager, writeFile, async () => 'C:\\out\\backup.json');

    expect(res).toBe(true);
    expect(writeFile).toHaveBeenCalledTimes(1);
    const written = writeFile.mock.calls[0][1];
    for (const secret of plaintextSentinels) {
      expect(written).not.toContain(secret);
    }
    expect(written).toContain(jsonStatCipher);
  })
})

describe('importProfile', () => {
  it('should write ciphertext from another machine through unchanged, without throwing', async () => {
    const foreign = fixtureAppState();
    foreign.obj.entities.widgets.GH.settings.token = 'enc:v1:Rk9SRUlHTi1NQUNISU5F';
    const backupFile = JSON.stringify({
      version: 1, exportedAt: '2026-01-01T00:00:00.000Z', freeterVersion: '3.0.0',
      appSettings: foreign, projects: [], shelf: null, widgetsData: []
    });
    const appDataStorage = createMemDataStorage({ app: '{}' });

    const res = await importProfile(appDataStorage, createMemStorageManager(), async () => backupFile, async () => 'C:\\in\\backup.json');

    expect(res).toBe(backupFile);
    const imported = JSON.parse(appDataStorage.items.app);
    expect(imported.obj.entities.widgets.GH.settings.token).toBe('enc:v1:Rk9SRUlHTi1NQUNISU5F');
  })

  it('should restore a sanitized export (blank secrets) as-is', async () => {
    const { appDataStorage, widgetDataStorageManager } = setup();
    const writeFile = jest.fn(async (_path: string, _data: string) => undefined);
    await exportProfile(appDataStorage, widgetDataStorageManager, writeFile, async () => 'out.json');
    const exported = writeFile.mock.calls[0][1];
    const target = createMemDataStorage({ app: '{}' });

    await importProfile(target, createMemStorageManager(), async () => exported, async () => 'out.json');

    const imported = JSON.parse(target.items.app);
    expect(imported.obj.entities.widgets.GH.settings.token).toBe('');
    expect(imported.obj.ui.appConfig.mcp.token).toBe('');
  })
})
