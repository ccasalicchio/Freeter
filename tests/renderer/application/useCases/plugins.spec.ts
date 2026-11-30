/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createRefreshPluginsUseCase } from '@/application/useCases/plugins/refreshPlugins';
import { createSetPluginEnabledUseCase } from '@/application/useCases/plugins/setPluginEnabled';
import { createOpenPluginsFolderUseCase } from '@/application/useCases/plugins/openPluginsFolder';
import { createInstallPluginFromNpmUseCase, createUninstallNpmPluginUseCase, createUpdateNpmPluginUseCase } from '@/application/useCases/plugins/npmPlugins';
import { PluginProvider } from '@/application/interfaces/pluginProvider';
import { ShellProvider } from '@/application/interfaces/shellProvider';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { PluginInfo } from '@common/base/plugin';
import { fixtureWidgetTypeA } from '@tests/base/fixtures/widgetType';
import { WidgetType } from '@/base/widgetType';

const enabled: PluginInfo = {
  dir: 'counter', path: '/p/counter', status: 'enabled', hash: 'a'.repeat(64),
  manifest: { name: 'c', version: '1.0.0', description: '', typeId: 'io.freeter.example.counter', widgetName: 'Counter', widgetDescription: '', minW: 2, minH: 2, main: 'index.js', settings: [], httpAllowedOrigins: [] },
};

async function setup(listRes: PluginInfo[] = [enabled]) {
  const [appStore] = await fixtureAppStore(fixtureAppState({}));
  const pluginProvider: PluginProvider = {
    list: jest.fn(async () => listRes),
    setEnabled: jest.fn(async () => listRes),
    httpRequest: jest.fn(async () => ({ ok: false as const, error: 'x' })),
    npmInstall: jest.fn(async () => ({ ok: true as const, list: listRes, message: 'Installed x 1.0.0' })),
    npmUpdate: jest.fn(async () => ({ ok: false as const, error: 'integrity check failed' })),
    npmUninstall: jest.fn(async () => ({ ok: true as const, list: [], message: 'Uninstalled x' })),
    getPluginsDir: jest.fn(async () => '/data/plugins'),
    npmSearch: jest.fn(async (_q: string, from: number) => ({ ok: true as const, page: { entries: [], total: 0, from } })),
    getUpdatesStatus: jest.fn(async () => null),
    onUpdatesChanged: jest.fn(() => () => undefined),
  };
  const createPluginWidgetType = jest.fn(i => ({ ...fixtureWidgetTypeA(), id: i.manifest.typeId }) as WidgetType);
  const refreshPluginsUseCase = createRefreshPluginsUseCase({ appStore, pluginProvider, createPluginWidgetType });
  return { appStore, pluginProvider, createPluginWidgetType, refreshPluginsUseCase };
}

describe('plugin use cases', () => {
  it('refreshPlugins should rescan and register the plugin types', async () => {
    const { appStore, refreshPluginsUseCase, pluginProvider } = await setup();
    await refreshPluginsUseCase();
    expect(pluginProvider.list).toHaveBeenCalled();
    expect(appStore.get().ui.plugins.list).toEqual([enabled]);
    expect(appStore.get().entities.widgetTypes['io.freeter.example.counter']).toBeDefined();
    expect(appStore.get().ui.palette.widgetTypeIds).toContain('io.freeter.example.counter');
  })

  it('refreshPlugins should survive a failing scan', async () => {
    const { appStore, refreshPluginsUseCase, pluginProvider } = await setup();
    (pluginProvider.list as jest.Mock).mockRejectedValueOnce(new Error('ipc'));
    await refreshPluginsUseCase();
    expect(appStore.get().ui.plugins).toEqual({ list: [], loaded: true, updates: [] });
  })

  it('setPluginEnabled should go through main (which asks for consent) and apply the returned list', async () => {
    const { appStore, refreshPluginsUseCase, pluginProvider } = await setup();
    await createSetPluginEnabledUseCase({ pluginProvider, refreshPluginsUseCase })('io.freeter.example.counter', true);
    expect(pluginProvider.setEnabled).toHaveBeenCalledWith('io.freeter.example.counter', true);
    expect(pluginProvider.list).not.toHaveBeenCalled();
    expect(appStore.get().ui.plugins.list).toEqual([enabled]);
  })

  it('installPluginFromNpm should go through main and apply the returned list', async () => {
    const { appStore, refreshPluginsUseCase, pluginProvider } = await setup();
    const res = await createInstallPluginFromNpmUseCase({ pluginProvider, refreshPluginsUseCase })(' x ', ' 1.0.0 ');
    expect(res).toEqual({ ok: true, message: 'Installed x 1.0.0' });
    expect(pluginProvider.npmInstall).toHaveBeenCalledWith('x', '1.0.0');
    expect(appStore.get().ui.plugins.list).toEqual([enabled]);
  })

  it('updateNpmPlugin should report a failure without touching the list', async () => {
    const { appStore, refreshPluginsUseCase, pluginProvider } = await setup();
    const res = await createUpdateNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase })('io.freeter.example.counter');
    expect(res).toEqual({ ok: false, message: 'integrity check failed' });
    expect(pluginProvider.npmUpdate).toHaveBeenCalledWith('io.freeter.example.counter', '');
    await createUpdateNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase })('io.freeter.example.counter', ' 2.0.0 ');
    expect(pluginProvider.npmUpdate).toHaveBeenLastCalledWith('io.freeter.example.counter', '2.0.0');
    expect(appStore.get().ui.plugins.loaded).toBe(false);
    (pluginProvider.npmUpdate as jest.Mock).mockRejectedValueOnce(new Error('ipc down'));
    expect(await createUpdateNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase })('x')).toEqual({ ok: false, message: 'ipc down' });
  })

  it('uninstallNpmPlugin should go through main and apply the returned list', async () => {
    const { appStore, refreshPluginsUseCase, pluginProvider } = await setup();
    expect(await createUninstallNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase })('io.freeter.example.counter')).toEqual({ ok: true, message: 'Uninstalled x' });
    expect(appStore.get().ui.plugins.list).toEqual([]);
  })

  it('openPluginsFolder should open the plugins dir with the shell', async () => {
    const { pluginProvider } = await setup();
    const shellProvider: ShellProvider = { openApp: jest.fn(), openExternal: jest.fn(), openPath: jest.fn(async () => '') };
    await createOpenPluginsFolderUseCase({ pluginProvider, shellProvider })();
    expect(shellProvider.openPath).toHaveBeenCalledWith('/data/plugins');
  })
})
