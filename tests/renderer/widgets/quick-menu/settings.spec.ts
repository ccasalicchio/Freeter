/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings, createQuickMenuEntry, settingsEditorComp } from '@/widgets/quick-menu/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut';

describe('Quick Menu Widget Settings', () => {
  it('should add an entry', async () => {
    const { userEvent, getSettings } = setupSettingsSut<Settings>(settingsEditorComp, { entries: [] });

    await userEvent.click(screen.getByRole('button', { name: /add an entry/i }));

    expect(getSettings().entries).toEqual([createQuickMenuEntry('command')]);
  })

  it('should edit the name and kind of an entry', async () => {
    const { userEvent, getSettings } = setupSettingsSut<Settings>(settingsEditorComp, {
      entries: [createQuickMenuEntry('command')]
    });

    await userEvent.type(screen.getByRole('textbox', { name: 'Entry 1 name' }), 'Go');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Entry 1 kind' }), 'link');

    expect(getSettings().entries[0]).toMatchObject({ name: 'Go', kind: 'link' });
  })

  it('should show the fields of the entry kind and edit them', async () => {
    const { userEvent, getSettings } = setupSettingsSut<Settings>(settingsEditorComp, {
      entries: [createQuickMenuEntry('search'), createQuickMenuEntry('open')]
    });

    await userEvent.type(screen.getByRole('textbox', { name: 'Entry 1 search URL' }), 'https://x/?q=QUERY');
    await userEvent.type(screen.getByRole('textbox', { name: 'Entry 2 path' }), 'C:\\x');
    await userEvent.type(screen.getByRole('textbox', { name: 'Entry 2 arguments' }), '-v');

    expect(getSettings().entries[0].url).toBe('https://x/?q=QUERY');
    expect(getSettings().entries[1]).toMatchObject({ path: 'C:\\x', args: '-v' });
    expect(screen.queryByRole('textbox', { name: 'Entry 1 path' })).not.toBeInTheDocument();
  })

  it('should move an entry down and delete one', async () => {
    const a = createQuickMenuEntry('link', { name: 'A' });
    const b = createQuickMenuEntry('link', { name: 'B' });
    const { userEvent, getSettings } = setupSettingsSut<Settings>(settingsEditorComp, { entries: [a, b] });

    await userEvent.click(screen.getAllByRole('button', { name: 'Move Down' })[0]);
    expect(getSettings().entries.map(e => e.name)).toEqual(['B', 'A']);

    await userEvent.click(screen.getAllByRole('button', { name: 'Delete Entry' })[0]);
    expect(getSettings().entries.map(e => e.name)).toEqual(['A']);
  })
})
