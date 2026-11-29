/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { createAppStateSync } from '@/application/appStateSync/appStateSync';
import { DataStorage } from '@common/application/interfaces/dataStorage';

/** an in-memory DataStorage whose reads and writes take a turn of the event loop (like file I/O) */
function memoryStorage(initial: Record<string, string> = {}): DataStorage & { data: Record<string, string> } {
  const data = { ...initial };
  const turn = () => new Promise(resolve => setTimeout(resolve, 1));
  return {
    data,
    getText: async key => { await turn(); return data[key]; },
    setText: async (key, text) => { await turn(); data[key] = text; },
    deleteItem: async key => { delete data[key]; },
    clear: async () => {
      for (const k of Object.keys(data)) {
        delete data[k];
      }
    },
    getKeys: async () => Object.keys(data),
  }
}

const storedDoc = JSON.stringify({ ver: 2, obj: { entities: { projects: { a: { id: 'a', n: 'A' }, b: { id: 'b', n: 'B' } } }, ui: { menuBar: true } } });
const setProject = (id: string, n: string) => ({ version: 2, entities: { projects: { set: { [id]: { id, n } } } } });

function setup(initial = storedDoc) {
  const appDataStorage = memoryStorage(initial ? { app: initial } : {});
  const broadcast = vi.fn();
  const log = vi.fn();
  const clock = { now: 1000 };
  const sync = createAppStateSync({ appDataStorage, broadcast, log, now: () => clock.now });
  const projects = () => JSON.parse(appDataStorage.data.app).obj.entities.projects;
  return { appDataStorage, broadcast, log, sync, projects, clock };
}

describe('appStateSync (main)', () => {
  it('concurrent patches of two windows (different projects) are both written', async () => {
    const { sync, projects } = setup();
    const [s1, s2] = await Promise.all([
      sync.applyPatch(setProject('a', 'from window 1'), 1),
      sync.applyPatch(setProject('b', 'from window 2'), 2),
    ]);
    expect(projects()).toEqual({ a: { id: 'a', n: 'from window 1' }, b: { id: 'b', n: 'from window 2' } });
    expect([s1, s2]).toEqual([1, 2]);
  })

  it('broadcasts each applied patch with its sequence number and sender', async () => {
    const { sync, broadcast } = setup();
    const patch = setProject('a', 'x');
    await sync.applyPatch(patch, 7);
    expect(broadcast).toHaveBeenCalledWith(1, patch, 7);
  })

  it('an MCP whole-document write based on a read older than a window patch keeps that patch', async () => {
    const { sync, appDataStorage, projects } = setup();
    const mcpStorage = sync.wrapDataStorage(appDataStorage);
    // the MCP tool reads...
    const doc = JSON.parse((await mcpStorage.getText('app'))!);
    // ...a window patch lands...
    await sync.applyPatch(setProject('a', 'window edit'), 1);
    // ...and the tool writes its change (project b) over its old read
    doc.obj.entities.projects.b = { id: 'b', n: 'MCP edit' };
    await mcpStorage.setText('app', JSON.stringify(doc));
    expect(projects()).toEqual({ a: { id: 'a', n: 'window edit' }, b: { id: 'b', n: 'MCP edit' } });
  })

  it('MCP edits of the same entity as a window patch are MCP\'s', async () => {
    const { sync, appDataStorage, projects } = setup();
    const mcpStorage = sync.wrapDataStorage(appDataStorage);
    const doc = JSON.parse((await mcpStorage.getText('app'))!);
    await sync.applyPatch(setProject('a', 'window edit'), 1);
    doc.obj.entities.projects.a = { id: 'a', n: 'MCP edit' };
    await mcpStorage.setText('app', JSON.stringify(doc));
    expect(projects().a).toEqual({ id: 'a', n: 'MCP edit' });
  })

  it('old window patches (past the rebase window) and non-rebasing writers (import) are not rebased on', async () => {
    const { sync, appDataStorage, projects, clock } = setup();
    const doc = JSON.parse(storedDoc);
    await sync.applyPatch(setProject('a', 'window edit'), 1);
    await sync.wrapDataStorage(appDataStorage, { rebaseWrites: false }).setText('app', JSON.stringify(doc));
    expect(projects().a).toEqual({ id: 'a', n: 'A' });

    await sync.applyPatch(setProject('a', 'window edit 2'), 1);
    clock.now += 60_000;
    await sync.wrapDataStorage(appDataStorage).setText('app', JSON.stringify(doc));
    expect(projects().a).toEqual({ id: 'a', n: 'A' });
  })

  it('a write by another main-process writer (MCP) between two patches is merged, not overwritten', async () => {
    const { sync, appDataStorage, projects } = setup();
    const mcpStorage = sync.wrapDataStorage(appDataStorage);
    const p1 = sync.applyPatch(setProject('a', 'window'), 1);
    // MCP rewrites the whole document (adds project c) while the patch is pending
    const mcpWrite = (async () => {
      const doc = JSON.parse((await mcpStorage.getText('app'))!);
      doc.obj.entities.projects.c = { id: 'c', n: 'from MCP' };
      await mcpStorage.setText('app', JSON.stringify(doc));
    })();
    const p2 = sync.applyPatch(setProject('b', 'window 2'), 2);
    await Promise.all([p1, mcpWrite, p2]);
    expect(projects()).toEqual({
      a: { id: 'a', n: 'window' },
      b: { id: 'b', n: 'window 2' },
      c: { id: 'c', n: 'from MCP' },
    });
  })

  it('wrapDataStorage passes other keys straight through', async () => {
    const { sync, appDataStorage } = setup();
    const wrapped = sync.wrapDataStorage(appDataStorage);
    await wrapped.setText('mcp-undo', '[]');
    expect(await wrapped.getText('mcp-undo')).toBe('[]');
  })

  it('rejects a malformed patch without writing', async () => {
    const { sync, appDataStorage, broadcast } = setup();
    expect(await sync.applyPatch({ entities: 'x' }, 1)).toBe(-1);
    expect(appDataStorage.data.app).toBe(storedDoc);
    expect(broadcast).not.toHaveBeenCalled();
  })

  it('creates the document on the first patch', async () => {
    const { sync, appDataStorage } = setup('');
    await sync.applyPatch({ version: 2, full: true, entities: { projects: { set: {} } }, ui: { menuBar: true } }, 1);
    expect(JSON.parse(appDataStorage.data.app)).toEqual({ ver: 2, obj: { entities: { projects: {} }, ui: { menuBar: true } } });
  })

  it('load returns the stored text', async () => {
    const { sync } = setup();
    expect(await sync.load()).toBe(storedDoc);
  })

  it('a failing write rejects that patch and does not block the next ones', async () => {
    const { sync, appDataStorage, projects } = setup();
    const setText = appDataStorage.setText;
    appDataStorage.setText = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockImplementation(setText);
    await expect(sync.applyPatch(setProject('a', 'lost'), 1)).rejects.toThrow('disk full');
    await sync.applyPatch(setProject('b', 'kept'), 1);
    expect(projects().b).toEqual({ id: 'b', n: 'kept' });
  })
})
