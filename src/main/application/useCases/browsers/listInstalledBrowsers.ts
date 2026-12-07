/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { InstalledBrowsersProvider } from '@/application/interfaces/installedBrowsersProvider';
import { InstalledBrowser } from '@common/base/installedBrowsers';

interface Deps {
  installedBrowsersProvider: InstalledBrowsersProvider;
  now?: () => number;
}

/** how long a scan is reused: settings dialogs open often, browsers are installed rarely */
export const installedBrowsersCacheMs = 60_000;

export function createListInstalledBrowsersUseCase({ installedBrowsersProvider, now = Date.now }: Deps) {
  let cached: { at: number; list: Promise<InstalledBrowser[]> } | null = null;
  return async function listInstalledBrowsersUseCase(): Promise<InstalledBrowser[]> {
    if (!cached || now() - cached.at > installedBrowsersCacheMs) {
      cached = { at: now(), list: installedBrowsersProvider.list() };
    }
    return cached.list;
  }
}

export type ListInstalledBrowsersUseCase = ReturnType<typeof createListInstalledBrowsersUseCase>;
