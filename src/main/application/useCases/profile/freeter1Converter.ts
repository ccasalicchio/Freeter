/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Converts a Freeter 1.x data file (.freeterdata, JSON) into Freeter 3
 * persistent app state + widget data, merging into any existing state.
 *
 * Freeter 1 model: projects[] -> layout.tabs[] -> grid widgets
 * Freeter 3 model: entities {projects, workflows, widgets} + per-widget data
 *
 * Widget type mapping:
 *   text          -> note          (content into widget data key 'note')
 *   link-opener   -> link-opener   (urls)
 *   to-do-list    -> to-do-list    (items into widget data key 'todo')
 *   file-opener   -> file-opener
 *   commander     -> commander     (inline command lines)
 *   image         -> image-media
 *   file-explorer -> file-opener   (folder mode; v3 has no file explorer)
 */

interface Freeter1Widget {
  id: number;
  type: string;
  title?: string;
  name?: string;
  col: number;
  row: number;
  sizeX: number;
  sizeY: number;
  text?: string;
  urls?: string[];
  items?: { id: number; text: string; done: boolean }[];
  doneToBottom?: boolean;
  itemType?: string;
  commands?: string[];
  url?: string;
  source?: string;
  [key: string]: unknown;
}

interface Freeter1Tab {
  id: number;
  name: string;
  widgets: Freeter1Widget[];
}

interface Freeter1Project {
  id: number;
  settings: {
    name?: string;
    isHidden?: boolean;
    icon?: string;
    iconColor?: string;
    iconLink?: string;
    iconType?: string;
    [key: string]: unknown
  };
  layout: { selectedTabId?: number; tabs: Freeter1Tab[] };
}

// Freeter 1 search engine names -> v3 web-query engine ids
const v1EngineIds: Record<string, string> = {
  google: 'goog', bing: 'bing', duckduckgo: 'ddgo', wikipedia: 'wkpd',
  wolframalpha: 'wfal', youtube: 'yt', github: 'gh', stackoverflow: 'so'
};

const defaultV3EngineId = 'ddgo'; // what the v3 web-query widget falls back to

type Freeter1Search = NonNullable<Freeter1AppPools['searches']>[number];

/**
 * Converts a Freeter 1 search-pool entry into v3 web-query settings, in the
 * normalized shape of the widget's createSettingsState (Browser mode):
 * a known engine id with empty descr/url, or engine '' + descr + url for a
 * custom URL. Never emits an engine id v3 doesn't know.
 */
export function convertSearchSettings(s: Freeter1Search): {
  mode: number; engine: string; descr: string; url: string; query: string
} {
  const site = typeof s.site === 'string' ? s.site.trim() : '';
  const query = [
    site ? `site:${site}` : '',
    typeof s.qryTemplate === 'string' ? s.qryTemplate.replace(/%QUERY%/g, 'QUERY') : ''
  ].filter(Boolean).join(' ');
  const mode = 1; // web-query SettingsMode.Browser
  const engineName = typeof s.engine === 'string' ? s.engine.toLowerCase() : '';
  const knownId = Object.prototype.hasOwnProperty.call(v1EngineIds, engineName) ? v1EngineIds[engineName] : undefined;
  if (knownId) {
    return { mode, engine: knownId, descr: '', url: '', query };
  }
  const urlTemplate = typeof s.urlTemplate === 'string' ? s.urlTemplate.replace(/%QUERY%/g, 'QUERY') : '';
  if (urlTemplate) {
    return { mode, engine: '', descr: s.name || 'Search', url: urlTemplate, query };
  }
  return { mode, engine: defaultV3EngineId, descr: '', url: '', query };
}

// Freeter 1 search engine names -> search URL templates (Quick Menu search entries)
const v1EngineUrls: Record<string, string> = {
  google: 'https://www.google.com/search?q=QUERY',
  bing: 'https://www.bing.com/search?q=QUERY',
  duckduckgo: 'https://duckduckgo.com/?q=QUERY',
  wikipedia: 'https://en.wikipedia.org/w/index.php?search=QUERY',
  wolframalpha: 'https://www.wolframalpha.com/input?i=QUERY',
  youtube: 'https://www.youtube.com/results?search_query=QUERY',
  github: 'https://github.com/search?q=QUERY',
  stackoverflow: 'https://stackoverflow.com/search?q=QUERY'
};
const defaultSearchUrl = 'https://duckduckgo.com/?q=QUERY';

