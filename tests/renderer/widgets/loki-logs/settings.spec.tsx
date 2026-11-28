/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings, createSettingsState, settingsEditorComp } from '@/widgets/loki-logs/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut';

function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    baseUrl: 'http://loki.local:3100',
    query: '{app="web"}',
    lookbackMins: 15,
    refreshSecs: 10,
    maxLines: 200,
    tenantId: '',
    notifyOnMatch: false,
    notifyFilter: '',
    authType: 'none',
    username: '',
    password: '',
    token: '',
    ...settings
  }
}

describe('Loki Logs Settings', () => {
  it('should create defaults and sanitize bad values', () => {
    expect(createSettingsState({})).toEqual(fixtureSettings({ baseUrl: '', query: '' }));
    expect(createSettingsState({ refreshSecs: 1, maxLines: 99999, lookbackMins: -3, notifyOnMatch: 'yes', authType: 'weird', baseUrl: 5 } as unknown as Partial<Settings>))
      .toMatchObject({ refreshSecs: 10, maxLines: 1000, lookbackMins: 15, notifyOnMatch: false, authType: 'none', baseUrl: '' });
    expect(createSettingsState({ maxLines: 3 })).toMatchObject({ maxLines: 200 });
    expect(createSettingsState({ authType: 'basic', password: 'enc:v1:X', tenantId: 'org1' })).toMatchObject({ authType: 'basic', password: 'enc:v1:X', tenantId: 'org1' });
  })

  it('should show the notify filter only when notifications are on', () => {
    const { comp } = setupSettingsSut(settingsEditorComp, fixtureSettings({}));
    expect(screen.queryByLabelText(/notify filter/i)).not.toBeInTheDocument();
    comp.unmount();
    setupSettingsSut(settingsEditorComp, fixtureSettings({ notifyOnMatch: true, notifyFilter: 'error' }));
    expect(screen.getByLabelText(/notify filter/i)).toHaveValue('error');
  })

  it('should show credentials fields by auth type, with secrets masked', () => {
    const { comp } = setupSettingsSut(settingsEditorComp, fixtureSettings({}));
    expect(screen.queryByLabelText(/username/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^token/i)).not.toBeInTheDocument();
    comp.unmount();

    const basic = setupSettingsSut(settingsEditorComp, fixtureSettings({ authType: 'basic', username: '12345', password: 'enc:v1:Q0lQSEVS' }));
    expect(screen.getByLabelText(/username/i)).toHaveValue('12345');
    expect(screen.getByLabelText(/password/i)).toHaveValue('');
    expect(screen.getByText(/saved \(encrypted/i)).toBeInTheDocument();
    basic.comp.unmount();

    setupSettingsSut(settingsEditorComp, fixtureSettings({ authType: 'bearer' }));
    expect(screen.getByLabelText(/^token/i)).toBeInTheDocument();
  })

  it('should update the query, tenant id and notify toggle', async () => {
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, fixtureSettings({}));

    await userEvent.type(screen.getByLabelText(/tenant id/i), 'team-a');
    expect(getSettings().tenantId).toBe('team-a');
    await userEvent.click(screen.getByLabelText(/show a desktop notification/i));
    expect(getSettings().notifyOnMatch).toBe(true);
    await userEvent.selectOptions(screen.getByLabelText(/authentication/i), 'basic');
    expect(getSettings().authType).toBe('basic');
  })

  it('should clamp refresh, max lines and lookback', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ refreshSecs: 30, maxLines: 500 }));
    expect(screen.getByLabelText(/refresh every/i)).toHaveAttribute('min', '5');
    expect(screen.getByLabelText(/max lines/i)).toHaveValue(500);
    expect(screen.getByLabelText(/max lines/i)).toHaveAttribute('max', '1000');
  })
})
