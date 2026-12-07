/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * B007: "MCP-written action targets". The action tools (trigger_webhook,
 * open_link, run_commander) act only on targets the USER set: a URL, request
 * body, command line or working directory that an MCP tool wrote into a
 * widget is refused until the user edits it in Freeter. Otherwise a bearer
 * token holder could retarget a widget with update_widget/create_widget and
 * then fire it.
 *
 * The record is kept in its own main-process DataStorage key (not in the app
 * state, which the renderer normalizes and rewrites). Per widget it holds the
 * hashes of the normalized target values an MCP write introduced, i.e. that
 * were not in that widget before the write (so MCP writing the value the user
 * has right now locks nothing). Never removed while the value can still be in
 * the app state or come back through freeter_undo. There is deliberately no
 * "known user value" exemption: a value the user had earlier but removed, if
 * written back by MCP, is MCP-written (e.g. a deleted command line).
 * A value is checked per element (each link-opener URL, each commander line)
 * and per field (webhook url and body, commander cwd), so a cosmetic edit of
 * one field does not "approve" an MCP-written value in another.
 *
 * Pure (SDK-free) so it is unit-testable.
 */

import { createHash } from 'node:crypto';
import { AppStateDoc } from '@/infra/mcpServer/mcpState';
import { snippetInterpreterKey } from '@common/base/snippetRunner';

/** widget types whose settings hold an action target */
export const actionTargetWidgetTypes: readonly string[] = ['webhook-button', 'link-opener', 'commander'];

/** code-snippet settings key of the interpreter command Run executes; only the user can set it */
export const snippetInterpreterSettingKey = snippetInterpreterKey;

/** commander settings key of the per-widget "Allow AI to run" opt-in; only the user can set it */
export const commanderAllowAiRunKey = 'allowAiRun';

/**
 * link-opener settings keys of the program its links open with (and that
 * program's arguments): a click runs it, so only the user can set them
 */
export const linkOpenerBrowserKeys: readonly string[] = ['browserPath', 'browserArgs'];

export interface ActionTargetValue {
  /** 'url' | 'body' (webhook-button), 'url' (link-opener), 'cmd' | 'cwd' (commander) */
  field: string;
  value: string;
}

