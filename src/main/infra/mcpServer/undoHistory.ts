/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * T013: the MCP undo history, persisted in a main-process DataStorage key so
 * it survives restarts.
 *
 * An app-state entry is a DIFF, not a snapshot: the paths the MCP change
 * touched (down to `obj.entities.<collection>.<id>` and
 * `obj.ui.<section>.<key>`), each with the value before the change and a
 * signature of the value the change produced. That keeps entries small (a
 * widget or workflow, not the whole state) and gives the conflict guard
 * exactly what it needs: undo is refused when any touched path no longer
 * holds what the MCP change produced, i.e. when undoing would overwrite a
 * newer manual edit. Paths the change did not touch may change freely; undo
 * leaves them alone.
 *
 * The MCP server config (`obj.ui.appConfig.mcp`: bearer token, actions
 * toggle) is never diffed, stored, hashed or restored.
 *
 * Pure (SDK-free) so it is unit-testable.
 */

import { createHash } from 'node:crypto';

export type ValueSig =
  /** the change removed the path */
  | { absent: true }
  /** canonical-JSON hash of the produced value */
  | { h: string }
  /**
   * entity values (`obj.entities.<collection>.<id>`): one hash per top-level
   * key and per key of an object-valued key (e.g. each widget setting). Keys
   * present now but not in the produced value are ignored: the renderer adds
   * defaults when it normalizes a widget's settings on load, and that resave
   * must not block undo. Every produced key must still match.
   */
  | { t: Record<string, string> };

export interface StateUndoOp {
  path: string[];
  /** value before the change; key missing = the path did not exist */
  prev?: unknown;
  produced: ValueSig;
}

export interface UndoEntry {
  label: string;
  at: string;
  state?: StateUndoOp[];
  widgetData?: {
    widgetId: string;
    key: string;
    /** text before the change; missing = no text */
    prevText?: string;
    /** hash of the text the change wrote */
    producedHash: string;
  };
}

