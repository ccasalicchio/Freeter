/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppState, currentAppStateVersion, getPersistentUiState, getPersistentWidget, prepareWidgetSettings } from '@/base/state/app';
import { EntitiesState } from '@/base/state/entities';
import { Widget } from '@/base/widget';
import { AppStatePatch, EntityCollectionPatch, isAppStatePatchEmpty } from '@common/base/appStatePatch';

/**
 * Pure diff/rebase of the renderer's app state against the state last synced
 * with main (T020, docs/multi-window-plan.md). `base` is what this window
 * knows main has; the store holds `base` plus this window's unsent changes.
 */

export interface AppStateSyncOptions {
  /**
   * A secondary window: its current project is window-local and never
   * written into the persisted state (the primary's current project is the
   * persisted one, restored at start).
   */
  windowLocal: boolean;
  /**
   * When another window deletes this window's current project: 'first' falls
   * back to the first remaining project (default); 'none' leaves no current
   * project, for the caller to pick one no other window shows (the primary
   * window, which asks main which projects are taken)
   */
  lostProjectFallback?: 'first' | 'none';
}

type SyncedCollection = Exclude<keyof EntitiesState, 'widgetTypes'>;
type AnyCollection = Record<string, object>;

/** entity collections that are persisted (and so synced) */
export function getSyncedCollections(state: AppState): SyncedCollection[] {
  return (Object.keys(state.entities) as (keyof EntitiesState)[]).filter((c): c is SyncedCollection => c !== 'widgetTypes');
}

function persistEntity(coll: string, entity: object): object {
  return coll === 'widgets' ? getPersistentWidget(entity as Widget) : entity;
}

const json = (v: unknown) => JSON.stringify(v);

function samePersisted(coll: string, a: object | undefined, b: object | undefined): boolean {
  if (a === b) {
    return true;
  }
  if (a === undefined || b === undefined) {
    return false;
  }
  return json(persistEntity(coll, a)) === json(persistEntity(coll, b));
}

/** key of an entity or ui key inside a patch, for bookkeeping of own writes */
export const entityKey = (coll: string, id: string) => `e:${coll}:${id}`;
export const uiKey = (key: string) => `u:${key}`;

export function getPatchKeys(patch: AppStatePatch): string[] {
  const keys: string[] = [];
  for (const [coll, collPatch] of Object.entries(patch.entities ?? {})) {
    for (const id of Object.keys(collPatch.set ?? {})) {
      keys.push(entityKey(coll, id));
    }
    for (const id of collPatch.del ?? []) {
      keys.push(entityKey(coll, id));
    }
  }
  for (const key of Object.keys(patch.ui ?? {})) {
    keys.push(uiKey(key));
  }
  return keys;
}

/**
 * The state as it is sent to main: for a secondary window, the current
 * project is replaced by the base's (so it is never written by this window).
 */
export function normalizeForSync(state: AppState, base: AppState, opts: AppStateSyncOptions): AppState {
  if (!opts.windowLocal || state.ui.projectSwitcher.currentProjectId === base.ui.projectSwitcher.currentProjectId) {
    return state;
  }
  return {
    ...state,
    ui: {
      ...state.ui,
      projectSwitcher: {
        ...state.ui.projectSwitcher,
        currentProjectId: base.ui.projectSwitcher.currentProjectId
      }
    }
  }
}

/**
 * The patch that brings main from `base` to `next` (null when nothing
 * persisted changed). Entities compare by reference first and then by their
 * persisted JSON, so runtime-only changes (a widget's exposedApi) send nothing.
 */
export function diffAppState(base: AppState, next: AppState, opts: AppStateSyncOptions): AppStatePatch | null {
  const normNext = normalizeForSync(next, base, opts);
  const entities: Record<string, EntityCollectionPatch> = {};
  for (const coll of getSyncedCollections(normNext)) {
    const b = base.entities[coll] as AnyCollection;
    const n = normNext.entities[coll] as AnyCollection;
    if (b === n) {
      continue;
    }
    const set: Record<string, unknown> = {};
    const del: string[] = [];
    for (const [id, entity] of Object.entries(n)) {
      if (!samePersisted(coll, entity, b[id])) {
        set[id] = persistEntity(coll, entity);
      }
    }
    for (const id of Object.keys(b)) {
      if (!(id in n)) {
        del.push(id);
      }
    }
    if (Object.keys(set).length > 0 || del.length > 0) {
      entities[coll] = {
        ...(Object.keys(set).length > 0 ? { set } : {}),
        ...(del.length > 0 ? { del } : {}),
      };
    }
  }

  const ui: Record<string, unknown> = {};
  if (base.ui !== normNext.ui) {
    const bu = getPersistentUiState(base.ui) as Record<string, unknown>;
    const nu = getPersistentUiState(normNext.ui) as Record<string, unknown>;
    for (const [key, value] of Object.entries(nu)) {
      if (value !== bu[key] && json(value) !== json(bu[key])) {
        ui[key] = value;
      }
    }
  }

  const patch: AppStatePatch = {
    version: currentAppStateVersion,
    ...(Object.keys(entities).length > 0 ? { entities } : {}),
    ...(Object.keys(ui).length > 0 ? { ui } : {}),
  };
  return isAppStatePatchEmpty(patch) ? null : patch;
}

