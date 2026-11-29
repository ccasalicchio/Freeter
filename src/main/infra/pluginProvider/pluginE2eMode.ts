/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { userDataOverrideEnvVar } from '@/infra/userDataPaths/userDataPaths';

/** The public npm registry, used for "Install from npm". */
export const defaultNpmRegistryUrl = 'https://registry.npmjs.org';

/** e2e only: base URL of a local registry stub (`http://127.0.0.1:<port>`). Ignored unless FREETER_E2E_USER_DATA is set. */
export const e2eNpmRegistryEnvVar = 'FREETER_E2E_NPM_REGISTRY';

export interface PluginE2eMode {
  /** plugins may also declare/use `http://127.0.0.1:<port>` origins */
  allowLoopbackHttp: boolean;
  /** origin of the npm registry ("Install from npm" fetches metadata and tarballs only from here) */
  npmRegistryUrl: string;
}

const reLoopbackOrigin = /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/;

/**
 * The plugin test allowances. They apply only in e2e mode, i.e. when
 * FREETER_E2E_USER_DATA moves the whole profile (data dir *and* the plugin
 * approvals) into another directory, so they can never act on the plugins
 * the user approved in their real profile. The env var is honoured by
 * packaged builds too (the e2e suite runs the production build), which is
 * why the allowances are this narrow: loopback IPv4 over http with an
 * explicit port, nothing else. The default (no env var) is https only and
 * the public registry.
 */
export function resolvePluginE2eMode(env: Record<string, string | undefined>): PluginE2eMode {
  const e2e = !!env[userDataOverrideEnvVar]?.trim();
  const registry = env[e2eNpmRegistryEnvVar]?.trim();
  return {
    allowLoopbackHttp: e2e,
    npmRegistryUrl: e2e && registry && reLoopbackOrigin.test(registry) ? registry : defaultNpmRegistryUrl,
  };
}
