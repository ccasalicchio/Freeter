/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 *
 * Vite plugin exposing the Phosphor icon set (@phosphor-icons/core, MIT) as two
 * virtual modules, each of which the renderer loads with a dynamic import() so
 * they end up in their own lazily loaded chunks:
 *
 *   virtual:phosphor-meta  - [name, tags[], categories[]][] (gallery search)
 *   virtual:phosphor-paths - { [glyphName]: 'path d' | 'd1|d2' } for the
 *                            "regular" weight (<name>) and "fill" weight (<name>-fill)
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';

const META_ID = 'virtual:phosphor-meta';
const PATHS_ID = 'virtual:phosphor-paths';
/** just the icon names, for the main process (MCP glyph validation) */
const NAMES_ID = 'virtual:phosphor-names';
const WEIGHTS = [
  { dir: 'regular', suffix: '' },
  { dir: 'fill', suffix: '-fill' },
] as const;

interface CoreIcon { name: string; tags: string[]; categories: string[] }

/** the d attributes of every <path> of an svg file, joined with '|' */
export function extractPathData(svg: string): string {
  const ds = [...svg.matchAll(/<path\b[^>]*?\sd="([^"]*)"/g)].map(m => m[1]);
  if (ds.length === 0) {
    throw new Error('Phosphor svg without <path>');
  }
  return ds.join('|');
}

export function phosphorPlugin(opts: { coreDir: string }): Plugin {
  const load = () => {
    const req = createRequire(path.join(opts.coreDir, 'package.json'));
    return (req('./dist/index.umd.js') as { icons: CoreIcon[] }).icons;
  };
  return {
    name: 'freeter-phosphor',
    resolveId(id) {
      return id === META_ID || id === PATHS_ID || id === NAMES_ID ? '\0' + id : undefined;
    },
    load(id) {
      if (id === '\0' + NAMES_ID) {
        return `export default ${JSON.stringify(load().map(i => i.name))};`;
      }
      if (id === '\0' + META_ID) {
        const meta = load().map(i => [i.name, i.tags ?? [], i.categories ?? []]);
        return `export default ${JSON.stringify(meta)};`;
      }
      if (id === '\0' + PATHS_ID) {
        const paths: Record<string, string> = {};
        for (const icon of load()) {
          for (const w of WEIGHTS) {
            const file = path.join(opts.coreDir, 'assets', w.dir, `${icon.name}${w.suffix}.svg`);
            paths[icon.name + w.suffix] = extractPathData(readFileSync(file, 'utf-8'));
          }
        }
        return `export default ${JSON.stringify(paths)};`;
      }
      return undefined;
    },
  };
}
