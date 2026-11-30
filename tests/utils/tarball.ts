/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createHash, generateKeyPairSync, KeyObject, sign } from 'node:crypto';
import { gzipSync } from 'node:zlib';

/*
 * A tiny ustar writer for tests (unit and e2e): builds npm-like plugin
 * tarballs, including hostile ones (traversal, links, devices, bad sizes).
 */

export interface TarEntry {
  path: string;
  data?: string | Buffer;
  /** typeflag: '0' file (default), '5' dir, '1' hardlink, '2' symlink, '3'/'4' devices, 'x' pax, ... */
  type?: string;
  linkname?: string;
  /** ustar prefix field (the path is prefix + '/' + name) */
  prefix?: string;
  /** overrides the size field (e.g. base-256 or a lie) */
  rawSize?: Buffer;
  /** corrupts the header checksum */
  badChecksum?: boolean;
}

function writeString(buf: Buffer, s: string, offset: number, length: number) {
  buf.write(s.slice(0, length), offset, length, 'utf8');
}

function octal(n: number, length: number): string {
  return n.toString(8).padStart(length - 1, '0') + '\0';
}

export function tarHeader(e: TarEntry, size: number): Buffer {
  const h = Buffer.alloc(512);
  writeString(h, e.path, 0, 100);
  writeString(h, octal(e.type === '5' ? 0o755 : 0o644, 8), 100, 8);
  writeString(h, octal(0, 8), 108, 8);
  writeString(h, octal(0, 8), 116, 8);
  if (e.rawSize) {
    e.rawSize.copy(h, 124, 0, 12);
  } else {
    writeString(h, octal(size, 12), 124, 12);
  }
  writeString(h, octal(0, 12), 136, 12);
  h.fill(0x20, 148, 156);
  writeString(h, e.type ?? '0', 156, 1);
  writeString(h, e.linkname ?? '', 157, 100);
  writeString(h, 'ustar\0', 257, 6);
  writeString(h, '00', 263, 2);
  writeString(h, e.prefix ?? '', 345, 155);
  let sum = 0;
  for (const b of h) {
    sum += b;
  }
  writeString(h, octal(e.badChecksum ? sum + 1 : sum, 7) + ' ', 148, 8);
  return h;
}

export function paxData(records: Record<string, string>): Buffer {
  return Buffer.concat(Object.entries(records).map(([k, v]) => {
    const body = ` ${k}=${v}\n`;
    let len = body.length + 1;
    while (`${len}${body}`.length !== len) {
      len++;
    }
    return Buffer.from(`${len}${body}`, 'utf8');
  }));
}

