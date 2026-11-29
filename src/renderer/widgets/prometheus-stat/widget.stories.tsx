/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { widgetComp } from './widget';
import { createSettingsState } from './settings';
import { createMockWidgetApi, emptySharedState, jsonResponse } from '@/storybook/mockWidgetApi';
import { WidgetFrame } from '@/storybook/WidgetFrame';

const { Comp } = widgetComp;

const instant = (value: string) => jsonResponse({
  status: 'success',
  data: { resultType: 'vector', result: [{ metric: { instance: 'node-1:9100' }, value: [Date.now() / 1000, value] }] },
});

const range = () => {
  const now = Math.floor(Date.now() / 1000);
  return jsonResponse({
    status: 'success',
    data: { resultType: 'matrix', result: [{
      metric: { job: 'node' },
      values: Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60, String(40 + 25 * Math.sin(i / 4))]),
    }] },
  });
};

const base = { baseUrl: 'http://prometheus.local:9090', query: 'node_load1', unit: '%' };

const meta = {
  title: 'Widgets/Prometheus Stat (stat tile)',
  component: Comp,
  decorators: [Story => <WidgetFrame width={220} height={150}><Story /></WidgetFrame>],
  args: {
    id: 'prom-1',
    env: { area: 'shelf' },
    sharedState: emptySharedState,
    settings: createSettingsState({ ...base, warn: 70, crit: 90 }),
    widgetApi: createMockWidgetApi({ respond: () => instant('42.5') }),
  },
} satisfies Meta<typeof Comp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ok: Story = {};

export const Warning: Story = {
  args: { widgetApi: createMockWidgetApi({ respond: () => instant('78') }) },
};

export const Critical: Story = {
  args: { widgetApi: createMockWidgetApi({ respond: () => instant('96.2') }) },
};

export const WithSparkline: Story = {
  args: {
    settings: createSettingsState({ ...base, mode: 'range', rangeMinutes: 30, warn: 70, crit: 90 }),
    widgetApi: createMockWidgetApi({ respond: range }),
  },
};

export const QueryError: Story = {
  args: { widgetApi: createMockWidgetApi({ respond: () => jsonResponse({ status: 'error', error: 'parse error: unexpected end of input' }) }) },
};
