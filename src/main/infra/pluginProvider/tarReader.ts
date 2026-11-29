/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/*
 * A deliberately small reader of (already gunzipped) ustar archives, used for
 * npm plugin tarballs. It never touches the disk: it parses the whole archive
 * into memory under caps and refuses the WHOLE archive if any entry is
 * hostile or unsupported, so nothing is half-extracted:
 *
 * - entry types: regular files ('0', NUL) and directories ('5') only; PAX
 *   extended headers ('x') are read for `path` only. Symlinks, hardlinks,
 *   character/block devices, FIFOs, GNU long names and global headers are
 *   refused.
 * - paths: no absolute paths, `..` or `.` segments, backslashes, drive
 *   letters, `:` (NTFS alternate data streams), control or Windows-reserved
 *   characters, Windows device names (CON, NUL, COM1, ...), trailing dots or
 *   spaces, empty segments, and no two paths that collide case-insensitively.
 * - every entry must sit under one common root directory (npm uses
 *   `package/`), which is stripped.
 * - header checksums must match; sizes must be octal (base-256 is refused).
 * - caps on the number of entries and on the total and per-file size.
 */

export const tarLimits = {
  maxEntries: 1000,
  maxTotalBytes: 20 * 1024 * 1024,
  maxFileBytes: 5 * 1024 * 1024,
  maxPathLength: 240,
} as const;

export interface TarLimits {
  maxEntries: number;
  maxTotalBytes: number;
  maxFileBytes: number;
  maxPathLength: number;
}

const block = 512;

const reWindowsDevice = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\..*)?$/i;
// eslint-disable-next-line no-control-regex
const reBadChars = /[\u0000-\u001f\u007f<>:"|?*\\]/;

function readString(buf: Buffer, offset: number, length: number): string {
  const slice = buf.subarray(offset, offset + length);
  const nul = slice.indexOf(0);
  return slice.subarray(0, nul < 0 ? slice.length : nul).toString('utf8');
}

function readOctal(buf: Buffer, offset: number, length: number, field: string): number {
  if (buf[offset] & 0x80) {
    throw new Error(`unsupported base-256 ${field}`);
  }
  const s = readString(buf, offset, length).trim();
  if (s === '') {
    return 0;
  }
  if (!/^[0-7]{1,12}$/.test(s)) {
    throw new Error(`invalid ${field}`);
  }
  return parseInt(s, 8);
}

function isZeroBlock(buf: Buffer, offset: number): boolean {
  for (let i = offset; i < offset + block; i++) {
    if (buf[i] !== 0) {
      return false;
    }
  }
  return true;
}

function checksumOf(buf: Buffer, offset: number): number {
  let sum = 0;
  for (let i = 0; i < block; i++) {
    sum += (i >= 148 && i < 156) ? 0x20 : buf[offset + i];
  }
  return sum;
}

/** PAX extended header records: "<len> <key>=<value>\n" */
function parsePax(data: Buffer): Record<string, string> {
  const res: Record<string, string> = {};
  let pos = 0;
  while (pos < data.length) {
    const sp = data.indexOf(0x20, pos);
    if (sp < 0) {
      throw new Error('invalid pax header');
    }
    const len = Number(data.subarray(pos, sp).toString('ascii'));
    if (!Number.isInteger(len) || len <= sp - pos || pos + len > data.length) {
      throw new Error('invalid pax header');
    }
    const rec = data.subarray(sp + 1, pos + len - 1).toString('utf8');
    const eq = rec.indexOf('=');
    if (eq < 0 || data[pos + len - 1] !== 0x0a) {
      throw new Error('invalid pax header');
    }
    res[rec.slice(0, eq)] = rec.slice(eq + 1);
    pos += len;
  }
  return res;
}

/** The checks on one path segment (shared with the installer for directory names). */
export function isSafePathSegment(seg: string): boolean {
  return seg !== '' && seg !== '.' && seg !== '..' && !reBadChars.test(seg)
    && !reWindowsDevice.test(seg) && !/[. ]$/.test(seg) && seg.length <= 255;
}

/** Splits and checks an archive path; throws when it is unsafe. */
export function checkArchivePath(path: string, maxLength: number = tarLimits.maxPathLength): string[] {
  if (path.length === 0 || path.length > maxLength) {
    throw new Error('invalid path length');
  }
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) {
    throw new Error(`absolute path refused: ${path.slice(0, 80)}`);
  }
  const segs = path.replace(/\/+$/, '').split('/');
  for (const seg of segs) {
    if (!isSafePathSegment(seg)) {
      throw new Error(`unsafe path refused: ${path.slice(0, 80)}`);
    }
  }
  return segs;
}

