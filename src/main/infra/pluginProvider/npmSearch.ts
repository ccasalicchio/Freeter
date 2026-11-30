/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  isValidNpmPackageName, normalizeRepositoryUrl, npmPackagePageUrl, PluginCatalogueEntry, PluginCataloguePage,
  pluginCatalogueKeyword, pluginCatalogueLimits, sanitizeCatalogueQuery, sanitizeUntrustedText,
} from '@common/base/pluginCatalogue';
import { isExactSemver } from '@/infra/pluginProvider/npmRegistry';

/*
 * The npm search API (`GET <registry>/-/v1/search?text=...&size=..&from=..`,
 * https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md#get-v1search)
 * scoped to the freeter-plugin keyword, for Settings > Plugins > Browse
 * plugins. Pure; the response is untrusted (see pluginCatalogue).
 */

export const npmSearchLimits = {
  maxResponseBytes: 2 * 1024 * 1024,
  timeoutMs: 30_000,
  /** results are reused for the same query and page for this long */
  cacheMs: 60_000,
  maxCacheEntries: 20,
  /** at most this many registry requests per `windowMs` */
  maxRequests: 10,
  windowMs: 60_000,
} as const;

export function npmSearchUrl(registryUrl: string, query: string, from: number): string {
  const text = [`keywords:${pluginCatalogueKeyword}`, sanitizeCatalogueQuery(query)].filter(Boolean).join(' ');
  const params = new URLSearchParams({
    text,
    size: String(pluginCatalogueLimits.pageSize),
    from: String(from),
  });
  return `${registryUrl.replace(/\/+$/, '')}/-/v1/search?${params.toString()}`;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Validates a search response. Entries without a valid name and exact
 * version, or without the freeter-plugin keyword, are dropped; text is
 * sanitised and capped; links are rebuilt (see pluginCatalogue).
 */
export function parseNpmSearch(json: unknown, from: number): PluginCataloguePage {
  if (!isPlainObject(json) || !Array.isArray(json.objects)) {
    throw new Error('invalid search response');
  }
  const entries: PluginCatalogueEntry[] = [];
  const seen = new Set<string>();
  for (const o of json.objects.slice(0, pluginCatalogueLimits.pageSize)) {
    const pkg = isPlainObject(o) ? o.package : undefined;
    if (!isPlainObject(pkg) || !isValidNpmPackageName(pkg.name) || !isExactSemver(pkg.version) || seen.has(pkg.name)) {
      continue;
    }
    const keywords = Array.isArray(pkg.keywords) ? pkg.keywords : [];
    if (!keywords.some(k => k === pluginCatalogueKeyword)) {
      continue;
    }
    seen.add(pkg.name);
    const publisher = isPlainObject(pkg.publisher) ? pkg.publisher.username : undefined;
    const links = isPlainObject(pkg.links) ? pkg.links : {};
    const date = typeof pkg.date === 'string' && pkg.date.length <= 40 && !Number.isNaN(Date.parse(pkg.date))
      ? new Date(pkg.date).toISOString() : '';
    const repositoryUrl = normalizeRepositoryUrl(links.repository);
    entries.push({
      name: pkg.name,
      version: pkg.version,
      description: sanitizeUntrustedText(pkg.description, pluginCatalogueLimits.maxDescriptionLength),
      publisher: sanitizeUntrustedText(publisher, pluginCatalogueLimits.maxPublisherLength),
      date,
      npmUrl: npmPackagePageUrl(pkg.name)!,
      ...(repositoryUrl ? { repositoryUrl } : {}),
    });
  }
  const total = typeof json.total === 'number' && Number.isFinite(json.total) && json.total >= 0
    ? Math.min(Math.floor(json.total), 1_000_000) : entries.length;
  return { entries, total, from };
}

/**
 * Throttle for the search requests: a sliding window of `maxRequests` per
 * `windowMs`, plus a small cache by query and page.
 */
export function createNpmSearchThrottle({ now = Date.now }: { now?: () => number } = {}) {
  const sent: number[] = [];
  const cache = new Map<string, { at: number; page: PluginCataloguePage }>();
  return {
    cached(key: string): PluginCataloguePage | undefined {
      const c = cache.get(key);
      if (c && now() - c.at < npmSearchLimits.cacheMs) {
        return c.page;
      }
      cache.delete(key);
      return undefined;
    },
    store(key: string, page: PluginCataloguePage) {
      cache.delete(key);
      cache.set(key, { at: now(), page });
      while (cache.size > npmSearchLimits.maxCacheEntries) {
        cache.delete(cache.keys().next().value as string);
      }
    },
    /** records a request, or returns false when the window is full */
    take(): boolean {
      const t = now();
      while (sent.length && t - sent[0] >= npmSearchLimits.windowMs) {
        sent.shift();
      }
      if (sent.length >= npmSearchLimits.maxRequests) {
        return false;
      }
      sent.push(t);
      return true;
    },
  };
}
