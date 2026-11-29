/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReleasesFetchOutcome } from '@/application/interfaces/releasesProvider';
import { createCheckForUpdatesUseCase } from '@/application/useCases/updateCheck/checkForUpdates';

function rel(tag: string, extra: Record<string, unknown> = {}) {
  return { tag_name: tag, draft: false, prerelease: /-/.test(tag), name: tag, body: 'SECRET-BODY-TEXT', ...extra };
}

function setup(outcomes: ReleasesFetchOutcome[], appVersion = '3.0.0-alpha.1') {
  let t = 1_000_000;
  const fetchReleases = jest.fn(async () => outcomes.length > 1 ? outcomes.shift() as ReleasesFetchOutcome : outcomes[0]);
  const log = jest.fn();
  const uc = createCheckForUpdatesUseCase({
    releasesProvider: { fetchReleases },
    appVersion,
    log,
    now: () => t,
    minFetchIntervalMs: 60_000,
  });
  return { uc, fetchReleases, log, advance: (ms: number) => { t += ms; }, now: () => t };
}

describe('checkForUpdates use case (main)', () => {
  it('reports an available pre-release on the automatic channel of an alpha build', async () => {
    const { uc } = setup([{ kind: 'ok', releases: [rel('v3.0.0-alpha.2')] }]);
    const res = await uc.checkForUpdates(null);
    expect(res.status).toBe('update-available');
    expect(res.status === 'update-available' && res.update.version).toBe('3.0.0-alpha.2');
    expect(uc.getLastResult()).toBe(res);
  })

  it('filters by the channel', async () => {
    const { uc } = setup([{ kind: 'ok', releases: [rel('v3.0.0-alpha.2')] }]);
    expect((await uc.checkForUpdates(false)).status).toBe('up-to-date');
    expect((await uc.checkForUpdates(true)).status).toBe('update-available');
  })

  it('reuses the last response within the throttle window, fetches again after it', async () => {
    const { uc, fetchReleases, advance } = setup([{ kind: 'ok', releases: [] }]);
    await uc.checkForUpdates(null);
    await uc.checkForUpdates(null);
    expect(fetchReleases).toHaveBeenCalledTimes(1);
    advance(61_000);
    await uc.checkForUpdates(null);
    expect(fetchReleases).toHaveBeenCalledTimes(2);
  })

  it('shares one in-flight request between concurrent checks', async () => {
    const { uc, fetchReleases } = setup([{ kind: 'ok', releases: [] }]);
    await Promise.all([uc.checkForUpdates(null), uc.checkForUpdates(true)]);
    expect(fetchReleases).toHaveBeenCalledTimes(1);
  })

  it('backs off after a rate limit without touching the network until retryAt', async () => {
    const { uc, fetchReleases, advance, now } = setup([
      { kind: 'rate-limited', retryAt: 1_000_000 + 600_000 },
      { kind: 'ok', releases: [rel('v3.0.0-alpha.2')] },
    ]);
    const first = await uc.checkForUpdates(null);
    expect(first).toEqual({ status: 'error', reason: 'rate-limited', retryAt: 1_600_000, currentVersion: '3.0.0-alpha.1', checkedAt: now() });
    advance(300_000);
    expect((await uc.checkForUpdates(null)).status).toBe('error');
    expect(fetchReleases).toHaveBeenCalledTimes(1);
    advance(300_001);
    expect((await uc.checkForUpdates(null)).status).toBe('update-available');
    expect(fetchReleases).toHaveBeenCalledTimes(2);
  })

  it.each(['timeout', 'network', 'invalid-response'] as const)('reports %s errors', async (kind) => {
    const { uc } = setup([{ kind }]);
    expect(await uc.checkForUpdates(null)).toMatchObject({ status: 'error', reason: kind });
  })

  it('reports http errors and retries them on the next check (no cache of failures)', async () => {
    const { uc, fetchReleases } = setup([{ kind: 'http', status: 500 }, { kind: 'ok', releases: [] }]);
    expect(await uc.checkForUpdates(null)).toMatchObject({ status: 'error', reason: 'http' });
    expect((await uc.checkForUpdates(null)).status).toBe('up-to-date');
    expect(fetchReleases).toHaveBeenCalledTimes(2);
  })

  it('keeps an update found earlier as the last result when a later check fails', async () => {
    const { uc, advance } = setup([{ kind: 'ok', releases: [rel('v3.0.0-alpha.2')] }, { kind: 'network' }]);
    await uc.checkForUpdates(null);
    advance(61_000);
    expect((await uc.checkForUpdates(null)).status).toBe('error');
    expect(uc.getLastResult()?.status).toBe('update-available');
  })

  it('logs the outcome without release notes or other response content', async () => {
    const { uc, log } = setup([{ kind: 'ok', releases: [rel('v3.0.0-alpha.2')] }]);
    await uc.checkForUpdates(null);
    expect(log).toHaveBeenCalledWith('info', 'update check: 3.0.0-alpha.2 available (current 3.0.0-alpha.1, channel pre-releases)');
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET-BODY-TEXT');
  })

  it('returns null from getLastResult before any check', () => {
    const { uc } = setup([{ kind: 'ok', releases: [] }]);
    expect(uc.getLastResult()).toBeNull();
  })
})