/** The whole persisted state as one patch (first save, or after a migration) */
export function createFullAppStatePatch(state: AppState): AppStatePatch {
  const entities: Record<string, EntityCollectionPatch> = {};
  for (const coll of getSyncedCollections(state)) {
    const set: Record<string, unknown> = {};
    for (const [id, entity] of Object.entries(state.entities[coll] as AnyCollection)) {
      set[id] = persistEntity(coll, entity);
    }
    entities[coll] = { set };
  }
  return {
    version: currentAppStateVersion,
    full: true,
    entities,
    ui: { ...getPersistentUiState(state.ui) }
  }
}

export interface RebaseResult {
  local: AppState;
  base: AppState;
  /** the window's current project no longer exists (it was switched to another one) */
  lostCurrentProject: boolean;
}

/**
 * Applies a patch made by another window (as broadcast by main) to this
 * window's state and base.
 *
 * - Everything goes into `base` (base mirrors main).
 * - An entity/ui key goes into the store too, unless this window has an unsent
 *   change of the same entity/key, or `isOwnNewer(key)` says this window's own
 *   write of it reached main after the remote one: then the local value is kept
 *   (main has, or will get, it last), so all windows converge on main's order.
 * - The current project is window-local: incoming patches never switch it
 *   (only if it was deleted, to the first remaining project).
 * - Widgets get their type's settings defaults and keep their runtime fields.
 */
export function rebaseOnRemotePatch(
  local: AppState,
  base: AppState,
  patch: AppStatePatch,
  opts: AppStateSyncOptions,
  isOwnNewer: (key: string) => boolean = () => false
): RebaseResult {
  const localEntities = { ...local.entities } as unknown as Record<string, AnyCollection>;
  const baseEntities = { ...base.entities } as unknown as Record<string, AnyCollection>;

  const prepare = (coll: string, entity: object, localEntity: object | undefined): object => {
    if (coll !== 'widgets') {
      return entity;
    }
    const prepared = prepareWidgetSettings(entity as Widget, local.entities.widgetTypes);
    const exposedApi = (localEntity as Widget | undefined)?.exposedApi;
    return exposedApi ? { ...prepared, exposedApi } : prepared;
  }

  for (const [coll, collPatch] of Object.entries(patch.entities ?? {})) {
    if (coll === 'widgetTypes') {
      continue;
    }
    const l: AnyCollection = { ...(localEntities[coll] ?? {}) };
    const b: AnyCollection = { ...(baseEntities[coll] ?? {}) };
    const isPending = (id: string) => isOwnNewer(entityKey(coll, id)) || !samePersisted(coll, l[id], b[id]);
    const ids = patch.full
      ? new Set([...Object.keys(b), ...Object.keys(collPatch.set ?? {})])
      : new Set([...(collPatch.del ?? []), ...Object.keys(collPatch.set ?? {})]);
    for (const id of ids) {
      const remote = collPatch.set?.[id] as object | undefined;
      const pending = isPending(id);
      if (remote === undefined) {
        delete b[id];
        if (!pending) {
          delete l[id];
        }
      } else {
        const prepared = prepare(coll, remote, l[id]);
        b[id] = prepared;
        if (!pending) {
          l[id] = prepared;
        }
      }
    }
    localEntities[coll] = l;
    baseEntities[coll] = b;
  }

  let localUi = local.ui;
  let baseUi = base.ui;
  if (patch.ui && Object.keys(patch.ui).length > 0) {
    const lu = getPersistentUiState(normalizeForSync(local, base, opts).ui) as Record<string, unknown>;
    const bu = getPersistentUiState(base.ui) as Record<string, unknown>;
    const nextLocalUi: Record<string, unknown> = { ...local.ui };
    const nextBaseUi: Record<string, unknown> = { ...base.ui };
    for (const [key, value] of Object.entries(patch.ui)) {
      if (!(key in bu) && !(key in lu)) {
        continue; // not a persisted ui key of this version
      }
      nextBaseUi[key] = value;
      const pending = isOwnNewer(uiKey(key)) || json(lu[key]) !== json(bu[key]);
      if (!pending) {
        nextLocalUi[key] = value;
      }
    }
    // the current project is window-local
    nextLocalUi.projectSwitcher = {
      ...(nextLocalUi.projectSwitcher as AppState['ui']['projectSwitcher']),
      currentProjectId: local.ui.projectSwitcher.currentProjectId
    };
    localUi = nextLocalUi as unknown as AppState['ui'];
    baseUi = nextBaseUi as unknown as AppState['ui'];
  }

  let nextLocal: AppState = {
    ...local,
    entities: localEntities as unknown as EntitiesState,
    ui: localUi
  };
  const nextBase: AppState = {
    ...base,
    entities: baseEntities as unknown as EntitiesState,
    ui: baseUi
  };

  const { currentProjectId, projectIds } = nextLocal.ui.projectSwitcher;
  let lostCurrentProject = false;
  if (currentProjectId !== '' && (!projectIds.includes(currentProjectId) || !nextLocal.entities.projects[currentProjectId])) {
    lostCurrentProject = true;
    nextLocal = {
      ...nextLocal,
      ui: {
        ...nextLocal.ui,
        projectSwitcher: {
          ...nextLocal.ui.projectSwitcher,
          currentProjectId: opts.lostProjectFallback === 'none' ? '' : projectIds.find(id => !!nextLocal.entities.projects[id]) ?? ''
        }
      }
    }
  }

  return { local: nextLocal, base: nextBase, lostCurrentProject };
}
