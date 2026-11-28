/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSettingsState, describeDefaultInterpreter, settingsEditorComp } from '@/widgets/code-snippet/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut';
import { fixtureSettings } from './fixtures';

describe('Code Snippet Widget Settings', () => {
  it('createSettingsState should default the interpreter to empty and keep a string one', () => {
    expect(createSettingsState({}).interpreter).toBe('');
    expect(createSettingsState({ interpreter: 5 as unknown as string }).interpreter).toBe('');
    expect(createSettingsState({ interpreter: 'py -3' }).interpreter).toBe('py -3');
    expect(createSettingsState({ language: 'powershell' }).language).toBe('powershell');
  });

  it('should allow to set the interpreter command', async () => {
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, fixtureSettings({ interpreter: '' }));

    await userEvent.type(screen.getByRole('textbox', { name: /interpreter/i }), 'py -3');

    expect(getSettings().interpreter).toBe('py -3');
  });

  it('should show the language default as the placeholder', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ language: 'python' }));

    expect(screen.getByRole('textbox', { name: /interpreter/i })).toHaveAttribute('placeholder', 'Default: python (Windows), python3 (macOS, Linux)');
  });

  it('should hint that Run needs a command when the language has no default', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ language: 'rust' }));

    expect(screen.getByRole('textbox', { name: /interpreter/i })).toHaveAttribute('placeholder', expect.stringMatching(/No default for rust/));
  });

  it('describeDefaultInterpreter should collapse identical defaults', () => {
    expect(describeDefaultInterpreter('javascript')).toBe('node');
    expect(describeDefaultInterpreter('sql')).toBeUndefined();
  });
});
