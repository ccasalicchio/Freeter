/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { applyUpdateCheckResult, createUpdateCheckState, describeUpdateCheckResult } from '@/base/updateCheck';
import { AvailableUpdate, UpdateCheckResult } from '@common/base/updateCheck';

const update: AvailableUpdate = {
  version: '3.0.0-alpha.2', tag: 'v3.0.0-alpha.2', name: '', notes: '', prerelease: true, publishedAt: '',
  releaseUrl: 'https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2',
};
const available: UpdateCheckResult = { status: 'update-available', currentVersion: '3.0.0-alpha.1', checkedAt: 1, update };
const upToDate: UpdateCheckResult = { status: 'up-to-date', currentVersion: '3.0.0-alpha.1', checkedAt: 2 };
const failed: UpdateCheckResult = { status: 'error', reason: 'network', currentVersion: '3.0.0-alpha.1', checkedAt: 3 };

describe('updateCheck (renderer base)', () => {
  it('applyUpdateCheckResult keeps a found update through a failed check and clears it when up to date', () => {
    let s = applyUpdateCheckResult(createUpdateCheckState(), available);
    expect(s.availableUpdate).toBe(update);
    s = applyUpdateCheckResult(s, failed);
    expect(s.lastResult).toBe(failed);
    expect(s.availableUpdate).toBe(update);
    s = applyUpdateCheckResult(s, upToDate);
    expect(s.availableUpdate).toBeNull();
  })

  it('describeUpdateCheckResult covers every state', () => {
    expect(describeUpdateCheckResult(null, true)).toBe('Checking for updates…');
    expect(describeUpdateCheckResult(null, false)).toBe('Not checked yet.');
    expect(describeUpdateCheckResult(available, false)).toBe('Freeter 3.0.0-alpha.2 is available (you have 3.0.0-alpha.1).');
    expect(describeUpdateCheckResult(upToDate, false)).toBe('You have the latest version (3.0.0-alpha.1).');
    expect(describeUpdateCheckResult(failed, false)).toBe('Could not reach GitHub to check for updates.');
    expect(describeUpdateCheckResult({ ...failed, reason: 'timeout' }, false)).toBe('The update check timed out.');
    expect(describeUpdateCheckResult({ ...failed, reason: 'http' }, false)).toBe('The update check failed.');
    expect(describeUpdateCheckResult({ ...failed, reason: 'invalid-response' }, false)).toBe('The update check failed.');
    expect(describeUpdateCheckResult({ ...failed, reason: 'rate-limited', retryAt: 10 * 60000 }, false, 0)).toBe('GitHub is rate-limiting update checks; try again in 10 min.');
    expect(describeUpdateCheckResult({ ...failed, reason: 'rate-limited' }, false)).toBe('GitHub is rate-limiting update checks.');
  })
})
