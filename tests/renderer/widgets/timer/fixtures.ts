/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/timer/settings';

export function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    mode: 'timer',
    mins: 25,
    customSecs: 0,
    endDesktop: true,
    endSound: '',
    endSoundVol: 80,
    quickPicks: [],
    breakMins: 5,
    longBreakMins: 15,
    longBreakEvery: 4,
    cycleAutoStart: false,
    ...settings
  }
}
