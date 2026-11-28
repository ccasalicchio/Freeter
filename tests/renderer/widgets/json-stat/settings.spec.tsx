/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings, settingsEditorComp } from '@/widgets/json-stat/settings';
import widgetType from '@/widgets/json-stat';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut';

function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    url: 'https://example.com/api/stats',
    jsonPath: '',
    label: '',
    unit: '',
    refreshSecs: 60,
    warn: null,
    crit: null,
    invert: false,
    authType: 'none',
    username: '',
    password: '',
    token: '',
    headersJson: '',
    ...settings
  }
}

describe('JSON Stat Settings', () => {
  it('should declare the Extra Headers as a secret setting, with the password and token', () => {
    expect(widgetType.secretSettings).toEqual(['password', 'token', 'headersJson']);
  })

  it('should show plaintext Extra Headers in the textarea', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ headersJson: '{"X-Api-Key": "abc"}' }));

    const textarea = screen.getByLabelText(/extra headers/i);
    expect(textarea.tagName).toBe('TEXTAREA');
    expect(textarea).toHaveValue('{"X-Api-Key": "abc"}');
  })

  it('should not show encrypted Extra Headers as the value, but a "saved (encrypted)" hint', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ headersJson: 'enc:v1:SERSUw==' }));

    expect(screen.getByLabelText(/extra headers/i)).toHaveValue('');
    expect(screen.getByText(/saved \(encrypted/i)).toBeInTheDocument();
  })

  it('should keep the encrypted Extra Headers unless new ones are typed', async () => {
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, fixtureSettings({ headersJson: 'enc:v1:SERSUw==' }));

    await userEvent.type(screen.getByLabelText(/label/i), 'x');
    expect(getSettings().headersJson).toBe('enc:v1:SERSUw==');

    await userEvent.type(screen.getByLabelText(/extra headers/i), '{{"A": "b"}');
    expect(getSettings().headersJson).toBe('{"A": "b"}');
  })
})
