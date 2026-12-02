/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { widgetComp } from './widget';
import { createSettingsState } from './settings';
import { createMockWidgetApi } from '@/storybook/mockWidgetApi';
import { WidgetFrame } from '@/storybook/WidgetFrame';
import { emptySharedState } from '@/storybook/mockWidgetApi';

const { Comp } = widgetComp;

const meta = {
  title: 'Widgets/Timer',
  component: Comp,
  decorators: [Story => <WidgetFrame width={240} height={260}><Story /></WidgetFrame>],
  args: {
    id: 'timer-1',
    env: { area: 'shelf' },
    settings: createSettingsState({ endSound: '' }),
    sharedState: emptySharedState,
    widgetApi: createMockWidgetApi(),
  },
} satisfies Meta<typeof Comp>;

export default meta;
type Story = StoryObj<typeof meta>;

/** a countdown with the default quick time boxes */
export const Countdown: Story = {};

/** focus boxes alternating with breaks, a long break every 4 */
export const WorkBreakCycles: Story = {
  args: { settings: createSettingsState({ endSound: '', mode: 'cycle', quickPicks: [25, 50, 90, 120] }) },
};

export const NoQuickPicks: Story = {
  args: { settings: createSettingsState({ endSound: '', quickPicks: [] }) },
};

export const Stopwatch: Story = {
  args: { settings: createSettingsState({ endSound: '', mode: 'stopwatch' }) },
};
