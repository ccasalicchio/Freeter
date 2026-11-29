/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createRefreshPluginsUseCase } from '@/application/useCases/plugins/refreshPlugins';
import { createSetPluginEnabledUseCase } from '@/application/useCases/plugins/setPluginEnabled';
import { createOpenPluginsFolderUseCase } from '@/application/useCases/plugins/openPluginsFolder';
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
    getPluginsDir: jest.fn(async () => '/data/plugins'),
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
    expect(appStore.get().ui.plugins).toEqual({ list: [], loaded: true });
  })

  it('setPluginEnabled should go through main (which asks for consent) and apply the returned list', async () => {
    const { appStore, refreshPluginsUseCase, pluginProvider } = await setup();
    await createSetPluginEnabledUseCase({ pluginProvider, refreshPluginsUseCase })('io.freeter.example.counter', true);
    expect(pluginProvider.setEnabled).toHaveBeenCalledWith('io.freeter.example.counter', true);
    expect(pluginProvider.list).not.toHaveBeenCalled();
    expect(appStore.get().ui.plugins.list).toEqual([enabled]);
  })

  it('openPluginsFolder should open the plugins dir with the shell', async () => {
    const { pluginProvider } = await setup();
    const shellProvider: ShellProvider = { openApp: jest.fn(), openExternal: jest.fn(), openPath: jest.fn(async () => '') };
    await createOpenPluginsFolderUseCase({ pluginProvider, shellProvider })();
    expect(shellProvider.openPath).toHaveBeenCalledWith('/data/plugins');
  })
})
