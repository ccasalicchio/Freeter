/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginProvider } from '@/application/interfaces/pluginProvider';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { isAllowedCatalogueLink, PluginCatalogueEntry, PluginCataloguePage } from '@common/base/pluginCatalogue';

/** What Settings > Plugins > Browse plugins shows: a page of results, or why the search failed. */
export type PluginCatalogueSearchResult = { ok: true; page: PluginCataloguePage } | { ok: false; message: string };

/**
 * Searches npm for plugins (the freeter-plugin keyword). Main runs the
 * request, sanitises the results and rate-limits; installing a result is the
 * regular "Install from npm" (createInstallPluginFromNpmUseCase).
 */
export function createSearchPluginCatalogueUseCase({ pluginProvider }: { pluginProvider: PluginProvider }) {
  return async (query: string, from = 0): Promise<PluginCatalogueSearchResult> => {
    try {
      const r = await pluginProvider.npmSearch(query.trim(), from);
      return r.ok ? { ok: true, page: r.page } : { ok: false, message: r.error };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'search failed' };
    }
  }
}

/**
 * Opens a catalogue link in the browser, through the shell provider, only if
 * it is exactly the entry's npm page or its normalised https repository URL
 * (see isAllowedCatalogueLink). Returns whether it was opened.
 */
export function createOpenPluginCatalogueLinkUseCase({ shellProvider }: { shellProvider: ShellProvider }) {
  return (entry: Pick<PluginCatalogueEntry, 'name' | 'repositoryUrl'>, url: string): boolean => {
    if (!isAllowedCatalogueLink(entry, url)) {
      return false;
    }
    void shellProvider.openExternal(url).catch(() => undefined);
    return true;
  }
}

export type SearchPluginCatalogueUseCase = ReturnType<typeof createSearchPluginCatalogueUseCase>;
export type OpenPluginCatalogueLinkUseCase = ReturnType<typeof createOpenPluginCatalogueLinkUseCase>;
