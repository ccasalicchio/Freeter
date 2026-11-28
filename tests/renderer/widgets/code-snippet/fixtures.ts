/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/code-snippet/settings';

export function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    language: 'python',
    showLineNumbers: true,
    wrapLines: false,
    interpreter: '',
    ...settings
  }
}
