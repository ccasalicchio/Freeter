/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/*
 * Settings > Plugins > Browse plugins: the npm search results, and which
 * links from them may be opened. Shared by main (which parses the registry's
 * search response) and the renderer (which shows it and opens links).
 *
 * Trust model: everything in a search result is untrusted text written by
 * whoever published the package. It is capped and stripped of control
 * characters, and rendered as text, never HTML. Links are never taken from
 * the response as-is: the npm page URL is BUILT from the validated package
 * name, and the repository URL is normalised to a plain https URL and checked
 * again right before it is opened.
 */

/** Plugin authors add this keyword to package.json; the catalogue lists only packages that have it. */
export const pluginCatalogueKeyword = 'freeter-plugin';

export const pluginCatalogueLimits = {
  pageSize: 20,
  /** results beyond this offset are not requested */
  maxFrom: 200,
  maxQueryLength: 100,
  maxDescriptionLength: 300,
  maxPublisherLength: 100,
  maxUrlLength: 300,
} as const;

export interface PluginCatalogueEntry {
  name: string;
  version: string;
  description: string;
  /** npm username of the publisher of that version, as the search index reports it */
  publisher: string;
  /** publish date (ISO), '' if unknown */
  date: string;
  /** https://www.npmjs.com/package/<name> (built, not taken from the response) */
  npmUrl: string;
  /** the package's declared repository, normalised to an https URL */
  repositoryUrl?: string;
}

export interface PluginCataloguePage {
  entries: PluginCatalogueEntry[];
  /** the registry's total match count (capped) */
  total: number;
  /** the offset of this page */
  from: number;
}

/** npm package names: optional @scope/, lowercase URL-safe characters, at most 214 */
const reNpmName = /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

export function isValidNpmPackageName(name: unknown): name is string {
  return typeof name === 'string' && name.length > 0 && name.length <= 214 && reNpmName.test(name)
    && !name.includes('..') && name !== 'node_modules' && name !== 'favicon.ico';
}

/** Text from an untrusted source: no control or bidi-override characters, capped. */
export function sanitizeUntrustedText(v: unknown, max: number): string {
  if (typeof v !== 'string') {
    return '';
  }
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}

/** The npm page of a package (only for valid names). */
export function npmPackagePageUrl(name: string): string | undefined {
  return isValidNpmPackageName(name) ? `https://www.npmjs.com/package/${name}` : undefined;
}

const reHost = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const rePath = /^[A-Za-z0-9._~/-]*$/;

/**
 * A package's declared repository as a plain https URL
 * (`git+https://github.com/a/b.git` -> `https://github.com/a/b`), or
 * undefined: https only (after an optional `git+`), a DNS host name (no IP
 * literals), no credentials, no port, no query or fragment, a plain path.
 */
export function normalizeRepositoryUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > pluginCatalogueLimits.maxUrlLength) {
    return undefined;
  }
  const s = raw.trim().replace(/^git\+/, '');
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return undefined;
  }
  // a DNS name: the top-level label has a letter, so no IPv4 literal (IPv6 ones have brackets and fail reHost)
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.search || u.hash || !reHost.test(u.hostname)
    || !/[a-z]/.test(u.hostname.split('.').pop() ?? '')) {
    return undefined;
  }
  const path = u.pathname.replace(/\.git$/, '').replace(/\/+$/, '');
  if (!rePath.test(path) || path.includes('//') || /(^|\/)\.\.?(\/|$)/.test(path)) {
    return undefined;
  }
  return `https://${u.hostname}${path}`;
}

/**
 * Whether `url` may be opened for a catalogue entry: exactly its npm page,
 * or exactly its normalised declared repository.
 */
export function isAllowedCatalogueLink(entry: Pick<PluginCatalogueEntry, 'name' | 'repositoryUrl'>, url: string): boolean {
  const npmUrl = npmPackagePageUrl(entry.name);
  if (npmUrl !== undefined && url === npmUrl) {
    return true;
  }
  const repo = normalizeRepositoryUrl(entry.repositoryUrl);
  return repo !== undefined && url === repo;
}

/**
 * The user's search text: plain words only. Search qualifiers (`keywords:`,
 * `author:`, `not:`...) are dropped so the catalogue stays scoped to the
 * freeter-plugin keyword.
 */
export function sanitizeCatalogueQuery(q: unknown): string {
  return sanitizeUntrustedText(q, pluginCatalogueLimits.maxQueryLength)
    .split(' ').filter(w => w && !w.includes(':')).join(' ');
}
