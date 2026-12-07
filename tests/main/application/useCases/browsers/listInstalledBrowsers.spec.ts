/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createListInstalledBrowsersUseCase, installedBrowsersCacheMs } from '@/application/useCases/browsers/listInstalledBrowsers';

describe('listInstalledBrowsersUseCase()', () => {
  it('reuses a scan for a minute, then scans again', async () => {
    let t = 1000;
    const list = jest.fn(async () => [{ name: 'Firefox', path: '/usr/bin/firefox', args: [] }]);
    const useCase = createListInstalledBrowsersUseCase({ installedBrowsersProvider: { list }, now: () => t });
    await expect(useCase()).resolves.toHaveLength(1);
    t += installedBrowsersCacheMs;
    await useCase();
    expect(list).toHaveBeenCalledTimes(1);
    t += 1;
    await useCase();
    expect(list).toHaveBeenCalledTimes(2);
  });
});
