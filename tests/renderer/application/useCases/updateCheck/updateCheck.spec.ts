/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createInitUpdateCheckUseCase } from '@/application/useCases/updateCheck/initUpdateCheck';
import { createCheckForUpdatesNowUseCase } from '@/application/useCases/updateCheck/checkForUpdatesNow';
import { createApplyUpdatesConfigUseCase } from '@/application/useCases/updateCheck/applyUpdatesConfig';
import { createOpenUpdateReleasePageUseCase } from '@/application/useCases/updateCheck/openUpdateReleasePage';
import { createDismissUpdateNoticeUseCase } from '@/application/useCases/updateCheck/dismissUpdateNotice';
import { UpdateCheckProvider } from '@/application/interfaces/updateCheckProvider';
import { AppState } from '@/base/state/app';
import { AvailableUpdate, UpdateCheckResult } from '@common/base/updateCheck';
import { fixtureAppConfig } from '@tests/base/fixtures/appConfig';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

const update: AvailableUpdate = {
  version: '3.0.0-alpha.2', tag: 'v3.0.0-alpha.2', name: '', notes: '', prerelease: true, publishedAt: '',
  releaseUrl: 'https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2',
};
const available: UpdateCheckResult = { status: 'update-available', currentVersion: '3.0.0-alpha.1', checkedAt: 1, update };

function stateWith(availableUpdate: AvailableUpdate | null, updates = fixtureAppConfig().updates): AppState {
  return fixtureAppState({
    ui: {
      appConfig: fixtureAppConfig({ updates }),
      updateCheck: { checking: false, lastResult: null, availableUpdate },
    }
  });
}

function mockProvider(overrides: Partial<UpdateCheckProvider> = {}) {
  let listener: ((r: UpdateCheckResult) => void) | null = null;
  const provider = {
    checkNow: jest.fn(async () => available),
    getStatus: jest.fn(async () => null as UpdateCheckResult | null),
    setConfig: jest.fn(async () => undefined),
    onStatusChanged: jest.fn((l: (r: UpdateCheckResult) => void) => { listener = l; return () => { listener = null; }; }),
    ...overrides,
  };
  return { provider, push: (r: UpdateCheckResult) => listener?.(r) };
}

