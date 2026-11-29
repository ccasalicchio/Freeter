/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { action } from 'storybook/actions';
import { SettingActions } from './settingActions';
import { SettingBlock } from './settingBlock';
import { SettingRow } from './settingRow';
import { add14Svg, delete14Svg } from '@/ui/assets/images/appIcons';

const meta = {
  title: 'Basic/Settings/SettingBlock',
  component: SettingBlock,
  args: { title: 'Server URL', titleForId: 'server-url' },
  decorators: [Story => <div style={{ width: 360, color: 'var(--freeter-widgetColor)' }}><Story /></div>],
} satisfies Meta<typeof SettingBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: args => <SettingBlock {...args}><input id="server-url" type="text" defaultValue="http://localhost:9090" /></SettingBlock>,
};

export const WithMoreInfo: Story = {
  args: { moreInfo: 'The base URL of the Prometheus server, without a trailing slash.' },
  render: Default.render,
};

export const Row: Story = {
  args: { title: 'Refresh', titleForId: 'refresh' },
  render: args => (
    <SettingBlock {...args}>
      <SettingRow>
        <input id="refresh" type="number" defaultValue={60} />
        <select defaultValue="s"><option value="s">seconds</option><option value="m">minutes</option></select>
      </SettingRow>
    </SettingBlock>
  ),
};

export const WithActions: Story = {
  args: { title: 'Items' },
  render: args => (
    <SettingBlock {...args}>
      <SettingRow><textarea defaultValue={'first\nsecond'} rows={3} /></SettingRow>
      <SettingActions actions={[
        { id: 'add', title: 'Add', icon: add14Svg, doAction: async () => action('add')() },
        { id: 'delete', title: 'Delete', icon: delete14Svg, doAction: async () => action('delete')() },
      ]} />
    </SettingBlock>
  ),
};
