/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSettingsState, defaultQuickPicks, formatTimeBox, settingsEditorComp } from '@/widgets/timer/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut'
import { fixtureSettings } from './fixtures';

beforeEach(() => {
  jest.spyOn(window.Audio.prototype, 'load').mockImplementation(() => { });
  jest.spyOn(window.Audio.prototype, 'play').mockImplementation(async () => { });
  jest.spyOn(window.Audio.prototype, 'pause').mockImplementation(() => { });
});

describe('Timer settings: time boxes and cycles', () => {
  it('gives existing timers the default quick picks and cycle values, and drops unknown values', () => {
    const s = createSettingsState({ mode: 'timer', mins: 25 });
    expect(s.quickPicks).toEqual(defaultQuickPicks);
    expect(s).toMatchObject({ breakMins: 5, longBreakMins: 15, longBreakEvery: 4, cycleAutoStart: false });
    expect(createSettingsState({ quickPicks: [90, 7, 15, 'x'] as unknown as number[], breakMins: 7, mode: 'cycle' })).toMatchObject({
      quickPicks: [15, 90], breakMins: 5, mode: 'cycle'
    });
    expect(createSettingsState({ quickPicks: [] }).quickPicks).toEqual([]);
  });

  it('formats time boxes', () => {
    expect([5, 60, 90, 240].map(formatTimeBox)).toEqual(['5m', '1h', '1h 30m', '4h']);
  });

  it('toggles a quick time box, keeping the list in order', async () => {
    const settings = fixtureSettings({ quickPicks: [25, 90] });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    await userEvent.click(screen.getByRole('checkbox', { name: '2h' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '15m' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '1h 30m' }));
    expect(getSettings().quickPicks).toEqual([15, 25, 120]);
  });

  it('shows the cycle settings only in cycle mode', async () => {
    const settings = fixtureSettings({ mode: 'cycle' });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    expect(screen.getByRole('combobox', { name: /^Focus Duration$/ })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /^Break Duration$/ }), '10');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /^Long Break$/ }), '3');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Long break duration' }), '30');
    await userEvent.click(screen.getByRole('checkbox', { name: /Start the next focus box or break automatically/ }));
    expect(getSettings()).toMatchObject({ breakMins: 10, longBreakEvery: 3, longBreakMins: 30, cycleAutoStart: true });
  });

  it('hides the cycle settings and quick picks in stopwatch mode', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ mode: 'stopwatch' }));
    expect(screen.queryByRole('combobox', { name: /^Break Duration$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Quick time boxes' })).not.toBeInTheDocument();
  });
});
