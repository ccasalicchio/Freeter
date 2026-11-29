/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import styles from './iconPicker.module.scss';
import clsx from 'clsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { glyphs, glyphSetFilters, Glyph } from '@/ui/assets/images/glyphs';
import { ALL_SETS, filterGlyphs } from '@/ui/assets/images/glyphs/glyphSearch';
import { loadPhosphorGlyphs } from '@/ui/assets/images/glyphs/phosphor';
import { SvgIcon } from '@/ui/components/basic/svgIcon';

/** preset icon colors (Freeter 1 heritage palette + theme default) */
export const iconColors: { id: string; name: string; value: string }[] = [
  { id: '', name: 'Theme default', value: '' },
  { id: 'red', name: 'Red', value: '#E5484D' },
  { id: 'orange', name: 'Orange', value: '#F76B15' },
  { id: 'yellow', name: 'Yellow', value: '#FFC53D' },
  { id: 'green', name: 'Green', value: '#46A758' },
  { id: 'cyan', name: 'Cyan', value: '#00A2C7' },
  { id: 'blue', name: 'Blue', value: '#0090FF' },
  { id: 'purple', name: 'Purple', value: '#8E4EC6' },
  { id: 'pink', name: 'Pink', value: '#D6409F' },
];

export interface ColorPickerProps {
  color: string;
  onSelectColor: (color: string) => void;
  /** label of the empty-value preset swatch (default 'Theme default') */
  noneTitle?: string;
  ariaLabel?: string;
}

/** a row of preset color swatches + a custom color input; the first swatch clears the color */
export function ColorPicker({ color, onSelectColor, noneTitle, ariaLabel }: ColorPickerProps) {
  return (
    <div className={styles['color-row']} role='listbox' aria-label={ariaLabel ?? 'Color'}>
      {iconColors.map(c => (
        <button
          key={c.id}
          type='button'
          role='option'
          aria-selected={color === c.value}
          title={c.value === '' ? (noneTitle ?? c.name) : c.name}
          className={clsx(styles['color-cell'], color === c.value && styles['is-selected'])}
          style={{ background: c.value || 'var(--freeter-componentColor)' }}
          onClick={() => onSelectColor(c.value)}
        />
      ))}
      <input
        type='color'
        title='Custom color'
        value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#888888'}
        onChange={e => onSelectColor(e.target.value)}
      />
    </div>
  );
}

/** gallery cell geometry (px), keep in sync with iconPicker.module.scss */
export const CELL_SIZE = 32;
export const CELL_GAP = 4;
const ROW_HEIGHT = CELL_SIZE + CELL_GAP;
const OVERSCAN_ROWS = 2;
/** px of padding around the grid, so the selection outline of edge cells is not clipped */
const SCROLLER_PADDING = 2;
/** used where the DOM has no layout (e.g. jsdom) */
const FALLBACK_WIDTH = 320;
const FALLBACK_HEIGHT = 216;

/** the range of items to mount for a scroll position: only the visible rows (plus overscan) */
export function getVisibleRange(opts: { count: number; columns: number; scrollTop: number; viewportHeight: number }) {
  const { count, columns, scrollTop, viewportHeight } = opts;
  const rows = Math.ceil(count / columns);
  const firstRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS);
  const lastRow = Math.min(rows, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN_ROWS);
  return { rows, firstRow, start: Math.min(count, firstRow * columns), end: Math.min(count, Math.max(firstRow, lastRow) * columns) };
}

export interface GlyphGridProps {
  glyphs: readonly Glyph[];
  glyphId: string;
  color: string;
  onSelectGlyph: (glyphId: string) => void;
  ariaLabel: string;
}

/** a scrollable grid that mounts only the visible rows, so thousands of icons stay cheap */
export function GlyphGrid({ glyphs: items, glyphId, color, onSelectGlyph, ariaLabel }: GlyphGridProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [size, setSize] = useState({ width: FALLBACK_WIDTH, height: FALLBACK_HEIGHT });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return undefined;
    }
    const measure = () => setSize({
      width: el.clientWidth ? el.clientWidth - SCROLLER_PADDING * 2 : FALLBACK_WIDTH,
      height: el.clientHeight || FALLBACK_HEIGHT
    });
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // a new result list starts at the top
  useEffect(() => {
    if (ref.current) {
      ref.current.scrollTop = 0;
    }
    setScrollTop(0);
  }, [items]);

  const columns = Math.max(1, Math.floor((size.width + CELL_GAP) / ROW_HEIGHT));
  const { rows, firstRow, start, end } = getVisibleRange({ count: items.length, columns, scrollTop, viewportHeight: size.height });

  return (
    <div
      ref={ref}
      className={styles['icon-scroller']}
      role='listbox'
      aria-label={ariaLabel}
      onScroll={e => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div className={styles['icon-spacer']} style={{ height: Math.max(0, rows * ROW_HEIGHT - CELL_GAP) }}>
        <div className={styles['icon-grid']} style={{ transform: `translateY(${firstRow * ROW_HEIGHT}px)` }}>
          {items.slice(start, end).map(g => (
            <button
              key={g.id}
              type='button'
              role='option'
              aria-selected={glyphId === g.id}
              aria-label={`${g.name} (${g.set})`}
              title={g.name}
              className={clsx(styles['icon-cell'], glyphId === g.id && styles['is-selected'])}
              style={color ? { color } : undefined}
              onClick={() => onSelectGlyph(g.id)}
            >
              <SvgIcon svg={g.svg} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface IconPickerProps {
  glyphId: string;
  color: string;
  onSelectGlyph: (glyphId: string) => void;
  onSelectColor: (color: string) => void;
}

export function IconPicker({ glyphId, color, onSelectGlyph, onSelectColor }: IconPickerProps) {
  const [query, setQuery] = useState('');
  const [set, setSet] = useState(ALL_SETS);
  const [phosphor, setPhosphor] = useState<readonly Glyph[] | undefined>(undefined);
  const [phosphorFailed, setPhosphorFailed] = useState(false);

  // the Phosphor catalog is a lazily loaded chunk: fetched when the gallery opens
  useEffect(() => {
    let live = true;
    loadPhosphorGlyphs().then(
      loaded => live && setPhosphor(loaded),
      () => live && setPhosphorFailed(true)
    );
    return () => { live = false };
  }, []);

  const all = useMemo(() => phosphor ? [...glyphs, ...phosphor] : glyphs, [phosphor]);
  const results = useMemo(() => filterGlyphs(all, query, set), [all, query, set]);
  const loadingPhosphor = !phosphor && !phosphorFailed && (set === ALL_SETS || set === 'Phosphor');

  return (
    <div>
      <div className={styles['filter-row']}>
        <input
          type='search'
          aria-label='Search icons'
          placeholder='Search icons by name or tag'
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        <select aria-label='Icon set' value={set} onChange={e => setSet(e.target.value)}>
          {[ALL_SETS, ...glyphSetFilters].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className={styles['set-label']} role='status'>
        {loadingPhosphor ? 'Loading Phosphor icons…' : `${results.length} icons`}
        {phosphorFailed && ' (Phosphor icons could not be loaded)'}
      </div>
      <GlyphGrid glyphs={results} glyphId={glyphId} color={color} onSelectGlyph={onSelectGlyph} ariaLabel='Icons' />
      <ColorPicker color={color} onSelectColor={onSelectColor} ariaLabel='Icon Color' />
    </div>
  );
}
