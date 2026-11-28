/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings, createSettingsState, settingsEditorComp } from '@/widgets/influxdb-stat/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut';

function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    baseUrl: 'http://influx.local:8086',
    org: 'acme',
    token: '',
    query: 'from(bucket: "b") |> range(start: -1h) |> last()',
    refreshSecs: 60,
    unit: '',
    decimals: null,
    warn: null,
    crit: null,
    invert: false,
    ...settings
  }
}

describe('InfluxDB Stat Settings', () => {
  it('should create defaults and sanitize bad values', () => {
    expect(createSettingsState({})).toEqual(fixtureSettings({ baseUrl: '', org: '', query: '' }));
    expect(createSettingsState({ refreshSecs: 2, decimals: 99, warn: 'x', crit: 5, invert: 'yes', baseUrl: 7 } as unknown as Partial<Settings>))
      .toMatchObject({ refreshSecs: 60, decimals: null, warn: null, crit: 5, invert: false, baseUrl: '' });
    expect(createSettingsState({ decimals: 2, token: 'enc:v1:X', refreshSecs: 15 })).toMatchObject({ decimals: 2, token: 'enc:v1:X', refreshSecs: 15 });
    expect(createSettingsState({ decimals: 1.5 })).toMatchObject({ decimals: null });
  })

  it('should not show an encrypted token as the value', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ token: 'enc:v1:Q0lQSEVS' }));

    expect(screen.getByLabelText(/api token/i)).toHaveValue('');
    expect(screen.getByText(/saved \(encrypted/i)).toBeInTheDocument();
  })

  it('should edit the org, Flux query and unit', async () => {
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, fixtureSettings({ org: '', query: '' }));

    await userEvent.type(screen.getByLabelText(/organization/i), 'acme');
    expect(getSettings().org).toBe('acme');
    await userEvent.type(screen.getByLabelText(/flux query/i), 'x');
    expect(getSettings().query).toBe('x');
    await userEvent.type(screen.getByLabelText(/^unit/i), '%');
    expect(getSettings().unit).toBe('%');
  })

  it('should edit decimals and thresholds, empty clears them', async () => {
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, fixtureSettings({ decimals: 2, warn: 70, crit: 90 }));

    await userEvent.clear(screen.getByLabelText(/decimals/i));
    expect(getSettings().decimals).toBeNull();
    await userEvent.type(screen.getByLabelText(/decimals/i), '3');
    expect(getSettings().decimals).toBe(3);
    await userEvent.clear(screen.getByLabelText(/warning threshold/i));
    expect(getSettings().warn).toBeNull();
    await userEvent.click(screen.getByLabelText(/lower is worse/i));
    expect(getSettings().invert).toBe(true);
  })

  it('should clamp the refresh interval to 5 seconds', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ refreshSecs: 30 }));
    expect(screen.getByLabelText(/refresh every/i)).toHaveAttribute('min', '5');
  })
})
