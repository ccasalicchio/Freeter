/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings, createQuickMenuEntry, createSettingsState } from '@/widgets/quick-menu/settings';
import { buildSearchUrl, parseArgs, widgetComp } from '@/widgets/quick-menu/widget';
import { screen } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut';

function setupSut(settings: Settings, optional?: SetupWidgetSutOptional) {
  return setupWidgetSut(widgetComp, settings, optional);
}

describe('Quick Menu Widget', () => {
  it('should show a hint and the Manage button when there are no entries', () => {
    setupSut({ entries: [] });

    expect(screen.getByText(/no entries yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /manage/i })).toBeInTheDocument();
  })

  it('should open the widget settings with the Manage button', async () => {
    const openSettings = jest.fn();
    const { userEvent } = setupSut({ entries: [] }, { mockWidgetApi: { openSettings } });

    await userEvent.click(screen.getByRole('button', { name: /manage/i }));

    expect(openSettings).toHaveBeenCalledTimes(1);
  })

  it('should run the non-empty command-lines of a command entry in its working directory', async () => {
    const execCmdLines = jest.fn();
    const { userEvent } = setupSut({
      entries: [createQuickMenuEntry('command', { name: 'Start IIS', cmds: ['iisreset /start', ''], cwd: 'C:\\work' })]
    }, { mockWidgetApi: { terminal: { execCmdLines } } });

    await userEvent.click(screen.getByRole('button', { name: 'Start IIS' }));

    expect(execCmdLines).toHaveBeenCalledWith(['iisreset /start'], 'C:\\work');
  })

  it('should run a command entry without a working directory in the default one', async () => {
    const execCmdLines = jest.fn();
    const { userEvent } = setupSut({
      entries: [createQuickMenuEntry('command', { name: 'Cmd', cmds: ['echo hi'] })]
    }, { mockWidgetApi: { terminal: { execCmdLines } } });

    await userEvent.click(screen.getByRole('button', { name: 'Cmd' }));

    expect(execCmdLines).toHaveBeenCalledWith(['echo hi'], undefined);
  })

  it('should open every URL of a link entry', async () => {
    const openExternalUrl = jest.fn();
    const { userEvent } = setupSut({
      entries: [createQuickMenuEntry('link', { name: 'Mail', urls: ['https://a.example', ' ', 'https://b.example'] })]
    }, { mockWidgetApi: { shell: { openExternalUrl } } });

    await userEvent.click(screen.getByRole('button', { name: 'Mail' }));

    expect(openExternalUrl.mock.calls).toEqual([['https://a.example'], ['https://b.example']]);
  })

  it('should open the path of an open entry, or launch it with its arguments', async () => {
    const openPath = jest.fn();
    const openApp = jest.fn();
    const { userEvent } = setupSut({
      entries: [
        createQuickMenuEntry('open', { name: 'Folder', path: 'C:\\Tools' }),
        createQuickMenuEntry('open', { name: 'App', path: 'C:\\app.exe', args: '-a "b c"' }),
      ]
    }, { mockWidgetApi: { shell: { openPath, openApp } } });

    await userEvent.click(screen.getByRole('button', { name: 'Folder' }));
    await userEvent.click(screen.getByRole('button', { name: 'App' }));

    expect(openPath).toHaveBeenCalledWith('C:\\Tools');
    expect(openApp).toHaveBeenCalledWith('C:\\app.exe', ['-a', 'b c']);
  })

  it('should ask a search entry for its query, then open the search URL', async () => {
    const openExternalUrl = jest.fn();
    const { userEvent } = setupSut({
      entries: [createQuickMenuEntry('search', { name: 'Docs', url: 'https://duckduckgo.com/?q=QUERY', query: 'site:example.com QUERY' })]
    }, { mockWidgetApi: { shell: { openExternalUrl } } });

    await userEvent.click(screen.getByRole('button', { name: 'Docs' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Docs query' }), 'a b{Enter}');

    expect(openExternalUrl).toHaveBeenCalledWith('https://duckduckgo.com/?q=site%3Aexample.com%20a%20b');
    expect(screen.queryByRole('textbox', { name: 'Docs query' })).not.toBeInTheDocument();
  })

  it('should disable entries that are not configured', () => {
    setupSut({
      entries: [
        createQuickMenuEntry('command', { name: 'Empty cmd', cmds: [''] }),
        createQuickMenuEntry('link', { name: 'Empty link', urls: [] }),
        createQuickMenuEntry('search', { name: 'No query', url: 'https://example.com/' }),
        createQuickMenuEntry('open', { name: 'No path' }),
      ]
    });

    for (const name of ['Empty cmd', 'Empty link', 'No query', 'No path']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
  })

  it('should name an entry without a name by its position', () => {
    setupSut({ entries: [createQuickMenuEntry('link', { urls: ['https://a.example'] })] });

    expect(screen.getByRole('button', { name: 'Entry 1' })).toBeInTheDocument();
  })
})

describe('Quick Menu helpers', () => {
  it('parseArgs() should split on spaces, keeping double-quoted parts together', () => {
    expect(parseArgs('')).toEqual([]);
    expect(parseArgs(' -x  "a b" c ')).toEqual(['-x', 'a b', 'c']);
  })

  it('buildSearchUrl() should need QUERY in the URL and refuse unsafe URLs', () => {
    expect(buildSearchUrl({ url: 'https://example.com/', query: '' }, 'x')).toBe('');
    expect(buildSearchUrl({ url: 'javascript:alert(QUERY)', query: '' }, 'x')).toBe('');
    expect(buildSearchUrl({ url: 'https://example.com/?q=QUERY', query: 'no placeholder' }, 'a&b')).toBe('https://example.com/?q=a%26b');
  })

  it('createSettingsState() should keep valid entries and drop invalid ones', () => {
    const state = createSettingsState({
      entries: [{ kind: 'link', name: 'L', urls: ['u', 5] }, { kind: 'bogus' }, null, 'x']
    } as unknown as Parameters<typeof createSettingsState>[0]);

    expect(state.entries).toEqual([createQuickMenuEntry('link', { name: 'L', urls: ['u', ''], cmds: [] })]);
    expect(createSettingsState({})).toEqual({ entries: [] });
  })
})
