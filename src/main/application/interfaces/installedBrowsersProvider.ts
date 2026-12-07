/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { InstalledBrowser } from '@common/base/installedBrowsers';

export interface InstalledBrowsersProvider {
  /** the web browsers installed on this computer (best effort, never throws) */
  list(): Promise<InstalledBrowser[]>;
}
