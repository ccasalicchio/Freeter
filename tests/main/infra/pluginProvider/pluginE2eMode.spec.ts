/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { defaultNpmKeysUrl, defaultNpmRegistryUrl, resolvePluginE2eMode } from '@/infra/pluginProvider/pluginE2eMode';

describe('resolvePluginE2eMode()', () => {
  it('should allow https origins and the public registry only, outside e2e mode', () => {
    expect(resolvePluginE2eMode({})).toEqual({ allowLoopbackHttp: false, npmRegistryUrl: defaultNpmRegistryUrl, npmKeysUrl: defaultNpmKeysUrl });
    expect(defaultNpmRegistryUrl).toBe('https://registry.npmjs.org');
    expect(defaultNpmKeysUrl).toBe('https://registry.npmjs.org/-/npm/v1/keys');
  })

  it('should ignore the registry override without FREETER_E2E_USER_DATA', () => {
    expect(resolvePluginE2eMode({ FREETER_E2E_NPM_REGISTRY: 'http://127.0.0.1:4873', FREETER_E2E_PLUGIN_UPDATE_DELAY_MS: '500' }))
      .toEqual({ allowLoopbackHttp: false, npmRegistryUrl: defaultNpmRegistryUrl, npmKeysUrl: defaultNpmKeysUrl });
  })

  it('should allow loopback http and a loopback registry stub in e2e mode', () => {
    expect(resolvePluginE2eMode({ FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_NPM_REGISTRY: 'http://127.0.0.1:4873' }))
      .toEqual({ allowLoopbackHttp: true, npmRegistryUrl: 'http://127.0.0.1:4873', npmKeysUrl: 'http://127.0.0.1:4873/-/npm/v1/keys' });
  })

  // production must never accept registry keys from anywhere but registry.npmjs.org
  const keyEnvs: Record<string, string | undefined>[] = [
    {},
    { FREETER_E2E_NPM_REGISTRY: 'http://127.0.0.1:4873' },
    { FREETER_E2E_NPM_REGISTRY: 'https://evil.example' },
    { FREETER_E2E_USER_DATA: '   ', FREETER_E2E_NPM_REGISTRY: 'http://127.0.0.1:4873' },
    { FREETER_E2E_USER_DATA: '/tmp/p' },
    { FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_NPM_REGISTRY: 'https://evil.example' },
    { FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_NPM_REGISTRY: 'http://10.0.0.1:4873' },
    { FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_NPM_REGISTRY: 'http://127.0.0.1:4873/-/npm/v1/keys#' },
  ];
  it.each(keyEnvs)('should take the registry keys only from registry.npmjs.org unless e2e mode has a loopback stub: %o', env => {
    expect(resolvePluginE2eMode(env).npmKeysUrl).toBe('https://registry.npmjs.org/-/npm/v1/keys');
  })

  it('should shorten the first plugin update check only in e2e mode, within bounds', () => {
    expect(resolvePluginE2eMode({ FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_PLUGIN_UPDATE_DELAY_MS: '500' }).pluginUpdateInitialDelayMs).toBe(500);
    expect(resolvePluginE2eMode({ FREETER_E2E_PLUGIN_UPDATE_DELAY_MS: '500' }).pluginUpdateInitialDelayMs).toBeUndefined();
    for (const v of ['0', '99', '60001', 'x', '1.5', '']) {
      expect(resolvePluginE2eMode({ FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_PLUGIN_UPDATE_DELAY_MS: v }).pluginUpdateInitialDelayMs).toBeUndefined();
    }
  })

  const badRegistries = ['https://evil.example', 'http://localhost:4873', 'http://127.0.0.1', 'http://127.0.0.1:4873/', 'http://10.0.0.1:4873'];
  it.each(badRegistries)('should refuse the registry override %s even in e2e mode', registry => {
    expect(resolvePluginE2eMode({ FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_NPM_REGISTRY: registry }).npmRegistryUrl).toBe(defaultNpmRegistryUrl);
  })
})
