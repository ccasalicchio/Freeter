/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStateSyncProvider } from '@/application/interfaces/appStateSyncProvider';
import { AppState, currentAppStateVersion, migrateAppState, PersistentAppState } from '@/base/state/app';
import { AppStateSyncOptions, createFullAppStatePatch, diffAppState, getPatchKeys, normalizeForSync, rebaseOnRemotePatch } from '@/base/state/appStateSync';
import { AppStatePatch } from '@common/base/appStatePatch';
import { isVersionedObject, unwrapVersionedObject } from '@common/base/versionedObject';
import { StateStorage } from '@common/data/stateStorage';
import { Store } from '@common/application/interfaces/store';
import { flushPendingDebounced } from '@common/helpers/debounce';

export interface SyncedAppStateStorage extends StateStorage<AppState, PersistentAppState> {
  /** call once the store has loaded: the loaded state becomes the sync base */
  attachStore(store: Store<AppState>): void;
  /** sends the pending patch now */
  flush(): Promise<void>;
}

interface Deps {
  syncProvider: AppStateSyncProvider;
  options: AppStateSyncOptions;
  debounceMs?: number;
  /** the window's current project was deleted by another window */
  onLostCurrentProject?: () => void;
  log?: (msg: string) => void;
}

/**
 * The renderer's app-state persistence in multi-window mode (T020,
 * docs/multi-window-plan.md): instead of writing the whole `app` document,
 * it sends main the diff against the last synced state (`base`), and merges
 * the patches of other windows that main broadcasts.
 */
export function createSyncedAppStateStorage({ syncProvider, options, debounceMs = 300, onLostCurrentProject, log }: Deps): SyncedAppStateStorage {
  let base: AppState | null = null;
  let store: Store<AppState> | null = null;
  let needsFullSave = false;
  let pending: AppState | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let sendChain: Promise<void> = Promise.resolve();
  const remoteQueue: [number, AppStatePatch][] = [];
  /** main's sequence number of this window's latest write of each entity/ui key */
  const ownSeqByKey = new Map<string, number>();

  function applyRemote(seq: number, patch: AppStatePatch) {
    if (!base || !store) {
      return;
    }
    for (const [key, ownSeq] of ownSeqByKey) {
      if (ownSeq < seq) {
        ownSeqByKey.delete(key); // older than anything main sends from now on
      }
    }
    const current = store.get();
    const res = rebaseOnRemotePatch(current, base, patch, options, key => (ownSeqByKey.get(key) ?? -1) > seq);
    base = res.base;
    if (res.local !== current) {
      store.set(res.local);
    }
    if (res.lostCurrentProject) {
      onLostCurrentProject?.();
    }
  }

  function drainRemoteQueue() {
    while (!inFlight && base && store && remoteQueue.length > 0) {
      const [seq, patch] = remoteQueue.shift() as [number, AppStatePatch];
      applyRemote(seq, patch);
    }
  }

  // (re)starts the debounce of the pending patch (sendPending is set below)
  const self = { sendPending: (): Promise<void> => Promise.resolve() };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { void self.sendPending(); }, debounceMs);
  };

  async function send(patch: AppStatePatch, sentState: AppState, prevBase: AppState) {
    base = sentState;
    inFlight = true;
    try {
      const seq = await syncProvider.sendPatch(patch);
      if (seq < 0) {
        throw new Error('patch rejected');
      }
      for (const key of getPatchKeys(patch)) {
        ownSeqByKey.set(key, seq);
      }
    } catch (err) {
      // nothing written: diff against the previous base again next time
      log?.(`app state sync: could not save (${err instanceof Error ? err.message : String(err)}), retrying`);
      base = prevBase;
      if (store) {
        pending = store.get();
        schedule();
      }
    } finally {
      inFlight = false;
      drainRemoteQueue();
    }
  }

  function sendPending(): Promise<void> {
    sendChain = sendChain.then(async () => {
      if (!base || !pending) {
        return;
      }
      const next = pending;
      pending = null;
      const patch = diffAppState(base, next, options);
      if (patch) {
        await send(patch, normalizeForSync(next, base, options), base);
      }
    });
    return sendChain;
  }
  self.sendPending = sendPending;

  syncProvider.onRemotePatch((seq, patch) => {
    remoteQueue.push([seq, patch]);
    drainRemoteQueue();
  });
  syncProvider.onFlushRequest(async () => {
    // pending debounced widget data saves (note text, to-dos) first: main is
    // about to close/reload this window or quit
    await flushPendingDebounced();
    clearTimeout(timer);
    await sendPending();
  });

  return {
    async loadState() {
      const text = await syncProvider.load();
      let doc: unknown = null;
      try {
        doc = text ? JSON.parse(text) : null;
      } catch {
        doc = null;
      }
      if (!doc || typeof doc !== 'object' || !isVersionedObject(doc)) {
        needsFullSave = true;
        return null;
      }
      if (doc.ver < currentAppStateVersion) {
        needsFullSave = true;
      }
      return unwrapVersionedObject(doc, currentAppStateVersion, migrateAppState);
    },

    saveState(state) {
      if (!base) {
        return;
      }
      pending = state;
      schedule();
    },

    attachStore(appStore) {
      store = appStore;
      const loaded = appStore.get();
      if (needsFullSave) {
        // first run or migrated: store the whole (migrated) state once
        needsFullSave = false;
        sendChain = sendChain.then(() => send(createFullAppStatePatch(loaded), loaded, loaded));
      } else {
        base = loaded;
      }
      drainRemoteQueue();
    },

    flush() {
      clearTimeout(timer);
      return sendPending();
    }
  }
}
