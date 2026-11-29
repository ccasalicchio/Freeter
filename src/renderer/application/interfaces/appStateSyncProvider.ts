/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStatePatch } from '@common/base/appStatePatch';

/** Transport of the multi-window app-state sync (T020) */
export interface AppStateSyncProvider {
  /** the stored `app` text */
  load(): Promise<string | undefined>;
  /** resolves with main's sequence number of the applied patch (-1: rejected) */
  sendPatch(patch: AppStatePatch): Promise<number>;
  /** patches of other windows, as applied by main; returns an unsubscribe function */
  onRemotePatch(listener: (seq: number, patch: AppStatePatch) => void): () => void;
  /** main asks to send the pending patch now (window close, reload, quit) */
  onFlushRequest(flush: () => Promise<void>): () => void;
}