/** A Freeter 1 search-pool entry as a Quick Menu search entry: URL template + query template. */
export function convertSearchToMenuEntry(s: Freeter1Search): { url: string; query: string } {
  const { query } = convertSearchSettings(s);
  const engineName = typeof s.engine === 'string' ? s.engine.toLowerCase() : '';
  if (Object.prototype.hasOwnProperty.call(v1EngineUrls, engineName)) {
    return { url: v1EngineUrls[engineName], query };
  }
  const urlTemplate = typeof s.urlTemplate === 'string' ? s.urlTemplate.replace(/%QUERY%/g, 'QUERY') : '';
  return { url: urlTemplate || defaultSearchUrl, query };
}

// Freeter 1 color names -> icon palette hex values
const v1IconColors: Record<string, string> = {
  red: '#E5484D', orange: '#F76B15', yellow: '#FFC53D', green: '#46A758',
  cyan: '#00A2C7', blue: '#0090FF', purple: '#8E4EC6', pink: '#D6409F'
};

interface Freeter1AppPools {
  links?: { name?: string; urls?: string[] }[];
  commands?: { name?: string; cmdLines?: string[] }[];
  searches?: { name?: string; engine?: string; qryTemplate?: string; urlTemplate?: string; site?: string }[];
  timers?: { name?: string; mins?: number; endSound?: string; endSoundVolume?: number; endDesktop?: boolean }[];
  tools?: { name?: string; file?: string }[];
  [key: string]: unknown;
}

export interface Freeter1Data {
  freeterVer?: string;
  projects: Freeter1Project[];
  app?: Freeter1AppPools;
  [key: string]: unknown;
}

export interface WidgetDataEntry {
  id: string;
  data: Record<string, string>;
}

export interface Freeter1ConversionResult {
  /** JSON for the appDataStorage 'app' key ({ver, obj} versioned object) */
  appJson: string;
  /** per-widget data storage entries to write */
  widgetsData: WidgetDataEntry[];
  /** counts for reporting */
  stats: { projects: number; workflows: number; widgets: number };
}

export function isFreeter1Data(parsed: unknown): parsed is Freeter1Data {
  if (typeof parsed !== 'object' || parsed === null) {
    return false;
  }
  const obj = parsed as Record<string, unknown>;
  const verIs1 = typeof obj.freeterVer === 'string' && obj.freeterVer.startsWith('1');
  const hasProjects = Array.isArray(obj.projects)
    && obj.projects.every(p => typeof p === 'object' && p !== null && typeof (p as Freeter1Project).layout === 'object');
  return verIs1 && hasProjects;
}

// Freeter 1 notes were plain text; v3 notes default to Markdown, which hides or
// alters characters common in passwords (* _ \ < > ~ ` leading # and single newlines)
const noteSettings = { markdown: false };

function widgetName(w: Freeter1Widget): string {
  return (typeof w.name === 'string' && w.name) || (typeof w.title === 'string' && w.title) || w.type;
}

function convertWidget(w: Freeter1Widget, id: string): { widget: object; data: Record<string, string> | null } | null {
  const core = { id, coreSettings: { name: widgetName(w) } };
  switch (w.type) {
    case 'text':
      return {
        widget: { ...core, type: 'note', settings: { ...noteSettings } },
        data: { note: typeof w.text === 'string' ? w.text : '' }
      };
    case 'link-opener': {
      const iconLink = typeof w.itemIconLink === 'string' ? w.itemIconLink : '';
      return {
        widget: {
          ...core,
          type: 'link-opener',
          settings: {
            urls: Array.isArray(w.urls) ? w.urls.filter(u => typeof u === 'string') : [],
            // Freeter 1 custom icon URLs carry over; standard icons use the default
            iconMode: iconLink ? 'custom' : 'default',
            customIcon: iconLink
          }
        },
        data: null
      };
    }
    case 'to-do-list': {
      const items = (Array.isArray(w.items) ? w.items : [])
        .filter(it => typeof it === 'object' && it !== null && typeof it.text === 'string')
        .map((it, idx) => ({
          id: idx + 1,
          text: it.text,
          isDone: !!it.done,
          dueDate: '',
          priority: 'none'
        }));
      return {
        widget: {
          ...core,
          type: 'to-do-list',
          settings: { doneToBottom: !!w.doneToBottom }
        },
        data: { todo: JSON.stringify({ items, nextItemId: items.length + 1 }) }
      };
    }
    case 'file-opener':
    case 'file-explorer': {
      const isFolder = w.type === 'file-explorer' || w.itemType === 'folder';
      return {
        widget: {
          ...core,
          type: 'file-opener',
          // SettingsType: File = 1, Folder = 2
          settings: { type: isFolder ? 2 : 1, files: [], folders: [], openIn: '' }
        },
        data: null
      };
    }
    case 'commander':
      return {
        widget: {
          ...core,
          type: 'commander',
          settings: {
            cmds: Array.isArray(w.commands) ? w.commands.filter(c => typeof c === 'string') : [],
            cwd: ''
          }
        },
        data: null
      };
    case 'image':
      return {
        widget: {
          ...core,
          type: 'image-media',
          settings: {
            imagePath: typeof w.url === 'string' ? w.url : '',
            fitMode: 'contain',
            slideshowEnabled: false,
            slideshowIntervalSec: 10,
            slideshowFolder: ''
          }
        },
        data: null
      };
    default:
      // unknown type: preserve the tile as a note describing what was there
      return {
        widget: { ...core, type: 'note', settings: { ...noteSettings } },
        data: { note: `Imported from Freeter 1: unsupported widget type "${w.type}" ("${widgetName(w)}")` }
      };
  }
}

