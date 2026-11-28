/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mkdtemp, readFile, readdir, rm, stat, utimes, writeFile, symlink, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSnippetTempFilesProvider } from '@/infra/snippetTempFiles/snippetTempFiles';
import { snippetTempFileNamePattern } from '@/base/snippetRunner';

const isWin = process.platform === 'win32';
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'freeter-snippet-test-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('snippetTempFilesProvider', () => {
  it('should create the app-owned dir and write the code into a new randomly named file', async () => {
    const dir = join(root, 'nested', 'snippet-runs');
    const provider = createSnippetTempFilesProvider(dir);
    const code = 'print("héllo")\n" & | % ^ $(x)';

    const a = await provider.write(code, 'py');
    const b = await provider.write(code, 'py');

    expect(a.dir).toBe(dir);
    expect(a.fileName).toMatch(snippetTempFileNamePattern);
    expect(a.fileName).toMatch(/\.py$/);
    expect(b.fileName).not.toBe(a.fileName);
    expect(await readFile(join(dir, a.fileName), 'utf8')).toBe(code);
  });

  it('should prefix PowerShell files with a UTF-8 BOM', async () => {
    const provider = createSnippetTempFilesProvider(root);

    const f = await provider.write('Write-Host "é"', 'ps1');

    expect(await readFile(join(root, f.fileName), 'utf8')).toBe('﻿Write-Host "é"');
  });

  (isWin ? it.skip : it)('should keep the dir 0700 and the files 0600 (POSIX)', async () => {
    const dir = join(root, 'runs');
    await mkdir(dir, { mode: 0o755 });
    const provider = createSnippetTempFilesProvider(dir, false);

    const f = await provider.write('echo 1', 'sh');

    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    expect((await stat(join(dir, f.fileName))).mode & 0o777).toBe(0o600);
  });

  (isWin ? it.skip : it)('should refuse a symlinked temp dir (POSIX)', async () => {
    const target = join(root, 'elsewhere');
    await mkdir(target);
    const dir = join(root, 'link');
    await symlink(target, dir);
    const provider = createSnippetTempFilesProvider(dir, false);

    await expect(provider.write('echo 1', 'sh')).rejects.toThrow(/not a directory/);
    expect(await readdir(target)).toEqual([]);
  });

  it('should refuse an extension that is not plain [a-z0-9]', async () => {
    const provider = createSnippetTempFilesProvider(root);

    await expect(provider.write('x', '../evil')).rejects.toThrow();
    await expect(provider.write('x', 'py&calc')).rejects.toThrow();
    expect(await readdir(root)).toEqual([]);
  });

  it('cleanup should delete only snippet files older than the max age', async () => {
    const provider = createSnippetTempFilesProvider(root);
    const old = await provider.write('old', 'py');
    const fresh = await provider.write('fresh', 'py');
    await writeFile(join(root, 'not-a-snippet.py'), 'keep');
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await utimes(join(root, old.fileName), twoHoursAgo, twoHoursAgo);
    await utimes(join(root, 'not-a-snippet.py'), twoHoursAgo, twoHoursAgo);

    expect(await provider.cleanup(60 * 60 * 1000)).toBe(1);

    expect((await readdir(root)).sort()).toEqual([fresh.fileName, 'not-a-snippet.py'].sort());
  });

  it('cleanup with max age 0 (app start) should delete every snippet file', async () => {
    const provider = createSnippetTempFilesProvider(root);
    await provider.write('a', 'py');
    await provider.write('b', 'js');

    expect(await provider.cleanup(0)).toBe(2);
    expect(await readdir(root)).toEqual([]);
  });

  it('cleanup should do nothing when the dir does not exist yet', async () => {
    expect(await createSnippetTempFilesProvider(join(root, 'missing')).cleanup(0)).toBe(0);
  });

  it('remove should delete one snippet file and ignore names that are not snippet files', async () => {
    const provider = createSnippetTempFilesProvider(root);
    const f = await provider.write('a', 'py');
    await writeFile(join(root, 'other.txt'), 'keep');

    await provider.remove(f);
    await provider.remove({ dir: root, fileName: 'other.txt' });
    await provider.remove(f);

    expect(await readdir(root)).toEqual(['other.txt']);
  });
});
