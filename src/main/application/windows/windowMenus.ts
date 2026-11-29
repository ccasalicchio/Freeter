/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Each Freeter window builds its own app menu (its actions run in that
 * window's renderer, and its labels show that window's state, e.g. Edit Mode).
 *
 * - Windows/Linux (`perWindow`): every window has its own menu bar, so each
 *   window gets its own menu (`BrowserWindow.setMenu`). The application menu
 *   is never set there: Electron applies it to every window, which would show
 *   one window's menu in all of them (T025).
 * - macOS: there is one menu bar, the application menu; it shows the focused
 *   window's menu (`activate`, on focus).
 */
export interface WindowMenusDeps<M> {
  perWindow: boolean;
  setApplicationMenu: (menu: M | null) => void;
  setWindowMenu: (webContentsId: number, menu: M | null) => void;
  /** the focused window's webContents id */
  getFocusedId: () => number | undefined;
}

export function createWindowMenus<M>({ perWindow, setApplicationMenu, setWindowMenu, getFocusedId }: WindowMenusDeps<M>) {
  const menus = new Map<number, M | null>();
  let installedFor: number | undefined;

  const install = (id: number | undefined) => {
    if (id === undefined || !menus.has(id)) {
      return;
    }
    installedFor = id;
    setApplicationMenu(menus.get(id) ?? null);
  }

  return {
    /** sets the menu of a window */
    set(id: number, menu: M | null): void {
      menus.set(id, menu);
      if (perWindow) {
        setWindowMenu(id, menu);
        return;
      }
      const focusedId = getFocusedId();
      const focusedHasMenu = focusedId !== undefined && menus.has(focusedId);
      // install it when its window is focused; with no focused Freeter window,
      // only refresh the installed one (or install the first one)
      if (focusedHasMenu ? focusedId === id : (installedFor === undefined || installedFor === id)) {
        install(id);
      }
    },
    has: (id: number): boolean => menus.has(id),
    /** the window's menu */
    get: (id: number): M | null => menus.get(id) ?? null,
    /** a window got the focus: macOS shows its menu */
    activate(id: number): void {
      if (!perWindow) {
        install(id);
      }
    },
    /** a window is gone */
    remove(id: number): void {
      menus.delete(id);
      if (!perWindow && installedFor === id) {
        installedFor = undefined;
        install([...menus.keys()][0]);
      }
    },
  }
}

export type WindowMenus<M> = ReturnType<typeof createWindowMenus<M>>;
