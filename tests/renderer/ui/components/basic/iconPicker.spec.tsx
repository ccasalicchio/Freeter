/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { getVisibleRange, IconPicker, iconColors } from '@/ui/components/basic/iconPicker/iconPicker';
import { glyphs } from '@/ui/assets/images/glyphs';
import { isPhosphorLoaded } from '@/ui/assets/images/glyphs/phosphor';

function setup(props: Partial<React.ComponentProps<typeof IconPicker>> = {}) {
  const onSelectGlyph = jest.fn();
  const onSelectColor = jest.fn();
  const view = render(<IconPicker glyphId='' color='' onSelectGlyph={onSelectGlyph} onSelectColor={onSelectColor} {...props} />);
  return { onSelectGlyph, onSelectColor, ...view };
}

const grid = () => screen.getByRole('listbox', { name: 'Icons' });
const cells = () => within(grid()).queryAllByRole('option');
// generous timeout: importing the Phosphor chunk takes just over the 1 s default under full-suite load
const phosphorLoaded = () => screen.findByText(/^\d+ icons$/, undefined, { timeout: 5000 });

describe('IconPicker', () => {
  it('loads the Phosphor chunk lazily: not before the picker opens, then shows a loading state', async () => {
    expect(isPhosphorLoaded()).toBe(false);
    setup();
    expect(screen.getByRole('status')).toHaveTextContent('Loading Phosphor icons');
    await phosphorLoaded();
    expect(isPhosphorLoaded()).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent(`${glyphs.length + 3024} icons`); // bundled + Phosphor
  });

  it('shows bundled icons first and mounts a bounded number of nodes out of thousands', async () => {
    setup();
    await phosphorLoaded();
    const total = Number(/^(\d+)/.exec(screen.getByRole('status').textContent ?? '')?.[1]);
    expect(total).toBeGreaterThan(3000);
    expect(cells().length).toBeGreaterThan(0);
    expect(cells().length).toBeLessThan(120);
  });

  it('virtualizes: scrolling swaps the mounted window, the node count stays bounded', async () => {
    setup();
    await phosphorLoaded();
    const first = cells()[0].getAttribute('aria-label');
    fireEvent.scroll(grid(), { target: { scrollTop: 36 * 200 } });
    // generous timeout: the virtualized grid re-renders after the scroll; under full-suite load on
    // CI that took just over the 1 s default
    await waitFor(() => expect(cells()[0].getAttribute('aria-label')).not.toBe(first), { timeout: 5000 });
    expect(cells().length).toBeLessThan(120);
  });

  it('searches by name and by Phosphor tag', async () => {
    setup();
    await phosphorLoaded();
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'rocket' } });
    expect(screen.getByRole('option', { name: 'Rocket (Phosphor)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Rocket (IcoMoon)' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'spaceship' } });
    expect(screen.getByRole('option', { name: 'Rocket (Phosphor)' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Rocket (IcoMoon)' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'zzzzqqqq' } });
    expect(cells()).toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('0 icons');
  });

  it('filters by icon set', async () => {
    setup();
    await phosphorLoaded();
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'rocket' } });
    fireEvent.change(screen.getByLabelText('Icon set'), { target: { value: 'Phosphor' } });
    expect(cells().length).toBeGreaterThan(0);
    expect(cells().every(c => c.getAttribute('aria-label')?.endsWith('(Phosphor)'))).toBe(true);
    fireEvent.change(screen.getByLabelText('Icon set'), { target: { value: 'Tabler' } });
    expect(cells().every(c => c.getAttribute('aria-label')?.endsWith('(Tabler)'))).toBe(true);
    fireEvent.change(screen.getByLabelText('Icon set'), { target: { value: 'IcoMoon' } });
    expect(cells().map(c => c.getAttribute('aria-label'))).toEqual(['Rocket (IcoMoon)']);
    expect(['All', 'Phosphor', 'IcoMoon', 'Tabler', 'Bootstrap'].every(s => screen.getByRole('option', { name: s }))).toBe(true);
  });

  it('selects a Phosphor glyph by its ph- id', async () => {
    const { onSelectGlyph } = setup();
    await phosphorLoaded();
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'rocket' } });
    fireEvent.click(screen.getByRole('option', { name: 'Rocket (Phosphor)' }));
    expect(onSelectGlyph).toHaveBeenCalledWith('ph-rocket');
    fireEvent.click(screen.getByRole('option', { name: 'Rocket (IcoMoon)' }));
    expect(onSelectGlyph).toHaveBeenLastCalledWith('rocket'); // old ids unchanged
  });

  it('marks the current glyph selected', async () => {
    setup({ glyphId: 'ph-rocket' });
    await phosphorLoaded();
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'rocket' } });
    expect(screen.getByRole('option', { name: 'Rocket (Phosphor)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Rocket (IcoMoon)' })).toHaveAttribute('aria-selected', 'false');
  });

  it('applies the chosen color to the tiles; color presets and the custom color still work', async () => {
    const { onSelectColor, container } = setup({ color: '#ff0000' });
    await phosphorLoaded();
    expect(cells()[0]).toHaveStyle({ color: '#ff0000' });
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Icon Color' })).getByTitle('Blue'));
    expect(onSelectColor).toHaveBeenCalledWith(iconColors.find(c => c.id === 'blue')!.value);
    fireEvent.change(container.querySelector('input[type="color"]')!, { target: { value: '#123456' } });
    expect(onSelectColor).toHaveBeenLastCalledWith('#123456');
  });
});

describe('getVisibleRange', () => {
  it('covers only the viewport rows plus overscan', () => {
    const r = getVisibleRange({ count: 3248, columns: 9, scrollTop: 0, viewportHeight: 216 });
    expect(r.rows).toBe(361);
    expect(r.start).toBe(0);
    expect(r.end).toBe(9 * 8); // 6 visible rows + 2 overscan
    const mid = getVisibleRange({ count: 3248, columns: 9, scrollTop: 36 * 100, viewportHeight: 216 });
    expect(mid.start).toBe(98 * 9);
    expect(mid.end - mid.start).toBeLessThanOrEqual(10 * 9);
  });

  it('clamps at the end and handles an empty list', () => {
    const end = getVisibleRange({ count: 100, columns: 9, scrollTop: 36 * 500, viewportHeight: 216 });
    expect(end.end).toBe(100);
    expect(end.start).toBeLessThanOrEqual(end.end);
    expect(getVisibleRange({ count: 0, columns: 9, scrollTop: 0, viewportHeight: 216 })).toMatchObject({ rows: 0, start: 0, end: 0 });
  });
});
