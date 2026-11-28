/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { buildSnippetRunCommand, quotePosixShellArg, snippetTempFileNamePattern } from '@/base/snippetRunner';
import { posixShellWords } from './posixShellWords';

const fileName = `snippet_${'0123456789abcdef'.repeat(2)}.py`;

const hostileDirs = [
  'C:\\Users\\A&B|C^D%PATH%E"F\'G\\AppData\\Local\\Temp\\freeter3-snippets',
  '/home/a b/$(touch pwned)/`id`/x;y|z&w/\'q\'/"d"/%PATH%/^/.config/freeter3/snippet-runs',
];

describe('buildSnippetRunCommand()', () => {
  it.each(['win32', 'linux'] as const)('on %s should put only the bare file name in the line and the dir in cwd', os => {
    for (const dir of hostileDirs) {
      expect(buildSnippetRunCommand(os, 'python', dir, fileName)).toEqual({ cmdLine: `python ${fileName}`, cwd: dir });
    }
  });

  it('on darwin should single-quote the absolute path and pass no cwd', () => {
    for (const dir of hostileDirs) {
      const res = buildSnippetRunCommand('darwin', 'python3 -u', dir, fileName);
      if ('error' in res) {
        throw new Error(res.error);
      }
      expect(res.cwd).toBeUndefined();
      expect(posixShellWords(res.cmdLine)).toEqual(['python3', '-u', `${dir}/${fileName}`]);
    }
  });

  it('on darwin should join a dir with a trailing slash cleanly', () => {
    expect(buildSnippetRunCommand('darwin', 'bash', '/Users/me/Library/Application Support/freeter3/snippet-runs/', fileName))
      .toEqual({ cmdLine: `bash '/Users/me/Library/Application Support/freeter3/snippet-runs/${fileName}'` });
  });

  it('should keep the user\'s interpreter command verbatim (trimmed)', () => {
    expect(buildSnippetRunCommand('win32', '  "C:\\Program Files\\Python312\\python.exe" -X utf8 ', 'C:\\t', fileName))
      .toEqual({ cmdLine: `"C:\\Program Files\\Python312\\python.exe" -X utf8 ${fileName}`, cwd: 'C:\\t' });
  });

  it.each([
    ['a file name with a path', `../${fileName}`],
    ['a file name with metacharacters', 'snippet_0123456789abcdef0123456789abcdef.py&calc'],
    ['a short random part', 'snippet_0123.py'],
    ['a dotted extension', `snippet_${'a'.repeat(32)}.tar.gz`],
  ])('should refuse %s', (_name, name) => {
    expect(snippetTempFileNamePattern.test(name)).toBe(false);
    for (const os of ['win32', 'linux', 'darwin'] as const) {
      expect(buildSnippetRunCommand(os, 'python', '/tmp/x', name)).toHaveProperty('error');
    }
  });

  it.each([
    ['an empty interpreter', '   ', '/d'],
    ['a multi-line interpreter', 'python\r\ncalc', '/d'],
    ['a NUL in the interpreter', 'python\0', '/d'],
    ['a line break in the dir', 'python', '/d\n/e'],
    ['an empty dir', 'python', ''],
  ])('should refuse %s', (_name, interpreter, dir) => {
    for (const os of ['win32', 'linux', 'darwin'] as const) {
      expect(buildSnippetRunCommand(os, interpreter, dir, fileName)).toHaveProperty('error');
    }
  });

  it('on win32 should refuse a UNC temp dir (cmd.exe can\'t start there)', () => {
    expect(buildSnippetRunCommand('win32', 'python', '\\\\server\\share\\AppData', fileName)).toHaveProperty('error');
    expect(buildSnippetRunCommand('win32', 'python', '//server/share/AppData', fileName)).toHaveProperty('error');
  });
});

describe('quotePosixShellArg()', () => {
  it.each([
    'plain', 'with space', "it's", "''", '$(rm -rf ~)', '`id`', 'a;b|c&d', '"dq"', 'back\\slash', '%PATH%^', '!event', '*?[glob]',
  ])('should round-trip %j through POSIX shell word splitting', arg => {
    expect(posixShellWords(`cmd ${quotePosixShellArg(arg)}`)).toEqual(['cmd', arg]);
  });
});
