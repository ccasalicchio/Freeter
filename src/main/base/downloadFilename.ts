/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Download file-name handling. A page picks the suggested file name, so it is
 * hostile input: it must never be able to name a path, a device or a
 * misleading extension.
 */

import { isAbsolute, relative, resolve, sep } from 'node:path';

const fallbackName = 'download';
const maxNameLength = 150;

// chars that are illegal in Windows file names (path separators included)
const reIllegal = /[<>:"/\\|?*]/g;
// C0/C1 controls and DEL
// eslint-disable-next-line no-control-regex
const reControl = /[\u0000-\u001f\u007f-\u009f]/g;
// zero-width chars, bidi overrides/isolates and BOM: used to fake extensions (e.g. "txt.exe" shown as "exe.txt")
const reInvisible = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
// Windows device names, with or without an extension (superscript digits count too)
const reReserved = /^(con|prn|aux|nul|clock\$|conin\$|conout\$|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(\..*)?$/i;

/** Turns a page-suggested file name into a safe single path segment. Never returns '', '.' or '..'. */
export function sanitizeDownloadFilename(suggested: unknown): string {
  let name = typeof suggested === 'string' ? suggested : '';
  name = name.normalize('NFC').replace(reControl, '').replace(reInvisible, '');
  // keep only the last path segment, whatever separator style was used
  const segments = name.split(/[/\\]/).filter(s => s.trim() !== '');
  name = segments.length ? segments[segments.length - 1] : '';
  name = name.replace(reIllegal, '_');
  // Windows drops trailing dots and spaces; leading spaces are never useful
  name = name.replace(/^\s+/, '').replace(/[. ]+$/, '');
  if (/^\.*$/.test(name)) {
    return fallbackName;
  }
  if (reReserved.test(name)) {
    name = `_${name}`;
  }
  if (name.length > maxNameLength) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot <= 20 ? name.slice(dot) : '';
    name = name.slice(0, maxNameLength - ext.length) + ext;
    name = name.replace(/[. ]+$/, '');
  }
  return name || fallbackName;
}

/** `name.ext` -> `name (1).ext`, `name (2).ext`... until `isTaken` says the name is free. */
export function uniqueDownloadName(name: string, isTaken: (name: string) => boolean): string {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let i = 1; isTaken(candidate) && i < 10000; i++) {
    candidate = `${base} (${i})${ext}`;
  }
  return candidate;
}

/**
 * Resolves `name` against `dir`. Returns null unless the result is a direct
 * child of `dir` (no separators, no `..`, no absolute path, no drive switch).
 */
export function resolveInsideDir(dir: string, name: string): string | null {
  if (!name || name === '.' || name === '..' || /[/\\]/.test(name) || isAbsolute(name)) {
    return null;
  }
  const base = resolve(dir);
  const full = resolve(base, name);
  const rel = relative(base, full);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || rel.includes(sep)) {
    return null;
  }
  return full;
}
