/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isAbsolute, join } from 'node:path';

/** Env var that redirects the whole profile (userData + data dir) into another dir. Used by the e2e suite. */
export const userDataOverrideEnvVar = 'FREETER_E2E_USER_DATA';

export interface UserDataPaths {
  userDataDir: string;
  dataDirRoot: string;
  /** Freeter 2 data to adopt on first run; null when the one-time migration must be skipped */
  v2DataDirRoot: string | null;
}

/**
 * Resolves the profile locations. By default these are under <appData>/freeter3.
 * When FREETER_E2E_USER_DATA is set to an absolute path, everything lives under it
 * instead (own single-instance lock, no v2 migration), so tests never touch the real profile.
 */
export function resolveUserDataPaths(appDataDir: string, env: Record<string, string | undefined> = process.env): UserDataPaths {
  const override = env[userDataOverrideEnvVar]?.trim();
  if (override) {
    if (!isAbsolute(override)) {
      throw new Error(`${userDataOverrideEnvVar} must be an absolute path`);
    }
    return { userDataDir: override, dataDirRoot: join(override, 'freeter-data'), v2DataDirRoot: null };
  }
  return {
    userDataDir: join(appDataDir, 'freeter3'),
    dataDirRoot: join(appDataDir, 'freeter3', 'freeter-data'),
    v2DataDirRoot: join(appDataDir, 'freeter2', 'freeter-data'),
  };
}
