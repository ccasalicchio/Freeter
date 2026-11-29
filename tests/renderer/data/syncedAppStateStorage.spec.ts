/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStateSyncProvider } from '@/application/interfaces/appStateSyncProvider';
import { AppState, createPersistentAppState, currentAppStateVersion } from '@/base/state/app';
import { AppStateSyncOptions } from '@/base/state/appStateSync';
import { createAppStore } from '@/data/appStore';
import { createSyncedAppStateStorage } from '@/data/syncedAppStateStorage';
import { AppStatePatch, applyAppStatePatch, parseAppStateDocument } from '@common/base/appStatePatch';
import { createVersionedObject } from '@common/base/versionedObject';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureProjectA, fixtureProjectB } from '@tests/base/fixtures/project';
import { fixtureWorkflowA, fixtureWorkflowB } from '@tests/base/fixtures/workflow';

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

/** settles all pending timers/IPC of the simulated windows */
async function settle() {
  for (let i = 0; i < 10; i++) {
    await tick(15);
  }
}

function initialState(): AppState {
  const prjA = fixtureProjectA({ workflowIds: [], currentWorkflowId: '' });
  const prjB = fixtureProjectB({ workflowIds: [], currentWorkflowId: '' });
  return fixtureAppState({
    entities: {
      projects: { [prjA.id]: prjA, [prjB.id]: prjB },
      workflows: {},
      widgets: {},
      apps: {},
    },
    ui: {
      projectSwitcher: { currentProjectId: prjA.id, projectIds: [prjA.id, prjB.id], pos: 2 },
    }
  });
}

interface HubClient {
  remote?: (seq: number, patch: AppStatePatch) => void;
  flush?: () => Promise<void>;
  /** extra delay of this client's patch responses */
  responseDelay: number;
  /** extra delay of the broadcasts this client receives */
  broadcastDelay: number;
}

/** a fake main process: applies patches to its stored text and broadcasts them (like appStateSync in main) */
function createHub(storedText: string | undefined) {
  let text = storedText;
  let seq = 0;
  const clients = new Map<number, HubClient>();
  return {
    getText: () => text,
    getDoc: () => parseAppStateDocument(text),
    clients,
    flushAll: async () => { await Promise.all([...clients.values()].map(c => c.flush?.())); },
    provider(id: number): AppStateSyncProvider {
      const client: HubClient = { responseDelay: 0, broadcastDelay: 0 };
      clients.set(id, client);
      return {
        load: async () => text,
        sendPatch: async patch => {
          await tick();
          // a structured clone: the patch crosses IPC
          const received = JSON.parse(JSON.stringify(patch)) as AppStatePatch;
          text = JSON.stringify(applyAppStatePatch(parseAppStateDocument(text), received));
          seq += 1;
          const mySeq = seq;
          for (const [otherId, other] of clients) {
            if (otherId !== id) {
              setTimeout(() => other.remote?.(mySeq, received), other.broadcastDelay);
            }
          }
          await tick(client.responseDelay);
          return mySeq;
        },
        onRemotePatch: listener => { client.remote = listener; return () => { client.remote = undefined; }; },
        onFlushRequest: flush => { client.flush = flush; return () => { client.flush = undefined; }; },
      }
    }
  }
}

async function openWindow(hub: ReturnType<typeof createHub>, id: number, options: AppStateSyncOptions, onLostCurrentProject?: () => void, debounceMs = 5) {
  const storage = createSyncedAppStateStorage({ syncProvider: hub.provider(id), options, debounceMs, onLostCurrentProject });
  let resolve!: () => void;
  const promise = new Promise<void>(r => { resolve = r; });
  const [store] = createAppStore({ stateStorage: storage }, initialState(), () => {
    storage.attachStore(store);
    resolve();
  });
  await promise;
  return { store, storage, client: hub.clients.get(id) as HubClient };
}

const persisted = (state: AppState) => JSON.stringify(createVersionedObject(createPersistentAppState(state), currentAppStateVersion));

const renameProject = (state: AppState, id: string, name: string): AppState => ({
  ...state,
  entities: {
    ...state.entities,
    projects: {
      ...state.entities.projects,
      [id]: { ...state.entities.projects[id]!, settings: { ...state.entities.projects[id]!.settings, name } }
    }
  }
});

