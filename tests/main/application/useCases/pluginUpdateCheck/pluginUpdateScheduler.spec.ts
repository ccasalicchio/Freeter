/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createPluginUpdateScheduler } from '@/application/useCases/pluginUpdateCheck/pluginUpdateScheduler';
import { PluginUpdateInfo } from '@common/base/plugin';

const update: PluginUpdateInfo = { dir: 'clock', typeId: 'com.acme.clock', name: 'freeter-plugin-clock', current: '1.0.0', latest: '1.1.0' };

function setup(opts: { defaults?: boolean; check?: () => Promise<PluginUpdateInfo[]> } = {}) {
  let t = 0;
  const timers: { fn: () => void; at: number; id: number }[] = [];
  let nextId = 1;
  const check = jest.fn(opts.check ?? (async () => [update]));
  const onResult = jest.fn();
  const scheduler = createPluginUpdateScheduler({
    check,
    onResult,
    ...(opts.defaults ? {} : { initialDelayMs: 1000, intervalMs: 10_000 }),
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

describe('pluginUpdateScheduler', () => {
  it('defaults to startup + 30 s, then every 12 h', async () => {
    const { scheduler, check, advanceTo } = setup({ defaults: true });
    scheduler.configure(true);
    await advanceTo(29_999);
    expect(check).not.toHaveBeenCalled();
    await advanceTo(30_000);
    expect(check).toHaveBeenCalledTimes(1);
    await advanceTo(30_000 + 12 * 60 * 60 * 1000 - 1);
    expect(check).toHaveBeenCalledTimes(1);
    await advanceTo(30_000 + 12 * 60 * 60 * 1000);
    expect(check).toHaveBeenCalledTimes(2);
  })

  it('pushes each result and keeps the last one (no network to read it)', async () => {
    const { scheduler, onResult, advanceTo } = setup();
    expect(scheduler.getStatus()).toBeNull();
    scheduler.configure(true);
    await advanceTo(1000);
    expect(onResult).toHaveBeenCalledWith({ checkedAt: 1000, updates: [update] });
    expect(scheduler.getStatus()).toEqual({ checkedAt: 1000, updates: [update] });
  })

  it('never checks while the setting is off, and stops when it is turned off', async () => {
    const { scheduler, check, advanceTo, timers } = setup();
    scheduler.configure(false);
    expect(timers).toHaveLength(0);
    await advanceTo(100_000);
    expect(check).not.toHaveBeenCalled();
    scheduler.configure(true);
    await advanceTo(101_000);
    expect(check).toHaveBeenCalledTimes(1);
    scheduler.configure(false);
    await advanceTo(1_000_000);
    expect(check).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(0);
  })

  it('does not check again when re-configured (renderer reloads), keeping the interval', async () => {
    const { scheduler, check, advanceTo } = setup();
    scheduler.configure(true);
    await advanceTo(1000);
    scheduler.configure(true);
    scheduler.configure(true);
    await advanceTo(10_999);
    expect(check).toHaveBeenCalledTimes(1);
    await advanceTo(11_000);
    expect(check).toHaveBeenCalledTimes(2);
  })

  it('keeps the schedule going after a failed check', async () => {
    let fail = true;
    const { scheduler, check, onResult, advanceTo } = setup({ check: async () => { if (fail) { throw new Error('x'); } return []; } });
    scheduler.configure(true);
    await advanceTo(1000);
    expect(onResult).not.toHaveBeenCalled();
    fail = false;
    await advanceTo(11_000);
    expect(check).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenCalledWith({ checkedAt: 11_000, updates: [] });
  })
})
