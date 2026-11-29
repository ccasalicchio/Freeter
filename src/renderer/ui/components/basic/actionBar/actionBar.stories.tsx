/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { action } from 'storybook/actions';
import { ActionBar } from './actionBar';
import { ActionBarItems } from '@/base/actionBar';
import { add14Svg, delete14Svg, duplicate14Svg, settings14Svg } from '@/ui/assets/images/appIcons';

const item = (id: string, title: string, icon: string, extra: { enabled?: boolean; pressed?: boolean; badge?: number } = {}) => ({
  id, title, icon, ...extra,
  doAction: async () => action(`doAction: ${title}`)(),
});

const items: ActionBarItems = [
  item('add', 'Add', add14Svg),
  item('duplicate', 'Duplicate', duplicate14Svg),
  item('settings', 'Settings', settings14Svg, { pressed: true }),
  item('delete', 'Delete', delete14Svg, { enabled: false }),
];

const meta = {
  title: 'Basic/ActionBar',
  component: ActionBar,
  args: { actionBarItems: items },
} satisfies Meta<typeof ActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** a pressed item and a disabled item */
export const Default: Story = {};
export const WithBadge: Story = {
  args: { actionBarItems: [item('downloads', 'Downloads', add14Svg, { badge: 3 }), item('overflow', 'Many', add14Svg, { badge: 120 })] },
};
