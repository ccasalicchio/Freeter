/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createWindowRegistry, pickProjectToOpen } from '@/application/windows/windowRegistry';

interface FakeWin { name: string; focused: boolean }

function setup() {
  let now = 0;
  const registry = createWindowRegistry<FakeWin>({ now: () => ++now, isFocused: w => w.focused });
  const primary: FakeWin = { name: 'primary', focused: false };
  const second: FakeWin = { name: 'second', focused: false };
  const third: FakeWin = { name: 'third', focused: false };
  registry.add(1, primary, true);
  registry.add(2, second, false, 'P-B');
  registry.add(3, third, false, 'P-C');
  return { registry, primary, second, third };
}

describe('windowRegistry', () => {
  it('knows the primary window', () => {
    const { registry, primary } = setup();
    expect(registry.getPrimary()?.win).toBe(primary);
    expect(registry.isPrimary(1)).toBe(true);
    expect(registry.isPrimary(2)).toBe(false);
    expect(registry.isPrimary(99)).toBe(false);
  })

  it('a secondary window shows the project it was opened for; the primary reports its own', () => {
    const { registry } = setup();
    expect(registry.get(2)?.projectId).toBe('P-B');
    expect(registry.get(1)?.projectId).toBe('');
    registry.setProject(1, 'P-A');
    expect(registry.findByProject('P-A')?.id).toBe(1);
  })

  it('window info: a secondary window reports the project it shows now (what a reload reopens)', () => {
    const { registry } = setup();
    expect(registry.getWindowInfo(1)).toEqual({ isSecondary: false, projectId: '' });
    expect(registry.getWindowInfo(2)).toEqual({ isSecondary: true, projectId: 'P-B' });
    registry.setProject(2, 'P-C');
    expect(registry.getWindowInfo(2)).toEqual({ isSecondary: true, projectId: 'P-C' });
    expect(registry.getWindowInfo(99)).toEqual({ isSecondary: false, projectId: '' });
  })

  it('finds the window showing a project, except a given one', () => {
    const { registry } = setup();
    expect(registry.findByProject('P-B')?.id).toBe(2);
    expect(registry.findByProject('P-B', 2)).toBeUndefined();
    expect(registry.findByProject('')).toBeUndefined();
    expect(registry.findByProject('P-X')).toBeUndefined();
  })

  it('the projects the other windows show (T024)', () => {
    const { registry } = setup();
    expect(registry.projectsOfOtherWindows(2)).toEqual(['P-C']);
    registry.setProject(1, 'P-A');
    expect(registry.projectsOfOtherWindows(3)).toEqual(['P-A', 'P-B']);
  })

  it('the first project no window shows', () => {
    const { registry } = setup();
    registry.setProject(1, 'P-A');
    expect(registry.firstProjectInNoWindow(['P-A', 'P-B', 'P-D', 'P-C'])).toBe('P-D');
    expect(registry.firstProjectInNoWindow(['P-A', 'P-B'])).toBeUndefined();
  })

  it('the active window: the focused one, else the last focused one', () => {
    const { registry, second, third } = setup();
    third.focused = true;
    expect(registry.getActive()?.win).toBe(third);
    third.focused = false;
    registry.markFocused(2);
    expect(registry.getActive()?.win).toBe(second);
  })

  it('removed windows are gone (and no longer hold their project)', () => {
    const { registry, second } = setup();
    registry.remove(2);
    expect(registry.get(2)).toBeUndefined();
    expect(registry.has(second)).toBe(false);
    expect(registry.findByProject('P-B')).toBeUndefined();
    expect(registry.getAll().map(e => e.id)).toEqual([1, 3]);
  })

  it('the active window falls back to the primary when it is the only one', () => {
    const registry = createWindowRegistry<FakeWin>({ now: () => 0, isFocused: () => false });
    const primary = { name: 'p', focused: false };
    registry.add(1, primary, true);
    expect(registry.getActive()?.win).toBe(primary);
  })
})

describe('pickProjectToOpen (concurrent "New Window")', () => {
  it('two requests before either window is registered pick different projects', () => {
    const { registry } = setup();
    const opening = new Set<string>();
    const candidates = ['P-B', 'P-D', 'P-E'];
    expect(pickProjectToOpen(registry, opening, '', candidates)).toEqual({ open: 'P-D' });
    expect(pickProjectToOpen(registry, opening, '', candidates)).toEqual({ open: 'P-E' });
    expect(pickProjectToOpen(registry, opening, '', candidates)).toBeNull();
  })

  it('a project already shown or still being opened is not opened again', () => {
    const { registry } = setup();
    const opening = new Set<string>(['P-D']);
    expect(pickProjectToOpen(registry, opening, 'P-B', [])).toEqual({ existing: 'P-B' });
    expect(pickProjectToOpen(registry, opening, 'P-D', [])).toEqual({ existing: 'P-D' });
    expect(opening).toEqual(new Set(['P-D']));
  })

  it('reserves the project it picks until the caller releases it', () => {
    const { registry } = setup();
    const opening = new Set<string>();
    expect(pickProjectToOpen(registry, opening, 'P-X', [])).toEqual({ open: 'P-X' });
    expect(opening.has('P-X')).toBe(true);
  })
})