const addWorkflow = (state: AppState, projectId: string, workflowId: string, name: string): AppState => {
  const wfl = (workflowId === 'WA' ? fixtureWorkflowA : fixtureWorkflowB)({ id: workflowId, settings: { name, memSaver: {} }, layout: [] });
  const prj = state.entities.projects[projectId]!;
  return {
    ...state,
    entities: {
      ...state.entities,
      workflows: { ...state.entities.workflows, [workflowId]: wfl },
      projects: { ...state.entities.projects, [projectId]: { ...prj, workflowIds: [...prj.workflowIds, workflowId], currentWorkflowId: workflowId } }
    }
  }
};

const switchProject = (state: AppState, id: string): AppState => ({
  ...state,
  ui: { ...state.ui, projectSwitcher: { ...state.ui.projectSwitcher, currentProjectId: id } }
});

describe('synced app state storage (two windows, T020)', () => {
  it('two windows editing different projects concurrently: nothing is lost', async () => {
    const hub = createHub(persisted(initialState()));
    const w1 = await openWindow(hub, 1, { windowLocal: false });
    const w2 = await openWindow(hub, 2, { windowLocal: true });
    w2.store.set(switchProject(w2.store.get(), 'P-B'));

    // both edit at the same time, before either one saved
    w1.store.set(addWorkflow(renameProject(w1.store.get(), 'P-A', 'A from window 1'), 'P-A', 'WA', 'Workflow of A'));
    w2.store.set(addWorkflow(renameProject(w2.store.get(), 'P-B', 'B from window 2'), 'P-B', 'WB', 'Workflow of B'));
    await settle();

    const doc = hub.getDoc()!;
    const projects = doc.obj.entities!.projects as Record<string, AppState['entities']['projects'][string]>;
    expect(projects['P-A']!.settings.name).toBe('A from window 1');
    expect(projects['P-B']!.settings.name).toBe('B from window 2');
    expect(projects['P-A']!.workflowIds).toEqual(['WA']);
    expect(projects['P-B']!.workflowIds).toEqual(['WB']);
    expect(Object.keys(doc.obj.entities!.workflows!).sort()).toEqual(['WA', 'WB']);

    // both windows converged on both edits, each still showing its own project
    for (const w of [w1, w2]) {
      const s = w.store.get();
      expect(s.entities.projects['P-A']!.settings.name).toBe('A from window 1');
      expect(s.entities.projects['P-B']!.settings.name).toBe('B from window 2');
      expect(Object.keys(s.entities.workflows).sort()).toEqual(['WA', 'WB']);
    }
    expect(w1.store.get().ui.projectSwitcher.currentProjectId).toBe('P-A');
    expect(w2.store.get().ui.projectSwitcher.currentProjectId).toBe('P-B');

    // the persisted current project is the primary's
    expect((doc.obj.ui!.projectSwitcher as { currentProjectId: string }).currentProjectId).toBe('P-A');

    // "reload": a window opened now loads both edits
    const w3 = await openWindow(hub, 3, { windowLocal: false });
    expect(w3.store.get().entities.projects['P-A']!.settings.name).toBe('A from window 1');
    expect(w3.store.get().entities.projects['P-B']!.settings.name).toBe('B from window 2');
  })

  it('a remote patch arriving while a local edit is pending keeps the local edit and applies the rest', async () => {
    const hub = createHub(persisted(initialState()));
    // window 1 saves with a long debounce: its edit stays pending
    const w1 = await openWindow(hub, 1, { windowLocal: false }, undefined, 10_000);
    const w2 = await openWindow(hub, 2, { windowLocal: true });

    w1.store.set(renameProject(w1.store.get(), 'P-A', 'pending in 1'));
    // window 2 saves first (window 1's edit is still in its debounce)
    w2.store.set(renameProject(renameProject(w2.store.get(), 'P-A', 'from 2'), 'P-B', 'B from 2'));
    await w2.storage.flush();
    await tick(1);
    expect(w1.store.get().entities.projects['P-A']!.settings.name).toBe('pending in 1');
    expect(w1.store.get().entities.projects['P-B']!.settings.name).toBe('B from 2');

    await w1.storage.flush();
    await settle();
    // window 1 saved later: its edit wins, and both windows agree
    const projects = hub.getDoc()!.obj.entities!.projects as Record<string, AppState['entities']['projects'][string]>;
    expect(projects['P-A']!.settings.name).toBe('pending in 1');
    expect(projects['P-B']!.settings.name).toBe('B from 2');
    expect(w2.store.get().entities.projects['P-A']!.settings.name).toBe('pending in 1');
  })

  it('converges on main\'s order when a broadcast is delivered after the own write (seq bookkeeping)', async () => {
    const hub = createHub(persisted(initialState()));
    const w1 = await openWindow(hub, 1, { windowLocal: false });
    const w2 = await openWindow(hub, 2, { windowLocal: true });
    // window 2's patch is applied first at main, but its broadcast reaches window 1 late
    w1.client.broadcastDelay = 60;

    w2.store.set(renameProject(w2.store.get(), 'P-A', 'first at main'));
    await w2.storage.flush();
    w1.store.set(renameProject(w1.store.get(), 'P-A', 'second at main'));
    await w1.storage.flush();
    await tick(100);
    await settle();

    const projects = hub.getDoc()!.obj.entities!.projects as Record<string, AppState['entities']['projects'][string]>;
    expect(projects['P-A']!.settings.name).toBe('second at main');
    expect(w1.store.get().entities.projects['P-A']!.settings.name).toBe('second at main');
    expect(w2.store.get().entities.projects['P-A']!.settings.name).toBe('second at main');
  })

  it('applies remote patches that arrive while its own patch is in flight after the answer', async () => {
    const hub = createHub(persisted(initialState()));
    const w1 = await openWindow(hub, 1, { windowLocal: false });
    const w2 = await openWindow(hub, 2, { windowLocal: true });
    w1.client.responseDelay = 50; // window 1's answer is slow

    w1.store.set(renameProject(w1.store.get(), 'P-A', 'first at main'));
    const sending = w1.storage.flush();
    await tick(5);
    w2.store.set(renameProject(w2.store.get(), 'P-A', 'second at main'));
    await w2.storage.flush();
    await sending;
    await settle();

    const projects = hub.getDoc()!.obj.entities!.projects as Record<string, AppState['entities']['projects'][string]>;
    expect(projects['P-A']!.settings.name).toBe('second at main');
    expect(w1.store.get().entities.projects['P-A']!.settings.name).toBe('second at main');
  })

  it('a secondary window switching projects never changes the persisted current project', async () => {
    const hub = createHub(persisted(initialState()));
    await openWindow(hub, 1, { windowLocal: false });
    const w2 = await openWindow(hub, 2, { windowLocal: true });
    w2.store.set(switchProject(w2.store.get(), 'P-B'));
    await w2.storage.flush();
    await settle();
    expect((hub.getDoc()!.obj.ui!.projectSwitcher as { currentProjectId: string }).currentProjectId).toBe('P-A');
  })

  it('a flush request sends the pending edit at once', async () => {
    const hub = createHub(persisted(initialState()));
    const w1 = await openWindow(hub, 1, { windowLocal: false });
    w1.store.set(renameProject(w1.store.get(), 'P-A', 'flushed'));
    await hub.flushAll();
    expect((hub.getDoc()!.obj.entities!.projects as Record<string, { settings: { name: string } }>)['P-A'].settings.name).toBe('flushed');
  })

  it('first run (nothing stored): saves the whole state once', async () => {
    const hub = createHub(undefined);
    await openWindow(hub, 1, { windowLocal: false });
    await settle();
    const doc = hub.getDoc()!;
    expect(doc.ver).toBe(currentAppStateVersion);
    expect(Object.keys(doc.obj.ui!).sort()).toEqual(['appConfig', 'apps', 'editTogglePos', 'menuBar', 'projectSwitcher', 'shelf', 'topBar']);
  })

  it('an older stored version: the migrated state is saved whole', async () => {
    const old = JSON.stringify({ ver: 1, obj: createPersistentAppState(initialState()) });
    const hub = createHub(old);
    await openWindow(hub, 1, { windowLocal: false });
    await settle();
    expect(hub.getDoc()!.ver).toBe(currentAppStateVersion);
  })

  it('a secondary window whose project another window deleted is told so', async () => {
    const hub = createHub(persisted(initialState()));
    const w1 = await openWindow(hub, 1, { windowLocal: false });
    const lost = vi.fn();
    const w2 = await openWindow(hub, 2, { windowLocal: true }, lost);
    w2.store.set(switchProject(w2.store.get(), 'P-B'));

    const s = w1.store.get();
    const { ['P-B']: _removed, ...rest } = s.entities.projects;
    w1.store.set({ ...s, entities: { ...s.entities, projects: rest }, ui: { ...s.ui, projectSwitcher: { ...s.ui.projectSwitcher, projectIds: ['P-A'] } } });
    await settle();
    expect(lost).toHaveBeenCalled();
  })
})
