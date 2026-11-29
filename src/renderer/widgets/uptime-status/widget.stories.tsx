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

const minsAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString().replace('T', ' ').replace('Z', '');

const kumaPage = {
  config: { slug: 'main', title: 'Main' },
  incidents: [],
  publicGroupList: [
    { id: 1, name: 'Services', weight: 1, monitorList: [
      { id: 11, name: 'Website', sendUrl: false, type: 'http' },
      { id: 12, name: 'API', sendUrl: false, type: 'http' },
      { id: 13, name: 'Database', sendUrl: false, type: 'port' },
    ] },
  ],
  maintenanceList: [],
};

/** Uptime Kuma status page + heartbeat API; `down` marks the API check as down (heartbeat status 0) */
const kumaApi = (down: boolean) => (config: { url: string }) => config.url.includes('/heartbeat/')
  ? jsonResponse({
    heartbeatList: {
      11: [{ status: 1, time: minsAgo(2), msg: '', ping: 20 }],
      12: [{ status: down ? 0 : 1, time: minsAgo(down ? 14 : 3), msg: '', ping: down ? null : 30 }],
      13: [{ status: 1, time: minsAgo(120), msg: '', ping: 5 }],
    },
    uptimeList: {},
  })
  : jsonResponse(kumaPage);

const meta = {
  title: 'Widgets/Uptime Status',
  component: Comp,
  decorators: [Story => <WidgetFrame width={300} height={200}><Story /></WidgetFrame>],
  args: {
    id: 'uptime-1',
    env: { area: 'shelf' },
    sharedState: emptySharedState,
    settings: createSettingsState({ provider: 'uptime-kuma', baseUrl: 'http://kuma.local:3001', slug: 'main', refreshSecs: 60 }),
    widgetApi: createMockWidgetApi({ respond: kumaApi(false) }),
  },
} satisfies Meta<typeof Comp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllUp: Story = {};

export const OneDown: Story = {
  args: { widgetApi: createMockWidgetApi({ respond: kumaApi(true) }) },
};

export const RequestFails: Story = {
  args: { widgetApi: createMockWidgetApi({ respond: () => jsonResponse({}, 500) }) },
};

export const NotConfigured: Story = {
  args: { settings: createSettingsState({}) },
};
