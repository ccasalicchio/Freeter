/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * @fileoverview
 * Notify-only update check: pure helpers shared by the main process (which
 * queries the GitHub Releases API) and the renderer (which shows the notice
 * and opens the release page). Nothing here downloads or installs anything.
 *
 * Trust model: the API response is untrusted input. Only `tag_name`,
 * `draft`, `prerelease`, `name`, `body` and `published_at` are read; the
 * release page URL is BUILT from a semver-validated tag (never taken from
 * `html_url`), and every URL is re-checked by `isAllowedReleaseUrl` before
 * it is opened.
 */

/** The repository releases are published to (the v3 fork). */
export const updateReleasesOwner = 'ccasalicchio';
export const updateReleasesRepo = 'Freeter';
export const updateReleasesApiUrl = `https://api.github.com/repos/${updateReleasesOwner}/${updateReleasesRepo}/releases?per_page=20`;
export const updateReleasesPageUrl = `https://github.com/${updateReleasesOwner}/${updateReleasesRepo}/releases`;

/** Release notes are shown as plain text, cut to this many characters. */
export const updateNotesMaxLength = 4000;

export interface Semver {
  major: number;
  minor: number;
  patch: number;
  /** dot-separated prerelease identifiers (numbers for numeric ones) */
  prerelease: (string | number)[];
}

const semverRe = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/;

/**
 * Parses a SemVer 2.0.0 version, with an optional leading `v` (git tags).
 * Build metadata (`+...`) is accepted and ignored. Returns null for anything
 * malformed (including over-long input and unsafe integers).
 */
export function parseSemver(input: unknown): Semver | null {
  if (typeof input !== 'string' || input.length > 128) {
    return null;
  }
  const m = semverRe.exec(input.trim());
  if (!m) {
    return null;
  }
  const nums = [m[1], m[2], m[3]].map(Number);
  if (nums.some(n => !Number.isSafeInteger(n))) {
    return null;
  }
  const prerelease = m[4]
    ? m[4].split('.').map(id => /^\d+$/.test(id) ? Number(id) : id)
    : [];
  if (prerelease.some(id => typeof id === 'number' && !Number.isSafeInteger(id))) {
    return null;
  }
  return { major: nums[0], minor: nums[1], patch: nums[2], prerelease };
}

function compareIdentifiers(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') {
    return a === b ? 0 : (a < b ? -1 : 1);
  }
  // numeric identifiers have lower precedence than alphanumeric ones
  if (typeof a === 'number') {
    return -1;
  }
  if (typeof b === 'number') {
    return 1;
  }
  return a === b ? 0 : (a < b ? -1 : 1);
}

/** SemVer 2.0.0 precedence: negative if a < b, 0 if equal, positive if a > b. */
export function compareSemver(a: Semver, b: Semver): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (a[key] !== b[key]) {
      return a[key] < b[key] ? -1 : 1;
    }
  }
  const pa = a.prerelease, pb = b.prerelease;
  // a release is higher than any of its prereleases
  if (pa.length === 0 && pb.length === 0) {
    return 0;
  }
  if (pa.length === 0) {
    return 1;
  }
  if (pb.length === 0) {
    return -1;
  }
  const len = Math.min(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const c = compareIdentifiers(pa[i], pb[i]);
    if (c !== 0) {
      return c;
    }
  }
  // a shorter set of identifiers (with an equal prefix) is lower
  return pa.length === pb.length ? 0 : (pa.length < pb.length ? -1 : 1);
}

/** true only when both parse and `candidate` is strictly newer. Malformed means "not newer". */
export function isNewerVersion(candidate: string, current: string): boolean {
  const c = parseSemver(candidate);
  const cur = parseSemver(current);
  if (!c || !cur) {
    return false;
  }
  return compareSemver(c, cur) > 0;
}

export function isPrereleaseVersion(version: string): boolean {
  const v = parseSemver(version);
  return !!v && v.prerelease.length > 0;
}

/**
 * Resolves the channel setting. `null` means "automatic": include
 * pre-releases while the running app is itself a pre-release (so an alpha
 * user hears about the next alpha), stable only once it is a release.
 */
export function resolveIncludePrereleases(setting: boolean | null | undefined, appVersion: string): boolean {
  if (typeof setting === 'boolean') {
    return setting;
  }
  return isPrereleaseVersion(appVersion);
}

/**
 * Allow-list for opening a release page: https, host exactly github.com, no
 * credentials or port, and the path inside this repo's releases. Anything
 * else (other hosts, http:, look-alike hosts, other repos, `..` escapes) is
 * refused.
 */
export function isAllowedReleaseUrl(url: unknown): boolean {
  if (typeof url !== 'string' || url.length > 512) {
    return false;
  }
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.port !== '' || u.username !== '' || u.password !== '') {
    return false;
  }
  if (u.search !== '' || u.hash !== '') {
    return false;
  }
  // `new URL` has already resolved dot segments, so check the normalized path
  return /^\/ccasalicchio\/Freeter\/releases(?:\/tag\/[0-9A-Za-z.+%-]+)?\/?$/.test(u.pathname);
}

