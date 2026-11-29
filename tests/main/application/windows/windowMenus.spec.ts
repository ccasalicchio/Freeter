/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { createWindowMenus } from '@/application/windows/windowMenus';

interface FakeMenu { editModeLabel: string }

/** a fake menu backend: the application menu, each window's own menu, and the focus */
function setup(perWindow: boolean) {
  let focusedId: number | undefined;
  const windowMenu = new Map<number, FakeMenu | null>();
  let applicationMenu: FakeMenu | null = null;
  const setApplicationMenu = vi.fn((menu: FakeMenu | null) => { applicationMenu = menu; });
  const setWindowMenu = vi.fn((id: number, menu: FakeMenu | null) => { windowMenu.set(id, menu); });
  const menus = createWindowMenus<FakeMenu>({
    perWindow,
    setApplicationMenu,
    setWindowMenu,
    getFocusedId: () => focusedId,
  });
  return {
    menus,
    setApplicationMenu,
    setWindowMenu,
    windowMenu,
    applicationMenu: () => applicationMenu,
    focus: (id: number | undefined) => {
      focusedId = id;
      if (id !== undefined) {
        menus.activate(id);
      }
    },
  };
}

const enableMenu: FakeMenu = { editModeLabel: 'Enable Edit Mode' };
const disableMenu: FakeMenu = { editModeLabel: 'Disable Edit Mode' };

describe('windowMenus (T025)', () => {
  describe('Windows/Linux: a menu bar per window', () => {
    it('each window shows its own menu, whichever window is focused', () => {
      const { menus, windowMenu, focus, setApplicationMenu } = setup(true);
      menus.set(1, enableMenu);
      menus.set(2, enableMenu);
      focus(2);
      // window 2 enters edit mode: only its menu changes
      menus.set(2, disableMenu);
      expect(windowMenu.get(1)).toBe(enableMenu);
      expect(windowMenu.get(2)).toBe(disableMenu);
      focus(1);
      expect(windowMenu.get(1)).toBe(enableMenu);
      expect(windowMenu.get(2)).toBe(disableMenu);
      expect(menus.get(2)).toBe(disableMenu);
      // the application menu (which Electron applies to every window) is never set
      expect(setApplicationMenu).not.toHaveBeenCalled();
    })

    it('a window with no menu items gets no menu bar; a closed window is forgotten', () => {
      const { menus, windowMenu } = setup(true);
      menus.set(1, null);
      expect(windowMenu.get(1)).toBeNull();
      menus.set(2, enableMenu);
      menus.remove(2);
      expect(menus.has(2)).toBe(false);
      expect(menus.get(2)).toBeNull();
    })
  })

  describe('macOS: the application menu is the focused window\'s', () => {
    it('installs the focused window\'s menu, and switches on focus', () => {
      const { menus, focus, applicationMenu, setWindowMenu } = setup(false);
      menus.set(1, enableMenu);
      expect(applicationMenu()).toBe(enableMenu);
      focus(2);
      menus.set(2, disableMenu);
      expect(applicationMenu()).toBe(disableMenu);
      // an update from an unfocused window does not replace the installed menu
      menus.set(1, { editModeLabel: 'other' });
      expect(applicationMenu()).toBe(disableMenu);
      focus(1);
      expect(applicationMenu()?.editModeLabel).toBe('other');
      expect(setWindowMenu).not.toHaveBeenCalled();
    })

    it('when the installed window closes, another window\'s menu is installed', () => {
      const { menus, focus, applicationMenu } = setup(false);
      menus.set(1, enableMenu);
      focus(2);
      menus.set(2, disableMenu);
      focus(undefined);
      menus.remove(2);
      expect(applicationMenu()).toBe(enableMenu);
    })
  })
})
