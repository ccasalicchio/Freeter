/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 *
 * Phosphor Icons (MIT, https://phosphoricons.com) - "regular" and "fill" weights.
 *
 * The ~1.4 MB of path data and search metadata is NOT part of the main renderer
 * bundle: both live in virtual modules (see tools/phosphorPlugin.ts) that are
 * only dynamic-import()ed, i.e. fetched the first time a ph- glyph is rendered
 * or the icon gallery is opened.
 *
 * Glyph ids: `ph-<name>` (regular) and `ph-<name>-fill` (fill),
 * e.g. `ph-rocket`, `ph-rocket-fill`, `ph-arrow-right`.
 */

import type { Glyph } from './index';

export const PHOSPHOR_SET = 'Phosphor';
const SPRITE_ID = 'freeter-phosphor-sprite';
const SVG_NS = 'http://www.w3.org/2000/svg';

/** true for `ph-<name>` ids (the name is not checked against the catalog) */
export function isPhosphorGlyphId(id: string | undefined): id is string {
  return typeof id === 'string' && /^ph-[a-z0-9]+(-[a-z0-9]+)*$/.test(id);
}

let pathsPromise: Promise<Record<string, string>> | undefined;
let paths: Record<string, string> | undefined;

/** loads (once) the lazy chunk with the path data of every Phosphor glyph */
export function loadPhosphorPaths(): Promise<Record<string, string>> {
  pathsPromise ??= import('virtual:phosphor-paths').then(m => {
    paths = m.default;
    return paths;
  });
  return pathsPromise;
}

/** true once the path data chunk is loaded */
export const isPhosphorLoaded = () => paths !== undefined;

function getSprite(): SVGSVGElement {
  let sprite = document.getElementById(SPRITE_ID) as Element | null;
  if (!sprite) {
    sprite = document.createElementNS(SVG_NS, 'svg');
    sprite.id = SPRITE_ID;
    sprite.setAttribute('aria-hidden', 'true');
    sprite.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
    document.body.appendChild(sprite);
  }
  return sprite as SVGSVGElement;
}

export type PhosphorSymbolStatus =
  /** the symbol was already in the document */
  'ready'
  /** the symbol was just added to the document */
  | 'injected'
  /** the path data is not loaded yet, or the glyph does not exist */
  | 'unavailable';

/** adds the <symbol> of a ph- glyph to the document (synchronously, when its path data is loaded) */
export function ensurePhosphorSymbol(id: string): PhosphorSymbolStatus {
  if (document.getElementById(id)) {
    return 'ready';
  }
  const d = paths && Object.prototype.hasOwnProperty.call(paths, id.slice(3)) ? paths[id.slice(3)] : undefined;
  if (d === undefined) {
    return 'unavailable';
  }
  const symbol = document.createElementNS(SVG_NS, 'symbol');
  symbol.id = id;
  symbol.setAttribute('viewBox', '0 0 256 256');
  // theme-aware: the glyph follows the `color` of the element that uses it
  symbol.setAttribute('fill', 'currentColor');
  for (const pathD of d.split('|')) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathD);
    symbol.appendChild(path);
  }
  getSprite().appendChild(symbol);
  return 'injected';
}

/** loads the path data when needed, then adds the glyph's <symbol>; resolves false for an unknown glyph */
export async function loadPhosphorSymbol(id: string): Promise<boolean> {
  await loadPhosphorPaths();
  return ensurePhosphorSymbol(id) !== 'unavailable';
}

const titleCase = (name: string) => name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

let catalogPromise: Promise<Glyph[]> | undefined;

/**
 * The gallery catalog: every Phosphor icon in its regular and fill weight, with the
 * Phosphor tags and categories as search keywords. Loads the lazy chunks on first use.
 */
export function loadPhosphorGlyphs(): Promise<Glyph[]> {
  catalogPromise ??= Promise.all([import('virtual:phosphor-meta'), loadPhosphorPaths()]).then(([meta]) => {
    const glyphs: Glyph[] = [];
    for (const [name, tags, categories] of meta.default) {
      const keywords = [...tags, ...categories];
      const title = titleCase(name);
      glyphs.push({ id: `ph-${name}`, name: title, set: PHOSPHOR_SET, svg: `ph-${name}`, keywords });
      glyphs.push({ id: `ph-${name}-fill`, name: `${title} Fill`, set: PHOSPHOR_SET, svg: `ph-${name}-fill`, keywords });
    }
    return glyphs;
  });
  return catalogPromise;
}
