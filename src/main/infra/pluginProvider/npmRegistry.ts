/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { isValidNpmPackageName } from '@common/base/pluginCatalogue';
import { pickRegistrySignatures, RegistrySignature } from '@/infra/pluginProvider/npmSignatures';

/*
 * npm registry metadata ("packument") handling for "Install from npm". Pure:
 * the installer does the I/O. The registry is trusted to say which tarball a
 * version is and what its sha512 is, and it signs that statement (see
 * npmSignatures): Freeter checks the signature before downloading, and the
 * download against the sha512 before reading a byte of it.
 */

export { isValidNpmPackageName };

const reExactSemver = /^\d{1,9}\.\d{1,9}\.\d{1,9}(?:-[0-9A-Za-z.-]{1,64})?(?:\+[0-9A-Za-z.-]{1,64})?$/;

export function isExactSemver(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 140 && reExactSemver.test(v);
}

/**
 * Semver 2.0 precedence of two exact versions: <0, 0 or >0. A prerelease is
 * lower than its release (1.0.0-beta < 1.0.0); prerelease identifiers compare
 * numerically when numeric, otherwise as ASCII, and numeric ones are lower;
 * build metadata is ignored.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) => {
    const base = v.split('+')[0];
    const dash = base.indexOf('-');
    const core = dash < 0 ? base : base.slice(0, dash);
    const pre = dash < 0 ? '' : base.slice(dash + 1);
    return { nums: core.split('.').map(Number), pre: pre ? pre.split('.') : [] };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    if (x.nums[i] !== y.nums[i]) {
      return x.nums[i] < y.nums[i] ? -1 : 1;
    }
  }
  if (x.pre.length === 0 || y.pre.length === 0) {
    return x.pre.length === y.pre.length ? 0 : x.pre.length === 0 ? 1 : -1;
  }
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined || q === undefined) {
      return p === undefined ? -1 : 1;
    }
    if (p === q) {
      continue;
    }
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) {
      return Number(p) < Number(q) ? -1 : 1;
    }
    if (pn !== qn) {
      return pn ? -1 : 1;
    }
    return p < q ? -1 : 1;
  }
  return 0;
}

/** `<registry>/<name>`, a scoped name as `@scope%2fname` (as the npm CLI requests it) */
export function npmMetadataUrl(registryUrl: string, name: string): string {
  return `${registryUrl.replace(/\/+$/, '')}/${name.replace('/', '%2f')}`;
}

export interface ResolvedNpmPackage {
  name: string;
  version: string;
  tarballUrl: string;
  /** `sha512-<base64>` */
  integrity: string;
  /** `_npmUser.name` of that version, sanitised for display */
  publisher: string;
  /** dist.integrity verbatim (what the registry signature covers) */
  signedIntegrity: string;
  /** dist.signatures, validated (undefined: none or malformed) */
  signatures: RegistrySignature[] | undefined;
  /** time[version] of the packument (ISO), if any */
  publishedAt: string | undefined;
  /** dist.attestations, unvalidated (see npmAttestationsUrl) */
  attestations: unknown;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Text shown in a native dialog: no control or bidi-override characters, capped. */
export function sanitizeDisplayText(v: unknown, max = 100): string {
  if (typeof v !== 'string') {
    return '';
  }
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim().slice(0, max);
}

/** The sha512 entry of an SRI string (which may list several hashes), or undefined. */
export function pickSha512Integrity(integrity: unknown): string | undefined {
  if (typeof integrity !== 'string') {
    return undefined;
  }
  return integrity.split(/\s+/).find(t => /^sha512-[A-Za-z0-9+/]{86}==$/.test(t));
}

/**
 * Validates the packument and picks the version: the exact `requested`
 * version, or `dist-tags.latest`. The tarball must be on the registry's own
 * origin (the metadata can't send the download elsewhere) and carry a sha512
 * integrity (a sha1-only `shasum` is refused).
 */
export function resolveNpmPackage(meta: unknown, name: string, registryUrl: string, requested?: string): ResolvedNpmPackage {
  if (!isPlainObject(meta)) {
    throw new Error('invalid registry metadata');
  }
  if (meta.name !== name) {
    throw new Error('registry metadata is for another package');
  }
  const versions = meta.versions;
  if (!isPlainObject(versions)) {
    throw new Error('registry metadata has no versions');
  }
  let version: string;
  if (requested) {
    if (!isExactSemver(requested)) {
      throw new Error('version must be an exact version such as 1.2.3');
    }
    version = requested;
  } else {
    const tags = meta['dist-tags'];
    const latest = isPlainObject(tags) ? tags.latest : undefined;
    if (!isExactSemver(latest)) {
      throw new Error('the package has no valid "latest" version');
    }
    version = latest;
  }
  const entry = Object.prototype.hasOwnProperty.call(versions, version) ? versions[version] : undefined;
  if (!isPlainObject(entry)) {
    throw new Error(`version ${version} not found`);
  }
  if (entry.name !== name || entry.version !== version) {
    throw new Error('registry metadata is inconsistent');
  }
  const dist = entry.dist;
  if (!isPlainObject(dist) || typeof dist.tarball !== 'string') {
    throw new Error('registry metadata has no tarball');
  }
  let tarball: URL;
  try {
    tarball = new URL(dist.tarball);
  } catch {
    throw new Error('invalid tarball URL');
  }
  if (tarball.origin !== new URL(registryUrl).origin || tarball.username || tarball.password) {
    throw new Error('the tarball is not on the registry');
  }
  const integrity = pickSha512Integrity(dist.integrity);
  if (!integrity) {
    throw new Error('the package has no sha512 integrity');
  }
  const npmUser = entry._npmUser;
  const time = isPlainObject(meta.time) && Object.prototype.hasOwnProperty.call(meta.time, version) ? meta.time[version] : undefined;
  return {
    name,
    version,
    tarballUrl: tarball.href,
    integrity,
    publisher: sanitizeDisplayText(isPlainObject(npmUser) ? npmUser.name : undefined),
    signedIntegrity: typeof dist.integrity === 'string' && dist.integrity.length <= 1000 ? dist.integrity : integrity,
    signatures: pickRegistrySignatures(dist.signatures),
    publishedAt: typeof time === 'string' && time.length <= 40 ? time : undefined,
    attestations: dist.attestations,
  };
}

/** Checks a downloaded tarball against `sha512-<base64>` (constant-time compare). */
export function verifyIntegrity(data: Buffer, integrity: string): boolean {
  const m = /^sha512-([A-Za-z0-9+/]{86}==)$/.exec(integrity);
  if (!m) {
    return false;
  }
  const expected = Buffer.from(m[1], 'base64');
  const actual = createHash('sha512').update(data).digest();
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** The plugin directory of an npm package: `@scope/name` -> `@scope__name`. Undefined if it can't be a plugin dir name. */
export function npmPluginDirName(name: string): string | undefined {
  const dir = name.replace('/', '__');
  return /^[A-Za-z0-9_@][A-Za-z0-9_.@-]{0,99}$/.test(dir) && !dir.endsWith('.') ? dir : undefined;
}
