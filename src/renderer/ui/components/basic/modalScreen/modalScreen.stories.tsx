/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { action } from 'storybook/actions';
import { ModalScreen } from './modalScreen';
import { SettingsScreen } from '@/ui/components/basic/settingsScreen';
import { SettingBlock } from '@/ui/components/basic/settingsScreen/setting';

const meta = {
  title: 'Basic/ModalScreen',
  component: ModalScreen,
  parameters: { layout: 'fullscreen' },
  args: {
    title: 'Dialog title',
    buttons: [
      { id: 'ok', caption: 'Ok', primary: true, onClick: action('ok') },
      { id: 'cancel', caption: 'Cancel', onClick: action('cancel') },
    ],
  },
  decorators: [Story => <div style={{ position: 'relative', height: 320 }}><Story /></div>],
} satisfies Meta<typeof ModalScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: args => <ModalScreen {...args} style={{ position: 'absolute' }}><p style={{ margin: 12, color: 'var(--freeter-widgetColor)' }}>Modal body content.</p></ModalScreen>,
};

/** Ok / Cancel dialog built on ModalScreen, as used for the widget and workflow settings */
export const SettingsDialog: Story = {
  render: () => (
    <SettingsScreen title="Widget Settings" onOkClick={action('ok')} onCancelClick={action('cancel')} style={{ position: 'absolute' }}>
      <SettingBlock title="Name" titleForId="name"><input id="name" defaultValue="My widget" /></SettingBlock>
    </SettingsScreen>
  ),
};
