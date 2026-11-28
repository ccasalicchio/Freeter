/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings, createSettingsState, settingsEditorComp } from '@/widgets/uptime-status/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut';

function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    provider: 'uptime-kuma',
    baseUrl: 'http://kuma.local:3001',
    slug: 'main',
    apiKey: '',
    refreshSecs: 60,
    notifyOnDown: false,
    ...settings
  }
}

describe('Uptime Status Settings', () => {
  it('should create defaults and sanitize bad values', () => {
    expect(createSettingsState({})).toEqual({ provider: 'uptime-kuma', baseUrl: '', slug: '', apiKey: '', refreshSecs: 60, notifyOnDown: false });
    expect(createSettingsState({ provider: 'bogus', refreshSecs: 1, notifyOnDown: 'yes', baseUrl: 5 } as unknown as Partial<Settings>)).toMatchObject({ provider: 'uptime-kuma', refreshSecs: 60, notifyOnDown: false, baseUrl: '' });
    expect(createSettingsState({ provider: 'healthchecks', apiKey: 'enc:v1:X', refreshSecs: 15 })).toMatchObject({ provider: 'healthchecks', apiKey: 'enc:v1:X', refreshSecs: 15 });
  })

  it('should show slug (not API key) for Uptime Kuma', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({}));

    expect(screen.getByLabelText(/status page slug/i)).toHaveValue('main');
    expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
  })

  it('should show the API key (not slug) for Healthchecks, with a default URL placeholder', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ provider: 'healthchecks', baseUrl: '' }));

    expect(screen.getByLabelText(/api key/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/status page slug/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/server url/i)).toHaveAttribute('placeholder', 'https://healthchecks.io');
  })

  it('should not show an encrypted API key as the value', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ provider: 'healthchecks', apiKey: 'enc:v1:Q0lQSEVS' }));

    expect(screen.getByLabelText(/api key/i)).toHaveValue('');
    expect(screen.getByText(/saved \(encrypted/i)).toBeInTheDocument();
  })

  it('should switch provider and toggle notify', async () => {
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, fixtureSettings({}));

    await userEvent.selectOptions(screen.getByLabelText(/provider/i), 'healthchecks');
    expect(getSettings().provider).toBe('healthchecks');
    await userEvent.click(screen.getByLabelText(/show a desktop notification/i));
    expect(getSettings().notifyOnDown).toBe(true);
  })

  it('should clamp the refresh interval to 5 seconds', () => {
    const { fireEvent, getSettings } = setupSettingsSut(settingsEditorComp, fixtureSettings({}));

    fireEvent.change(screen.getByLabelText(/refresh every/i), { target: { value: '2' } });

    expect(getSettings().refreshSecs).toBe(5);
  })
})
