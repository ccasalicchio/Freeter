/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import * as channels from '@common/ipc/channels';
import { createPluginControllers, pluginConsentMessage, pluginUninstallMessage } from '@/controllers/plugin';
import { PluginProvider } from '@/infra/pluginProvider/pluginProvider';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';
import { PluginInfo, PluginManifest } from '@common/base/plugin';

const info: PluginInfo & { manifest: PluginManifest } = {
  dir: 'counter', path: '/data/plugins/counter', status: 'disabled', hash: 'f'.repeat(64),
  manifest: { name: 'freeter-plugin-counter', version: '1.0.0', description: '', typeId: 'io.freeter.example.counter', widgetName: 'Counter', widgetDescription: '', minW: 2, minH: 2, main: 'index.js', settings: [], httpAllowedOrigins: [] },
};

function setup() {
  const pluginProvider: PluginProvider = {
    pluginsDir: '/data/plugins',
    list: jest.fn(async () => [info]),
    setEnabled: jest.fn(async () => [info]),
    getFrame: jest.fn(),
    getApprovedHttpOrigins: jest.fn(),
  };
  const confirmEnable = jest.fn(async () => true);
  const ensureDir = jest.fn(async () => undefined);
  const pluginHttpBroker = { request: jest.fn(async () => ({ ok: true, status: 200, statusText: 'OK', url: 'https://api.example.com/', headers: {}, body: 'hi' })) };
  const pluginInstaller = {
    install: jest.fn(async () => ({ list: [info], message: 'Installed' })),
    update: jest.fn(async () => ({ list: [info], message: 'Updated' })),
    uninstall: jest.fn(async () => ({ list: [], message: 'Uninstalled' })),
    cleanup: jest.fn(async () => undefined),
    search: jest.fn(async (_q: string, from: number) => ({ entries: [], total: 0, from })),
    checkUpdates: jest.fn(async () => []),
  };
  const confirmUninstall = jest.fn(async () => true);
  const updatesStatus = { checkedAt: 5, updates: [{ dir: 'counter', typeId: 'io.freeter.example.counter', name: 'freeter-plugin-counter', current: '1.0.0', latest: '1.1.0' }] };
  const getUpdatesStatus = jest.fn(() => updatesStatus);
  const [
    listCtrl, setEnabledCtrl, getDirCtrl, httpCtrl, npmInstallCtrl, npmUpdateCtrl, npmUninstallCtrl, npmSearchCtrl, updatesStatusCtrl,
  ] = createPluginControllers({
    pluginProvider, confirmEnable, ensureDir, pluginHttpBroker, pluginInstaller, confirmUninstall, getUpdatesStatus,
  });
  return {
    pluginProvider, confirmEnable, ensureDir, pluginHttpBroker, pluginInstaller, confirmUninstall, getUpdatesStatus, updatesStatus,
    listCtrl, setEnabledCtrl, getDirCtrl, httpCtrl, npmInstallCtrl, npmUpdateCtrl, npmUninstallCtrl, npmSearchCtrl, updatesStatusCtrl,
  };
}

