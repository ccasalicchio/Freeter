/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { SnippetTempFilesProvider } from '@/application/interfaces/snippetTempFilesProvider';
import { snippetTempFileNamePattern } from '@/base/snippetRunner';

/**
 * Snippet temp files in `dir`, an app-owned directory (the composition root
 * picks a per-user one; never a shared /tmp). POSIX: the directory is 0700
 * and must be a real directory (no symlink), files are 0600 and created
 * exclusively (`wx`); on Windows the per-user temp dir's ACL already keeps
 * other users out. Errors carry paths only, never the code.
 */
export function createSnippetTempFilesProvider(dir: string, isWin = process.platform === 'win32'): SnippetTempFilesProvider {
  async function ensureDir(): Promise<void> {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const st = await fs.lstat(dir);
    if (!st.isDirectory() || st.isSymbolicLink()) {
      throw new Error(`snippet temp path is not a directory: ${dir}`);
    }
    if (!isWin) {
      // mkdir's mode applies only when it creates the directory
      await fs.chmod(dir, 0o700);
    }
  }

  return {
    write: async (code, ext) => {
      if (!/^[a-z0-9]{1,10}$/.test(ext)) {
        throw new Error('invalid snippet file extension');
      }
      await ensureDir();
      const fileName = `snippet_${randomBytes(16).toString('hex')}.${ext}`;
      // Windows PowerShell 5.1 reads BOM-less files as ANSI
      const content = ext === 'ps1' ? `\uFEFF${code}` : code;
      await fs.writeFile(join(dir, fileName), content, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      return { dir, fileName };
    },
    remove: async ({ fileName }) => {
      if (!snippetTempFileNamePattern.test(fileName)) {
        return;
      }
      try {
        await fs.unlink(join(dir, fileName));
      } catch {
        // already gone, or still open by an interpreter (Windows)
      }
    },
    cleanup: async maxAgeMs => {
      let names: string[];
      try {
        names = await fs.readdir(dir);
      } catch {
        return 0;
      }
      const cutoff = Date.now() - maxAgeMs;
      let removed = 0;
      for (const name of names) {
        if (!snippetTempFileNamePattern.test(name)) {
          continue;
        }
        const file = join(dir, name);
        try {
          const st = await fs.lstat(file);
          if (st.isFile() && (maxAgeMs <= 0 || st.mtimeMs <= cutoff)) {
            await fs.unlink(file);
            removed++;
          }
        } catch {
          // gone meanwhile, or still open by a running interpreter (Windows): next sweep
        }
      }
      return removed;
    }
  };
}
