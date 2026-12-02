/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import phosphorNames from 'virtual:phosphor-names';
import { builtInGlyphs, glyphSettingError, isKnownGlyphId, searchGlyphs } from '@/infra/mcpServer/glyphCatalog';

const names = new Set(phosphorNames);

describe('glyph catalog', () => {
  it('matches the renderer icon gallery\'s built-in glyphs', () => {
    // read as text: the renderer module imports svg files
    const src = readFileSync(resolve(__dirname, '../../../../src/renderer/ui/assets/images/glyphs/index.ts'), 'utf8');
    const rendererGlyphs = [...src.matchAll(/\{ id: '([^']+)', name: '([^']+)', set: '([^']+)'/g)]
      .map(([, id, name, set]) => ({ id, name, set }));
    expect(rendererGlyphs.length).toBeGreaterThan(200);
    expect(builtInGlyphs).toEqual(rendererGlyphs);
  });

  it('knows the Phosphor names', () => {
    expect(phosphorNames.length).toBeGreaterThan(1000);
    expect(names.has('rocket')).toBe(true);
  });

  it('accepts built-in ids (IcoMoon without a prefix too) and Phosphor regular/fill ids', () => {
    for (const id of ['link', 'cloud', 'map', 'rocket', 'terminal', 'tb-bolt', 'tb-hourglass', 'ph-rocket', 'ph-rocket-fill', 'ph-arrow-right']) {
      expect([id, isKnownGlyphId(id, names)]).toEqual([id, true]);
    }
  });

  it('rejects unknown ids', () => {
    for (const id of ['tb-nope', 'cloudz', 'ph-not-an-icon', 'ph-', 'PH-rocket', 'ph-rocket-fill-fill', '']) {
      expect([id, isKnownGlyphId(id, names)]).toEqual([id, false]);
    }
  });

  it('glyphSettingError checks only a non-empty "glyph" key', () => {
    expect(glyphSettingError(undefined, names)).toBeUndefined();
    expect(glyphSettingError({ urls: [] }, names)).toBeUndefined();
    expect(glyphSettingError({ glyph: '' }, names)).toBeUndefined();
    expect(glyphSettingError({ glyph: null }, names)).toBeUndefined();
    expect(glyphSettingError({ glyph: 'tb-bolt' }, names)).toBeUndefined();
    expect(glyphSettingError({ glyph: 'tb-nope' }, names)).toMatch(/"tb-nope" is not a glyph.*freeter_list_glyphs/);
    expect(glyphSettingError({ glyph: 42 }, names)).toMatch(/not a glyph/);
  });

  it('searchGlyphs filters by id or name, built-ins first, with a limit', () => {
    const res = searchGlyphs('rocket', phosphorNames);
    expect(res.glyphs[0]).toEqual({ id: 'rocket', name: 'Rocket', set: 'IcoMoon' });
    expect(res.glyphs.some(g => g.id === 'ph-rocket')).toBe(true);
    expect(res.total).toBe(res.glyphs.length);
    const all = searchGlyphs('', phosphorNames, 5);
    expect(all.glyphs).toHaveLength(5);
    expect(all.total).toBe(builtInGlyphs.length + phosphorNames.length);
  });
});
