/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { userDataOverrideEnvVar } from '@/infra/userDataPaths/userDataPaths';

/** The public npm registry, used for "Install from npm". */
export const defaultNpmRegistryUrl = 'https://registry.npmjs.org';

/**
 * Where the npm registry's signing keys come from. Outside e2e mode this is
 * always the public registry's keys endpoint (hard-coded, never derived from
 * any other setting), so no configuration can make Freeter trust other keys.
 */
export const defaultNpmKeysUrl = 'https://registry.npmjs.org/-/npm/v1/keys';

/** e2e only: base URL of a local registry stub (`http://127.0.0.1:<port>`). Ignored unless FREETER_E2E_USER_DATA is set. */
export const e2eNpmRegistryEnvVar = 'FREETER_E2E_NPM_REGISTRY';

/** e2e only: the delay of the first automatic plugin update check, in ms (100..60000). Ignored unless FREETER_E2E_USER_DATA is set. */
export const e2ePluginUpdateDelayEnvVar = 'FREETER_E2E_PLUGIN_UPDATE_DELAY_MS';

export interface PluginE2eMode {
  /** plugins may also declare/use `http://127.0.0.1:<port>` origins */
  allowLoopbackHttp: boolean;
  /** origin of the npm registry ("Install from npm" fetches metadata and tarballs only from here) */
  npmRegistryUrl: string;
  /** the registry signing keys endpoint: the public registry's, or the stub's own in e2e mode (test key) */
  npmKeysUrl: string;
  /** the first automatic plugin update check's delay, when e2e mode shortens it */
  pluginUpdateInitialDelayMs?: number;
}

const reLoopbackOrigin = /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/;

/**
 * The plugin test allowances. They apply only in e2e mode, i.e. when
 * FREETER_E2E_USER_DATA moves the whole profile (data dir *and* the plugin
 * approvals) into another directory, so they can never act on the plugins
 * the user approved in their real profile. The env var is honoured by
 * packaged builds too (the e2e suite runs the production build), which is
 * why the allowances are this narrow: loopback IPv4 over http with an
 * explicit port, nothing else. The default (no env var) is https only, the
 * public registry and its signing keys.
 */
export function resolvePluginE2eMode(env: Record<string, string | undefined>): PluginE2eMode {
  const e2e = !!env[userDataOverrideEnvVar]?.trim();
  const registry = env[e2eNpmRegistryEnvVar]?.trim();
  const stub = e2e && registry && reLoopbackOrigin.test(registry) ? registry : undefined;
  const delay = Number(env[e2ePluginUpdateDelayEnvVar]);
  return {
    allowLoopbackHttp: e2e,
    npmRegistryUrl: stub ?? defaultNpmRegistryUrl,
    npmKeysUrl: stub ? `${stub}/-/npm/v1/keys` : defaultNpmKeysUrl,
    ...(e2e && Number.isInteger(delay) && delay >= 100 && delay <= 60_000 ? { pluginUpdateInitialDelayMs: delay } : {}),
  };
}
