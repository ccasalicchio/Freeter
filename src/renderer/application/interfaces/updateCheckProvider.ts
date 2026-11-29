/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { UpdateCheckConfig, UpdateCheckResult } from '@common/base/updateCheck';

/** Notify-only update check run by the main process. */
export interface UpdateCheckProvider {
  /** throttled check with the given channel (null: automatic) */
  checkNow: (includePrereleases: boolean | null) => Promise<UpdateCheckResult>;
  /** the last result kept by main (no network) */
  getStatus: () => Promise<UpdateCheckResult | null>;
  setConfig: (config: UpdateCheckConfig) => Promise<void>;
  /** results of scheduled (and manual) checks pushed by main */
  /** returns an unsubscribe function */
  onStatusChanged: (listener: (result: UpdateCheckResult) => void) => () => void;
}
