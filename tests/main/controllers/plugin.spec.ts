/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import * as channels from '@common/ipc/channels';
import { createPluginControllers, pluginConsentMessage } from '@/controllers/plugin';
import { PluginProvider } from '@/infra/pluginProvider/pluginProvider';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';
import { PluginInfo, PluginManifest } from '@common/base/plugin';

const info: PluginInfo & { manifest: PluginManifest } = {
  dir: 'counter', path: '/data/plugins/counter', status: 'disabled', hash: 'f'.repeat(64),
  manifest: { name: 'freeter-plugin-counter', version: '1.0.0', description: '', typeId: 'io.freeter.example.counter', widgetName: 'Counter', widgetDescription: '', minW: 2, minH: 2, main: 'index.js', settings: [] },
};

function setup() {
  const pluginProvider: PluginProvider = {
    pluginsDir: '/data/plugins',
    list: jest.fn(async () => [info]),
    setEnabled: jest.fn(async () => [info]),
    getFrame: jest.fn(),
  };
  const confirmEnable = jest.fn(async () => true);
  const ensureDir = jest.fn(async () => undefined);
  const [listCtrl, setEnabledCtrl, getDirCtrl] = createPluginControllers({ pluginProvider, confirmEnable, ensureDir });
  return { pluginProvider, confirmEnable, ensureDir, listCtrl, setEnabledCtrl, getDirCtrl };
}

describe('PluginControllers', () => {
  it('should not expose any channel returning plugin code', () => {
    expect(Object.keys(channels).filter(k => /^ipc.*Channel$/.test(k) && /plugin/i.test(k)).sort())
      .toEqual(['ipcPluginsGetDirChannel', 'ipcPluginsListChannel', 'ipcPluginsSetEnabledChannel']);
    expect(Object.keys(channels)).not.toContain('ipcLoadPluginChannel');
  })

  it('should list the plugins', async () => {
    const { listCtrl } = setup();
    expect(listCtrl.channel).toBe(channels.ipcPluginsListChannel);
    expect(await listCtrl.handle(fixtureIpcMainEvent())).toEqual([info]);
  })

  it('should enable through the provider with the main-owned consent prompt', async () => {
    const { setEnabledCtrl, pluginProvider, confirmEnable } = setup();
    expect(setEnabledCtrl.channel).toBe(channels.ipcPluginsSetEnabledChannel);
    await setEnabledCtrl.handle(fixtureIpcMainEvent(), info.manifest.typeId, true);
    expect(pluginProvider.setEnabled).toHaveBeenCalledWith(info.manifest.typeId, true, confirmEnable);
  })

  it('should ignore malformed arguments', async () => {
    const { setEnabledCtrl, pluginProvider } = setup();
    await setEnabledCtrl.handle(fixtureIpcMainEvent(), 42 as unknown as string, 'yes' as unknown as boolean);
    expect(pluginProvider.setEnabled).not.toHaveBeenCalled();
    expect(pluginProvider.list).toHaveBeenCalled();
  })

  it('should return the plugins dir, creating it', async () => {
    const { getDirCtrl, ensureDir } = setup();
    expect(getDirCtrl.channel).toBe(channels.ipcPluginsGetDirChannel);
    expect(await getDirCtrl.handle(fixtureIpcMainEvent())).toBe('/data/plugins');
    expect(ensureDir).toHaveBeenCalledWith('/data/plugins');
  })
})

describe('pluginConsentMessage()', () => {
  it('should warn that plugins are third-party code and show what is being approved', () => {
    const m = pluginConsentMessage(info);
    expect(m.message).toContain('Counter');
    expect(m.message).toContain('1.0.0');
    expect(m.detail).toMatch(/third-party code/);
    expect(m.detail).toContain(info.path);
    expect(m.detail).toContain(info.hash);
    expect(m.detail).toMatch(/disabled again until you re-approve/);
    expect(m.buttons).toEqual(['Enable', 'Cancel']);
  })
})
