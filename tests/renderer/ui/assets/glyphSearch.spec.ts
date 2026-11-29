/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { glyphs, Glyph } from '@/ui/assets/images/glyphs';
import { ALL_SETS, filterGlyphs } from '@/ui/assets/images/glyphs/glyphSearch';
import { loadPhosphorGlyphs } from '@/ui/assets/images/glyphs/phosphor';

let all: Glyph[];
beforeAll(async () => { all = [...glyphs, ...(await loadPhosphorGlyphs())]; });

const ids = (gs: Glyph[]) => gs.map(g => g.id);

describe('filterGlyphs', () => {
  it('returns everything for an empty query and the All set', () => {
    expect(filterGlyphs(all, '').length).toBe(all.length);
    expect(filterGlyphs(all, '   ', ALL_SETS).length).toBe(all.length);
  });

  it('filters by set', () => {
    expect(filterGlyphs(all, '', 'Phosphor').length).toBe(3024);
    expect(filterGlyphs(all, '', 'IcoMoon').every(g => g.set === 'IcoMoon')).toBe(true);
    expect(filterGlyphs(all, '', 'Tabler').length + filterGlyphs(all, '', 'Bootstrap').length + filterGlyphs(all, '', 'IcoMoon').length).toBe(glyphs.length);
  });

  it('searches by name across all sets, exact name first', () => {
    const r = filterGlyphs(all, 'rocket');
    expect(ids(r)).toContain('rocket');
    expect(ids(r)).toContain('ph-rocket');
    expect(ids(r)).toContain('bs-rocket-takeoff-fill');
    expect(['rocket', 'ph-rocket']).toContain(r[0].id);
    expect(r.slice(0, 2).map(g => g.name)).toEqual(['Rocket', 'Rocket']);
  });

  it('is case-insensitive and combines the set filter with the query', () => {
    const r = filterGlyphs(all, 'RoCkEt', 'Phosphor');
    expect(r.every(g => g.set === 'Phosphor')).toBe(true);
    expect(r[0].id).toBe('ph-rocket');
    expect(ids(r)).toContain('ph-rocket-launch');
    expect(ids(r)).toContain('ph-rocket-fill');
  });

  it('searches Phosphor tags and categories, ranked after name matches', () => {
    // "spaceship" is a tag of ph-rocket, not part of its name
    const byTag = filterGlyphs(all, 'spaceship', 'Phosphor');
    expect(ids(byTag)).toContain('ph-rocket');
    // "technology" is a category (and appears in no name)
    const byCat = filterGlyphs(all, 'technology', 'Phosphor');
    expect(byCat.length).toBeGreaterThan(100);
    expect(byCat.every(g => !g.name.toLowerCase().includes('technology'))).toBe(true);
    // name matches outrank tag matches
    const r = filterGlyphs(all, 'launch', 'Phosphor');
    expect(r[0].name.toLowerCase()).toContain('launch');
  });

  it('requires every query token to match', () => {
    const r = filterGlyphs(all, 'rocket launch', 'Phosphor');
    expect(ids(r)).toContain('ph-rocket-launch');
    expect(ids(r)).not.toContain('ph-arrow-right');
    expect(filterGlyphs(all, 'rocket zzzzqq')).toEqual([]);
  });

  it('returns nothing for a query that matches nothing', () => {
    expect(filterGlyphs(all, 'zzzzqqqq')).toEqual([]);
  });
});
