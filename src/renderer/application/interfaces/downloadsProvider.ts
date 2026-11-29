/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DownloadInfo, DownloadSavePolicy } from '@common/base/download';

export interface DownloadsProvider {
  registerWebview: (widgetId: string, webContentsId: number, savePolicy: DownloadSavePolicy) => Promise<void>;
  list: (widgetId: string) => Promise<DownloadInfo[]>;
  cancel: (downloadId: string) => Promise<void>;
  /** resolves to '' or an error text */
  open: (downloadId: string) => Promise<string>;
  showInFolder: (downloadId: string) => Promise<boolean>;
  clearFinished: (widgetId: string) => Promise<void>;
  /** subscribes to changes of any download; returns the unsubscribe function */
  onChanged: (listener: (download: DownloadInfo) => void) => () => void;
}
