/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStateDoc, createWidgetInState, rectsOverlap, resizeWidgetInState, setLayoutInState } from '@/infra/mcpServer/mcpState';

function fixtureState(): AppStateDoc {
  const w = (id: string, name: string) => ({ id, type: 'note', coreSettings: { name }, settings: {} });
  return {
    ver: 2,
    obj: {
      entities: {
        projects: { P1: { id: 'P1', settings: { name: 'P' }, workflowIds: ['W1'], currentWorkflowId: 'W1' } },
        workflows: {
          W1: {
            id: 'W1', settings: { name: 'Main' }, layout: [
              { id: 'LA', widgetId: 'A', rect: { x: 0, y: 0, w: 2, h: 2 } },
              { id: 'LB', widgetId: 'B', rect: { x: 2, y: 0, w: 2, h: 2 } },
              { id: 'LC', widgetId: 'C', rect: { x: 0, y: 2, w: 2, h: 2 } },
              // D and E already overlap each other
              { id: 'LD', widgetId: 'D', rect: { x: 10, y: 10, w: 2, h: 2 } },
              { id: 'LE', widgetId: 'E', rect: { x: 11, y: 11, w: 2, h: 2 } },
            ]
          },
          W2: { id: 'W2', settings: { name: 'Other' }, layout: [{ id: 'LX', widgetId: 'X', rect: { x: 0, y: 0, w: 2, h: 2 } }] },
        },
        widgets: { A: w('A', 'Alpha'), B: w('B', 'Beta'), C: w('C', 'Gamma'), D: w('D', 'Delta'), E: w('E', 'Eps'), X: w('X', 'Ex') },
      },
      ui: {}
    }
  } as unknown as AppStateDoc;
}

const rectOf = (s: AppStateDoc, id: string) => Object.values(s.obj.entities.workflows)
  .flatMap(wf => wf.layout).find(i => i.widgetId === id)?.rect;

describe('rectsOverlap', () => {
  it('is true only when cells are shared', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 2 }, { x: 1, y: 1, w: 2, h: 2 })).toBe(true);
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 2 }, { x: 2, y: 0, w: 2, h: 2 })).toBe(false); // touching edge
    expect(rectsOverlap({ x: 0, y: 0, w: 2, h: 2 }, { x: 0, y: 2, w: 2, h: 2 })).toBe(false);
  });
});

describe('resizeWidgetInState overlap check', () => {
  it('refuses a rect that overlaps another widget, naming it, and changes nothing', () => {
    const s = fixtureState();
    const err = resizeWidgetInState(s, 'A', { x: 1, y: 0, w: 2, h: 2 });
    expect(err).toMatch(/overlaps widget "Beta" \(id B\) at x 2, y 0, w 2, h 2/);
    expect(err).toMatch(/freeter_set_layout/);
    expect(rectOf(s, 'A')).toEqual({ x: 0, y: 0, w: 2, h: 2 });
  });

  it('allows a rect overlapping only the widget itself, and ignores widgets on other tabs', () => {
    const s = fixtureState();
    expect(resizeWidgetInState(s, 'A', { x: 0, y: 0, w: 1, h: 2 })).toBeUndefined();
    expect(rectOf(s, 'A')).toEqual({ x: 0, y: 0, w: 1, h: 2 });
    expect(resizeWidgetInState(s, 'X', { x: 0, y: 0, w: 4, h: 4 })).toBeUndefined();
  });

  it('is not blocked by an overlap that already exists between other widgets', () => {
    const s = fixtureState();
    expect(resizeWidgetInState(s, 'C', { x: 0, y: 2, w: 3, h: 3 })).toBeUndefined();
  });
});

describe('setLayoutInState', () => {
  it('swaps two widgets in one step', () => {
    const s = fixtureState();
    expect(setLayoutInState(s, 'W1', [
      { widgetId: 'A', rect: { x: 2, y: 0, w: 2, h: 2 } },
      { widgetId: 'B', rect: { x: 0, y: 0, w: 2, h: 2 } },
    ])).toBeUndefined();
    expect(rectOf(s, 'A')).toEqual({ x: 2, y: 0, w: 2, h: 2 });
    expect(rectOf(s, 'B')).toEqual({ x: 0, y: 0, w: 2, h: 2 });
  });

  it('refuses an end state with an overlap (listed or unlisted widget), changing nothing', () => {
    const s = fixtureState();
    expect(setLayoutInState(s, 'W1', [
      { widgetId: 'A', rect: { x: 5, y: 5, w: 2, h: 2 } },
      { widgetId: 'B', rect: { x: 6, y: 6, w: 2, h: 2 } },
    ])).toMatch(/"Alpha".*would overlap.*"Beta"/);
    expect(setLayoutInState(s, 'W1', [{ widgetId: 'A', rect: { x: 0, y: 2, w: 2, h: 2 } }])).toMatch(/would overlap widget "Gamma"/);
    expect(rectOf(s, 'A')).toEqual({ x: 0, y: 0, w: 2, h: 2 });
    expect(rectOf(s, 'B')).toEqual({ x: 2, y: 0, w: 2, h: 2 });
  });

  it('is not blocked by overlaps between widgets it does not list', () => {
    const s = fixtureState();
    expect(setLayoutInState(s, 'W1', [{ widgetId: 'A', rect: { x: 4, y: 0, w: 2, h: 2 } }])).toBeUndefined();
  });

  it('rejects unknown workflows, widgets of another tab, duplicates and bad rects', () => {
    const s = fixtureState();
    expect(setLayoutInState(s, 'NOPE', [{ widgetId: 'A', rect: { x: 0, y: 0, w: 1, h: 1 } }])).toMatch(/workflow NOPE not found/);
    expect(setLayoutInState(s, 'W1', [{ widgetId: 'X', rect: { x: 20, y: 0, w: 1, h: 1 } }])).toMatch(/not in workflow W1/);
    expect(setLayoutInState(s, 'W1', [
      { widgetId: 'A', rect: { x: 20, y: 0, w: 1, h: 1 } },
      { widgetId: 'A', rect: { x: 30, y: 0, w: 1, h: 1 } },
    ])).toMatch(/listed twice/);
    expect(setLayoutInState(s, 'W1', [{ widgetId: 'A', rect: { x: 0, y: 0, w: 0, h: 1 } }])).toMatch(/integers/);
    expect(setLayoutInState(s, 'W1', [])).toMatch(/no widgets/);
  });
});

describe('createWidgetInState with a rect', () => {
  it('places the widget at the rect', () => {
    const s = fixtureState();
    let n = 0;
    const res = createWidgetInState(s, 'W1', 'note', 'New', {}, () => `G${++n}`, { x: 4, y: 0, w: 3, h: 2 });
    expect(res).toEqual({ widgetId: 'G1' });
    expect(rectOf(s, 'G1')).toEqual({ x: 4, y: 0, w: 3, h: 2 });
  });

  it('refuses an overlapping or invalid rect without creating anything', () => {
    const s = fixtureState();
    const before = Object.keys(s.obj.entities.widgets).length;
    expect(createWidgetInState(s, 'W1', 'note', 'New', {}, () => 'G', { x: 1, y: 1, w: 2, h: 2 })).toEqual({ error: expect.stringMatching(/overlaps widget "Alpha"/) });
    expect(createWidgetInState(s, 'W1', 'note', 'New', {}, () => 'G', { x: 1, y: 1, w: 0, h: 2 })).toEqual({ error: expect.stringMatching(/integers/) });
    expect(Object.keys(s.obj.entities.widgets).length).toBe(before);
  });
});
