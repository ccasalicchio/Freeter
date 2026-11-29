/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { render, waitFor } from '@testing-library/react';
import { SvgIcon } from '@/ui/components/basic/svgIcon';

describe('SvgIcon', () => {
  it('references a bundled sprite symbol by fragment without touching the Phosphor chunk', () => {
    const { container } = render(<SvgIcon svg='icon-foo-123' />);
    expect(container.querySelector('use')?.getAttribute('href')).toBe('#icon-foo-123');
    expect(document.getElementById('freeter-phosphor-sprite')).toBeNull();
  });

  it('lazily provides the symbol of a ph- glyph, theme-aware via currentColor', async () => {
    const { container } = render(<SvgIcon svg='ph-rocket' />);
    expect(container.querySelector('use')?.getAttribute('href')).toBe('#ph-rocket');
    await waitFor(() => expect(document.getElementById('ph-rocket')).not.toBeNull());
    expect(document.getElementById('ph-rocket')?.getAttribute('fill')).toBe('currentColor');
  });
});
