/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { browserSelectValue, createSettingsState, settingsEditorComp } from '@/widgets/link-opener/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut'
import { fixtureSettings } from './fixtures';

const browsers = [
  { name: 'Brave', path: '/usr/bin/flatpak', args: ['run', 'com.brave.Browser'] },
  { name: 'Firefox', path: '/usr/bin/firefox', args: [] },
];

function setup(settings = fixtureSettings({})) {
  const listInstalled = jest.fn(async () => browsers);
  const showOpenFileDialog = jest.fn(async () => ({ canceled: false, filePaths: ['/opt/custom/browser'] }));
  const sut = setupSettingsSut(settingsEditorComp, settings, { mockSettingsApi: { browsers: { listInstalled }, dialog: { showOpenFileDialog } } });
  return { ...sut, listInstalled, showOpenFileDialog };
}

describe('Link Opener settings: browser', () => {
  it('lists the default browser, the installed browsers and Other', async () => {
    const { listInstalled } = setup();
    const select = screen.getByRole('combobox', { name: /^Open With Browser$/ });
    expect(await screen.findByRole('option', { name: 'Firefox' })).toBeInTheDocument();
    expect(Array.from((select as HTMLSelectElement).options).map(o => o.text)).toEqual(['Default browser (system setting)', 'Brave', 'Firefox', 'Other browser…']);
    expect(select).toHaveValue('');
    expect(listInstalled).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('textbox', { name: 'Browser program' })).not.toBeInTheDocument();
  });

  it('saves the picked browser with its arguments, and the default as empty', async () => {
    const { userEvent, getSettings } = setup();
    await screen.findByRole('option', { name: 'Brave' });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /^Open With Browser$/ }), 'Brave');
    expect(getSettings()).toMatchObject({ browserPath: '/usr/bin/flatpak', browserArgs: ['run', 'com.brave.Browser'] });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /^Open With Browser$/ }), 'Default browser (system setting)');
    expect(getSettings()).toMatchObject({ browserPath: '', browserArgs: [] });
  });

  it('shows the selected installed browser for saved settings', async () => {
    setup(fixtureSettings({ browserPath: '/usr/bin/firefox', browserArgs: [] }));
    await screen.findByRole('option', { name: 'Firefox' });
    expect(screen.getByRole('combobox', { name: /^Open With Browser$/ })).toHaveValue('browser:1');
  });

  it('Other browser lets you type or browse for a program', async () => {
    const { userEvent, getSettings } = setup();
    await screen.findByRole('option', { name: 'Firefox' });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /^Open With Browser$/ }), 'Other browser…');
    await userEvent.click(screen.getByRole('button', { name: 'Browse…' }));
    expect(getSettings()).toMatchObject({ browserPath: '/opt/custom/browser', browserArgs: [] });
    expect(screen.getByRole('textbox', { name: 'Browser program' })).toHaveValue('/opt/custom/browser');
  });

  it('shows a saved path that is not an installed browser as Other', async () => {
    setup(fixtureSettings({ browserPath: 'C:\\Portable\\browser.exe' }));
    await screen.findByRole('option', { name: 'Firefox' });
    expect(screen.getByRole('combobox', { name: /^Open With Browser$/ })).toHaveValue('other');
    expect(screen.getByRole('textbox', { name: 'Browser program' })).toHaveValue('C:\\Portable\\browser.exe');
  });

  it('browserSelectValue and createSettingsState', () => {
    expect(browserSelectValue('', [], null)).toBe('');
    expect(browserSelectValue('/usr/bin/firefox', [], null)).toBe('other');
    expect(browserSelectValue('/usr/bin/flatpak', ['run'], browsers)).toBe('other');
    expect(createSettingsState({ browserArgs: ['a', 3, 'b'] as unknown as string[] }).browserArgs).toEqual(['a', 'b']);
    expect(createSettingsState({}).browserArgs).toEqual([]);
  });
});
