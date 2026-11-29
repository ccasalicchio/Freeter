/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorage } from '@common/application/interfaces/dataStorage';
import { AppStateDocument, AppStatePatch, applyAppStatePatch, isAppStatePatch, parseAppStateDocument } from '@common/base/appStatePatch';
import { appStateDataStoragKey } from '@common/data/stateStorage';

type PatchKey = readonly ['e', string, string] | readonly ['u', string];

function patchKeys(patch: AppStatePatch): PatchKey[] {
  const keys: PatchKey[] = [];
  for (const [coll, collPatch] of Object.entries(patch.entities ?? {})) {
    for (const id of [...Object.keys(collPatch.set ?? {}), ...(collPatch.del ?? [])]) {
      keys.push(['e', coll, id]);
    }
  }
  for (const key of Object.keys(patch.ui ?? {})) {
    keys.push(['u', key]);
  }
  return keys;
}

function getAt(doc: AppStateDocument | null, key: PatchKey): unknown {
  return key[0] === 'e' ? doc?.obj.entities?.[key[1]]?.[key[2]] : doc?.obj.ui?.[key[1]];
}

function setAt(doc: AppStateDocument, key: PatchKey, value: unknown): void {
  if (key[0] === 'e') {
    const entities = (doc.obj.entities ??= {});
    const coll = (entities[key[1]] ??= {});
    if (value === undefined) {
      delete coll[key[2]];
    } else {
      coll[key[2]] = value;
    }
  } else {
    const ui = (doc.obj.ui ??= {});
    if (value === undefined) {
      delete ui[key[1]];
    } else {
      ui[key[1]] = value;
    }
  }
}

const json = (v: unknown) => v === undefined ? undefined : JSON.stringify(v);

interface AppliedPatch {
  at: number;
  /** the JSON of each patched entity/ui key before the patch */
  before: [PatchKey, string | undefined][];
}

/**
 * How long applied window patches are kept to rebase whole-document writes on:
 * longer than an MCP tool's read-to-write time, short enough that a deliberate
 * write of an older value (rare) is not mistaken for a stale one.
 */
const appliedPatchesTtlMs = 5_000;
const appliedPatchesMax = 500;

interface Deps {
  /** the main-process app DataStorage (holds the `app` key) */
  appDataStorage: DataStorage;
  /** sends an applied patch to every window except the sender */
  broadcast: (seq: number, patch: AppStatePatch, senderId: number) => void;
  log?: (level: 'warn' | 'error', msg: string) => void;
  now?: () => number;
}

/**
 * Main's single writer of the persisted `app` document (T020,
 * docs/multi-window-plan.md). Every write of the `app` key — window patches,
 * MCP tools, ingest, profile import — runs under one lock, and each window
 * patch re-reads the stored document before applying, so a write made by
 * anyone else in between is merged at entity level instead of overwritten.
 */
export function createAppStateSync({ appDataStorage, broadcast, log, now = () => Date.now() }: Deps) {
  let seq = 0;
  let lockChain: Promise<unknown> = Promise.resolve();
  let appliedPatches: AppliedPatch[] = [];

  function rememberPatch(doc: AppStateDocument | null, patch: AppStatePatch) {
    const at = now();
    appliedPatches = appliedPatches.filter(p => at - p.at <= appliedPatchesTtlMs).slice(-(appliedPatchesMax - 1));
    if (!patch.full) {
      appliedPatches.push({ at, before: patchKeys(patch).map(key => [key, json(getAt(doc, key))]) });
    }
  }

  /**
   * A whole-document write (an MCP tool: read, compute, write) may be based on
   * a read made before some window patches were applied, and would undo them.
   * For every entity/ui key of a recent window patch: if the written document
   * still has the value from before that patch (the writer didn't change it),
   * the current value is kept. Keys the writer did change are its own.
   */
  function rebaseWholeWrite(text: string, storedText: string | undefined): string {
    const written = parseAppStateDocument(text);
    const stored = parseAppStateDocument(storedText);
    if (!written || !stored || appliedPatches.length === 0) {
      return text;
    }
    let changed = false;
    const at = now();
    for (const { before } of appliedPatches.filter(p => at - p.at <= appliedPatchesTtlMs)) {
      for (const [key, beforeJson] of before) {
        const writtenJson = json(getAt(written, key));
        const storedValue = getAt(stored, key);
        if (writtenJson === beforeJson && json(storedValue) !== beforeJson) {
          setAt(written, key, storedValue === undefined ? undefined : JSON.parse(JSON.stringify(storedValue)));
          changed = true;
        }
      }
    }
    return changed ? JSON.stringify(written) : text;
  }

  /** runs fn exclusively with every other app-state write */
  function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = lockChain.then(fn);
    lockChain = run.catch(() => undefined);
    return run;
  }

  return {
    runExclusive,

    load(): Promise<string | undefined> {
      return runExclusive(() => appDataStorage.getText(appStateDataStoragKey));
    },

    /** applies a window's patch; resolves with its sequence number, or -1 if rejected */
    applyPatch(patch: unknown, senderId: number): Promise<number> {
      if (!isAppStatePatch(patch)) {
        log?.('warn', 'app state sync: malformed patch rejected');
        return Promise.resolve(-1);
      }
      return runExclusive(async () => {
        const text = await appDataStorage.getText(appStateDataStoragKey);
        const doc = parseAppStateDocument(text);
        if (text && !doc) {
          log?.('error', 'app state sync: the stored app state is unreadable; patch applied to a fresh document');
        }
        if (doc && !patch.full && doc.ver > patch.version) {
          log?.('warn', `app state sync: patch of version ${patch.version} applied to a stored version ${doc.ver}`);
        }
        const next = applyAppStatePatch(doc, patch);
        await appDataStorage.setText(appStateDataStoragKey, JSON.stringify(next));
        rememberPatch(doc, patch);
        seq += 1;
        broadcast(seq, patch, senderId);
        return seq;
      });
    },

    /**
     * A DataStorage for other main-process writers of the `app` key (the MCP
     * server, profile import): its `app` reads and writes run under the same
     * lock, so they never interleave with a window patch's read-apply-write,
     * and a whole-document write is rebased on the window patches it missed
     * (see rebaseWholeWrite).
     */
    wrapDataStorage(storage: DataStorage, opts: { rebaseWrites?: boolean } = {}): DataStorage {
      const { rebaseWrites = true } = opts;
      return {
        ...storage,
        getText: key => key === appStateDataStoragKey ? runExclusive(() => storage.getText(key)) : storage.getText(key),
        setText: (key, text) => key === appStateDataStoragKey
          ? runExclusive(async () => {
            const toWrite = rebaseWrites ? rebaseWholeWrite(text, await storage.getText(key)) : text;
            await storage.setText(key, toWrite);
          })
          : storage.setText(key, text),
        deleteItem: key => storage.deleteItem(key),
        clear: () => runExclusive(() => storage.clear()),
        getKeys: () => storage.getKeys(),
      }
    }
  }
}

export type AppStateSync = ReturnType<typeof createAppStateSync>;
