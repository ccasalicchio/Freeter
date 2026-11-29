/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WindowInfo } from '@common/base/windowInfo';

/** Freeter's windows (T020) */
export interface WindowProvider {
  getWindowInfo(): Promise<WindowInfo>;
  /** opens the project in a new window or focuses its window ('' = first project in no window); false if nothing opened */
  openProjectWindow(projectId: string, candidateProjectIds: string[]): Promise<boolean>;
  /** reports the project this window shows */
  setWindowProject(projectId: string, projectName: string): Promise<void>;
  /** true (and that window focused) when another window shows the project */
  focusProjectWindow(projectId: string): Promise<boolean>;
  /** the projects the other windows show (or are opening) */
  getOtherWindowsProjects(): Promise<string[]>;
  /** another window changed the data of a widget; returns an unsubscribe function */
  onWidgetDataChanged(listener: (widgetId: string) => void): () => void;
  closeWindow(): void;
}
