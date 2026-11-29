/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export const downloadStates = ['progressing', 'completed', 'cancelled', 'interrupted'] as const;
export type DownloadState = typeof downloadStates[number];

/** Where the Webpage widget saves downloads. */
export const downloadSavePolicies = ['ask', 'downloads'] as const;
export type DownloadSavePolicy = typeof downloadSavePolicies[number];

export function isDownloadSavePolicy(val: unknown): val is DownloadSavePolicy {
  return typeof val === 'string' && (downloadSavePolicies as readonly string[]).includes(val);
}

/**
 * A download as shown to the renderer. It deliberately carries no file path:
 * the renderer refers to downloads by id and main resolves the path itself.
 */
export interface DownloadInfo {
  readonly id: string;
  readonly widgetId: string;
  readonly filename: string;
  /** 0 when the size is unknown */
  readonly totalBytes: number;
  readonly receivedBytes: number;
  readonly state: DownloadState;
}
