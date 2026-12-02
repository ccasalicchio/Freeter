/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { convertFreeter1Data, Freeter1Data } from '@/application/useCases/profile/freeter1Converter';
import { isFreeter1Resync, resyncFreeter1Data } from '@/application/useCases/profile/freeter1Resync';
import { importProfile } from '@/application/useCases/profile/profile';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { ObjectManager } from '@common/base/objectManager';

function makeIdGen(prefix: string) {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

type W = { id: string; type: string; coreSettings: { name: string;[key: string]: unknown }; settings: Record<string, unknown> };
interface Rect { x: number; y: number; w: number; h: number }
type Wf = { id: string; layout: { id: string; widgetId: string; rect: Rect }[]; settings: { name: string;[key: string]: unknown } };
type P = { id: string; settings: Record<string, unknown>; workflowIds: string[]; currentWorkflowId: string };
interface Entities { projects: Record<string, P>; workflows: Record<string, Wf>; widgets: Record<string, W> }
interface Ui { projectSwitcher: { projectIds: string[]; currentProjectId: string }; shelf?: { widgetList: { id: string; widgetId: string }[] } }
interface State { ver: number; obj: { entities: Entities; ui: Ui } }

const parse = (json: string) => JSON.parse(json) as State;
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
const wfByName = (s: State, name: string) => Object.values(s.obj.entities.workflows).find(w => w.settings.name === name);
const projByName = (s: State, name: string) => Object.values(s.obj.entities.projects).find(p => p.settings.name === name);
const widgetsOf = (s: State, wf?: Wf) => (wf?.layout ?? []).map(l => s.obj.entities.widgets[l.widgetId]);

function v1Data(): Freeter1Data {
  return {
    freeterVer: '1.2.1',
    projects: [{
      id: 1, settings: { name: 'Work' },
      layout: {
        tabs: [{
          id: 1, name: 'Main', widgets: [
            { id: 1, type: 'text', title: 'Note A', text: 'old text', col: 0, row: 0, sizeX: 4, sizeY: 4 },
            { id: 2, type: 'link-opener', name: 'Links', urls: ['https://a.example'], col: 4, row: 0, sizeX: 2, sizeY: 2 },
            { id: 3, type: 'to-do-list', title: 'Todos', items: [{ id: 1, text: 't1', done: false }], col: 0, row: 4, sizeX: 4, sizeY: 4 }
          ]
        }, {
          id: 2, name: 'Second', widgets: [
            { id: 4, type: 'text', title: 'Note B', text: 'b', col: 0, row: 0, sizeX: 2, sizeY: 2 }
          ]
        }]
      }
    }, {
      id: 2, settings: { name: 'Home' },
      layout: { tabs: [{ id: 3, name: 'Only', widgets: [{ id: 5, type: 'text', title: 'N', text: 'home', col: 0, row: 0, sizeX: 2, sizeY: 2 }] }] }
    }],
    app: {
      links: [{ name: 'Docs', urls: ['https://docs.example'] }],
      searches: [{ name: 'S1', engine: 'google', qryTemplate: '%QUERY%' }],
      tools: [{ name: 'Tool1' }]
    }
  };
}

/** the "v3 side": a first import, then v3-only edits */
function v3Profile() {
  const first = convertFreeter1Data(v1Data(), undefined, makeIdGen('V3'));
  const s = parse(first.appJson);
  const ents = s.obj.entities;
  const projId = projByName(s, 'Work')!.id;
  ents.projects[projId].settings.rootFolder = 'C:\\work';
  ents.projects[projId].settings.accent = 'red';
  const main = wfByName(s, 'Main')!;
  main.settings.custom = 'keep-me';
  const link = widgetsOf(s, main).find(w => w.type === 'link-opener')!;
  link.settings.iconMode = 'favicon';
  link.settings.customIcon = 'icon.png';
  link.settings.v3Extra = true;
  link.coreSettings.v3Core = 1;
  // a widget type the converter can't emit, placed in a free spot
  ents.widgets['V3ONLY'] = { id: 'V3ONLY', type: 'kanban', coreSettings: { name: 'Board' }, settings: { a: 1 } };
  main.layout.push({ id: 'V3ONLY-L', widgetId: 'V3ONLY', rect: { x: 10, y: 10, w: 2, h: 2 } });
  // v3-only tab and project
  ents.workflows['V3TAB'] = { id: 'V3TAB', layout: [], settings: { name: 'V3 Only Tab' } };
  ents.projects[projId].workflowIds.push('V3TAB');
  ents.projects['V3PROJ'] = { id: 'V3PROJ', settings: { name: 'V3 Only Project' }, workflowIds: [], currentWorkflowId: '' };
  s.obj.ui.projectSwitcher.projectIds.push('V3PROJ');
  s.obj.ui.projectSwitcher.currentProjectId = 'V3PROJ';
  // the user deleted the Library "Tools" tab and customised a web-query
  const lib = projByName(s, 'Freeter 1 Library')!;
  const toolsWf = lib.workflowIds.find(id => ents.workflows[id].settings.name === 'Tools')!;
  lib.workflowIds = lib.workflowIds.filter(id => id !== toolsWf);
  const search = Object.values(ents.widgets).find(w => w.type === 'web-query')!;
  search.settings.engine = 'gh';
  search.settings.query = 'my v3 query';
  return { json: JSON.stringify(s), state: s, ids: { main, link, search, lib, projId } };
}

describe('isFreeter1Resync', () => {
  it('is false on a profile without matching project names, or without state', () => {
    expect(isFreeter1Resync(v1Data(), undefined)).toBe(false);
    expect(isFreeter1Resync(v1Data(), 'garbage')).toBe(false);
    const other = JSON.stringify({ ver: 2, obj: { entities: { projects: { X: { id: 'X', settings: { name: 'Other' } } }, workflows: {}, widgets: {} }, ui: {} } });
    expect(isFreeter1Resync(v1Data(), other)).toBe(false);
  })
  it('is true when an existing project has the name of an incoming one', () => {
    expect(isFreeter1Resync(v1Data(), v3Profile().json)).toBe(true);
  })
})

describe('resyncFreeter1Data', () => {
  it('does not duplicate projects, tabs or widgets when nothing changed', () => {
    const { json, state } = v3Profile();
    const res = resyncFreeter1Data(v1Data(), json, makeIdGen('NEW'));
    const out = parse(res.appJson);
    expect(Object.keys(out.obj.entities.projects)).toHaveLength(Object.keys(state.obj.entities.projects).length);
    expect(Object.keys(out.obj.entities.workflows)).toHaveLength(Object.keys(state.obj.entities.workflows).length);
    expect(Object.keys(out.obj.entities.widgets)).toHaveLength(Object.keys(state.obj.entities.widgets).length);
    expect(out.obj.ui.projectSwitcher.projectIds).toEqual(state.obj.ui.projectSwitcher.projectIds);
    expect(res.stats.projectsAdded).toBe(0);
    expect(res.stats.widgetsAdded).toBe(0);
    expect(res.stats.widgetsKeptUnmatched).toBe(0);
    expect(res.warnings).toEqual([]);
  })

  it('keeps v3 ids and v3-side settings, updates data, and keeps v3-only content', () => {
    const { json, ids } = v3Profile();
    const v1 = v1Data();
    v1.projects[0].layout.tabs[0].widgets[0].text = 'new text *with* markdown chars';
    const res = resyncFreeter1Data(v1, json, makeIdGen('NEW'));
    const out = parse(res.appJson);

    const project = out.obj.entities.projects[ids.projId];
    expect(project.settings.rootFolder).toBe('C:\\work');
    expect(project.settings.accent).toBe('red');
    expect(project.workflowIds).toContain('V3TAB');
    expect(out.obj.entities.projects['V3PROJ']).toBeDefined();
    expect(out.obj.ui.projectSwitcher.currentProjectId).toBe('V3PROJ');

    const main = out.obj.entities.workflows[ids.main.id];
    expect(main.settings).toMatchObject({ custom: 'keep-me' });
    // matched widgets keep their v3 id and layout item id
    expect(main.layout.map(l => l.id)).toEqual(expect.arrayContaining(ids.main.layout.map(l => l.id)));
    const note = widgetsOf(out, main).find(w => w.coreSettings.name === 'Note A')!;
    const noteData = res.widgetsData.find(d => d.id === note.id);
    expect(noteData?.data.note).toBe('new text *with* markdown chars');
    expect(note.settings.markdown).toBe(false);

    // link-opener: urls come from v1, icon choice and extra v3 keys stay
    const link = out.obj.entities.widgets[ids.link.id];
    expect(link.settings.iconMode).toBe('favicon');
    expect(link.settings.customIcon).toBe('icon.png');
    expect(link.settings.v3Extra).toBe(true);
    expect(link.coreSettings).toMatchObject({ v3Core: 1, name: 'Links' });
    expect(link.settings.urls).toEqual(['https://a.example']);

    // v3-only widget type is kept with its rect
    const kept = main.layout.find(l => l.widgetId === 'V3ONLY');
    expect(kept?.rect).toEqual({ x: 10, y: 10, w: 2, h: 2 });
    expect(out.obj.entities.widgets['V3ONLY']).toBeDefined();
  })

  it('keeps v3 web-query settings and the v3 rects of the Library, skips a deleted Library Tools tab', () => {
    const { json, ids } = v3Profile();
    const res = resyncFreeter1Data(v1Data(), json, makeIdGen('NEW'));
    const out = parse(res.appJson);
    const search = out.obj.entities.widgets[ids.search.id];
    expect(search.settings.engine).toBe('gh');
    expect(search.settings.query).toBe('my v3 query');
    const lib = projByName(out, 'Freeter 1 Library')!;
    expect(lib.workflowIds.map(id => out.obj.entities.workflows[id].settings.name)).not.toContain('Tools');
    expect(res.stats.tabsSkipped).toBe(1);
  })

  it('keeps v3 Library rects for matched widgets', () => {
    const { state, json } = v3Profile();
    const lib = projByName(state, 'Freeter 1 Library')!;
    const linksWf = state.obj.entities.workflows[lib.workflowIds.find(id => state.obj.entities.workflows[id].settings.name === 'Links')!];
    linksWf.layout[0].rect = { x: 8, y: 8, w: 3, h: 3 };
    const res = resyncFreeter1Data(v1Data(), JSON.stringify(state), makeIdGen('NEW'));
    void json;
    const out = parse(res.appJson);
    expect(out.obj.entities.workflows[linksWf.id].layout[0].rect).toEqual({ x: 8, y: 8, w: 3, h: 3 });
  })

  it('adds new v1 projects, tabs (after the preceding matched tab) and widgets', () => {
    const { json, ids } = v3Profile();
    const v1 = v1Data();
    v1.projects[0].layout.tabs.splice(1, 0, { id: 9, name: 'Brand New', widgets: [{ id: 20, type: 'text', title: 'Fresh', text: 'fresh', col: 0, row: 0, sizeX: 2, sizeY: 2 }] });
    v1.projects[0].layout.tabs[0].widgets.push({ id: 21, type: 'commander', name: 'Cmd', commands: ['echo'], col: 6, row: 4, sizeX: 2, sizeY: 2 });
    v1.projects[0].layout.tabs[0].widgets.splice(2, 1); // Todos removed
    v1.projects.push({ id: 7, settings: { name: 'Brand New Project' }, layout: { tabs: [{ id: 30, name: 'T', widgets: [{ id: 31, type: 'text', title: 'X', text: 'x', col: 0, row: 0, sizeX: 2, sizeY: 2 }] }] } });
    const res = resyncFreeter1Data(v1, json, makeIdGen('NEW'));
    const out = parse(res.appJson);

    const names = out.obj.entities.projects[ids.projId].workflowIds.map(id => out.obj.entities.workflows[id].settings.name);
    expect(names).toEqual(['Main', 'Brand New', 'Second', 'V3 Only Tab']);
    const main = out.obj.entities.workflows[ids.main.id];
    const mainWidgets = widgetsOf(out, main).map(w => w.coreSettings.name);
    expect(mainWidgets).toContain('Cmd');
    expect(res.stats).toMatchObject({ projectsAdded: 1, tabsAdded: 1 });
    const np = projByName(out, 'Brand New Project');
    expect(np).toBeDefined();
    expect(out.obj.ui.projectSwitcher.projectIds).toContain(np!.id);
    // data of the added widgets is written
    const fresh = Object.values(out.obj.entities.widgets).find(w => w.coreSettings.name === 'Fresh')!;
    expect(res.widgetsData.find(d => d.id === fresh.id)?.data.note).toBe('fresh');
  })

  it('keeps an old widget with no v1 match (with rect and data) and warns about it', () => {
    const { json, ids } = v3Profile();
    const v1 = v1Data();
    v1.projects[0].layout.tabs[0].widgets.splice(0, 1); // Note A gone from v1 (or never there)
    const noteA = Object.values(parse(json).obj.entities.widgets).find(w => w.coreSettings.name === 'Note A')!;
    const noteItem = ids.main.layout.find(l => l.widgetId === noteA.id)!;
    const res = resyncFreeter1Data(v1, json, makeIdGen('NEW'));
    const out = parse(res.appJson);

    expect(out.obj.entities.widgets[noteA.id]).toEqual(noteA);
    expect(out.obj.entities.workflows[ids.main.id].layout).toContainEqual(noteItem);
    // its data is not touched (nothing is written for it)
    expect(res.widgetsData.find(d => d.id === noteA.id)).toBeUndefined();
    expect(res.stats.widgetsKeptUnmatched).toBe(1);
    expect(res.warnings).toContain('Work / Main: kept note "Note A": not in Freeter 1 (deleted there, or created in v3)');
  })

  it('matches by name when a widget moved, and takes the new v1 rect', () => {
    const { json, ids } = v3Profile();
    const v1 = v1Data();
    Object.assign(v1.projects[0].layout.tabs[0].widgets[1], { col: 8, row: 8 });
    const res = resyncFreeter1Data(v1, json, makeIdGen('NEW'));
    const out = parse(res.appJson);
    const main = out.obj.entities.workflows[ids.main.id];
    const item = main.layout.find(l => l.widgetId === ids.link.id);
    expect(item?.rect).toMatchObject({ x: 8, y: 8 });
    expect(res.stats.widgetsAdded).toBe(0);
  })

  it('stops (leaves the tab alone, warns) when most widgets fail to match', () => {
    const { json, ids } = v3Profile();
    const v1 = v1Data();
    // a tab whose v1 widgets all differ from what v3 has
    v1.projects[0].layout.tabs[0].widgets = Array.from({ length: 6 }, (_, i) => (
      { id: 100 + i, type: 'text', title: `Other ${i}`, text: 'z', col: 20 + i, row: 20, sizeX: 1, sizeY: 1 }
    ));
    const res = resyncFreeter1Data(v1, json, makeIdGen('NEW'));
    const out = parse(res.appJson);
    expect(res.stats.tabsHeldBack).toBe(1);
    expect(res.warnings.some(w => w.startsWith('Work / Main'))).toBe(true);
    expect(out.obj.entities.workflows[ids.main.id].layout).toEqual(ids.main.layout);
    expect(Object.values(out.obj.entities.widgets).some(w => w.coreSettings.name === 'Other 0')).toBe(false);
  })

  it('leaves referential integrity intact', () => {
    const { json } = v3Profile();
    const v1 = v1Data();
    v1.projects[0].layout.tabs[0].widgets.pop();
    const out = parse(resyncFreeter1Data(v1, json, makeIdGen('NEW')).appJson);
    for (const p of Object.values(out.obj.entities.projects)) {
      for (const id of p.workflowIds) {
        expect(out.obj.entities.workflows[id]).toBeDefined();
      }
    }
    for (const wf of Object.values(out.obj.entities.workflows)) {
      for (const l of wf.layout) {
        expect(out.obj.entities.widgets[l.widgetId]).toBeDefined();
      }
    }
  })

  it('adds the Freeter 1 toolbar to the Shelf once, keeping the Shelf menus the user edited', () => {
    // a profile imported before the toolbar existed: no Shelf
    const { state } = v3Profile();
    const noShelf = clone(state);
    for (const item of noShelf.obj.ui.shelf?.widgetList ?? []) {
      delete noShelf.obj.entities.widgets[item.widgetId];
    }
    delete noShelf.obj.ui.shelf;

    const res = resyncFreeter1Data(v1Data(), JSON.stringify(noShelf), makeIdGen('NEW'));
    const out = parse(res.appJson);
    const shelfNames = () => out.obj.ui.shelf!.widgetList.map(i => out.obj.entities.widgets[i.widgetId].coreSettings.name);
    expect(shelfNames()).toEqual(['Tools', 'Links', 'Searches']);
    expect(res.stats.shelfAdded).toBe(3);

    // edit a menu, re-sync again: nothing added, the edit stays
    const links = out.obj.ui.shelf!.widgetList.map(i => out.obj.entities.widgets[i.widgetId]).find(w => w.coreSettings.name === 'Links')!;
    links.settings.entries = [];
    const res2 = resyncFreeter1Data(v1Data(), JSON.stringify(out), makeIdGen('NEW2'));
    const out2 = parse(res2.appJson);
    expect(res2.stats.shelfAdded).toBe(0);
    expect(out2.obj.ui.shelf!.widgetList).toHaveLength(3);
    expect(out2.obj.entities.widgets[links.id].settings.entries).toEqual([]);
  })

  it('fills a Library tool path left empty in v3 from v1, but keeps one set in v3', () => {
    const withPath = (file: string): Freeter1Data => ({ ...v1Data(), app: { ...v1Data().app, tools: [{ name: 'Tool1', file }] } });
    const s = parse(convertFreeter1Data(v1Data(), undefined, makeIdGen('A')).appJson);
    const launcher = Object.values(s.obj.entities.widgets).find(w => w.type === 'app-launcher')!;
    expect(launcher.settings.appPath).toBe('');

    const filled = parse(resyncFreeter1Data(withPath('C:\\t1.exe'), JSON.stringify(s), makeIdGen('B')).appJson);
    expect(filled.obj.entities.widgets[launcher.id].settings.appPath).toBe('C:\\t1.exe');

    const kept = parse(resyncFreeter1Data(withPath('C:\\other.exe'), JSON.stringify(filled), makeIdGen('C')).appJson);
    expect(kept.obj.entities.widgets[launcher.id].settings.appPath).toBe('C:\\t1.exe');
  })

  it('does not blank v3 file paths or app paths the converter cannot know', () => {
    const v1: Freeter1Data = {
      freeterVer: '1.2.1',
      projects: [{ id: 1, settings: { name: 'P' }, layout: { tabs: [{ id: 1, name: 'T', widgets: [
        { id: 1, type: 'file-opener', name: 'Files', col: 0, row: 0, sizeX: 2, sizeY: 2 }
      ] }] } }]
    };
    const s = parse(convertFreeter1Data(v1, undefined, makeIdGen('A')).appJson);
    const fo = Object.values(s.obj.entities.widgets)[0];
    fo.settings.files = ['C:\\a.txt'];
    const out = parse(resyncFreeter1Data(v1, JSON.stringify(s), makeIdGen('B')).appJson);
    expect(out.obj.entities.widgets[fo.id].settings.files).toEqual(['C:\\a.txt']);
  })
})

describe('importProfile with Freeter 1 data', () => {
  function mem(init: Record<string, string> = {}): DataStorage & { items: Record<string, string> } {
    const items = { ...init };
    return {
      items,
      getText: async k => items[k],
      setText: async (k, t) => { items[k] = t; },
      deleteItem: async k => { delete items[k]; },
      clear: async () => undefined,
      getKeys: async () => Object.keys(items)
    };
  }
  function manager() {
    const storages: Record<string, ReturnType<typeof mem>> = {};
    const m: ObjectManager<DataStorage> & { storages: typeof storages } = {
      storages,
      getObject: async id => (storages[id] ??= mem()),
      copyObjectData: async () => false
    };
    return m;
  }

  it('appends on a first import and re-syncs on the second without duplicating', async () => {
    const app = mem();
    const widgetStorages = manager();
    const file = JSON.stringify(v1Data());
    const reports: string[] = [];
    const run = () => importProfile(app, widgetStorages, async () => file, async () => 'x.freeterdata', r => reports.push(r.mode));

    await run();
    const first = parse(app.items.app);
    await run();
    const second = parse(app.items.app);

    expect(reports).toEqual(['first-import', 'resync']);
    expect(Object.keys(second.obj.entities.projects)).toHaveLength(Object.keys(first.obj.entities.projects).length);
    expect(Object.keys(second.obj.entities.widgets)).toHaveLength(Object.keys(first.obj.entities.widgets).length);
    expect(second.obj.ui.projectSwitcher.projectIds).toEqual(first.obj.ui.projectSwitcher.projectIds);
  })
})