export function makeTar(entries: TarEntry[]): Buffer {
  const parts: Buffer[] = [];
  for (const e of entries) {
    const data = typeof e.data === 'string' ? Buffer.from(e.data, 'utf8') : (e.data ?? Buffer.alloc(0));
    parts.push(tarHeader(e, data.length));
    parts.push(data);
    const pad = (512 - (data.length % 512)) % 512;
    parts.push(Buffer.alloc(pad));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

export function makeTgz(entries: TarEntry[]): Buffer {
  return gzipSync(makeTar(entries));
}

/** dist.integrity of a tarball */
export function sha512Integrity(data: Buffer): string {
  return `sha512-${createHash('sha512').update(data).digest('base64')}`;
}

/** an npm-style plugin package: package/package.json + package/<main> */
export function pluginTarEntries(pkg: Record<string, unknown>, mainCode = 'document.getElementById("root").textContent = "npm plugin";'): TarEntry[] {
  const main = typeof pkg.main === 'string' ? pkg.main : 'index.js';
  return [
    { path: 'package/package.json', data: JSON.stringify(pkg, null, 2) },
    { path: `package/${main}`, data: mainCode },
  ];
}

/*
 * A test npm registry signing key (P-256), generated per process, served by
 * the fake registries as their `/-/npm/v1/keys`. `otherRegistryKey` is a
 * second key that the keys endpoint does NOT list (a "wrong key").
 */
function newKey(): { privateKey: KeyObject; spki: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { privateKey, spki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64') };
}
const registryKey = newKey();
const otherRegistryKey = newKey();
export const testRegistryKeyId = 'SHA256:freeterTestRegistryKey0000000000000000000000';
export const testOtherKeyId = 'SHA256:freeterOtherRegistryKey000000000000000000000';

/** the keys endpoint response; `expires` sets the test key's expiry (ISO) */
export function registryKeysJson(opts: { expires?: string | null } = {}) {
  return {
    keys: [{
      expires: opts.expires ?? null,
      keyid: testRegistryKeyId,
      keytype: 'ecdsa-sha2-nistp256',
      scheme: 'ecdsa-sha2-nistp256',
      key: registryKey.spki,
    }],
  };
}

/** the npm registry signature of `${name}@${version}:${integrity}` with the test key (or the unlisted one) */
export function registrySignature(name: string, version: string, integrity: string, key: 'test' | 'other' = 'test') {
  const k = key === 'test' ? registryKey : otherRegistryKey;
  return {
    keyid: key === 'test' ? testRegistryKeyId : testOtherKeyId,
    sig: sign('sha256', Buffer.from(`${name}@${version}:${integrity}`, 'utf8'), k.privateKey).toString('base64'),
  };
}

/**
 * registry metadata (packument) for the given versions, tarballs at <registry>/<name>/-/<file>.tgz.
 * Every version is signed with the test key over its (possibly overridden) integrity, unless
 * `signature` says otherwise: 'missing' (no dist.signatures), 'bad' (signs other bytes),
 * 'wrong-key' (signed with a key the keys endpoint doesn't list).
 */
export interface PublishedVersion {
  version: string;
  tgz: Buffer;
  publisher?: string;
  integrity?: string;
  signature?: 'valid' | 'missing' | 'bad' | 'wrong-key';
  /** time[version] (default: 2026-01-01T00:00:00.000Z) */
  time?: string;
  /** dist.attestations */
  attestations?: unknown;
  keywords?: string[];
  description?: string;
}

export function packument(registry: string, name: string, versions: PublishedVersion[], latest?: string) {
  const base = name.split('/').pop();
  return {
    name,
    'dist-tags': { latest: latest ?? versions[versions.length - 1].version },
    time: Object.fromEntries(versions.map(v => [v.version, v.time ?? '2026-01-01T00:00:00.000Z'])),
    versions: Object.fromEntries(versions.map(v => {
      const integrity = v.integrity ?? sha512Integrity(v.tgz);
      const sigMode = v.signature ?? 'valid';
      const signatures = sigMode === 'missing' ? undefined
        : sigMode === 'bad' ? [registrySignature(name, v.version, sha512Integrity(Buffer.from('other bytes')))]
          : [registrySignature(name, v.version, integrity, sigMode === 'wrong-key' ? 'other' : 'test')];
      return [v.version, {
        name,
        version: v.version,
        ...(v.description !== undefined ? { description: v.description } : {}),
        ...(v.keywords ? { keywords: v.keywords } : {}),
        _npmUser: { name: v.publisher ?? 'alice', email: 'alice@example.com' },
        dist: {
          tarball: `${registry}/${name}/-/${base}-${v.version}.tgz`,
          integrity,
          shasum: createHash('sha1').update(v.tgz).digest('hex'),
          ...(signatures ? { signatures } : {}),
          ...(v.attestations !== undefined ? { attestations: v.attestations } : {}),
        },
      }];
    })),
  };
}

/**
 * An npm attestations response with an SLSA v1 provenance statement for
 * `name@version` with the given tarball sha512 integrity (the Sigstore
 * signature in it is a placeholder: Freeter does not verify it).
 */
export function provenanceBundle(name: string, version: string, integrity: string, opts: {
  repository?: string; commit?: string; subjectName?: string; builderId?: string;
} = {}) {
  const statement = {
    _type: 'https://in-toto.io/Statement/v1',
    subject: [{
      name: opts.subjectName ?? `pkg:npm/${name.replace(/^@/, '%40')}@${version}`,
      digest: { sha512: Buffer.from(integrity.replace(/^sha512-/, ''), 'base64').toString('hex') },
    }],
    predicateType: 'https://slsa.dev/provenance/v1',
    predicate: {
      buildDefinition: {
        buildType: 'https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1',
        externalParameters: { workflow: { ref: 'refs/heads/main', repository: opts.repository ?? 'https://github.com/acme/freeter-clock', path: '.github/workflows/release.yml' } },
        resolvedDependencies: [{ uri: 'git+https://github.com/acme/freeter-clock@refs/heads/main', digest: { gitCommit: opts.commit ?? '0123456789abcdef0123456789abcdef01234567' } }],
      },
      runDetails: { builder: { id: opts.builderId ?? 'https://github.com/actions/runner/github-hosted' } },
    },
  };
  return {
    attestations: [{
      predicateType: 'https://slsa.dev/provenance/v1',
      bundle: {
        mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json',
        verificationMaterial: {},
        dsseEnvelope: {
          payload: Buffer.from(JSON.stringify(statement)).toString('base64'),
          payloadType: 'application/vnd.in-toto+json',
          signatures: [{ sig: 'MEUCIQ==', keyid: '' }],
        },
      },
    }],
  };
}
