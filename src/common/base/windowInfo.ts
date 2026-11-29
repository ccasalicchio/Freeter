/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** A Freeter window's role (T020): the primary (first) window, or a secondary one opened for a project */
export interface WindowInfo {
  isSecondary: boolean;
  /** the project a secondary window was opened for ('' for the primary) */
  projectId: string;
}