describe('update-check use cases (renderer)', () => {
  describe('initUpdateCheckUseCase()', () => {
    it('sends the saved settings to main, takes the cached status and listens for pushed results', async () => {
      const [appStore] = await fixtureAppStore(stateWith(null, { checkAutomatically: false, includePrereleases: true, dismissedVersion: 'x', checkPlugins: true }));
      const { provider, push } = mockProvider({ getStatus: jest.fn(async () => available) });
      await createInitUpdateCheckUseCase({ appStore, updateCheckProvider: provider })();
      expect(provider.setConfig).toHaveBeenCalledWith({ checkAutomatically: false, includePrereleases: true, checkPlugins: true });
      expect(appStore.get().ui.updateCheck.availableUpdate).toEqual(update);
      push({ status: 'up-to-date', currentVersion: '3.0.0-alpha.1', checkedAt: 5 });
      expect(appStore.get().ui.updateCheck.availableUpdate).toBeNull();
    })

    it('survives IPC failures', async () => {
      const [appStore] = await fixtureAppStore(stateWith(null));
      const { provider } = mockProvider({ setConfig: jest.fn(async () => { throw new Error('x'); }) });
      await expect(createInitUpdateCheckUseCase({ appStore, updateCheckProvider: provider })()).resolves.toBeUndefined();
    })
  })

  describe('checkForUpdatesNowUseCase()', () => {
    it('runs a check with the given channel and stores the result', async () => {
      const [appStore] = await fixtureAppStore(stateWith(null));
      const { provider } = mockProvider();
      await createCheckForUpdatesNowUseCase({ appStore, updateCheckProvider: provider })(false);
      expect(provider.checkNow).toHaveBeenCalledWith(false);
      expect(appStore.get().ui.updateCheck).toEqual({ checking: false, lastResult: available, availableUpdate: update });
    })

    it('marks the state as checking while the request runs', async () => {
      const [appStore] = await fixtureAppStore(stateWith(null));
      let resolve: (r: UpdateCheckResult) => void = () => undefined;
      const { provider } = mockProvider({ checkNow: jest.fn(() => new Promise<UpdateCheckResult>(r => { resolve = r; })) });
      const p = createCheckForUpdatesNowUseCase({ appStore, updateCheckProvider: provider })(null);
      expect(appStore.get().ui.updateCheck.checking).toBe(true);
      resolve(available);
      await p;
      expect(appStore.get().ui.updateCheck.checking).toBe(false);
    })

    it('stores a network error when the IPC call fails', async () => {
      const [appStore] = await fixtureAppStore(stateWith(update));
      const { provider } = mockProvider({ checkNow: jest.fn(async () => { throw new Error('x'); }) });
      await createCheckForUpdatesNowUseCase({ appStore, updateCheckProvider: provider })(null);
      expect(appStore.get().ui.updateCheck.lastResult).toMatchObject({ status: 'error', reason: 'network' });
      expect(appStore.get().ui.updateCheck.availableUpdate).toEqual(update);
      expect(appStore.get().ui.updateCheck.checking).toBe(false);
    })
  })

  describe('applyUpdatesConfigUseCase()', () => {
    it('sends only the scheduling fields to main', async () => {
      const { provider } = mockProvider();
      await createApplyUpdatesConfigUseCase({ updateCheckProvider: provider })({ checkAutomatically: true, includePrereleases: null, dismissedVersion: '9', checkPlugins: false });
      expect(provider.setConfig).toHaveBeenCalledWith({ checkAutomatically: true, includePrereleases: null, checkPlugins: false });
    })
  })

  describe('openUpdateReleasePageUseCase()', () => {
    it('opens the validated release page', async () => {
      const [appStore] = await fixtureAppStore(stateWith(update));
      const shellProvider = { openApp: jest.fn(), openExternal: jest.fn(async () => undefined), openPath: jest.fn() };
      expect(createOpenUpdateReleasePageUseCase({ appStore, shellProvider })()).toBe(true);
      expect(shellProvider.openExternal).toHaveBeenCalledWith('https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2');
    })

    it.each([
      'https://evil.example/Freeter3.msi',
      'http://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2',
      'https://github.com/FreeterApp/Freeter/releases/tag/v3.0.0-alpha.2',
      'file:///C:/evil.exe',
    ])('refuses to open %s', async (releaseUrl) => {
      const [appStore] = await fixtureAppStore(stateWith({ ...update, releaseUrl }));
      const shellProvider = { openApp: jest.fn(), openExternal: jest.fn(async () => undefined), openPath: jest.fn() };
      expect(createOpenUpdateReleasePageUseCase({ appStore, shellProvider })()).toBe(false);
      expect(shellProvider.openExternal).not.toHaveBeenCalled();
    })

    it('does nothing without an update', async () => {
      const [appStore] = await fixtureAppStore(stateWith(null));
      const shellProvider = { openApp: jest.fn(), openExternal: jest.fn(async () => undefined), openPath: jest.fn() };
      expect(createOpenUpdateReleasePageUseCase({ appStore, shellProvider })()).toBe(false);
      expect(shellProvider.openExternal).not.toHaveBeenCalled();
    })
  })

  describe('dismissUpdateNoticeUseCase()', () => {
    it('remembers the dismissed version in the persisted settings', async () => {
      const [appStore] = await fixtureAppStore(stateWith(update));
      createDismissUpdateNoticeUseCase({ appStore })();
      expect(appStore.get().ui.appConfig.updates.dismissedVersion).toBe('3.0.0-alpha.2');
    })

    it('does nothing without an update', async () => {
      const [appStore] = await fixtureAppStore(stateWith(null));
      createDismissUpdateNoticeUseCase({ appStore })();
      expect(appStore.get().ui.appConfig.updates.dismissedVersion).toBe('');
    })
  })
})