interface PersistentStateSkeleton {
  entities: {
    projects: Record<string, object>;
    workflows: Record<string, object>;
    widgets: Record<string, object>;
    [key: string]: unknown;
  };
  ui: {
    projectSwitcher?: { currentProjectId?: string; projectIds?: string[];[key: string]: unknown };
    shelf?: { widgetList?: { id: string; widgetId: string }[];[key: string]: unknown };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

const appStateVersion = 2; // keep in sync with currentAppStateVersion (renderer)

export function convertFreeter1Data(
  data: Freeter1Data,
  existingAppJson: string | undefined,
  generateId: () => string
): Freeter1ConversionResult {
  const projects: Record<string, object> = {};
  const workflows: Record<string, object> = {};
  const widgets: Record<string, object> = {};
  const widgetsData: WidgetDataEntry[] = [];
  /** widgets for the Shelf (Freeter 1's toolbar); not in any workflow */
  const shelfWidgets: {
    id: string; type: string; coreSettings: { name: string; icon?: { glyph: string; color: string } };[key: string]: unknown
  }[] = [];
  const projectIds: string[] = [];
  let firstProjectId = '';

  for (const p of data.projects) {
    const projectId = generateId();
    const workflowIds: string[] = [];
    let currentWorkflowId = '';
    for (const tab of p.layout?.tabs ?? []) {
      const workflowId = generateId();
      const layout: object[] = [];
      for (const w of tab.widgets ?? []) {
        const widgetId = generateId();
        const converted = convertWidget(w, widgetId);
        if (!converted) {
          continue;
        }
        widgets[widgetId] = converted.widget;
        if (converted.data && Object.keys(converted.data).length > 0) {
          widgetsData.push({ id: widgetId, data: converted.data });
        }
        layout.push({
          id: generateId(),
          widgetId,
          rect: {
            x: Math.max(0, Number(w.col) || 0),
            y: Math.max(0, Number(w.row) || 0),
            w: Math.max(1, Number(w.sizeX) || 1),
            h: Math.max(1, Number(w.sizeY) || 1)
          }
        });
      }
      workflows[workflowId] = {
        id: workflowId,
        layout,
        settings: { memSaver: {}, name: tab.name || 'Workflow' }
      };
      workflowIds.push(workflowId);
      if (tab.id === p.layout?.selectedTabId) {
        currentWorkflowId = workflowId;
      }
    }
    const iconImage = typeof p.settings?.iconLink === 'string' ? p.settings.iconLink : '';
    const iconColor = v1IconColors[String(p.settings?.iconColor ?? '')] ?? '';
    projects[projectId] = {
      id: projectId,
      settings: {
        memSaver: {},
        name: p.settings?.name || 'Imported Project',
        ...(p.settings?.isHidden ? { isArchived: true } : {}),
        ...((iconImage || iconColor) ? { icon: { glyph: iconImage ? '' : 'folder', color: iconColor, image: iconImage } } : {})
      },
      workflowIds,
      currentWorkflowId: currentWorkflowId || workflowIds[0] || ''
    };
    projectIds.push(projectId);
    if (!firstProjectId) {
      firstProjectId = projectId;
    }
  }

  // Freeter 1 global pools (links/commands/searches/timers — the toolbar
  // "mini-apps") become a "Freeter 1 Library" project with one workflow per pool
  const pools = data.app;
  if (pools && typeof pools === 'object') {
    const libraryWorkflows: { name: string; widgets: { widget: object; data: Record<string, string> | null }[] }[] = [];

    const links = Array.isArray(pools.links) ? pools.links : [];
    if (links.length > 0) {
      libraryWorkflows.push({
        name: 'Links',
        widgets: links.map((l, i) => ({
          widget: {
            id: '', coreSettings: { name: l.name || `Link ${i + 1}` },
            type: 'link-opener',
            settings: { urls: Array.isArray(l.urls) ? l.urls.filter(u => typeof u === 'string') : [], iconMode: 'favicon', customIcon: '' }
          },
          data: null
        }))
      });
    }

    const commands = Array.isArray(pools.commands) ? pools.commands : [];
    if (commands.length > 0) {
      libraryWorkflows.push({
        name: 'Commands',
        widgets: commands.map((c, i) => ({
          widget: {
            id: '', coreSettings: { name: c.name || `Command ${i + 1}` },
            type: 'commander',
            settings: { cmds: Array.isArray(c.cmdLines) ? c.cmdLines.filter(x => typeof x === 'string') : [], cwd: '' }
          },
          data: null
        }))
      });
    }

    const searches = Array.isArray(pools.searches) ? pools.searches : [];
    if (searches.length > 0) {
      libraryWorkflows.push({
        name: 'Searches',
        widgets: searches.map((s, i) => ({
          widget: {
            id: '', coreSettings: { name: s.name || `Search ${i + 1}` },
            type: 'web-query',
            settings: convertSearchSettings(s)
          },
          data: null
        }))
      });
    }

    const tools = Array.isArray(pools.tools) ? pools.tools : [];
    if (tools.length > 0) {
      libraryWorkflows.push({
        name: 'Tools',
        widgets: tools.map((t, i) => ({
          widget: {
            id: '', coreSettings: { name: t.name || `Tool ${i + 1}` },
            // a v1 tool is a file or app to open ('' when the export has no path: ready to fill)
            type: 'app-launcher',
            settings: { appPath: typeof t.file === 'string' ? t.file : '', args: '', glyph: 'rocket', glyphColor: '', customIcon: '' }
          },
          data: null
        }))
      });
    }

    const timers = Array.isArray(pools.timers) ? pools.timers : [];
    if (timers.length > 0) {
      libraryWorkflows.push({
        name: 'Timers',
        widgets: timers.map((t, i) => ({
          widget: {
            id: '', coreSettings: { name: t.name || `Timer ${i + 1}` },
            type: 'timer',
            settings: {
              mode: 'timer',
              mins: typeof t.mins === 'number' ? t.mins : 25,
              customSecs: 0,
              endSound: typeof t.endSound === 'string' ? t.endSound : '',
              endSoundVol: typeof t.endSoundVolume === 'number' ? t.endSoundVolume : 80,
              endDesktop: !!t.endDesktop
            }
          },
          data: null
        }))
      });
    }

    // Freeter 1's toolbar itself: a timer and one Quick Menu per pool, pinned to
    // the Shelf in the toolbar's order (timer, toolkit, commands, links, searches).
    // A v3 Timer holds one preset: the first v1 timer is pinned, all of them are
    // in the Library's Timers tab.
    const menuEntry = (kind: string, name: string, props: Record<string, unknown>) => ({
      kind, name, cmds: [], cwd: '', urls: [], url: '', query: '', path: '', args: '', ...props
    });
    // the Shelf buttons get icons like the toolbar's (gallery glyph ids)
    const icon = (glyph: string) => ({ glyph, color: '' });
    const addMenu = (name: string, glyph: string, entries: object[]) => {
      if (entries.length > 0) {
        shelfWidgets.push({ id: '', coreSettings: { name, icon: icon(glyph) }, type: 'quick-menu', settings: { entries } });
      }
    };
    const firstTimer = libraryWorkflows.find(wf => wf.name === 'Timers')?.widgets[0];
    if (firstTimer) {
      const timer = firstTimer.widget as typeof shelfWidgets[number];
      shelfWidgets.push({ ...timer, coreSettings: { ...timer.coreSettings, icon: icon('tb-hourglass') } });
    }
    addMenu('Tools', 'tb-tools', tools.map((t, i) => menuEntry('open', t.name || `Tool ${i + 1}`, { path: typeof t.file === 'string' ? t.file : '' })));
    addMenu('Commands', 'terminal', commands.map((c, i) => menuEntry('command', c.name || `Command ${i + 1}`, {
      cmds: Array.isArray(c.cmdLines) ? c.cmdLines.filter(x => typeof x === 'string') : []
    })));
    addMenu('Links', 'link', links.map((l, i) => menuEntry('link', l.name || `Link ${i + 1}`, {
      urls: Array.isArray(l.urls) ? l.urls.filter(u => typeof u === 'string') : []
    })));
    addMenu('Searches', 'tb-search', searches.map((s, i) => menuEntry('search', s.name || `Search ${i + 1}`, convertSearchToMenuEntry(s))));

    if (libraryWorkflows.length > 0) {
      const projectId = generateId();
      const workflowIds: string[] = [];
      for (const wf of libraryWorkflows) {
        const workflowId = generateId();
        const layout: object[] = [];
        wf.widgets.forEach((entry, i) => {
          const widgetId = generateId();
          widgets[widgetId] = { ...entry.widget, id: widgetId };
          if (entry.data && Object.keys(entry.data).length > 0) {
            widgetsData.push({ id: widgetId, data: entry.data });
          }
          layout.push({
            id: generateId(),
            widgetId,
            // 2x2 tiles, 6 per row
            rect: { x: (i % 6) * 2, y: Math.floor(i / 6) * 2, w: 2, h: 2 }
          });
        });
        workflows[workflowId] = {
          id: workflowId,
          layout,
          settings: { memSaver: {}, name: wf.name }
        };
        workflowIds.push(workflowId);
      }
      projects[projectId] = {
        id: projectId,
        settings: { memSaver: {}, name: 'Freeter 1 Library' },
        workflowIds,
        currentWorkflowId: workflowIds[0] || ''
      };
      projectIds.push(projectId);
      if (!firstProjectId) {
        firstProjectId = projectId;
      }
    }
  }

  // merge into existing persistent state if present
  let state: PersistentStateSkeleton = {
    entities: { projects: {}, workflows: {}, widgets: {} },
    ui: {}
  };
  if (existingAppJson) {
    try {
      const parsed = JSON.parse(existingAppJson);
      if (parsed && typeof parsed === 'object' && typeof parsed.ver === 'number' && parsed.obj && typeof parsed.obj === 'object') {
        state = parsed.obj as PersistentStateSkeleton;
        state.entities = state.entities ?? { projects: {}, workflows: {}, widgets: {} };
        state.ui = state.ui ?? {};
      }
    } catch {
      // unreadable existing state: start from the imported data only
    }
  }

  state.entities.projects = { ...state.entities.projects, ...projects };
  state.entities.workflows = { ...state.entities.workflows, ...workflows };
  state.entities.widgets = { ...state.entities.widgets, ...widgets };
  const prevSwitcher = state.ui.projectSwitcher ?? {};
  const prevIds = Array.isArray(prevSwitcher.projectIds) ? prevSwitcher.projectIds : [];
  state.ui.projectSwitcher = {
    ...prevSwitcher,
    projectIds: [...prevIds, ...projectIds],
    currentProjectId: prevSwitcher.currentProjectId || firstProjectId
  };

  // Shelf: add the toolbar widgets, except one already there (same type and name)
  const prevShelf = state.ui.shelf ?? {};
  const widgetList = Array.isArray(prevShelf.widgetList) ? [...prevShelf.widgetList] : [];
  const onShelf = new Set(widgetList.map(item => {
    const w = state.entities.widgets[item.widgetId] as { type?: string; coreSettings?: { name?: string } } | undefined;
    return w ? `${w.type}\n${w.coreSettings?.name ?? ''}` : '';
  }));
  let shelfAdded = 0;
  for (const sw of shelfWidgets) {
    if (onShelf.has(`${sw.type}\n${sw.coreSettings.name}`)) {
      continue;
    }
    const widgetId = generateId();
    state.entities.widgets[widgetId] = { ...sw, id: widgetId };
    widgetList.push({ id: generateId(), widgetId });
    shelfAdded++;
  }
  if (shelfAdded > 0) {
    state.ui.shelf = { ...prevShelf, widgetList };
  }

  return {
    appJson: JSON.stringify({ ver: appStateVersion, obj: state }),
    widgetsData,
    stats: {
      projects: projectIds.length,
      workflows: Object.keys(workflows).length,
      widgets: Object.keys(widgets).length + shelfAdded
    }
  };
}
