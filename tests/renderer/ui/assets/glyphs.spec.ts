/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { getGlyphSvg, glyphs, glyphSetFilters, glyphsById } from '@/ui/assets/images/glyphs';
import {
  ensurePhosphorSymbol, isPhosphorGlyphId, isPhosphorLoaded, loadPhosphorGlyphs, loadPhosphorPaths, loadPhosphorSymbol
} from '@/ui/assets/images/glyphs/phosphor';
import { storedGlyphIds as storedIds } from './glyphIds.v2';

// NOTE: keep this test first - it asserts the Phosphor chunk is not loaded by merely importing the glyphs
describe('lazy loading', () => {
  it('does not load the Phosphor data when the glyph catalog is imported or bundled ids are resolved', () => {
    expect(getGlyphSvg('tb-sword')).toBeTruthy();
    expect(getGlyphSvg('rocket')).toBeTruthy();
    expect(isPhosphorLoaded()).toBe(false);
  });

  it('loads the path data only on demand, and only once', async () => {
    const p1 = loadPhosphorPaths();
    const p2 = loadPhosphorPaths();
    expect(p1).toBe(p2);
    expect(Object.keys(await p1).length).toBe(3024);
    expect(isPhosphorLoaded()).toBe(true);
  });
});

describe('glyph id resolution', () => {
  it('keeps every glyph id that existed before Phosphor was added (user profiles store them)', () => {
    expect(storedIds.length).toBeGreaterThanOrEqual(224);
    expect(storedIds.filter(id => !glyphsById[id])).toEqual([]);
    expect(storedIds.filter(id => getGlyphSvg(id) !== glyphsById[id].svg)).toEqual([]);
  });

  it('resolves bundled ids of each set to their sprite symbol', () => {
    expect(getGlyphSvg('rocket')).toBe(glyphsById['rocket'].svg); // IcoMoon (no prefix)
    expect(glyphsById['rocket'].set).toBe('IcoMoon');
    expect(glyphsById['tb-sword'].set).toBe('Tabler');
    expect(glyphsById['bs-star-fill'].set).toBe('Bootstrap');
    expect(getGlyphSvg('tb-sword')).toBe(glyphsById['tb-sword'].svg);
    expect(getGlyphSvg('bs-star-fill')).toBe(glyphsById['bs-star-fill'].svg);
  });

  it('resolves ph- ids to their own id (the symbol is injected lazily)', () => {
    expect(getGlyphSvg('ph-rocket')).toBe('ph-rocket');
    expect(getGlyphSvg('ph-rocket-fill')).toBe('ph-rocket-fill');
    expect(getGlyphSvg('ph-arrow-right')).toBe('ph-arrow-right');
  });

  it('returns undefined for empty, unknown or malformed ids', () => {
    expect(getGlyphSvg(undefined)).toBeUndefined();
    expect(getGlyphSvg('')).toBeUndefined();
    expect(getGlyphSvg('no-such-glyph')).toBeUndefined();
    expect(getGlyphSvg('constructor')).toBeUndefined();
    expect(getGlyphSvg('ph-')).toBeUndefined();
    expect(getGlyphSvg('ph-Rocket')).toBeUndefined();
    expect(getGlyphSvg('ph--x')).toBeUndefined();
  });

  it('never collides a bundled id with the ph- prefix', () => {
    expect(glyphs.filter(g => g.id.startsWith('ph-'))).toEqual([]);
    expect(isPhosphorGlyphId('phone')).toBe(false); // the IcoMoon "phone" glyph
    expect(glyphsById['phone']).toBeDefined();
  });

  it('lists every set in the gallery filter', () => {
    expect(glyphSetFilters).toEqual(['IcoMoon', 'Tabler', 'Bootstrap', 'Phosphor']);
  });
});

describe('Phosphor catalog', () => {
  it('has 1512 icons in the regular and fill weights, with unique ids', async () => {
    const catalog = await loadPhosphorGlyphs();
    expect(catalog.length).toBe(3024);
    expect(new Set(catalog.map(g => g.id)).size).toBe(3024);
    expect(catalog.every(g => g.set === 'Phosphor' && g.svg === g.id && g.id.startsWith('ph-'))).toBe(true);
    const rocket = catalog.find(g => g.id === 'ph-rocket');
    expect(rocket?.name).toBe('Rocket');
    expect(rocket?.keywords).toContain('launch');
    expect(catalog.find(g => g.id === 'ph-rocket-fill')?.name).toBe('Rocket Fill');
  });

  it('every catalog id resolves through getGlyphSvg', async () => {
    for (const g of await loadPhosphorGlyphs()) {
      expect(getGlyphSvg(g.id)).toBe(g.id);
    }
  });
});

describe('Phosphor symbols', () => {
  afterEach(() => { document.getElementById('freeter-phosphor-sprite')?.remove(); });

  it('injects a currentColor symbol with all paths into a hidden sprite, once', async () => {
    await loadPhosphorPaths();
    expect(ensurePhosphorSymbol('ph-rocket')).toBe('injected');
    expect(ensurePhosphorSymbol('ph-rocket')).toBe('ready');
    const symbol = document.getElementById('ph-rocket')!;
    expect(symbol.tagName.toLowerCase()).toBe('symbol');
    expect(symbol).toHaveAttribute('viewBox', '0 0 256 256');
    expect(symbol).toHaveAttribute('fill', 'currentColor');
    expect(symbol.querySelectorAll('path').length).toBe(1);
    expect(document.getElementById('freeter-phosphor-sprite')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders multi-path glyphs as several paths', async () => {
    await loadPhosphorPaths();
    ensurePhosphorSymbol('ph-hard-drives-fill');
    expect(document.getElementById('ph-hard-drives-fill')!.querySelectorAll('path').length).toBeGreaterThan(1);
  });

  it('loadPhosphorSymbol resolves false for a glyph that does not exist', async () => {
    expect(await loadPhosphorSymbol('ph-no-such-icon')).toBe(false);
    expect(await loadPhosphorSymbol('ph-rocket-launch')).toBe(true);
  });
});
