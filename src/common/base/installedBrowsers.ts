/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * A web browser found on this computer. The Link Opener runs
 * `path` with `[...args, url]` (macOS: `open path --args url`).
 */
export interface InstalledBrowser {
  name: string;
  path: string;
  args: string[];
}

/** the executable of a Windows command line: `"C:\a b\x.exe" -arg` or `C:\x.exe -arg` */
export function exeFromWindowsCommand(command: string): string {
  const c = command.trim();
  if (c.startsWith('"')) {
    const end = c.indexOf('"', 1);
    return end > 1 ? c.slice(1, end) : '';
  }
  const m = /^(.*?\.exe)(\s|$)/i.exec(c);
  return m ? m[1] : c.split(/\s+/)[0] ?? '';
}

/**
 * Windows: parses `reg query <...>\Clients\StartMenuInternet /s`, where
 * every browser registers itself (its display name is the key's default
 * value, its executable the default value of `shell\open\command`).
 * The default value's label is localized ("(Default)", "(Padrão)"...),
 * so any "(...)" value name counts.
 */
export function parseWindowsStartMenuInternet(regOutput: string): InstalledBrowser[] {
  const names = new Map<string, string>();
  const commands = new Map<string, string>();
  let key = '';
  for (const rawLine of regOutput.split(/\r?\n/)) {
    if (/^HKEY_/i.test(rawLine)) {
      key = rawLine.trim();
      continue;
    }
    const m = /^\s+(\(.*?\))\s{4}(REG_\w+)\s{4}(.*)$/.exec(rawLine);
    if (!m || !key) {
      continue;
    }
    const value = m[3].trim();
    const cmd = /^(.*\\StartMenuInternet\\[^\\]+)\\shell\\open\\command$/i.exec(key);
    if (cmd) {
      commands.set(cmd[1].toLowerCase(), value);
    } else if (/\\StartMenuInternet\\[^\\]+$/i.test(key)) {
      names.set(key.toLowerCase(), value);
    }
  }
  const out: InstalledBrowser[] = [];
  commands.forEach((command, k) => {
    const exe = exeFromWindowsCommand(command);
    if (exe) {
      const fallbackName = k.slice(k.lastIndexOf('\\') + 1);
      out.push({ name: names.get(k) || fallbackName, path: exe, args: [] });
    }
  });
  return out;
}

/** Linux: a parsed `[Desktop Entry]` of a .desktop file, if it is a web browser */
export interface DesktopBrowserEntry {
  name: string;
  /** the Exec line split into words, field codes (%u, %U...) removed */
  exec: string[];
}

/** splits a .desktop Exec value (double-quoted words allowed) and drops %-field codes */
export function splitDesktopExec(exec: string): string[] {
  const words: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(exec)) !== null) {
    const w = m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2];
    if (/^%[a-zA-Z]$/.test(w)) {
      continue;
    }
    words.push(w.replace(/%%/g, '%'));
  }
  return words;
}

/**
 * Linux: reads a .desktop file and returns its entry when it is a visible
 * application handling http(s) links or in the WebBrowser category.
 */
export function parseDesktopBrowserEntry(text: string): DesktopBrowserEntry | null {
  const fields = new Map<string, string>();
  let inMain = false;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith('[')) {
      inMain = t === '[Desktop Entry]';
      continue;
    }
    if (!inMain || t === '' || t.startsWith('#')) {
      continue;
    }
    const eq = t.indexOf('=');
    if (eq > 0) {
      const k = t.slice(0, eq).trim();
      if (!fields.has(k)) {
        fields.set(k, t.slice(eq + 1).trim());
      }
    }
  }
  if ((fields.get('Type') ?? 'Application') !== 'Application' || fields.get('NoDisplay') === 'true' || fields.get('Hidden') === 'true') {
    return null;
  }
  const mime = (fields.get('MimeType') ?? '').split(';');
  const categories = (fields.get('Categories') ?? '').split(';');
  if (!mime.includes('x-scheme-handler/http') && !mime.includes('x-scheme-handler/https') && !categories.includes('WebBrowser')) {
    return null;
  }
  const name = fields.get('Name') ?? '';
  const exec = splitDesktopExec(fields.get('Exec') ?? '');
  return name !== '' && exec.length > 0 ? { name, exec } : null;
}

/** macOS: the browsers looked for in /Applications and ~/Applications */
export const macBrowserApps: readonly string[] = [
  'Safari', 'Google Chrome', 'Google Chrome Beta', 'Google Chrome Canary', 'Chromium', 'Firefox',
  'Firefox Developer Edition', 'Firefox Nightly', 'Microsoft Edge', 'Brave Browser', 'Opera', 'Opera GX',
  'Vivaldi', 'Arc', 'Orion', 'Zen', 'Zen Browser', 'Tor Browser', 'LibreWolf', 'Waterfox', 'Yandex', 'Sidekick', 'DuckDuckGo',
];

/** removes entries with the same executable (and arguments), keeping the first; sorted by name */
export function dedupeBrowsers(list: InstalledBrowser[], caseInsensitivePaths: boolean): InstalledBrowser[] {
  const seen = new Set<string>();
  const out: InstalledBrowser[] = [];
  for (const b of list) {
    const k = JSON.stringify([caseInsensitivePaths ? b.path.toLowerCase() : b.path, b.args]);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(b);
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
