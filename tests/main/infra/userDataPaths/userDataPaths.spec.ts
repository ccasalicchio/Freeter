/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { join, resolve } from 'node:path';
import { resolveUserDataPaths, userDataOverrideEnvVar } from '@/infra/userDataPaths/userDataPaths';

describe('resolveUserDataPaths', () => {
  const appData = resolve('/appdata');

  it('defaults to <appData>/freeter3 and keeps the v2 migration source', () => {
    expect(resolveUserDataPaths(appData, {})).toEqual({
      userDataDir: join(appData, 'freeter3'),
      dataDirRoot: join(appData, 'freeter3', 'freeter-data'),
      v2DataDirRoot: join(appData, 'freeter2', 'freeter-data'),
    });
  });

  it('ignores an empty override', () => {
    expect(resolveUserDataPaths(appData, { [userDataOverrideEnvVar]: '  ' }).userDataDir).toBe(join(appData, 'freeter3'));
  });

  it('redirects everything into the override dir and disables the v2 migration', () => {
    const dir = resolve('/tmp/e2e-profile');
    expect(resolveUserDataPaths(appData, { [userDataOverrideEnvVar]: dir })).toEqual({
      userDataDir: dir,
      dataDirRoot: join(dir, 'freeter-data'),
      v2DataDirRoot: null,
    });
  });

  it('rejects a relative override', () => {
    expect(() => resolveUserDataPaths(appData, { [userDataOverrideEnvVar]: 'rel/dir' })).toThrow(/absolute/);
  });
});
