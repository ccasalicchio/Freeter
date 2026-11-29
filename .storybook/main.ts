/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { StorybookConfig } from '@storybook/react-vite';
import { mergeConfig } from 'vite';
import createSvgSpritePlugin from 'vite-plugin-svg-sprite';
import { phosphorPlugin } from '../tools/phosphorPlugin';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.resolve(root, 'package.json'), 'utf-8'));

// Storybook builds the renderer with its own Vite instance, so everything the
// renderer gets from the `renderer` section of electron.vite.config.ts (path
// aliases, SVG sprite plugin, CSS-module convention, compile-time globals) is
// repeated here. Keep the two in sync.
const config: StorybookConfig = {
  stories: ['../src/renderer/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-docs'],
  core: {
    disableTelemetry: true,
    disableWhatsNewNotifications: true,
  },
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  viteFinal: async (viteConfig) => mergeConfig(viteConfig, {
    resolve: {
      alias: [
        // _fonts.scss references fonts as url('~@/...') (a webpack-ism)
        { find: /^~@\//, replacement: `${path.resolve(root, 'src/renderer')}/` },
        { find: '@common', replacement: path.resolve(root, 'src/common') },
        { find: '@', replacement: path.resolve(root, 'src/renderer') },
      ],
    },
    define: {
      VERSION: JSON.stringify(pkg.version),
      BUILT_AT: JSON.stringify('storybook'),
      COMMIT_HASH: JSON.stringify(''),
      BACKERS: JSON.stringify([]),
    },
    plugins: [
      createSvgSpritePlugin({
        exportType: 'vanilla',
        include: ['**/icons/*.svg', '**/appIcons/*.svg', '**/glyphs/**/*.svg'],
        symbolId: 'icon-[name]-[hash]',
      }),
      // the icon gallery's lazily loaded Phosphor icon chunks (same as electron.vite.config.ts)
      phosphorPlugin({ coreDir: path.resolve(root, 'node_modules/@phosphor-icons/core') }),
    ],
    css: {
      modules: {
        localsConvention: 'camelCase',
      },
    },
  }),
};

export default config;