describe('PluginControllers', () => {
  it('should not expose any channel returning plugin code', () => {
    expect(Object.keys(channels).filter(k => /^ipc.*Channel$/.test(k) && /plugin/i.test(k)).sort())
      .toEqual([
        'ipcPluginsGetDirChannel', 'ipcPluginsHttpRequestChannel', 'ipcPluginsListChannel',
        'ipcPluginsNpmInstallChannel', 'ipcPluginsNpmSearchChannel', 'ipcPluginsNpmUninstallChannel', 'ipcPluginsNpmUpdateChannel', 'ipcPluginsSetEnabledChannel',
        'ipcPluginsUpdatesChangedChannel', 'ipcPluginsUpdatesGetStatusChannel',
      ]);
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

  it('should pass a plugin http request to the broker and wrap the result', async () => {
    const { httpCtrl, pluginHttpBroker } = setup();
    expect(httpCtrl.channel).toBe(channels.ipcPluginsHttpRequestChannel);
    const res = await httpCtrl.handle(fixtureIpcMainEvent(), info.manifest.typeId, { url: 'https://api.example.com/' });
    expect(pluginHttpBroker.request).toHaveBeenCalledWith(info.manifest.typeId, { url: 'https://api.example.com/' });
    expect(res).toEqual({ ok: true, response: expect.objectContaining({ status: 200, body: 'hi' }) });
  })

  it('should return a refused http request as an error result', async () => {
    const { httpCtrl, pluginHttpBroker } = setup();
    pluginHttpBroker.request.mockRejectedValueOnce(new Error('url is not on an allowed origin'));
    expect(await httpCtrl.handle(fixtureIpcMainEvent(), info.manifest.typeId, { url: 'https://evil.example/' }))
      .toEqual({ ok: false, error: 'url is not on an allowed origin' });
    expect(await httpCtrl.handle(fixtureIpcMainEvent(), 7 as unknown as string, { url: 'x' })).toEqual({ ok: false, error: 'invalid request' });
  })

  it('should install, update and uninstall npm plugins through the installer', async () => {
    const { npmInstallCtrl, npmUpdateCtrl, npmUninstallCtrl, pluginInstaller, confirmUninstall } = setup();
    expect(npmInstallCtrl.channel).toBe(channels.ipcPluginsNpmInstallChannel);
    expect(await npmInstallCtrl.handle(fixtureIpcMainEvent(), ' @acme/clock ', '1.0.0')).toEqual({ ok: true, list: [info], message: 'Installed' });
    expect(pluginInstaller.install).toHaveBeenCalledWith('@acme/clock', '1.0.0');
    expect(await npmUpdateCtrl.handle(fixtureIpcMainEvent(), info.manifest.typeId, '')).toMatchObject({ ok: true, message: 'Updated' });
    expect(pluginInstaller.update).toHaveBeenCalledWith(info.manifest.typeId, '');
    await npmUpdateCtrl.handle(fixtureIpcMainEvent(), info.manifest.typeId, '2.0.0');
    expect(pluginInstaller.update).toHaveBeenLastCalledWith(info.manifest.typeId, '2.0.0');
    expect(await npmUninstallCtrl.handle(fixtureIpcMainEvent(), info.manifest.typeId)).toMatchObject({ ok: true, message: 'Uninstalled' });
    expect(pluginInstaller.uninstall).toHaveBeenCalledWith(info.manifest.typeId, confirmUninstall);
  })

  it('should return npm failures and malformed arguments as errors', async () => {
    const { npmInstallCtrl, npmUpdateCtrl, npmUninstallCtrl, pluginInstaller } = setup();
    pluginInstaller.install.mockRejectedValueOnce(new Error('integrity check failed'));
    expect(await npmInstallCtrl.handle(fixtureIpcMainEvent(), 'x', '')).toEqual({ ok: false, error: 'integrity check failed' });
    expect(await npmInstallCtrl.handle(fixtureIpcMainEvent(), 1 as unknown as string, '')).toEqual({ ok: false, error: 'invalid request' });
    expect(await npmUpdateCtrl.handle(fixtureIpcMainEvent(), {} as unknown as string, '')).toEqual({ ok: false, error: 'invalid request' });
    expect(await npmUpdateCtrl.handle(fixtureIpcMainEvent(), 'com.a.b', 2 as unknown as string)).toEqual({ ok: false, error: 'invalid request' });
    expect(await npmUninstallCtrl.handle(fixtureIpcMainEvent(), null as unknown as string)).toEqual({ ok: false, error: 'invalid request' });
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
    expect(m.detail).toMatch(/can't make web requests/);
  })

  it('should list the allowed origins the user approves', () => {
    const m = pluginConsentMessage({ ...info, manifest: { ...info.manifest, httpAllowedOrigins: ['https://api.example.com', 'https://cdn.example.org:8443'] } });
    expect(m.detail).not.toMatch(/can't make web requests/);
    expect(m.detail).toContain('https://api.example.com');
    expect(m.detail).toContain('https://cdn.example.org:8443');
    expect(m.detail).toMatch(/can be sent to these sites/);
  })

  it('should say what uninstalling deletes', () => {
    const m = pluginUninstallMessage({ ...info, npm: { name: '@acme/freeter-clock', version: '2.1.0', publisher: 'alice', integrity: 'sha512-x' } });
    expect(m.message).toContain('@acme/freeter-clock');
    expect(m.detail).toContain(info.path);
    expect(m.buttons).toEqual(['Uninstall', 'Cancel']);
    expect(m.defaultId).toBe(1);
  })

  it('should lead with a takeover warning when the publisher changed, with decline as the default', () => {
    const m = pluginConsentMessage({ ...info, npm: { name: '@acme/freeter-clock', version: '2.2.0', publisher: 'mallory', previousPublisher: 'alice', integrity: 'sha512-x' } });
    expect(m.message.startsWith('⚠ Publisher changed from alice to mallory — this can mean the package was taken over.')).toBe(true);
    expect(m.buttons).toEqual(['Enable Anyway', 'Cancel']);
    expect(m.buttons[m.defaultId]).toBe('Cancel');
    expect(m.cancelId).toBe(m.defaultId);
    const unflagged = pluginConsentMessage({ ...info, npm: { name: 'x', version: '1.0.0', publisher: 'alice', integrity: 'sha512-x' } });
    expect(unflagged.message).not.toMatch(/Publisher changed/);
    expect(unflagged.buttons[unflagged.defaultId]).toBe('Cancel');
    expect(pluginConsentMessage({ ...info, npm: { name: 'x', version: '1.0.0', publisher: 'bob', previousPublisher: '', integrity: 'sha512-x' } }).message)
      .toMatch(/^⚠ Publisher changed from unknown to bob/);
  })

  it('should show the npm package, version and publisher of an npm-installed plugin', () => {
    const m = pluginConsentMessage({ ...info, npm: { name: '@acme/freeter-clock', version: '2.1.0', publisher: 'alice', integrity: 'sha512-x' } });
    expect(m.detail).toContain('Installed from npm: @acme/freeter-clock 2.1.0, published by alice');
    expect(m.detail).toMatch(/trust-on-install/);
    // a record from before signatures and provenance were checked says so
    expect(m.detail).toContain('npm registry signature: not checked');
    expect(m.detail).toContain('Provenance: not checked');
  })

  it('should show the verified registry signature and the provenance claim, labelled unverified', () => {
    const npm = { name: '@acme/freeter-clock', version: '2.1.0', publisher: 'alice', integrity: 'sha512-x', signature: { keyids: ['SHA256:k'] } };
    const claim = pluginConsentMessage({ ...info, npm: { ...npm, provenance: { status: 'claim', builder: 'GitHub Actions', repository: 'https://github.com/acme/clock', commit: 'a'.repeat(40) } } });
    expect(claim.detail).toContain('npm registry signature: verified.');
    expect(claim.detail).toContain(`Unverified provenance claim: built by GitHub Actions from https://github.com/acme/clock@${'a'.repeat(40)}`);
    expect(claim.detail).toContain('Freeter did not verify its Sigstore signature');
    const none = pluginConsentMessage({ ...info, npm: { ...npm, provenance: { status: 'none' } } });
    expect(none.detail).toContain('No provenance.');
    expect(none.detail).not.toMatch(/Unverified provenance claim/);
  })
})

describe('PluginControllers: Browse plugins and update notices', () => {
  it('should search through the installer and report failures as errors', async () => {
    const { npmSearchCtrl, pluginInstaller } = setup();
    expect(npmSearchCtrl.channel).toBe(channels.ipcPluginsNpmSearchChannel);
    expect(await npmSearchCtrl.handle(fixtureIpcMainEvent(), 'clock', 20)).toEqual({ ok: true, page: { entries: [], total: 0, from: 20 } });
    expect(pluginInstaller.search).toHaveBeenCalledWith('clock', 20);
    pluginInstaller.search.mockRejectedValueOnce(new Error('too many searches'));
    expect(await npmSearchCtrl.handle(fixtureIpcMainEvent(), 'clock', 0)).toEqual({ ok: false, error: 'too many searches' });
    for (const args of [[1, 0], ['x', '0'], ['x'.repeat(2000), 0]] as unknown as [string, number][]) {
      expect(await npmSearchCtrl.handle(fixtureIpcMainEvent(), ...args)).toEqual({ ok: false, error: 'invalid request' });
    }
  })

  it('should return the last update check without running one', async () => {
    const { updatesStatusCtrl, updatesStatus, pluginInstaller } = setup();
    expect(updatesStatusCtrl.channel).toBe(channels.ipcPluginsUpdatesGetStatusChannel);
    expect(await updatesStatusCtrl.handle(fixtureIpcMainEvent())).toBe(updatesStatus);
    expect(pluginInstaller.checkUpdates).not.toHaveBeenCalled();
  })
})
