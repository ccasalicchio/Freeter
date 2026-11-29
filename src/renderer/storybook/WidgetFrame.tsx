/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PropsWithChildren } from 'react';

export interface WidgetFrameProps extends PropsWithChildren {
  /** in pixels; a widget fills its box, so a story needs one */
  width?: number;
  height?: number;
}

/** a box painted like a widget on the worktable (widget background and text color from the theme) */
export const WidgetFrame = ({ width = 320, height = 240, children }: WidgetFrameProps) => (
  <div style={{
    position: 'relative',
    width,
    height,
    overflow: 'auto',
    background: 'var(--freeter-widgetBackground)',
    color: 'var(--freeter-widgetColor)',
    border: '1px solid var(--freeter-widgetLayoutItemBorder)',
  }}>
    {children}
  </div>
);