function nonEmptyStrings(list: unknown): string[] {
  // mirrors the renderer createSettingsState (non-strings become '') plus the
  // widgets skipping empty entries
  return (Array.isArray(list) ? list : [])
    .map(item => typeof item === 'string' ? item : '')
    .filter(item => item !== '');
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** the non-empty command lines a commander widget runs (src/renderer/widgets/commander) */
export function commanderCmdLines(settings: Record<string, unknown>): string[] {
  return nonEmptyStrings(settings.cmds);
}

/**
 * The normalized target values of a widget's settings, as the action tools use
 * them (and as the renderer's createSettingsState leaves them, so its
 * normalize-and-resave after a reload can't wash a value clean). Empty values
 * are not targets, except the commander cwd: an empty cwd runs the lines in
 * Freeter's own working directory, so MCP clearing it counts as a write
 * (recorded only when it replaced a non-empty cwd). The webhook method is deliberately not a target: it is
 * one of three values (GET/PUT/POST) and changes neither destination nor
 * payload, while tainting it would lock the user out of re-selecting it.
 */
export function actionTargetValues(type: string, settings: Record<string, unknown> | undefined): ActionTargetValue[] {
  const s = settings ?? {};
  switch (type) {
    case 'webhook-button': {
      const values: ActionTargetValue[] = [];
      if (str(s.url)) {
        values.push({ field: 'url', value: str(s.url) });
      }
      if (str(s.body)) {
        values.push({ field: 'body', value: str(s.body) });
      }
      return values;
    }
    case 'link-opener':
      return nonEmptyStrings(s.urls).map(value => ({ field: 'url', value }));
    case 'commander': {
      return [...commanderCmdLines(s).map(value => ({ field: 'cmd', value })), { field: 'cwd', value: str(s.cwd) }];
    }
    default:
      return [];
  }
}

export function hashActionTarget(type: string, target: ActionTargetValue): string {
  return createHash('sha256').update(JSON.stringify([type, target.field, target.value])).digest('hex').slice(0, 32);
}

export interface ActionTargetRecord {
  /** hashes of the target values MCP writes introduced */
  mcp: string[];
  /**
   * code-snippet widgets (T017): hashes of the code texts MCP wrote, oldest
   * first (widget DATA, so not covered by the state-based `mcp` list)
   */
  code?: string[];
}

export interface ActionTargetStore {
  v: 1;
  widgets: Record<string, ActionTargetRecord>;
}

export function createEmptyActionTargetStore(): ActionTargetStore {
  return { v: 1, widgets: {} };
}

/** null = nothing saved yet; 'corrupt' = saved but unreadable (callers fail closed) */
export function parseActionTargetStore(json: string | undefined): ActionTargetStore | 'corrupt' | null {
  if (json === undefined || json === '') {
    return null;
  }
  try {
    const doc = JSON.parse(json);
    if (!doc || doc.v !== 1 || !doc.widgets || typeof doc.widgets !== 'object') {
      return 'corrupt';
    }
    const widgets: Record<string, ActionTargetRecord> = {};
    for (const [id, rec] of Object.entries(doc.widgets as Record<string, Partial<ActionTargetRecord>>)) {
      const mcp = Array.isArray(rec?.mcp) ? rec.mcp.filter((h): h is string => typeof h === 'string') : [];
      const code = Array.isArray(rec?.code) ? rec.code.filter((h): h is string => typeof h === 'string') : [];
      widgets[id] = code.length > 0 ? { mcp, code } : { mcp };
    }
    return { v: 1, widgets };
  } catch {
    return 'corrupt';
  }
}

type WidgetLike = { type?: unknown; settings?: Record<string, unknown> } | undefined;

function widgetsOf(state: AppStateDoc | null): Record<string, WidgetLike> {
  const widgets = state?.obj?.entities?.widgets;
  return widgets && typeof widgets === 'object' ? widgets as Record<string, WidgetLike> : {};
}

function targetHashes(widget: WidgetLike, type: string): string[] {
  if (!widget || widget.type !== type) {
    return [];
  }
  return actionTargetValues(type, widget.settings).map(t => hashActionTarget(type, t));
}

/** the target hashes of a widget that a write could introduce (an empty cwd only when it replaces a set one) */
function writableTargetHashes(widget: WidgetLike, type: string, prev: WidgetLike): string[] {
  if (!widget || widget.type !== type) {
    return [];
  }
  const prevHadCwd = prev?.type === type && str(prev.settings?.cwd) !== '';
  return actionTargetValues(type, widget.settings)
    .filter(t => !(t.field === 'cwd' && t.value === '' && !prevHadCwd))
    .map(t => hashActionTarget(type, t));
}

function recordOf(store: ActionTargetStore, widgetId: string): ActionTargetRecord {
  return store.widgets[widgetId] ??= { mcp: [] };
}

function addUnique(list: string[], hash: string): boolean {
  if (list.includes(hash)) {
    return false;
  }
  list.push(hash);
  return true;
}

/** code-snippet widgets: their code (widget data) is tracked too, see the T017 section below */
export const snippetWidgetType = 'code-snippet';

/** per-widget bound of the MCP-written snippet code hashes (newest kept) */
export const maxSnippetCodeHashesPerWidget = 64;

export function hashSnippetCode(code: string): string {
  return hashActionTarget(snippetWidgetType, { field: 'code', value: code });
}

/** adds (or moves to newest) a code hash; true when the store changed */
function addSnippetCodeHash(store: ActionTargetStore, widgetId: string, hash: string): boolean {
  const rec = recordOf(store, widgetId);
  const list = rec.code ?? [];
  const at = list.indexOf(hash);
  if (at === list.length - 1 && at >= 0) {
    return false;
  }
  if (at >= 0) {
    list.splice(at, 1);
  }
  list.push(hash);
  if (list.length > maxSnippetCodeHashesPerWidget) {
    list.splice(0, list.length - maxSnippetCodeHashesPerWidget);
  }
  rec.code = list;
  return true;
}


/**
 * Records the target values an MCP write introduces: compares every action
 * widget of `next` with the same widget in `prev` (for a clone made by
 * duplicate_workflow, with its SOURCE widget, whose record is copied, so a
 * clone of an MCP-written widget stays refused and a clone of a user widget
 * stays usable). Values not in the widget before the write are recorded.
 * Must run BEFORE `next` is written. Returns true when the store changed.
 */
export function recordMcpTargetWrites(
  store: ActionTargetStore,
  prev: AppStateDoc | null,
  next: AppStateDoc,
  clonedFrom: Readonly<Record<string, string>> = {}
): boolean {
  const prevWidgets = widgetsOf(prev);
  let changed = false;
  for (const [id, widget] of Object.entries(widgetsOf(next))) {
    const type = typeof widget?.type === 'string' ? widget.type : '';
    const sourceId = clonedFrom[id];
    if (type === snippetWidgetType) {
      // the clone gets the source's code (duplicate_workflow copies widget data)
      if (sourceId !== undefined) {
        store.widgets[sourceId]?.code?.forEach(h => { changed = addSnippetCodeHash(store, id, h) || changed; });
      }
      continue;
    }
    if (!actionTargetWidgetTypes.includes(type)) {
      continue;
    }
    if (sourceId !== undefined && store.widgets[sourceId]) {
      const rec = recordOf(store, id);
      store.widgets[sourceId].mcp.forEach(h => { changed = addUnique(rec.mcp, h) || changed; });
    }
    const prevWidget = prevWidgets[sourceId ?? id];
    const before = targetHashes(prevWidget, type);
    for (const h of writableTargetHashes(widget, type, prevWidget)) {
      if (!before.includes(h)) {
        changed = addUnique(recordOf(store, id).mcp, h) || changed;
      }
    }
  }
  return changed;
}

/**
 * Fail closed for an unreadable record: every target currently in the state
 * counts as MCP-written (the user re-edits what the AI should be able to fire;
 * clicking the widgets in Freeter is unaffected).
 */
export function recordAllCurrentTargetsAsMcp(store: ActionTargetStore, state: AppStateDoc | null): void {
  for (const [id, widget] of Object.entries(widgetsOf(state))) {
    const type = typeof widget?.type === 'string' ? widget.type : '';
    for (const h of targetHashes(widget, type)) {
      addUnique(recordOf(store, id).mcp, h);
    }
  }
}

/** the given target values of a widget that were written over MCP */
export function mcpWrittenTargets(
  store: ActionTargetStore,
  widgetId: string,
  type: string,
  targets: readonly ActionTargetValue[]
): ActionTargetValue[] {
  const rec = store.widgets[widgetId];
  if (!rec || rec.mcp.length === 0) {
    return [];
  }
  return targets.filter(t => rec.mcp.includes(hashActionTarget(type, t)));
}

/** per-widget record size beyond which hashes that are no longer live are dropped */
export const maxActionTargetHashesPerWidget = 64;
/** widget records beyond which records of widgets that are no longer live are dropped (oldest first) */
export const maxActionTargetWidgets = 1000;

/**
 * Bounds the store. "Live" hashes/widgets are those still in the app state or
 * restorable by freeter_undo (`liveHashes` holds them per widget id); they are
 * NEVER dropped: dropping a live MCP-written hash would make that value usable
 * again. Only non-live entries go, and only above the caps.
 */
export function pruneActionTargetStore(store: ActionTargetStore, liveHashes: ReadonlyMap<string, ReadonlySet<string>>): void {
  for (const [id, rec] of Object.entries(store.widgets)) {
    if (rec.mcp.length > maxActionTargetHashesPerWidget) {
      const live = liveHashes.get(id) ?? new Set<string>();
      rec.mcp = rec.mcp.filter(h => live.has(h));
    }
  }
  const ids = Object.keys(store.widgets);
  let excess = ids.length - maxActionTargetWidgets;
  for (const id of ids) {
    if (excess <= 0) {
      break;
    }
    if (!liveHashes.has(id)) {
      delete store.widgets[id];
      excess--;
    }
  }
}

/** adds the target hashes of the given widget entities to a per-id live map */
export function addLiveTargetHashes(live: Map<string, Set<string>>, widgets: Iterable<[string, unknown]>): void {
  for (const [id, widget] of widgets) {
    const w = widget as WidgetLike;
    const type = typeof w?.type === 'string' ? w.type : '';
    if (type === snippetWidgetType) {
      // a live snippet keeps its record (its code hashes are bounded by recency instead)
      live.set(id, live.get(id) ?? new Set<string>());
      continue;
    }
    if (!actionTargetWidgetTypes.includes(type)) {
      continue;
    }
    const set = live.get(id) ?? new Set<string>();
    targetHashes(w, type).forEach(h => set.add(h));
    live.set(id, set);
  }
}

/**
 * The commander opt-in can be turned on by the user only: in a state an MCP
 * write (or undo) is about to save, every commander whose opt-in is on but was
 * not on in `current` (the saved state right now; a new widget or a clone has
 * none) gets it turned off. Mutates `next`; returns the ids changed.
 */
export function keepCommanderOptInUserOnly(next: AppStateDoc, current: AppStateDoc | null): string[] {
  const currentWidgets = widgetsOf(current);
  const changed: string[] = [];
  for (const [id, widget] of Object.entries(widgetsOf(next))) {
    if (widget?.type !== 'commander' || widget.settings?.[commanderAllowAiRunKey] !== true) {
      continue;
    }
    const cur = currentWidgets[id];
    if (cur?.type === 'commander' && cur.settings?.[commanderAllowAiRunKey] === true) {
      continue;
    }
    widget.settings = { ...widget.settings, [commanderAllowAiRunKey]: false };
    changed.push(id);
  }
  return changed;
}

// ---- code-snippet "Run" (T017) -------------------------------------------
//
// The snippet code is widget data, written by freeter_write_snippet. The
// widget shows an "written by an AI client" indicator, and asks before Run,
// while its current code is a text MCP wrote and the user has not edited it
// since. Per-widget hashes of the MCP-written texts, same semantics as the
// targets above (MCP writing the current text records nothing; a text the
// user had earlier, put back by MCP, counts as MCP-written; undo never clears
// a hash). Kept newest-last and bounded by recency, not by the app state:
// every text undo can bring back is among the last undo-depth (20) MCP writes
// of that widget, far under the cap.

/**
 * Records a snippet code text an MCP write puts in place of `prevCode`.
 * Must run (and be persisted) BEFORE the text is written. Returns true when
 * the store changed.
 */
export function recordMcpSnippetCodeWrite(store: ActionTargetStore, widgetId: string, prevCode: string | undefined, code: string): boolean {
  const hash = hashSnippetCode(code);
  if (prevCode === code && !store.widgets[widgetId]?.code?.includes(hash)) {
    // MCP writing the text the user has right now locks nothing
    return false;
  }
  return addSnippetCodeHash(store, widgetId, hash);
}

/**
 * The code-snippets of `next` that were in `prev` with another language: a
 * changed language runs the same code with another default interpreter
 * (e.g. a python/bash polyglot), so that code counts as MCP-written.
 */
export function snippetsWithChangedLanguage(prev: AppStateDoc | null, next: AppStateDoc): string[] {
  const prevWidgets = widgetsOf(prev);
  return Object.entries(widgetsOf(next))
    .filter(([id, w]) => w?.type === snippetWidgetType && prevWidgets[id]?.type === snippetWidgetType
      && str(w.settings?.language) !== str(prevWidgets[id]?.settings?.language))
    .map(([id]) => id);
}

/** fail closed for an unreadable record: every current snippet text counts as MCP-written */
export function recordSnippetCodesAsMcp(store: ActionTargetStore, codes: Iterable<[widgetId: string, code: string]>): void {
  for (const [id, code] of codes) {
    addSnippetCodeHash(store, id, hashSnippetCode(code));
  }
}

/** whether this exact code text of the widget was written over MCP */
export function isMcpWrittenSnippetCode(store: ActionTargetStore, widgetId: string, code: string): boolean {
  return store.widgets[widgetId]?.code?.includes(hashSnippetCode(code)) ?? false;
}

/**
 * The link-opener browser (the program a click runs, with its arguments) can
 * be set by the user only: in a state an MCP write is about to save, every
 * link-opener whose browserPath/browserArgs differ from what it has in
 * `current` (a new widget: none, a duplicate_workflow clone: its source's)
 * gets those values back. Mutates `next`; returns the ids changed.
 * Undo needs no pass: every value it can restore was saved by the user.
 */
export function keepLinkOpenerBrowserUserOnly(
  next: AppStateDoc,
  current: AppStateDoc | null,
  clonedFrom: Readonly<Record<string, string>> = {}
): string[] {
  const currentWidgets = widgetsOf(current);
  const browserOf = (w: WidgetLike): Record<string, unknown> => w?.type === 'link-opener'
    ? Object.fromEntries(linkOpenerBrowserKeys.filter(k => w.settings?.[k] !== undefined).map(k => [k, w.settings?.[k]]))
    : {};
  const changed: string[] = [];
  for (const [id, widget] of Object.entries(widgetsOf(next))) {
    if (widget?.type !== 'link-opener') {
      continue;
    }
    const sourceId = clonedFrom[id];
    const allowed = currentWidgets[id] ? browserOf(currentWidgets[id]) : sourceId !== undefined ? browserOf(currentWidgets[sourceId]) : {};
    if (JSON.stringify(browserOf(widget)) === JSON.stringify(allowed)) {
      continue;
    }
    const settings = { ...widget.settings };
    for (const k of linkOpenerBrowserKeys) {
      delete settings[k];
    }
    widget.settings = { ...settings, ...allowed };
    changed.push(id);
  }
  return changed;
}

/**
 * The snippet interpreter (the command Run executes) can be set by the user
 * only: in a state an MCP write is about to save, every code-snippet whose
 * interpreter differs from the one it has in `current` (the saved state
 * right now; a new widget has '', a duplicate_workflow clone its source's)
 * gets that value back. Mutates `next`; returns the ids changed.
 * Undo needs no pass: every interpreter it can restore was saved by the user.
 */
export function keepSnippetInterpreterUserOnly(
  next: AppStateDoc,
  current: AppStateDoc | null,
  clonedFrom: Readonly<Record<string, string>> = {}
): string[] {
  const currentWidgets = widgetsOf(current);
  const interpreterOf = (w: WidgetLike) => w?.type === snippetWidgetType ? str(w.settings?.[snippetInterpreterSettingKey]) : '';
  const changed: string[] = [];
  for (const [id, widget] of Object.entries(widgetsOf(next))) {
    if (widget?.type !== snippetWidgetType) {
      continue;
    }
    const sourceId = clonedFrom[id];
    const allowed = currentWidgets[id] ? interpreterOf(currentWidgets[id]) : sourceId !== undefined ? interpreterOf(currentWidgets[sourceId]) : '';
    const value = widget.settings?.[snippetInterpreterSettingKey];
    if (value === undefined && allowed === '') {
      continue;
    }
    if (value !== allowed) {
      widget.settings = { ...widget.settings, [snippetInterpreterSettingKey]: allowed };
      changed.push(id);
    }
  }
  return changed;
}
