/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Multi-window app-state sync (T020, see docs/multi-window-plan.md).
 *
 * Renderers don't write the whole persisted `app` document anymore: they send
 * entity-level patches to main, which applies them to the stored document (read,
 * apply, write — under one lock) and broadcasts them to the other windows. Two
 * windows editing different entities therefore never overwrite each other.
 */

export interface EntityCollectionPatch {
  /** entities to add or replace, by id (persisted form) */
  set?: Record<string, unknown>;
  /** ids of entities to delete */
  del?: string[];
}

export interface AppStatePatch {
  /** the persisted app-state version the sender uses */
  version: number;
  /**
   * The patch holds the whole persisted state: collections and ui are replaced,
   * not merged (sent once after the sender migrated an older stored version).
   */
  full?: boolean;
  entities?: Record<string, EntityCollectionPatch>;
  /** top-level persisted ui keys, replaced as a whole */
  ui?: Record<string, unknown>;
}

/** The persisted `app` document: a versioned object (see versionedObject.ts) */
export interface AppStateDocument {
  ver: number;
  obj: {
    entities?: Record<string, Record<string, unknown> | undefined>;
    ui?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function isAppStatePatchEmpty(patch: AppStatePatch): boolean {
  if (patch.full) {
    return false;
  }
  const entitiesEmpty = Object.values(patch.entities ?? {}).every(c => Object.keys(c.set ?? {}).length === 0 && (c.del ?? []).length === 0);
  return entitiesEmpty && Object.keys(patch.ui ?? {}).length === 0;
}

/** Structural check of a patch received over IPC (untrusted shape) */
export function isAppStatePatch(value: unknown): value is AppStatePatch {
  if (!isRecord(value) || typeof value.version !== 'number') {
    return false;
  }
  if (value.full !== undefined && typeof value.full !== 'boolean') {
    return false;
  }
  if (value.ui !== undefined && !isRecord(value.ui)) {
    return false;
  }
  if (value.entities !== undefined) {
    if (!isRecord(value.entities)) {
      return false;
    }
    for (const coll of Object.values(value.entities)) {
      if (!isRecord(coll)) {
        return false;
      }
      if (coll.set !== undefined && !isRecord(coll.set)) {
        return false;
      }
      if (coll.del !== undefined && !(Array.isArray(coll.del) && coll.del.every(id => typeof id === 'string'))) {
        return false;
      }
    }
  }
  return true;
}

/** Parses the stored `app` text; null when absent or unreadable */
export function parseAppStateDocument(text: string | undefined): AppStateDocument | null {
  if (!text) {
    return null;
  }
  try {
    const doc = JSON.parse(text);
    if (isRecord(doc) && typeof doc.ver === 'number' && isRecord(doc.obj)) {
      return doc as unknown as AppStateDocument;
    }
  } catch {
    // unreadable
  }
  return null;
}

/**
 * Applies a patch to the stored document and returns the new document (the
 * input is not mutated). Entity sets/deletes and ui keys of the patch win;
 * everything the patch doesn't mention is kept as stored.
 */
export function applyAppStatePatch(doc: AppStateDocument | null, patch: AppStatePatch): AppStateDocument {
  const base: AppStateDocument = doc && !patch.full ? doc : { ver: patch.version, obj: {} };
  const entities: Record<string, Record<string, unknown> | undefined> = { ...(base.obj.entities ?? {}) };
  for (const [collName, collPatch] of Object.entries(patch.entities ?? {})) {
    const coll: Record<string, unknown> = { ...(patch.full ? {} : entities[collName] ?? {}) };
    for (const id of collPatch.del ?? []) {
      delete coll[id];
    }
    for (const [id, entity] of Object.entries(collPatch.set ?? {})) {
      coll[id] = entity;
    }
    entities[collName] = coll;
  }
  const ui: Record<string, unknown> = { ...(patch.full ? {} : base.obj.ui ?? {}), ...(patch.ui ?? {}) };
  return {
    ver: Math.max(base.ver, patch.version),
    obj: {
      ...base.obj,
      entities,
      ui
    }
  };
}
