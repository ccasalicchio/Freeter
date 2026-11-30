/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createOpenPluginCatalogueLinkUseCase, createSearchPluginCatalogueUseCase } from '@/application/useCases/plugins/pluginCatalogue';
import { createInitPluginUpdatesUseCase } from '@/application/useCases/plugins/pluginUpdates';
import { PluginProvider } from '@/application/interfaces/pluginProvider';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { PluginInfo, PluginUpdatesStatus } from '@common/base/plugin';
import { pendingPluginUpdates } from '@/base/plugins';

function provider(over: Partial<PluginProvider> = {}): PluginProvider {
  return {
    list: jest.fn(async () => []),
    setEnabled: jest.fn(async () => []),
    httpRequest: jest.fn(async () => ({ ok: false as const, error: 'x' })),
    npmInstall: jest.fn(async () => ({ ok: true as const, list: [], message: '' })),
    npmUpdate: jest.fn(async () => ({ ok: true as const, list: [], message: '' })),
    npmUninstall: jest.fn(async () => ({ ok: true as const, list: [], message: '' })),
    getPluginsDir: jest.fn(async () => '/data/plugins'),
    npmSearch: jest.fn(async (_q: string, from: number) => ({ ok: true as const, page: { entries: [], total: 0, from } })),
    getUpdatesStatus: jest.fn(async () => null),
    onUpdatesChanged: jest.fn(() => () => undefined),
    ...over,
  };
}

const npmPlugin = (version: string, dir = 'clock'): PluginInfo => ({
  dir, path: `/p/${dir}`, status: 'enabled', hash: 'a'.repeat(64),
  manifest: { name: 'freeter-plugin-clock', version, description: '', typeId: 'com.acme.clock', widgetName: 'Clock', widgetDescription: '', minW: 2, minH: 2, main: 'index.js', settings: [], httpAllowedOrigins: [] },
  npm: { name: 'freeter-plugin-clock', version, publisher: 'alice', integrity: 'sha512-x' },
});

describe('plugin catalogue use cases', () => {
  it('searchPluginCatalogue should delegate to main and report errors as messages', async () => {
    const p = provider();
    expect(await createSearchPluginCatalogueUseCase({ pluginProvider: p })(' clock ', 20)).toEqual({ ok: true, page: { entries: [], total: 0, from: 20 } });
    expect(p.npmSearch).toHaveBeenCalledWith('clock', 20);
    const failing = provider({ npmSearch: jest.fn(async () => ({ ok: false as const, error: 'too many searches' })) });
    expect(await createSearchPluginCatalogueUseCase({ pluginProvider: failing })('x')).toEqual({ ok: false, message: 'too many searches' });
    const throwing = provider({ npmSearch: jest.fn(async () => { throw new Error('ipc'); }) });
    expect(await createSearchPluginCatalogueUseCase({ pluginProvider: throwing })('x')).toEqual({ ok: false, message: 'ipc' });
  })

  it('openPluginCatalogueLink should open only the npm page or the declared https repository, through the shell provider', () => {
    const shellProvider: ShellProvider = { openApp: jest.fn(), openExternal: jest.fn(async () => undefined), openPath: jest.fn() };
    const open = createOpenPluginCatalogueLinkUseCase({ shellProvider });
    const entry = { name: 'freeter-plugin-clock', repositoryUrl: 'https://github.com/acme/clock' };
    expect(open(entry, 'https://www.npmjs.com/package/freeter-plugin-clock')).toBe(true);
    expect(open(entry, 'https://github.com/acme/clock')).toBe(true);
    expect(shellProvider.openExternal).toHaveBeenNthCalledWith(1, 'https://www.npmjs.com/package/freeter-plugin-clock');
    expect(shellProvider.openExternal).toHaveBeenNthCalledWith(2, 'https://github.com/acme/clock');
    for (const url of ['https://evil.example/', 'http://github.com/acme/clock', 'javascript:alert(1)', 'file:///C:/Windows/system32/calc.exe']) {
      expect(open(entry, url)).toBe(false);
    }
    expect(open({ name: 'x', repositoryUrl: 'file:///etc/passwd' }, 'file:///etc/passwd')).toBe(false);
    expect(shellProvider.openExternal).toHaveBeenCalledTimes(2);
  })

  it('initPluginUpdates should load the last status and follow pushed ones', async () => {
    const [appStore] = await fixtureAppStore(fixtureAppState({}));
    let push: (s: PluginUpdatesStatus) => void = () => undefined;
    const status: PluginUpdatesStatus = { checkedAt: 1, updates: [{ dir: 'clock', typeId: 'com.acme.clock', name: 'freeter-plugin-clock', current: '1.0.0', latest: '1.1.0' }] };
    const p = provider({
      getUpdatesStatus: jest.fn(async () => status),
      onUpdatesChanged: jest.fn(l => { push = l; return () => undefined; }),
    });
    await createInitPluginUpdatesUseCase({ appStore, pluginProvider: p })();
    expect(appStore.get().ui.plugins.updates).toEqual(status.updates);
    push({ checkedAt: 2, updates: [] });
    expect(appStore.get().ui.plugins.updates).toEqual([]);
  })

  it('pendingPluginUpdates should keep only notices still newer than the installed npm version', () => {
    const u = { dir: 'clock', typeId: 'com.acme.clock', name: 'freeter-plugin-clock', current: '1.0.0', latest: '1.10.0' };
    expect([...pendingPluginUpdates([npmPlugin('1.0.0')], [u]).values()]).toEqual([u]);
    // updated meanwhile (manual Update): the notice clears itself
    expect(pendingPluginUpdates([npmPlugin('1.10.0')], [u]).size).toBe(0);
    expect(pendingPluginUpdates([npmPlugin('2.0.0')], [u]).size).toBe(0);
    // uninstalled, or no longer from npm, or another package in that folder
    expect(pendingPluginUpdates([], [u]).size).toBe(0);
    expect(pendingPluginUpdates([{ ...npmPlugin('1.0.0'), npm: undefined }], [u]).size).toBe(0);
    expect(pendingPluginUpdates([{ ...npmPlugin('1.0.0'), npm: { ...npmPlugin('1.0.0').npm!, name: 'other' } }], [u]).size).toBe(0);
    // 1.9.0 is older than 1.10.0 (semver, not string, comparison)
    expect(pendingPluginUpdates([npmPlugin('1.9.0')], [u]).get('clock')).toEqual({ ...u, current: '1.9.0' });
  })
})
