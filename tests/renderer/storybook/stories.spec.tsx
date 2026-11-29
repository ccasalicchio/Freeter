/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Smoke test for the Storybook stories (`src/renderer/**\/*.stories.tsx`):
 * every story must render without throwing, so stories don't rot unnoticed.
 * `yarn build-storybook` (CI) only proves they compile.
 */

import { composeStories } from '@storybook/react';
import { render } from '@testing-library/react';
import { readdirSync } from 'node:fs';
import path from 'node:path';

const rendererDir = path.resolve(__dirname, '../../../src/renderer');

const storyFiles = (readdirSync(rendererDir, { recursive: true }) as string[])
  .filter(f => f.endsWith('.stories.tsx') || f.endsWith('.stories.ts'))
  .map(f => f.split(path.sep).join('/'))
  .sort();

describe('Storybook stories', () => {
  it('should find the stories', () => {
    expect(storyFiles.length).toBeGreaterThanOrEqual(8);
  });

  describe.each(storyFiles)('%s', file => {
    it('should render every story without throwing', async () => {
      const mod = await import(/* @vite-ignore */ path.join(rendererDir, file));
      const stories = Object.entries(composeStories(mod) as Record<string, React.ComponentType>);
      expect(stories.length).toBeGreaterThan(0);
      for (const [name, Story] of stories) {
        const { container, unmount } = render(<Story />);
        if (container.childElementCount === 0) {
          throw new Error(`story "${name}" rendered nothing`);
        }
        unmount();
      }
    }, 60000);
  });
});
