/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStateDocument, applyAppStatePatch, isAppStatePatch, isAppStatePatchEmpty, parseAppStateDocument } from '@common/base/appStatePatch';

const doc = (): AppStateDocument => ({
  ver: 2,
  obj: {
    entities: {
      projects: { a: { id: 'a', name: 'A' }, b: { id: 'b', name: 'B' } },
      workflows: { w: { id: 'w' } }
    },
    ui: { menuBar: true, shelf: { widgetList: [] } }
  }
});

describe('appStatePatch', () => {
  describe('applyAppStatePatch', () => {
    it('sets and deletes entities, keeping the ones not mentioned', () => {
      const res = applyAppStatePatch(doc(), {
        version: 2,
        entities: { projects: { set: { a: { id: 'a', name: 'A2' }, c: { id: 'c' } }, del: ['b'] } }
      });
      expect(res.obj.entities?.projects).toEqual({ a: { id: 'a', name: 'A2' }, c: { id: 'c' } });
      expect(res.obj.entities?.workflows).toEqual({ w: { id: 'w' } });
      expect(res.obj.ui).toEqual(doc().obj.ui);
    })

    it('replaces only the given ui keys', () => {
      const res = applyAppStatePatch(doc(), { version: 2, ui: { menuBar: false } });
      expect(res.obj.ui).toEqual({ menuBar: false, shelf: { widgetList: [] } });
    })

    it('does not mutate the input document', () => {
      const input = doc();
      const copy = JSON.parse(JSON.stringify(input));
      applyAppStatePatch(input, { version: 2, entities: { projects: { del: ['a'] } }, ui: { menuBar: false } });
      expect(input).toEqual(copy);
    })

    it('two patches of different entities both survive, in either order', () => {
      const p1 = { version: 2, entities: { projects: { set: { a: { id: 'a', name: 'from window 1' } } } } };
      const p2 = { version: 2, entities: { projects: { set: { b: { id: 'b', name: 'from window 2' } } } } };
      const r12 = applyAppStatePatch(applyAppStatePatch(doc(), p1), p2);
      const r21 = applyAppStatePatch(applyAppStatePatch(doc(), p2), p1);
      expect(r12).toEqual(r21);
      expect(r12.obj.entities?.projects).toEqual({ a: { id: 'a', name: 'from window 1' }, b: { id: 'b', name: 'from window 2' } });
    })

    it('a full patch replaces collections and ui', () => {
      const res = applyAppStatePatch(doc(), { version: 3, full: true, entities: { projects: { set: { z: { id: 'z' } } } }, ui: { topBar: true } });
      expect(res).toEqual({ ver: 3, obj: { entities: { projects: { z: { id: 'z' } } }, ui: { topBar: true } } });
    })

    it('creates a document when there is none', () => {
      expect(applyAppStatePatch(null, { version: 2, ui: { menuBar: false } })).toEqual({ ver: 2, obj: { entities: {}, ui: { menuBar: false } } });
    })
  })

  it('isAppStatePatch validates the untrusted shape', () => {
    expect(isAppStatePatch({ version: 2 })).toBe(true);
    expect(isAppStatePatch({ version: 2, entities: { projects: { set: {}, del: ['a'] } }, ui: {} })).toBe(true);
    expect(isAppStatePatch(null)).toBe(false);
    expect(isAppStatePatch({})).toBe(false);
    expect(isAppStatePatch({ version: 2, entities: [] })).toBe(false);
    expect(isAppStatePatch({ version: 2, entities: { projects: { del: [1] } } })).toBe(false);
    expect(isAppStatePatch({ version: 2, ui: 'x' })).toBe(false);
    expect(isAppStatePatch({ version: 2, full: 'yes' })).toBe(false);
  })

  it('isAppStatePatchEmpty', () => {
    expect(isAppStatePatchEmpty({ version: 2 })).toBe(true);
    expect(isAppStatePatchEmpty({ version: 2, entities: { projects: { set: {}, del: [] } } })).toBe(true);
    expect(isAppStatePatchEmpty({ version: 2, ui: { menuBar: true } })).toBe(false);
    expect(isAppStatePatchEmpty({ version: 2, full: true })).toBe(false);
  })

  it('parseAppStateDocument', () => {
    expect(parseAppStateDocument(undefined)).toBeNull();
    expect(parseAppStateDocument('not json')).toBeNull();
    expect(parseAppStateDocument('{"ver":"2","obj":{}}')).toBeNull();
    expect(parseAppStateDocument('{"ver":2,"obj":{}}')).toEqual({ ver: 2, obj: {} });
  })
})
