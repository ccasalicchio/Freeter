/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { defaultNpmRegistryUrl, resolvePluginE2eMode } from '@/infra/pluginProvider/pluginE2eMode';

describe('resolvePluginE2eMode()', () => {
  it('should allow https origins and the public registry only, outside e2e mode', () => {
    expect(resolvePluginE2eMode({})).toEqual({ allowLoopbackHttp: false, npmRegistryUrl: defaultNpmRegistryUrl });
    expect(defaultNpmRegistryUrl).toBe('https://registry.npmjs.org');
  })

  it('should ignore the registry override without FREETER_E2E_USER_DATA', () => {
    expect(resolvePluginE2eMode({ FREETER_E2E_NPM_REGISTRY: 'http://127.0.0.1:4873' }))
      .toEqual({ allowLoopbackHttp: false, npmRegistryUrl: defaultNpmRegistryUrl });
  })

  it('should allow loopback http and a loopback registry stub in e2e mode', () => {
    expect(resolvePluginE2eMode({ FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_NPM_REGISTRY: 'http://127.0.0.1:4873' }))
      .toEqual({ allowLoopbackHttp: true, npmRegistryUrl: 'http://127.0.0.1:4873' });
  })

  const badRegistries = ['https://evil.example', 'http://localhost:4873', 'http://127.0.0.1', 'http://127.0.0.1:4873/', 'http://10.0.0.1:4873'];
  it.each(badRegistries)('should refuse the registry override %s even in e2e mode', registry => {
    expect(resolvePluginE2eMode({ FREETER_E2E_USER_DATA: '/tmp/p', FREETER_E2E_NPM_REGISTRY: registry }).npmRegistryUrl).toBe(defaultNpmRegistryUrl);
  })
})
