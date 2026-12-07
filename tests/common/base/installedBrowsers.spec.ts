/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { dedupeBrowsers, exeFromWindowsCommand, parseDesktopBrowserEntry, parseWindowsStartMenuInternet, splitDesktopExec } from '@common/base/installedBrowsers';

const regOutput = [
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Google Chrome',
  '    (Default)    REG_SZ    Google Chrome',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Google Chrome\\Capabilities',
  '    ApplicationName    REG_SZ    Google Chrome',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Google Chrome\\DefaultIcon',
  '    (Default)    REG_SZ    C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe,0',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Google Chrome\\shell\\open\\command',
  '    (Default)    REG_SZ    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Firefox-308046B0AF4A39CB',
  '    (Padrão)    REG_SZ    Mozilla Firefox',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\Firefox-308046B0AF4A39CB\\shell\\open\\command',
  '    (Padrão)    REG_SZ    "C:\\Program Files\\Mozilla Firefox\\firefox.exe" -osint',
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet\\IEXPLORE.EXE\\shell\\open\\command',
  '    (Default)    REG_SZ    C:\\Program Files\\Internet Explorer\\iexplore.exe',
  '',
].join('\r\n');

describe('installedBrowsers', () => {
  it('reads the browsers Windows registers under StartMenuInternet, with localized default-value labels', () => {
    expect(parseWindowsStartMenuInternet(regOutput)).toEqual([
      { name: 'Google Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: [] },
      { name: 'Mozilla Firefox', path: 'C:\\Program Files\\Mozilla Firefox\\firefox.exe', args: [] },
      { name: 'iexplore.exe', path: 'C:\\Program Files\\Internet Explorer\\iexplore.exe', args: [] },
    ]);
    expect(parseWindowsStartMenuInternet('')).toEqual([]);
  });

  it('takes the executable from a Windows command line', () => {
    expect(exeFromWindowsCommand('"C:\\a b\\x.exe" --flag')).toBe('C:\\a b\\x.exe');
    expect(exeFromWindowsCommand('C:\\Apps\\x.exe --flag')).toBe('C:\\Apps\\x.exe');
    expect(exeFromWindowsCommand('"unterminated')).toBe('');
  });

  it('recognizes Linux browser .desktop entries and splits their Exec line', () => {
    const firefox = '[Desktop Entry]\nName=Firefox Web Browser\nName[pt_BR]=Navegador Firefox\nExec=firefox %u\nType=Application\nMimeType=text/html;x-scheme-handler/http;x-scheme-handler/https;\n\n[Desktop Action new-window]\nName=New Window\nExec=firefox --new-window %u\n';
    expect(parseDesktopBrowserEntry(firefox)).toEqual({ name: 'Firefox Web Browser', exec: ['firefox'] });
    const flatpak = '[Desktop Entry]\nName=Brave\nExec=/usr/bin/flatpak run --branch=stable --command=brave com.brave.Browser @@u %U @@\nCategories=Network;WebBrowser;\n';
    expect(parseDesktopBrowserEntry(flatpak)?.exec).toEqual(['/usr/bin/flatpak', 'run', '--branch=stable', '--command=brave', 'com.brave.Browser', '@@u', '@@']);
    expect(parseDesktopBrowserEntry('[Desktop Entry]\nName=Editor\nExec=gedit %U\nMimeType=text/plain;\n')).toBeNull();
    expect(parseDesktopBrowserEntry('[Desktop Entry]\nName=Hidden\nExec=x %u\nNoDisplay=true\nCategories=WebBrowser;\n')).toBeNull();
    expect(splitDesktopExec('"/opt/My Browser/browser" --x "a \\"b\\"" 100%% %F')).toEqual(['/opt/My Browser/browser', '--x', 'a "b"', '100%']);
  });

  it('dedupes by executable and arguments, sorted by name', () => {
    expect(dedupeBrowsers([
      { name: 'Zen', path: 'C:\\Z.exe', args: [] },
      { name: 'Zen (32-bit)', path: 'c:\\z.exe', args: [] },
      { name: 'Arc', path: 'C:\\A.exe', args: [] },
    ], true).map(b => b.name)).toEqual(['Arc', 'Zen']);
  });
});
