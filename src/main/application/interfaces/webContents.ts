/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface WebContents {
  /** Electron's webContents id (identifies a window's renderer) */
  readonly id?: number;
  send(channel: string, ...args: unknown[]): void;
}