export const mcpConfigPath: readonly string[] = ['obj', 'ui', 'appConfig', 'mcp'];
/** paths are diffed down to this length; deeper values are compared whole */
const diffDepth = 4;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** JSON with object keys sorted (the renderer saves keys in a different order) */
export function canonicalJson(value: unknown): string {
  if (value === undefined) {
    return 'undefined';
  }
  if (Array.isArray(value)) {
    return `[${value.map(v => v === undefined ? 'null' : canonicalJson(v)).join(',')}]`;
  }
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().filter(k => value[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashValue(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex').slice(0, 32);
}

function samePath(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((s, i) => s === b[i]);
}

/** a copy of `value` (found at `path`) without the MCP config subtree below it */
function withoutMcpConfig(path: readonly string[], value: unknown): unknown {
  const isPrefix = path.length < mcpConfigPath.length && path.every((s, i) => s === mcpConfigPath[i]);
  if (!isPrefix || !isPlainObject(value)) {
    return value;
  }
  const copy = structuredClone(value) as Record<string, unknown>;
  let node: unknown = copy;
  const rest = mcpConfigPath.slice(path.length);
  for (const seg of rest.slice(0, -1)) {
    node = isPlainObject(node) ? node[seg] : undefined;
  }
  if (isPlainObject(node)) {
    delete node[rest[rest.length - 1]];
  }
  return copy;
}

function isEntityPath(path: readonly string[]): boolean {
  return path.length === 4 && path[0] === 'obj' && path[1] === 'entities';
}

export function signValue(path: readonly string[], value: unknown): ValueSig {
  if (value === undefined) {
    return { absent: true };
  }
  if (isEntityPath(path) && isPlainObject(value)) {
    const t: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) {
      if (isPlainObject(v)) {
        for (const [sk, sv] of Object.entries(v)) {
          t[JSON.stringify([k, sk])] = hashValue(sv);
        }
        // an object-valued key that is empty still has to stay an object
        if (Object.keys(v).length === 0) {
          t[JSON.stringify([k])] = 'object';
        }
      } else {
        t[JSON.stringify([k])] = hashValue(v);
      }
    }
    return { t };
  }
  return { h: hashValue(withoutMcpConfig(path, value)) };
}

export function matchesSig(sig: ValueSig, path: readonly string[], current: unknown): boolean {
  if ('absent' in sig) {
    return current === undefined;
  }
  if ('h' in sig) {
    return current !== undefined && hashValue(withoutMcpConfig(path, current)) === sig.h;
  }
  if (!isPlainObject(current)) {
    return false;
  }
  return Object.entries(sig.t).every(([key, hash]) => {
    const [k, sk] = JSON.parse(key) as [string, string?];
    if (sk === undefined) {
      return hash === 'object' ? isPlainObject(current[k]) : hashValue(current[k]) === hash;
    }
    const obj = current[k];
    return isPlainObject(obj) && hashValue(obj[sk]) === hash;
  });
}

export function getAt(doc: unknown, path: readonly string[]): unknown {
  let node = doc;
  for (const seg of path) {
    if (!isPlainObject(node)) {
      return undefined;
    }
    node = node[seg];
  }
  return node;
}

function setAt(doc: Record<string, unknown>, path: readonly string[], value: unknown): void {
  let node = doc;
  for (const seg of path.slice(0, -1)) {
    if (!isPlainObject(node[seg])) {
      node[seg] = {};
    }
    node = node[seg] as Record<string, unknown>;
  }
  const last = path[path.length - 1];
  if (value === undefined) {
    delete node[last];
  } else {
    node[last] = structuredClone(value);
  }
}

/** the undo ops that turn `next` back into `prev` (both persisted state docs) */
export function diffState(prev: unknown, next: unknown): StateUndoOp[] {
  const ops: StateUndoOp[] = [];
  const walk = (p: unknown, n: unknown, path: string[]) => {
    if (samePath(path, mcpConfigPath)) {
      return;
    }
    if (path.length < diffDepth && isPlainObject(p) && isPlainObject(n)) {
      for (const key of new Set([...Object.keys(p), ...Object.keys(n)])) {
        walk(p[key], n[key], [...path, key]);
      }
      return;
    }
    const pv = withoutMcpConfig(path, p);
    if (canonicalJson(pv) === canonicalJson(withoutMcpConfig(path, n))) {
      return;
    }
    ops.push(pv === undefined ? { path, produced: signValue(path, n) } : { path, prev: pv, produced: signValue(path, n) });
  };
  walk(prev, next, []);
  return ops;
}

/** the ops whose path no longer holds what the MCP change produced */
export function conflictingOps(ops: readonly StateUndoOp[], current: unknown): StateUndoOp[] {
  return ops.filter(op => !matchesSig(op.produced, op.path, getAt(current, op.path)));
}

/**
 * Applies undo ops to a copy of `current`; returns it plus the ops that redo
 * the change (undoing an undo redoes it). The caller re-applies the current
 * MCP config (a root-level op could otherwise drop it).
 */
export function applyUndoOps(ops: readonly StateUndoOp[], current: Record<string, unknown>): { restored: Record<string, unknown>; redo: StateUndoOp[] } {
  const restored = structuredClone(current);
  const redo: StateUndoOp[] = [];
  for (const op of ops) {
    const cur = withoutMcpConfig(op.path, getAt(restored, op.path));
    const prev = 'prev' in op ? op.prev : undefined;
    redo.push(cur === undefined ? { path: op.path, produced: signValue(op.path, prev) } : { path: op.path, prev: cur, produced: signValue(op.path, prev) });
    if (op.path.length === 0) {
      // a root op only exists when a side was not an object; restore wholesale
      for (const k of Object.keys(restored)) {
        delete restored[k];
      }
      if (isPlainObject(prev)) {
        Object.assign(restored, structuredClone(prev));
      }
    } else {
      setAt(restored, op.path, prev);
    }
  }
  return { restored, redo };
}

/** label of a path for messages (no values, so no secrets) */
export function describePath(path: readonly string[]): string {
  if (isEntityPath(path)) {
    const kind = path[2].replace(/s$/, '');
    return `${kind} ${path[3]}`;
  }
  return path.join('.') || 'the whole state';
}

/** widget entities (id, entity before the change) that undo entries can restore */
export function undoWidgetEntities(entries: readonly UndoEntry[]): [string, unknown][] {
  const res: [string, unknown][] = [];
  for (const entry of entries) {
    for (const op of entry.state ?? []) {
      if (op.path.length === 4 && op.path[0] === 'obj' && op.path[1] === 'entities' && op.path[2] === 'widgets' && op.prev !== undefined) {
        res.push([op.path[3], op.prev]);
      } else if (op.path.length < 4 && op.prev !== undefined) {
        // coarser op (rare): every widget below it can come back
        const widgets = getAt(op.prev, ['obj', 'entities', 'widgets'].slice(op.path.length));
        if (isPlainObject(widgets)) {
          res.push(...Object.entries(widgets));
        }
      }
    }
  }
  return res;
}

export const maxUndoEntries = 20;
/** default byte cap of the persisted undo history */
export const defaultUndoMaxBytes = 4 * 1024 * 1024;

export function undoEntryBytes(entry: UndoEntry): number {
  return Buffer.byteLength(JSON.stringify(entry), 'utf8');
}

/**
 * Bounds the history in place: at most maxUndoEntries entries and maxBytes of
 * serialized JSON, evicting the oldest first.
 */
export function boundUndoEntries(entries: UndoEntry[], maxBytes: number): void {
  let total = entries.reduce((sum, e) => sum + undoEntryBytes(e), 0);
  while (entries.length > maxUndoEntries || (entries.length > 0 && total > maxBytes)) {
    total -= undoEntryBytes(entries.shift() as UndoEntry);
  }
}

export function parseUndoHistory(json: string | undefined): UndoEntry[] {
  if (!json) {
    return [];
  }
  try {
    const doc = JSON.parse(json);
    if (!doc || doc.v !== 1 || !Array.isArray(doc.entries)) {
      return [];
    }
    const valid = (e: UndoEntry) => e && typeof e.label === 'string' && typeof e.at === 'string'
      && (Array.isArray(e.state) || (!!e.widgetData && typeof e.widgetData.widgetId === 'string'));
    return (doc.entries as UndoEntry[]).filter(valid);
  } catch {
    return [];
  }
}

export function serializeUndoHistory(entries: readonly UndoEntry[]): string {
  return JSON.stringify({ v: 1, entries });
}
