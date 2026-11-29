/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { widgetComp } from './widget';
import { createSettingsState } from './settings';
import { createMockWidgetApi } from '@/storybook/mockWidgetApi';
import { WidgetFrame } from '@/storybook/WidgetFrame';
import { emptySharedState } from '@/storybook/mockWidgetApi';

const { Comp } = widgetComp;

const markdown = `# Sprint notes

- [x] Storybook for the renderer
- [ ] Changesets

Some **bold** and \`inline code\` text, and a [link](https://freeter.io).

\`\`\`ts
const answer: number = 42;
\`\`\`
`;

const meta = {
  title: 'Widgets/Note',
  component: Comp,
  decorators: [Story => <WidgetFrame width={420} height={300}><Story /></WidgetFrame>],
  args: {
    id: 'note-1',
    env: { area: 'shelf' },
    settings: createSettingsState({}),
    sharedState: emptySharedState,
    widgetApi: createMockWidgetApi({ data: { note: markdown } }),
  },
} satisfies Meta<typeof Comp>;

export default meta;
type Story = StoryObj<typeof meta>;

/** rendered markdown (the default View mode) */
export const Preview: Story = {};

/** the CodeMirror editor */
export const Source: Story = {
  args: { settings: createSettingsState({ renderMode: 'source' }) },
};

export const Empty: Story = {
  args: { widgetApi: createMockWidgetApi() },
};

export const PlainText: Story = {
  args: { settings: createSettingsState({ markdown: false, renderMode: 'source' }) },
};