/** The release page of a tag, built locally from the validated tag. */
export function buildReleaseUrl(tag: string): string | null {
  if (!parseSemver(tag)) {
    return null;
  }
  const url = `${updateReleasesPageUrl}/tag/${encodeURIComponent(tag)}`;
  return isAllowedReleaseUrl(url) ? url : null;
}

export interface AvailableUpdate {
  /** normalized version (no leading v) */
  version: string;
  tag: string;
  /** release title, plain text, may be empty */
  name: string;
  /** release notes, plain text, truncated to updateNotesMaxLength */
  notes: string;
  /** validated https://github.com/ccasalicchio/Freeter/releases/tag/... URL */
  releaseUrl: string;
  prerelease: boolean;
  publishedAt: string;
}

export type UpdateCheckErrorReason = 'rate-limited' | 'timeout' | 'network' | 'http' | 'invalid-response';

export type UpdateCheckResult =
  | { status: 'update-available'; currentVersion: string; checkedAt: number; update: AvailableUpdate }
  | { status: 'up-to-date'; currentVersion: string; checkedAt: number }
  | { status: 'error'; currentVersion: string; checkedAt: number; reason: UpdateCheckErrorReason; retryAt?: number };

/** What the main process needs to schedule checks (persisted in `ui.appConfig.updates`). */
export interface UpdateCheckConfig {
  checkAutomatically: boolean;
  /** null: automatic (see resolveIncludePrereleases) */
  includePrereleases: boolean | null;
  /** also check npm-installed plugins for newer versions (absent or not a boolean: on) */
  checkPlugins?: boolean;
}

/** Validates an untrusted (IPC / saved JSON) config; null when malformed. */
export function sanitizeUpdateCheckConfig(cfg: unknown): UpdateCheckConfig | null {
  if (!cfg || typeof cfg !== 'object') {
    return null;
  }
  const { checkAutomatically, includePrereleases, checkPlugins } = cfg as Record<string, unknown>;
  if (typeof checkAutomatically !== 'boolean') {
    return null;
  }
  if (includePrereleases !== null && includePrereleases !== undefined && typeof includePrereleases !== 'boolean') {
    return null;
  }
  return {
    checkAutomatically,
    includePrereleases: typeof includePrereleases === 'boolean' ? includePrereleases : null,
    ...(typeof checkPlugins === 'boolean' ? { checkPlugins } : {}),
  };
}

function plainText(val: unknown, max: number): string {
  if (typeof val !== 'string') {
    return '';
  }
  // strip control chars other than newline/tab; the UI renders text, never HTML
  // eslint-disable-next-line no-control-regex
  const clean = val.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '');
  return clean.length > max ? clean.slice(0, max) + '…' : clean;
}

/**
 * Picks the newest eligible release from an (untrusted) GitHub
 * `GET /repos/{owner}/{repo}/releases` response. Drafts are always skipped,
 * pre-releases unless `includePrereleases`, and entries whose tag is not
 * valid semver. Order in the response does not matter. Returns null when
 * nothing is newer than `currentVersion` (or the input is not an array).
 */
export function selectAvailableUpdate(releases: unknown, includePrereleases: boolean, currentVersion: string): AvailableUpdate | null {
  const current = parseSemver(currentVersion);
  if (!current || !Array.isArray(releases)) {
    return null;
  }
  let best: { v: Semver; rel: Record<string, unknown>; tag: string } | null = null;
  for (const rel of releases) {
    if (!rel || typeof rel !== 'object') {
      continue;
    }
    const r = rel as Record<string, unknown>;
    if (r.draft !== false && r.draft !== undefined) {
      continue;
    }
    const tag = r.tag_name;
    if (typeof tag !== 'string') {
      continue;
    }
    const v = parseSemver(tag);
    if (!v) {
      continue;
    }
    // a semver prerelease tag counts as a pre-release even if not flagged so
    const isPre = r.prerelease === true || v.prerelease.length > 0;
    if (isPre && !includePrereleases) {
      continue;
    }
    if (!best || compareSemver(v, best.v) > 0) {
      best = { v, rel: r, tag };
    }
  }
  if (!best || compareSemver(best.v, current) <= 0) {
    return null;
  }
  const releaseUrl = buildReleaseUrl(best.tag);
  if (!releaseUrl) {
    return null;
  }
  const { major, minor, patch, prerelease } = best.v;
  return {
    version: `${major}.${minor}.${patch}${prerelease.length ? '-' + prerelease.join('.') : ''}`,
    tag: best.tag,
    name: plainText(best.rel.name, 200),
    notes: plainText(best.rel.body, updateNotesMaxLength),
    releaseUrl,
    prerelease: best.rel.prerelease === true || prerelease.length > 0,
    publishedAt: typeof best.rel.published_at === 'string' ? best.rel.published_at.slice(0, 40) : '',
  };
}
