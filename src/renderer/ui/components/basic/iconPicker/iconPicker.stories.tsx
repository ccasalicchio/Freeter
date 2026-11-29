/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ColorPicker, IconPicker } from './iconPicker';

const meta = {
  title: 'Basic/IconPicker',
  component: IconPicker,
  parameters: { layout: 'padded' },
  args: { glyphId: 'bell', color: '', onSelectGlyph: () => undefined, onSelectColor: () => undefined },
} satisfies Meta<typeof IconPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

function GalleryDemo({ glyphId: initGlyph, color: initColor }: { glyphId: string; color: string }) {
  const [glyphId, setGlyphId] = useState(initGlyph);
  const [color, setColor] = useState(initColor);
  return (
    <div style={{ width: 520, color: 'var(--freeter-widgetColor)' }}>
      <IconPicker glyphId={glyphId} color={color} onSelectGlyph={setGlyphId} onSelectColor={setColor} />
    </div>
  );
}

function ColorsDemo() {
  const [color, setColor] = useState('#0090FF');
  return <ColorPicker color={color} onSelectColor={setColor} />;
}

/** the icon gallery (all glyph sets) with the color row; selection is kept in local state */
export const Gallery: Story = {
  render: args => <GalleryDemo glyphId={args.glyphId} color={args.color} />,
};

export const Colors: StoryObj<typeof ColorPicker> = {
  render: () => <ColorsDemo />,
};
