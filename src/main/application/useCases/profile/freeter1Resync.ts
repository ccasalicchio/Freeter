/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Re-sync: updates an existing Freeter 3 profile from newer Freeter 1 data
 * without duplicating projects and without losing v3-side settings.
 *
 * The v1 data is converted with convertFreeter1Data into a standalone state,
 * then merged into the existing state:
 *   - projects match by name (a matched project keeps all of its own settings;
 *     v3-only projects are never touched; unmatched v1 projects are added whole)
 *   - tabs (workflows) match by name inside a matched project; new v1 tabs are
 *     inserted after the preceding matched tab; v3-only tabs are kept
 *   - widgets match on (type, rect.x, rect.y), then (type, name). A match keeps
 *     its v3 widget id and layout item id; its core settings and settings are a
 *     layered merge (v3 values, converter values on top) except the settings
 *     listed in v3KeptSettings; its data is overwritten from v1. Unmatched v1
 *     widgets are added, unmatched old widgets of a type the converter emits
 *     are KEPT too (with rect and data) and reported as a warning, because a
 *     widget's origin (deleted in v1, or created in v3) can't be known; v3-only
 *     widget types are kept as they are.
 *   - "Freeter 1 Library": same, but matched widgets keep their v3 rects (the
 *     v1 pool grid is synthetic), and a v1 "Tools" tab is skipped when v3 has
 *     none (the user deleted it)
 *   - safety stop: when most widgets of a tab fail to match, the tab is left
 *     untouched and a warning is reported instead of guessing
 *   - Shelf (Freeter 1's toolbar: a timer and one Quick Menu per pool): a toolbar
 *     widget is added when the Shelf has no widget of the same type and name;
 *     one that is there is kept as it is (the user may have edited it)
 */

import { convertFreeter1Data, Freeter1Data, WidgetDataEntry } from '@/application/useCases/profile/freeter1Converter';

export const freeter1LibraryProjectName = 'Freeter 1 Library';
const libraryToolsTabName = 'Tools';

/** widget types convertFreeter1Data can emit; others are v3-only and are kept */
const converterWidgetTypes: ReadonlySet<string> = new Set([
  'note', 'link-opener', 'to-do-list', 'file-opener', 'commander', 'image-media',
  'web-query', 'app-launcher', 'timer'
]);

/** widget types whose settings are never overwritten from v1 */
const v3OnlySettingsTypes: ReadonlySet<string> = new Set(['web-query', 'timer']);

/**
 * Settings that stay as they are in v3 even though the converter emits them:
 * the icon choice of link-openers, plus placeholders the converter can't fill
 * from v1 data (paths, working dirs...) which would otherwise blank out what
 * the user set up in v3.
 */
const v3KeptSettings: Record<string, readonly string[]> = {
  'link-opener': ['iconMode', 'customIcon'],
  'file-opener': ['files', 'folders', 'openIn'],
  'commander': ['cwd'],
  'image-media': ['fitMode', 'slideshowEnabled', 'slideshowIntervalSec', 'slideshowFolder'],
  'app-launcher': ['appPath', 'args', 'glyph', 'glyphColor', 'customIcon']
};

interface Rect { x: number; y: number; w: number; h: number }
interface LayoutItem { id: string; widgetId: string; rect: Rect }
interface WidgetEntity {
  id: string;
  type: string;
  coreSettings?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  [key: string]: unknown;
}
interface WorkflowEntity {
  id: string;
  layout: LayoutItem[];
  settings: { name?: string;[key: string]: unknown };
  [key: string]: unknown;
}
interface ProjectEntity {
  id: string;
  settings: { name?: string;[key: string]: unknown };
  workflowIds: string[];
  currentWorkflowId?: string;
  [key: string]: unknown;
}
interface StateObj {
  entities: {
    projects: Record<string, ProjectEntity>;
    workflows: Record<string, WorkflowEntity>;
    widgets: Record<string, WidgetEntity>;
    [key: string]: unknown;
  };
  ui: {
    projectSwitcher?: { projectIds?: string[]; currentProjectId?: string;[key: string]: unknown };
    shelf?: { widgetList?: { id: string; widgetId: string }[];[key: string]: unknown };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}
interface VersionedState { ver: number; obj: StateObj }

export interface Freeter1ResyncStats {
  projectsMatched: number;
  projectsAdded: number;
  tabsMatched: number;
  tabsAdded: number;
  /** v1 tabs deliberately not imported (Library "Tools" the user deleted) */
  tabsSkipped: number;
  /** matched tabs left untouched by the safety stop */
  tabsHeldBack: number;
  widgetsMatched: number;
  widgetsAdded: number;
  /** old widgets of a converter type with no v1 match, kept (and warned about) */
  widgetsKeptUnmatched: number;
  /** v3-only widgets kept in matched tabs */
  widgetsKeptV3: number;
  dataWritten: number;
  /** Freeter 1 toolbar widgets added to the Shelf */
  shelfAdded: number;
}

export interface Freeter1ResyncResult {
  appJson: string;
  widgetsData: WidgetDataEntry[];
  stats: Freeter1ResyncStats;
  /** safety stops and layout conflicts the user should look at */
  warnings: string[];
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function parseState(appJson: string | undefined): VersionedState | undefined {
  if (!appJson) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(appJson);
    if (parsed && typeof parsed === 'object' && typeof parsed.ver === 'number'
      && parsed.obj && typeof parsed.obj === 'object'
      && parsed.obj.entities && typeof parsed.obj.entities === 'object'
      && parsed.obj.entities.projects && typeof parsed.obj.entities.projects === 'object') {
      return parsed as VersionedState;
    }
  } catch {
    // unreadable
  }
  return undefined;
}

function incomingProjectNames(data: Freeter1Data): string[] {
  const names = data.projects.map(p => p.settings?.name || 'Imported Project');
  const pools = data.app;
  if (pools && typeof pools === 'object'
    && ['links', 'commands', 'searches', 'tools', 'timers'].some(k => Array.isArray(pools[k]) && (pools[k] as unknown[]).length > 0)) {
    names.push(freeter1LibraryProjectName);
  }
  return names;
}

/**
 * Detection rule: the import is a re-sync (not a first import) when the
 * existing profile already contains at least one project whose name matches an
 * incoming v1 project (including "Freeter 1 Library" when the v1 data has
 * global pools).
 */
export function isFreeter1Resync(data: Freeter1Data, existingAppJson: string | undefined): boolean {
  const state = parseState(existingAppJson);
  if (!state) {
    return false;
  }
  const existingNames = new Set(Object.values(state.obj.entities.projects).map(p => p?.settings?.name));
  return incomingProjectNames(data).some(n => existingNames.has(n));
}

function widgetNameOf(w: WidgetEntity): string {
  const n = w.coreSettings?.name;
  return typeof n === 'string' ? n : '';
}

function samePos(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y;
}

function overlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function mergeWidget(oldW: WidgetEntity, newW: WidgetEntity): WidgetEntity {
  const merged: WidgetEntity = clone(oldW);
  merged.coreSettings = { ...(oldW.coreSettings ?? {}), ...(newW.coreSettings ?? {}) };
  if (!v3OnlySettingsTypes.has(oldW.type)) {
    const keep = v3KeptSettings[oldW.type] ?? [];
    // a kept setting the v3 side left empty takes the v1 value (e.g. a Library
    // tool imported before its path was converted)
    const isEmpty = (v: unknown) => v === undefined || v === '';
    const incoming = Object.fromEntries(Object.entries(newW.settings ?? {})
      .filter(([k]) => !keep.includes(k) || isEmpty(oldW.settings?.[k])));
    merged.settings = { ...(oldW.settings ?? {}), ...incoming };
  }
  return merged;
}

export function resyncFreeter1Data(
  data: Freeter1Data,
  existingAppJson: string,
  generateId: () => string
): Freeter1ResyncResult {
  const existing = parseState(existingAppJson);
  if (!existing) {
    throw new Error('Cannot re-sync: the existing profile state is missing or unreadable');
  }
  const incomingRes = convertFreeter1Data(data, undefined, generateId);
  const C = (JSON.parse(incomingRes.appJson) as VersionedState).obj;
  const cData = new Map(incomingRes.widgetsData.map(d => [d.id, d.data]));

  const state = clone(existing);
  const O = state.obj;
  const E = O.entities;
  E.workflows = E.workflows ?? {};
  E.widgets = E.widgets ?? {};
  O.ui = O.ui ?? {};

  const writes = new Map<string, Record<string, string>>();
  const warnings: string[] = [];
  const stats: Freeter1ResyncStats = {
    projectsMatched: 0, projectsAdded: 0, tabsMatched: 0, tabsAdded: 0, tabsSkipped: 0, tabsHeldBack: 0,
    widgetsMatched: 0, widgetsAdded: 0, widgetsKeptUnmatched: 0, widgetsKeptV3: 0, dataWritten: 0, shelfAdded: 0
  };

  const writeData = (widgetId: string, d: Record<string, string> | undefined) => {
    if (d && Object.keys(d).length > 0) {
      writes.set(widgetId, d);
      stats.dataWritten++;
    }
  };

  // copies a converted workflow, with its widgets and data, into the state as-is
  const addWorkflowWhole = (cwf: WorkflowEntity) => {
    E.workflows[cwf.id] = clone(cwf);
    for (const l of cwf.layout) {
      E.widgets[l.widgetId] = clone(C.entities.widgets[l.widgetId]);
      stats.widgetsAdded++;
      writeData(l.widgetId, cData.get(l.widgetId));
    }
  };

  const mergeTab = (projectName: string, isLibrary: boolean, v3Wf: WorkflowEntity, cwf: WorkflowEntity) => {
    const where = `${projectName} / ${v3Wf.settings.name ?? ''}`;
    const olds = v3Wf.layout
      .filter(l => E.widgets[l.widgetId])
      .map(l => ({ l, w: E.widgets[l.widgetId] }));
    const cand = olds.filter(o => converterWidgetTypes.has(o.w.type));
    const v3Only = olds.filter(o => !converterWidgetTypes.has(o.w.type));
    const incoming = cwf.layout.map(l => ({ l, w: C.entities.widgets[l.widgetId] }));

    // two passes so a name fallback can't steal a widget another one matches by position
    const matchOf: (number | undefined)[] = incoming.map(() => undefined);
    const used = new Set<number>();
    const findMatch = (inc: { l: LayoutItem; w: WidgetEntity }, byPos: boolean) =>
      cand.findIndex((c, i) => !used.has(i) && c.w.type === inc.w.type
        && (byPos ? samePos(c.l.rect, inc.l.rect) : widgetNameOf(c.w) === widgetNameOf(inc.w)));
    for (const byPos of [true, false]) {
      incoming.forEach((inc, ii) => {
        if (matchOf[ii] !== undefined) {
          return;
        }
        const m = findMatch(inc, byPos);
        if (m >= 0) {
          matchOf[ii] = m;
          used.add(m);
        }
      });
    }

    const added = matchOf.filter(m => m === undefined).length;
    const unmatchedOld = cand.filter((_, i) => !used.has(i));
    // only what actually changes counts: kept widgets are not changes
    if (incoming.length > 0 && cand.length > 0 && added > Math.max(3, Math.floor(incoming.length / 2))) {
      stats.tabsHeldBack++;
      warnings.push(`${where}: most widgets did not match (${added} new of ${incoming.length}); tab left unchanged`);
      return;
    }

    const newLayout: LayoutItem[] = [];
    incoming.forEach((inc, ii) => {
      const m = matchOf[ii];
      if (m === undefined) {
        E.widgets[inc.w.id] = clone(inc.w);
        newLayout.push({ id: inc.l.id, widgetId: inc.w.id, rect: clone(inc.l.rect) });
        writeData(inc.w.id, cData.get(inc.w.id));
        stats.widgetsAdded++;
        return;
      }
      const { l: oldL, w: oldW } = cand[m];
      E.widgets[oldW.id] = mergeWidget(oldW, inc.w);
      newLayout.push({
        id: oldL.id,
        widgetId: oldW.id,
        rect: isLibrary ? oldL.rect : clone(inc.l.rect)
      });
      writeData(oldW.id, cData.get(inc.w.id));
      stats.widgetsMatched++;
    });
    for (const o of unmatchedOld) {
      stats.widgetsKeptUnmatched++;
      warnings.push(`${where}: kept ${o.w.type} "${widgetNameOf(o.w)}": not in Freeter 1 (deleted there, or created in v3)`);
    }
    for (const o of [...v3Only, ...unmatchedOld]) {
      if (!unmatchedOld.includes(o)) {
        stats.widgetsKeptV3++;
      }
      const clash = newLayout.find(nl => overlap(o.l.rect, nl.rect));
      if (clash) {
        warnings.push(`${where}: kept v3 ${o.w.type} "${widgetNameOf(o.w)}" overlaps ${E.widgets[clash.widgetId]?.type ?? 'a widget'}`);
      }
      newLayout.push(o.l);
    }
    v3Wf.layout = newLayout;
  };

  // v3 projects by name; each is matched by at most one v1 project
  const usedV3Projects = new Set<string>();
  const findProject = (name: string) =>
    Object.values(E.projects).find(p => p?.settings?.name === name && !usedV3Projects.has(p.id));

  const switcher = O.ui.projectSwitcher ?? {};
  const projectIds = Array.isArray(switcher.projectIds) ? [...switcher.projectIds] : [];

  for (const cpid of C.ui.projectSwitcher?.projectIds ?? []) {
    const cp = C.entities.projects[cpid];
    const pn = cp.settings.name ?? '';
    const isLibrary = pn === freeter1LibraryProjectName;
    const op = findProject(pn);

    if (!op) {
      E.projects[cp.id] = clone(cp);
      for (const wfId of cp.workflowIds) {
        addWorkflowWhole(C.entities.workflows[wfId]);
      }
      projectIds.push(cp.id);
      if (!switcher.currentProjectId) {
        switcher.currentProjectId = cp.id;
      }
      stats.projectsAdded++;
      continue;
    }

    usedV3Projects.add(op.id);
    stats.projectsMatched++;
    const usedV3Tabs = new Set<string>();
    const v3TabNames = new Set(op.workflowIds.map(id => E.workflows[id]?.settings?.name));
    let prevTabId: string | undefined;
    for (const cwfId of cp.workflowIds) {
      const cwf = C.entities.workflows[cwfId];
      const wn = cwf.settings.name ?? '';
      const v3WfId = op.workflowIds.find(id => !usedV3Tabs.has(id) && E.workflows[id]?.settings?.name === wn);
      if (v3WfId) {
        usedV3Tabs.add(v3WfId);
        mergeTab(pn, isLibrary, E.workflows[v3WfId], cwf);
        stats.tabsMatched++;
        prevTabId = v3WfId;
      } else if (isLibrary && wn === libraryToolsTabName && !v3TabNames.has(wn)) {
        stats.tabsSkipped++;
      } else {
        addWorkflowWhole(cwf);
        const idx = prevTabId ? op.workflowIds.indexOf(prevTabId) + 1 : op.workflowIds.length;
        op.workflowIds.splice(idx, 0, cwf.id);
        prevTabId = cwf.id;
        stats.tabsAdded++;
      }
    }
  }

  O.ui.projectSwitcher = { ...switcher, projectIds };

  const shelfKey = (w: WidgetEntity | undefined) => w ? `${w.type}\n${widgetNameOf(w)}` : '';
  const oShelf = O.ui.shelf ?? {};
  const shelfList = Array.isArray(oShelf.widgetList) ? [...oShelf.widgetList] : [];
  const onShelf = new Set(shelfList.map(item => shelfKey(E.widgets[item.widgetId])));
  for (const item of C.ui.shelf?.widgetList ?? []) {
    const cw = C.entities.widgets[item.widgetId];
    if (!cw || onShelf.has(shelfKey(cw))) {
      continue;
    }
    E.widgets[cw.id] = clone(cw);
    shelfList.push({ id: item.id, widgetId: cw.id });
    onShelf.add(shelfKey(cw));
    stats.shelfAdded++;
  }
  if (stats.shelfAdded > 0) {
    O.ui.shelf = { ...oShelf, widgetList: shelfList };
  }

  return {
    appJson: JSON.stringify({ ver: state.ver, obj: O }),
    widgetsData: [...writes].map(([id, d]) => ({ id, data: d })),
    stats,
    warnings
  };
}