/**
 * Reads a ustar archive into a map of file path (relative to the archive's
 * single root directory, `/`-separated) to content. Throws on anything unsafe.
 */
export function readTar(tar: Buffer, limits: TarLimits = tarLimits): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const seenLower = new Set<string>();
  let root: string | undefined;
  let total = 0;
  let entries = 0;
  let pax: Record<string, string> | undefined;
  let offset = 0;

  while (true) {
    if (offset + block > tar.length) {
      throw new Error('truncated archive');
    }
    if (isZeroBlock(tar, offset)) {
      break; // end of archive
    }
    const h = offset;
    if (++entries > limits.maxEntries) {
      throw new Error(`too many entries (max ${limits.maxEntries})`);
    }
    const magic = tar.subarray(offset + 257, offset + 262).toString('ascii');
    if (magic !== 'ustar') {
      throw new Error('not a ustar archive');
    }
    const stored = readOctal(tar, offset + 148, 8, 'checksum');
    if (stored !== checksumOf(tar, offset)) {
      throw new Error('header checksum mismatch');
    }
    const size = readOctal(tar, offset + 124, 12, 'size');
    const type = String.fromCharCode(tar[offset + 156] || 0x30);
    const dataStart = offset + block;
    const dataEnd = dataStart + size;
    if (dataEnd > tar.length) {
      throw new Error('truncated archive');
    }
    offset = dataStart + Math.ceil(size / block) * block;

    if (type === 'x') {
      if (pax || size > 64 * 1024) {
        throw new Error('invalid pax header');
      }
      pax = parsePax(tar.subarray(dataStart, dataEnd));
      const unsupported = Object.keys(pax).filter(k => !['path', 'mtime', 'atime', 'ctime', 'comment', 'uid', 'gid', 'uname', 'gname'].includes(k));
      if (unsupported.length > 0) {
        throw new Error(`unsupported pax key: ${unsupported[0].slice(0, 40)}`);
      }
      continue;
    }
    if (type !== '0' && type !== '5') {
      const kinds: Record<string, string> = {
        '1': 'hardlink', '2': 'symlink', '3': 'character device', '4': 'block device', '6': 'fifo', '7': 'contiguous file',
        'L': 'GNU long name', 'K': 'GNU long link', 'g': 'global pax header',
      };
      throw new Error(`${kinds[type] ?? 'unsupported entry type'} refused`);
    }

    const name = readString(tar, h, 100);
    const prefix = readString(tar, h + 345, 155);
    const fullPath = pax?.path ?? (prefix ? `${prefix}/${name}` : name);
    pax = undefined;
    const segs = checkArchivePath(fullPath, limits.maxPathLength);
    if (root === undefined) {
      root = segs[0];
    } else if (segs[0] !== root) {
      throw new Error('entries must share one root directory');
    }
    if (type === '5') {
      if (size !== 0) {
        throw new Error('invalid directory entry');
      }
      continue;
    }
    if (segs.length < 2) {
      throw new Error('file outside the root directory refused');
    }
    if (size > limits.maxFileBytes) {
      throw new Error(`file too large: ${fullPath.slice(0, 80)}`);
    }
    total += size;
    if (total > limits.maxTotalBytes) {
      throw new Error(`archive too large (max ${limits.maxTotalBytes} bytes)`);
    }
    const rel = segs.slice(1).join('/');
    // a later entry with the same path (tar's "last one wins"), or one differing only in case, is refused
    const lower = rel.toLowerCase();
    if (seenLower.has(lower)) {
      throw new Error(`duplicate path refused: ${rel.slice(0, 80)}`);
    }
    // a file can't also be a directory of another file (a/b and a/b/c)
    for (let i = 1; i < segs.length - 1; i++) {
      if (seenLower.has(segs.slice(1, i + 1).join('/').toLowerCase())) {
        throw new Error(`path conflict refused: ${rel.slice(0, 80)}`);
      }
    }
    for (const existing of seenLower) {
      if (existing.startsWith(`${lower}/`)) {
        throw new Error(`path conflict refused: ${rel.slice(0, 80)}`);
      }
    }
    seenLower.add(lower);
    files.set(rel, Buffer.from(tar.subarray(dataStart, dataEnd)));
  }
  if (pax) {
    throw new Error('dangling pax header');
  }
  return files;
}
