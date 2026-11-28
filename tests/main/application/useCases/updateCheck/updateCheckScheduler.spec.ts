/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createUpdateCheckScheduler } from '@/application/useCases/updateCheck/updateCheckScheduler';
import { UpdateCheckResult } from '@common/base/updateCheck';

function setup() {
  let t = 0;
  const timers: { fn: () => void; at: number; id: number }[] = [];
  let nextId = 1;
  const result: UpdateCheckResult = { status: 'up-to-date', currentVersion: '3.0.0', checkedAt: 0 };
  const check = jest.fn(async (_inc: boolean | null) => result);
  const onResult = jest.fn();
  const scheduler = createUpdateCheckScheduler({
    check,
    onResult,
    initialDelayMs: 1000,
    intervalMs: 10_000,
    now: () => t,
    setTimer: (fn, ms) => { const id = nextId++; timers.push({ fn, at: t + ms, id }); return id; },
    clearTimer: id => {
      const i = timers.findIndex(x => x.id === id);
      if (i >= 0) {
        timers.splice(i, 1);
      }
    },
  });
  async function advanceTo(at: number) {
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > at) {
        break;
      }
      timers.shift();
      t = next.at;
      next.fn();
      await new Promise(r => setTimeout(r, 0));
    }
    t = at;
  }
  return { scheduler, check, onResult, advanceTo, timers };
}

describe('updateCheckScheduler', () => {
  it('checks after the initial delay, then every interval, passing the channel', async () => {
    const { scheduler, check, onResult, advanceTo } = setup();
    scheduler.configure({ checkAutomatically: true, includePrereleases: true });
    await advanceTo(999);
    expect(check).not.toHaveBeenCalled();
    await advanceTo(1000);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith(true);
    expect(onResult).toHaveBeenCalledTimes(1);
    await advanceTo(11_000);
    expect(check).toHaveBeenCalledTimes(2);
  })

  it('never checks when automatic checks are off, and stops when turned off', async () => {
    const { scheduler, check, advanceTo, timers } = setup();
    scheduler.configure({ checkAutomatically: false, includePrereleases: null });
    await advanceTo(50_000);
    expect(check).not.toHaveBeenCalled();
    scheduler.configure({ checkAutomatically: true, includePrereleases: null });
    await advanceTo(51_000);
    expect(check).toHaveBeenCalledTimes(1);
    scheduler.configure({ checkAutomatically: false, includePrereleases: null });
    expect(timers).toHaveLength(0);
    await advanceTo(200_000);
    expect(check).toHaveBeenCalledTimes(1);
  })

  it('re-applying the config (renderer reload) does not trigger an extra check', async () => {
    const { scheduler, check, advanceTo } = setup();
    scheduler.configure({ checkAutomatically: true, includePrereleases: null });
    await advanceTo(1000);
    expect(check).toHaveBeenCalledTimes(1);
    await advanceTo(2000);
    scheduler.configure({ checkAutomatically: true, includePrereleases: null });
    scheduler.configure({ checkAutomatically: true, includePrereleases: null });
    await advanceTo(10_999);
    expect(check).toHaveBeenCalledTimes(1);
    await advanceTo(11_000);
    expect(check).toHaveBeenCalledTimes(2);
  })

  it('dispose() cancels the pending check', async () => {
    const { scheduler, check, advanceTo } = setup();
    scheduler.configure({ checkAutomatically: true, includePrereleases: null });
    scheduler.dispose();
    await advanceTo(100_000);
    expect(check).not.toHaveBeenCalled();
  })
})
