/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Glyph } from './index';

/** the "no filter" value of the gallery's icon set filter */
export const ALL_SETS = 'All';

interface Searchable { name: string; words: string[]; keywords: string[] }
const cache = new WeakMap<Glyph, Searchable>();

function searchable(g: Glyph): Searchable {
  let s = cache.get(g);
  if (!s) {
    const name = g.name.toLowerCase();
    s = { name, words: name.split(/\s+/), keywords: (g.keywords ?? []).map(k => k.toLowerCase()) };
    cache.set(g, s);
  }
  return s;
}

/** lower is better; Infinity = no match */
function scoreToken(s: Searchable, token: string): number {
  if (s.name === token) {
    return 0;
  }
  if (s.words.includes(token)) {
    return 1;
  }
  if (s.name.startsWith(token) || s.words.some(w => w.startsWith(token))) {
    return 2;
  }
  if (s.name.includes(token)) {
    return 3;
  }
  if (s.keywords.includes(token)) {
    return 4;
  }
  if (s.keywords.some(k => k.includes(token))) {
    return 5;
  }
  return Infinity;
}

/**
 * Filters the gallery by icon set and a search query. Every whitespace-separated query
 * token must match the glyph's name, or its tags/categories (Phosphor metadata); results
 * are ranked name matches first (exact, whole word, prefix, substring), then keyword matches.
 * With an empty query the original order is kept.
 */
export function filterGlyphs(glyphs: readonly Glyph[], query: string, set: string = ALL_SETS): Glyph[] {
  const inSet = set === ALL_SETS ? glyphs : glyphs.filter(g => g.set === set);
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [...inSet];
  }
  const scored: { g: Glyph; score: number; idx: number }[] = [];
  inSet.forEach((g, idx) => {
    const s = searchable(g);
    let score = 0;
    for (const token of tokens) {
      score += scoreToken(s, token);
      if (score === Infinity) {
        return;
      }
    }
    scored.push({ g, score, idx });
  });
  return scored.sort((a, b) => a.score - b.score || a.idx - b.idx).map(x => x.g);
}
