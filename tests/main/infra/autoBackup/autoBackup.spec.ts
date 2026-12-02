/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { createObjectManager } from '@common/base/objectManager';
import { createAutoBackup } from '@/infra/autoBackup/autoBackup';
import { vi } from 'vitest';

vi.mock('@/infra/logger/fileLog', () => ({ logToFile: vi.fn() }));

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
    clear: async () => undefined,
    getKeys: async () => Object.keys(items),
  }
}

function appJson(autoBackup: unknown) {
  return JSON.stringify({
    ver: 2,
    obj: {
      entities: { projects: {}, workflows: {}, widgets: {} },
      ui: { appConfig: { autoBackup, mcp: { enabled: true, token: 'bearer-xyz', allowActions: true } } }
    }
  });
}

describe('AutoBackup.runNow', () => {
  let dir = '';
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'freeter-autobackup-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  function create(app: string | undefined) {
    return createAutoBackup(
      createMemoryStorage(app === undefined ? {} : { app }),
      createObjectManager(async () => createMemoryStorage(), async () => true)
    );
  }

  it('should write a backup into the configured folder even when scheduled backups are off', async () => {
    const res = await create(appJson({ enabled: false, folder: dir, onClose: false })).runNow();
    expect(res.written).toBe(true);
    const files = await readdir(dir);
    const backupFile = files.find(f => /^freeter-backup-\d{4}-\d{2}-\d{2}\.json$/.test(f));
    expect(backupFile).toBeDefined();
    expect(res).toEqual({ written: true, fileName: backupFile });
    // written sanitized: no MCP token, actions toggle off
    const text = await readFile(join(dir, backupFile!), 'utf-8');
    expect(text).not.toContain('bearer-xyz');
    expect(text).not.toMatch(/"allowActions":\s*true/);
  });

  it('with distinctName, should write a new timestamped -mcp file, never overwriting, and leave the schedule alone', async () => {
    const backup = create(appJson({ enabled: true, folder: dir, onClose: false }));
    const first = await backup.runNow({ distinctName: true });
    const second = await backup.runNow({ distinctName: true });
    expect(first.written && second.written).toBe(true);
    const names = [first, second].map(r => (r as { fileName: string }).fileName);
    for (const name of names) {
      expect(name).toMatch(/^freeter-backup-\d{4}-\d{2}-\d{2}-\d{6}-mcp(-\d+)?\.json$/);
    }
    expect(new Set(names).size).toBe(2);
    const files = await readdir(dir);
    expect(files.sort()).toEqual([...names].sort()); // no day file, no schedule marker
  });

  it('should refuse when no folder is configured', async () => {
    expect(await create(appJson({ enabled: true, folder: '', onClose: false })).runNow()).toEqual({ written: false, reason: 'no-folder' });
    expect(await create(undefined).runNow()).toEqual({ written: false, reason: 'no-folder' });
  });
});
