/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  UndoEntry, applyUndoOps, boundUndoEntries, canonicalJson, conflictingOps, diffState, parseUndoHistory, serializeUndoHistory, undoEntryBytes,
  undoWidgetEntities
} from '@/infra/mcpServer/undoHistory';

function doc(overrides: { theme?: string; widgetUrl?: string; token?: string; extraWidget?: boolean } = {}) {
  return {
    ver: 2,
    obj: {
      entities: {
        projects: { P1: { id: 'P1', settings: { name: 'Alpha' }, workflowIds: ['W1'], currentWorkflowId: 'W1' } },
        workflows: { W1: { id: 'W1', settings: { name: 'Main' }, layout: [] } },
        widgets: {
          WH1: { id: 'WH1', type: 'webhook-button', coreSettings: { name: 'Deploy' }, settings: { url: overrides.widgetUrl ?? 'https://a.example' } },
          ...(overrides.extraWidget ? { NEW: { id: 'NEW', type: 'note', coreSettings: { name: 'N' }, settings: {} } } : {}),
        },
      },
      ui: { appConfig: { uiTheme: overrides.theme ?? 'auto', mcp: { enabled: true, token: overrides.token ?? 'tok-1', allowActions: true } } },
    },
  };
}

describe('undoHistory', () => {
  it('canonicalJson should not depend on key order', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } })).toBe(canonicalJson({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }));
  });

  it('diffState should record only the touched paths, never the MCP config', () => {
    const ops = diffState(doc({ token: 'tok-1' }), doc({ theme: 'nord', extraWidget: true, token: 'tok-2' }));
    expect(ops.map(op => op.path.join('.')).sort()).toEqual(['obj.entities.widgets.NEW', 'obj.ui.appConfig.uiTheme']);
    expect(JSON.stringify(ops)).not.toContain('tok-');
    // a created path has no prev
    expect('prev' in ops.find(op => op.path[3] === 'NEW')!).toBe(false);
  });

  it('applyUndoOps should restore the touched paths and keep unrelated current changes', () => {
    const before = doc();
    const after = doc({ theme: 'nord', extraWidget: true });
    const ops = diffState(before, after);
    const current = structuredClone(after) as Record<string, unknown> & typeof after;
    current.obj.entities.projects.P1.settings.name = 'Renamed';
    expect(conflictingOps(ops, current)).toEqual([]);
    const { restored, redo } = applyUndoOps(ops, current);
    const r = restored as typeof after;
    expect(r.obj.ui.appConfig.uiTheme).toBe('auto');
    expect('NEW' in r.obj.entities.widgets).toBe(false);
    expect(r.obj.entities.projects.P1.settings.name).toBe('Renamed');
    // redo brings the change back
    const { restored: redone } = applyUndoOps(redo, restored);
    expect((redone as typeof after).obj.ui.appConfig.uiTheme).toBe('nord');
    expect('NEW' in (redone as typeof after).obj.entities.widgets).toBe(true);
  });

  it('conflictingOps should flag a touched path the user changed since', () => {
    const ops = diffState(doc(), doc({ widgetUrl: 'https://mcp.example' }));
    const userEdited = doc({ widgetUrl: 'https://user.example' });
    expect(conflictingOps(ops, userEdited).map(op => op.path.join('.'))).toEqual(['obj.entities.widgets.WH1']);
    const userDeleted = doc({ widgetUrl: 'https://mcp.example' }) as { obj: { entities: { widgets: Record<string, unknown> } } };
    delete userDeleted.obj.entities.widgets.WH1;
    expect(conflictingOps(ops, userDeleted)).toHaveLength(1);
  });

  it('conflictingOps should tolerate settings defaults the renderer adds, but not a changed produced key', () => {
    const ops = diffState(doc(), doc({ widgetUrl: 'https://mcp.example' }));
    const normalized = doc({ widgetUrl: 'https://mcp.example' }) as { obj: { entities: { widgets: Record<string, { settings: Record<string, unknown> }> } } };
    normalized.obj.entities.widgets.WH1.settings = { glyph: 'tb-bolt', method: 'POST', body: '', url: 'https://mcp.example' };
    expect(conflictingOps(ops, normalized)).toEqual([]);
    normalized.obj.entities.widgets.WH1.settings.url = 'https://user.example';
    expect(conflictingOps(ops, normalized)).toHaveLength(1);
  });

  it('undoWidgetEntities should list the widget entities undo can restore', () => {
    const ops = diffState(doc(), doc({ widgetUrl: 'https://mcp.example', extraWidget: true }));
    const entities = undoWidgetEntities([{ label: 'x', at: 't', state: ops }]);
    expect(entities.map(([id]) => id)).toEqual(['WH1']);
    expect((entities[0][1] as { settings: { url: string } }).settings.url).toBe('https://a.example');
  });

  it('boundUndoEntries should evict the oldest entries beyond 20 or the byte cap', () => {
    const entry = (i: number): UndoEntry => ({ label: `e${i}`, at: 't', widgetData: { widgetId: 'N', key: 'note', prevText: 'x'.repeat(100), producedHash: 'h' } });
    const many = Array.from({ length: 25 }, (_, i) => entry(i));
    boundUndoEntries(many, 1_000_000);
    expect(many.map(e => e.label)).toEqual(Array.from({ length: 20 }, (_, i) => `e${i + 5}`));
    const size = undoEntryBytes(entry(0));
    const few = Array.from({ length: 5 }, (_, i) => entry(i));
    boundUndoEntries(few, size * 3);
    expect(few.map(e => e.label)).toEqual(['e2', 'e3', 'e4']);
  });

  it('parseUndoHistory should round-trip and ignore unreadable data', () => {
    const entries: UndoEntry[] = [{ label: 'a', at: 't', state: [] }];
    expect(parseUndoHistory(serializeUndoHistory(entries))).toEqual(entries);
    expect(parseUndoHistory('{bad')).toEqual([]);
    expect(parseUndoHistory(JSON.stringify({ v: 9, entries }))).toEqual([]);
    expect(parseUndoHistory(undefined)).toEqual([]);
  });
});
