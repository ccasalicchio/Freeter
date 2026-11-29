/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { checkArchivePath, readTar, tarLimits } from '@/infra/pluginProvider/tarReader';
import { makeTar, paxData, TarEntry } from '@utils/tarball';

const ok = (entries: TarEntry[]) => readTar(makeTar(entries));
const refused = (entries: TarEntry[]) => () => readTar(makeTar(entries));

describe('readTar()', () => {
  it('should read a real `npm pack` tarball (node-tar output) of the http-status example', () => {
    const tgz = readFileSync(resolve(__dirname, 'fixtures/freeter-plugin-http-status-1.0.0.tgz'));
    const files = readTar(gunzipSync(tgz));
    expect([...files.keys()].sort()).toEqual(['index.js', 'package.json']);
    expect(JSON.parse(files.get('package.json')!.toString('utf8')).freeterWidget.typeId).toBe('io.freeter.example.http-status');
  })

  it('should read an npm-style archive, stripping the root directory', () => {
    const files = ok([
      { path: 'package/', type: '5' },
      { path: 'package/package.json', data: '{"name":"x"}' },
      { path: 'package/dist/index.js', data: 'var a = 1;' },
    ]);
    expect([...files.keys()]).toEqual(['package.json', 'dist/index.js']);
    expect(files.get('dist/index.js')?.toString()).toBe('var a = 1;');
  })

  it('should join the ustar prefix and honour a PAX path', () => {
    const files = ok([
      { path: 'index.js', prefix: 'package/lib', data: 'a' },
      { path: 'PaxHeader', type: 'x', data: paxData({ path: 'package/long/' + 'n'.repeat(120) + '.js', mtime: '1' }) },
      { path: 'package/ignored.js', data: 'b' },
    ]);
    expect([...files.keys()]).toEqual(['lib/index.js', 'long/' + 'n'.repeat(120) + '.js']);
  })

  it.each([
    ['a parent-dir traversal', 'package/../../evil.js'],
    ['a traversal in the middle', 'package/a/../../b.js'],
    ['an absolute path', '/etc/passwd'],
    ['a drive letter', 'C:/Windows/evil.js'],
    ['a backslash path', 'package\\..\\evil.js'],
    ['an NTFS alternate data stream', 'package/index.js:stream'],
    ['a Windows device name', 'package/CON'],
    ['a Windows device name with extension', 'package/nul.txt'],
    ['a trailing dot', 'package/index.js.'],
    ['a trailing space', 'package/index.js '],
    ['a dot segment', 'package/./index.js'],
    ['an empty segment', 'package//index.js'],
    ['a control character', 'package/a\u0001.js'],
  ])('should refuse %s', (_name, path) => {
    expect(refused([{ path, data: 'x' }])).toThrow(/refused|invalid/);
  })

  it('should refuse a traversal hidden in a PAX path', () => {
    expect(refused([{ path: 'PaxHeader', type: 'x', data: paxData({ path: 'package/../../evil.js' }) }, { path: 'package/a.js', data: 'x' }])).toThrow(/unsafe path/);
  })

  it.each([
    ['symlink', '2'], ['hardlink', '1'], ['character device', '3'], ['block device', '4'], ['fifo', '6'],
    ['GNU long name', 'L'], ['GNU long link', 'K'], ['global pax header', 'g'],
  ])('should refuse a %s entry', (kind, type) => {
    expect(refused([{ path: 'package/package.json', data: '{}' }, { path: 'package/link', type, linkname: '/etc/passwd' }])).toThrow(new RegExp(`${kind} refused`));
  })

  it('should refuse files outside one common root, and files at the root level', () => {
    expect(refused([{ path: 'package/a.js', data: 'x' }, { path: 'other/b.js', data: 'x' }])).toThrow(/one root directory/);
    expect(refused([{ path: 'a.js', data: 'x' }])).toThrow(/outside the root/);
  })

  it('should refuse duplicates, case-insensitive collisions and file/dir conflicts', () => {
    expect(refused([{ path: 'package/a.js', data: '1' }, { path: 'package/a.js', data: '2' }])).toThrow(/duplicate/);
    expect(refused([{ path: 'package/Index.js', data: '1' }, { path: 'package/index.JS', data: '2' }])).toThrow(/duplicate/);
    expect(refused([{ path: 'package/a', data: '1' }, { path: 'package/a/b.js', data: '2' }])).toThrow(/conflict/);
    expect(refused([{ path: 'package/a/b.js', data: '2' }, { path: 'package/A', data: '1' }])).toThrow(/conflict/);
  })

  it('should cap the file size, the total size and the number of entries', () => {
    const limits = { ...tarLimits, maxFileBytes: 10, maxTotalBytes: 15, maxEntries: 3 };
    expect(() => readTar(makeTar([{ path: 'package/a', data: 'x'.repeat(11) }]), limits)).toThrow(/file too large/);
    expect(() => readTar(makeTar([{ path: 'package/a', data: 'x'.repeat(8) }, { path: 'package/b', data: 'x'.repeat(8) }]), limits)).toThrow(/archive too large/);
    expect(() => readTar(makeTar(['a', 'b', 'c', 'd'].map(n => ({ path: `package/${n}`, data: '' }))), limits)).toThrow(/too many entries/);
  })

  it('should refuse a base-256 or malformed size, and a size beyond the archive', () => {
    const b256 = Buffer.alloc(12);
    b256[0] = 0x80;
    b256[11] = 1;
    expect(refused([{ path: 'package/a', data: 'x', rawSize: b256 }])).toThrow(/base-256/);
    expect(refused([{ path: 'package/a', data: 'x', rawSize: Buffer.from('9999999999\0\0') }])).toThrow(/invalid size/);
    expect(refused([{ path: 'package/a', data: 'x', rawSize: Buffer.from('77777777777\0') }])).toThrow(/truncated/);
  })

  it('should refuse a bad header checksum, a non-ustar header and a truncated archive', () => {
    expect(refused([{ path: 'package/a', data: 'x', badChecksum: true }])).toThrow(/checksum/);
    const tar = makeTar([{ path: 'package/a', data: 'x' }]);
    const notUstar = Buffer.from(tar);
    notUstar.write('xxxxx', 257);
    expect(() => readTar(notUstar)).toThrow(/not a ustar/);
    expect(() => readTar(tar.subarray(0, 700))).toThrow(/truncated/);
  })

  it('should refuse unsupported PAX keys (e.g. size overrides) and a dangling PAX header', () => {
    expect(refused([{ path: 'P', type: 'x', data: paxData({ size: '99999999' }) }, { path: 'package/a', data: 'x' }])).toThrow(/unsupported pax key: size/);
    expect(refused([{ path: 'P', type: 'x', data: paxData({ path: 'package/a' }) }])).toThrow(/dangling/);
    expect(refused([{ path: 'P', type: 'x', data: Buffer.from('garbage') }, { path: 'package/a', data: 'x' }])).toThrow(/invalid pax/);
  })
})

describe('checkArchivePath()', () => {
  it('should accept normal relative paths and refuse long ones', () => {
    expect(checkArchivePath('package/dist/index.js')).toEqual(['package', 'dist', 'index.js']);
    expect(() => checkArchivePath(`package/${'a'.repeat(300)}`)).toThrow(/length/);
  })
})
