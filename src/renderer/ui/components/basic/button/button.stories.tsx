/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './button';
import { add14Svg, settings14Svg } from '@/ui/assets/images/appIcons';

const meta = {
  title: 'Basic/Button',
  component: Button,
  args: { caption: 'Button' },
  argTypes: {
    size: { control: 'inline-radio', options: ['S', 'M', 'L', 'Fill'] },
    onClick: { action: 'clicked' },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Primary: Story = { args: { primary: true, caption: 'Ok' } };
export const Large: Story = { args: { size: 'L' } };
export const Small: Story = { args: { size: 'S' } };
export const WithIcon: Story = { args: { iconSvg: add14Svg, caption: 'Add' } };
export const IconOnly: Story = { args: { iconSvg: settings14Svg, caption: undefined, title: 'Settings' } };
export const Pressed: Story = { args: { pressed: true } };
export const Disabled: Story = { args: { disabled: true } };
