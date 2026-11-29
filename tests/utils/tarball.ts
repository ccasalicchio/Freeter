/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createHash } from 'node:crypto';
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

/** registry metadata (packument) for the given versions, tarballs at <registry>/<name>/-/<file>.tgz */
export interface PublishedVersion { version: string; tgz: Buffer; publisher?: string; integrity?: string }

export function packument(registry: string, name: string, versions: PublishedVersion[], latest?: string) {
  const base = name.split('/').pop();
  return {
    name,
    'dist-tags': { latest: latest ?? versions[versions.length - 1].version },
    versions: Object.fromEntries(versions.map(v => [v.version, {
      name,
      version: v.version,
      _npmUser: { name: v.publisher ?? 'alice', email: 'alice@example.com' },
      dist: {
        tarball: `${registry}/${name}/-/${base}-${v.version}.tgz`,
        integrity: v.integrity ?? sha512Integrity(v.tgz),
        shasum: createHash('sha1').update(v.tgz).digest('hex'),
      },
    }])),
  };
}
