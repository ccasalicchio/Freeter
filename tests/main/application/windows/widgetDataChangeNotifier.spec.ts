/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { createWidgetDataChangeNotifier } from '@/application/windows/widgetDataChangeNotifier';

function setup(windowIds = [1, 2]) {
  const clock = { now: 0 };
  const notify = vi.fn((_widgetId: string, writer: number) => windowIds.filter(id => id !== writer));
  const notifier = createWidgetDataChangeNotifier({ notify, now: () => clock.now, echoWindowMs: 2000 });
  return { clock, notify, notifier };
}

describe('widgetDataChangeNotifier', () => {
  it('tells the other windows', () => {
    const { notify, notifier } = setup();
    notifier.changed('w', 1);
    expect(notify).toHaveBeenCalledWith('w', 1);
  })

  it('does not pass on the write of a window that was just told (no remount loop)', () => {
    const { clock, notify, notifier } = setup();
    notifier.changed('w', 1); // window 2 remounts w...
    clock.now += 100;
    notifier.changed('w', 2); // ...and w writes on mount: an echo
    expect(notify).toHaveBeenCalledTimes(1);
  })

  it('passes on a later write of that window, and writes of other widgets', () => {
    const { clock, notify, notifier } = setup();
    notifier.changed('w', 1);
    notifier.changed('other', 2);
    clock.now += 2000;
    notifier.changed('w', 2);
    expect(notify.mock.calls).toEqual([['w', 1], ['other', 2], ['w', 2]]);
  })

  it('the writer itself keeps notifying (successive edits)', () => {
    const { clock, notify, notifier } = setup();
    notifier.changed('w', 1);
    clock.now += 10;
    notifier.changed('w', 1);
    expect(notify).toHaveBeenCalledTimes(2);
  })
})
