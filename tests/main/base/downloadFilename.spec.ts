/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { join, resolve } from 'node:path';
import { resolveInsideDir, sanitizeDownloadFilename, uniqueDownloadName } from '@/base/downloadFilename';

describe('sanitizeDownloadFilename()', () => {
  it('should keep an ordinary name', () => {
    expect(sanitizeDownloadFilename('report 2024.pdf')).toBe('report 2024.pdf');
  })
  it.each([
    ['../../evil.exe', 'evil.exe'],
    ['..\\..\\Windows\\System32\\evil.dll', 'evil.dll'],
    ['/etc/passwd', 'passwd'],
    ['C:\\Users\\x\\file.txt', 'file.txt'],
    ['a/b\\c/d.txt', 'd.txt'],
    ['dir/', 'dir'],
  ])('should drop path parts of %j', (input, expected) => {
    expect(sanitizeDownloadFilename(input)).toBe(expected);
  })
  it.each(['', '.', '..', '...', ' ', '. . .', '/', '\\', '../..', '../'])('should fall back to "download" for %j', (input) => {
    expect(sanitizeDownloadFilename(input)).toBe('download');
  })
  it.each([undefined, null, 42, {}, ['a']])('should fall back to "download" for non-string %j', (input) => {
    expect(sanitizeDownloadFilename(input)).toBe('download');
  })
  it.each(['CON', 'con', 'PRN', 'AUX', 'NUL', 'COM1', 'com9', 'LPT1', 'lpt9', 'CON.txt', 'nul.tar.gz', 'COM1.exe', 'COM\u00b9', 'CONIN$'])('should neutralize reserved Windows name %j', (input) => {
    const out = sanitizeDownloadFilename(input);
    expect(out).toBe(`_${input}`);
  })
  it('should not touch names that merely start with a reserved word', () => {
    expect(sanitizeDownloadFilename('console.log')).toBe('console.log');
    expect(sanitizeDownloadFilename('COM10.txt')).toBe('COM10.txt');
  })
  it('should replace characters illegal on Windows, alternate data streams included', () => {
    expect(sanitizeDownloadFilename('a<b>c:d"e|f?g*h.txt')).toBe('a_b_c_d_e_f_g_h.txt');
    expect(sanitizeDownloadFilename('file.txt:hidden.exe')).toBe('file.txt_hidden.exe');
  })
  it('should strip control chars, NUL included', () => {
    expect(sanitizeDownloadFilename('a\u0000b\u0007c\nd\te.txt')).toBe('abcde.txt');
  })
  it('should strip bidi overrides and zero-width chars used for extension spoofing', () => {
    expect(sanitizeDownloadFilename('invoice\u202Etxt.exe')).toBe('invoicetxt.exe');
    expect(sanitizeDownloadFilename('a\u200Bb\uFEFFc.txt')).toBe('abc.txt');
  })
  it('should strip trailing dots and spaces, which Windows silently drops', () => {
    expect(sanitizeDownloadFilename('evil.exe. . ')).toBe('evil.exe');
    expect(sanitizeDownloadFilename('  lead.txt')).toBe('lead.txt');
  })
  it('should keep hidden-file style names that are not only dots', () => {
    expect(sanitizeDownloadFilename('.gitignore')).toBe('.gitignore');
  })
  it('should cap the length and keep the extension', () => {
    const out = sanitizeDownloadFilename('a'.repeat(500) + '.pdf');
    expect(out.length).toBeLessThanOrEqual(150);
    expect(out.endsWith('.pdf')).toBe(true);
  })
  it('should never return a name that resolves outside a directory', () => {
    const dir = resolve('dl-dir');
    const hostile = ['../x', '..\\x', '....//x', '/abs', 'C:\\abs', '..', '%2e%2e/x', 'a/../../b', '\u202E../x'];
    for (const h of hostile) {
      const name = sanitizeDownloadFilename(h);
      expect(resolveInsideDir(dir, name)).not.toBeNull();
      expect(resolveInsideDir(dir, name)).toBe(join(dir, name));
    }
  })
})

describe('uniqueDownloadName()', () => {
  it('should return the name as is, when it is free', () => {
    expect(uniqueDownloadName('a.txt', () => false)).toBe('a.txt');
  })
  it('should add a counter before the extension', () => {
    const taken = new Set(['a.txt', 'a (1).txt']);
    expect(uniqueDownloadName('a.txt', n => taken.has(n))).toBe('a (2).txt');
  })
  it('should handle names without an extension and dot-files', () => {
    expect(uniqueDownloadName('README', n => n === 'README')).toBe('README (1)');
    expect(uniqueDownloadName('.env', n => n === '.env')).toBe('.env (1)');
  })
})

describe('resolveInsideDir()', () => {
  const dir = resolve('some', 'downloads');
  it('should resolve a plain name to a direct child', () => {
    expect(resolveInsideDir(dir, 'a.txt')).toBe(join(dir, 'a.txt'));
  })
  it.each(['', '.', '..', '../a', '..\\a', 'a/b', 'a\\b', '/etc/passwd', 'C:\\x', 'C:/x', '\\\\server\\share\\x', 'sub/../../x'])('should refuse %j', (name) => {
    expect(resolveInsideDir(dir, name)).toBeNull();
  })
  it('should allow a name starting with two dots that is not a parent reference', () => {
    expect(resolveInsideDir(dir, '..hidden')).toBe(join(dir, '..hidden'));
  })
})
