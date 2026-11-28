/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createUpdateCheckControllers } from '@/controllers/updateCheck';
import { ipcUpdateCheckNowChannel, ipcUpdateGetStatusChannel, ipcUpdateSetConfigChannel } from '@common/ipc/channels';
import { UpdateCheckResult } from '@common/base/updateCheck';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';

const event = fixtureIpcMainEvent();
const result: UpdateCheckResult = { status: 'up-to-date', currentVersion: '3.0.0', checkedAt: 1 };

function setup() {
  const deps = {
    checkForUpdates: jest.fn(async (_inc: boolean | null) => result),
    getLastResult: jest.fn(() => result),
    configureScheduler: jest.fn(),
    onResult: jest.fn(),
  };
  const [checkNow, getStatus, setConfig] = createUpdateCheckControllers(deps);
  return { deps, checkNow, getStatus, setConfig };
}

describe('updateCheck controllers', () => {
  it('use the update-check channels', () => {
    const { checkNow, getStatus, setConfig } = setup();
    expect(checkNow.channel).toBe(ipcUpdateCheckNowChannel);
    expect(getStatus.channel).toBe(ipcUpdateGetStatusChannel);
    expect(setConfig.channel).toBe(ipcUpdateSetConfigChannel);
  })

  it('check-now runs a check, pushes and returns the result; a non-boolean channel means automatic', async () => {
    const { deps, checkNow } = setup();
    expect(await checkNow.handle(event, true)).toBe(result);
    expect(deps.checkForUpdates).toHaveBeenLastCalledWith(true);
    expect(deps.onResult).toHaveBeenCalledWith(result);
    await checkNow.handle(event, 'https://evil.example' as unknown as boolean);
    expect(deps.checkForUpdates).toHaveBeenLastCalledWith(null);
  })

  it('get-status returns the cached result without checking', async () => {
    const { deps, getStatus } = setup();
    expect(await getStatus.handle(event)).toBe(result);
    expect(deps.checkForUpdates).not.toHaveBeenCalled();
  })

  it('set-config applies a valid config and ignores a malformed one', async () => {
    const { deps, setConfig } = setup();
    await setConfig.handle(event, { checkAutomatically: false, includePrereleases: true });
    expect(deps.configureScheduler).toHaveBeenCalledWith({ checkAutomatically: false, includePrereleases: true });
    await setConfig.handle(event, { checkAutomatically: 'yes' } as unknown as { checkAutomatically: boolean; includePrereleases: null });
    expect(deps.configureScheduler).toHaveBeenCalledTimes(1);
  })
})
