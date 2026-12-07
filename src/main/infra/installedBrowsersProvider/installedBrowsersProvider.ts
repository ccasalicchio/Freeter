/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { execFile } from 'node:child_process';
import { access, readdir, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { InstalledBrowsersProvider } from '@/application/interfaces/installedBrowsersProvider';
import { InstalledBrowser, dedupeBrowsers, macBrowserApps, parseDesktopBrowserEntry, parseWindowsStartMenuInternet } from '@common/base/installedBrowsers';

async function exists(p: string, mode = constants.F_OK): Promise<boolean> {
  try {
    await access(p, mode);
    return true;
  } catch {
    return false;
  }
}

function regQuery(key: string): Promise<string> {
  return new Promise(resolve => {
    execFile('reg', ['query', key, '/s'], { windowsHide: true, timeout: 10000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? '' : stdout);
    });
  });
}

/** Windows: every browser registers under Clients\StartMenuInternet (machine-wide, per-user, 32-bit) */
async function listWindows(): Promise<InstalledBrowser[]> {
  const keys = [
    'HKLM\\SOFTWARE\\Clients\\StartMenuInternet',
    'HKCU\\SOFTWARE\\Clients\\StartMenuInternet',
    'HKLM\\SOFTWARE\\WOW6432Node\\Clients\\StartMenuInternet',
  ];
  const outputs = await Promise.all(keys.map(regQuery));
  const found = outputs.flatMap(parseWindowsStartMenuInternet);
  const present = await Promise.all(found.map(b => exists(b.path)));
  return dedupeBrowsers(found.filter((_b, i) => present[i]), true);
}

/** macOS: the known browsers in /Applications or ~/Applications */
async function listMac(): Promise<InstalledBrowser[]> {
  const dirs = ['/Applications', path.join(homedir(), 'Applications')];
  const out: InstalledBrowser[] = [];
  for (const name of macBrowserApps) {
    for (const dir of dirs) {
      const app = path.join(dir, `${name}.app`);
      if (await exists(app)) {
        out.push({ name, path: app, args: [] });
        break;
      }
    }
  }
  return dedupeBrowsers(out, false);
}

async function whichOnPath(cmd: string): Promise<string> {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (dir !== '') {
      const p = path.join(dir, cmd);
      if (await exists(p, constants.X_OK)) {
        return p;
      }
    }
  }
  return '';
}

/** Linux: .desktop entries for http(s) links or in the WebBrowser category (incl. Flatpak and Snap exports) */
async function listLinux(): Promise<InstalledBrowser[]> {
  const home = homedir();
  const dataDirs = [
    process.env.XDG_DATA_HOME || path.join(home, '.local/share'),
    ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'),
    path.join(home, '.local/share/flatpak/exports/share'),
    '/var/lib/flatpak/exports/share',
  ];
  const appDirs = [...new Set([...dataDirs.filter(d => d !== '').map(d => path.join(d, 'applications')), '/var/lib/snapd/desktop/applications'])];
  const out: InstalledBrowser[] = [];
  const seenFiles = new Set<string>();
  for (const dir of appDirs) {
    let files: string[];
    try {
      files = await readdir(dir);
    } catch {
      continue;
    }
    for (const file of files) {
      // the first data dir wins for a desktop file id (user entries override system ones)
      if (!file.endsWith('.desktop') || seenFiles.has(file)) {
        continue;
      }
      seenFiles.add(file);
      let text: string;
      try {
        text = await readFile(path.join(dir, file), 'utf8');
      } catch {
        continue;
      }
      const entry = parseDesktopBrowserEntry(text);
      if (!entry) {
        continue;
      }
      const [cmd, ...args] = entry.exec;
      const exe = path.isAbsolute(cmd) ? (await exists(cmd, constants.X_OK) ? cmd : '') : await whichOnPath(cmd);
      if (exe) {
        out.push({ name: entry.name, path: exe, args });
      }
    }
  }
  return dedupeBrowsers(out, false);
}

export function createInstalledBrowsersProvider(): InstalledBrowsersProvider {
  return {
    list: async () => {
      try {
        switch (process.platform) {
          case 'win32': return await listWindows();
          case 'darwin': return await listMac();
          case 'linux': return await listLinux();
          default: return [];
        }
      } catch {
        return [];
      }
    }
  };
}
