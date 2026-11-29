/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { render, screen, fireEvent, act } from '@testing-library/react';
import { createApplicationSettingsComponent, createApplicationSettingsViewModelHook} from '@/ui/components/applicationSettings'
import { createAppStateHook } from '@/ui/hooks/appState';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { AppState } from '@/base/state/app';
import userEvent from '@testing-library/user-event';
import { createGetMainHotkeyOptionsUseCase } from '@/application/useCases/applicationSettings/getMainHotkeyOptions';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { fixtureProcessInfoLinux } from '@testscommon/base/fixtures/process';
import { ProcessInfo } from '@common/base/process';
import { fixtureAppConfig } from '@tests/base/fixtures/appConfig';
import { fixtureApplicationSettings } from '@tests/base/state/fixtures/applicationSettings';
import { fixtureModalScreens, fixtureModalScreensData } from '@tests/base/state/fixtures/modalScreens';
import { PluginInfo } from '@common/base/plugin';

async function setup(
  appState: AppState,
  opts?: {
    processInfo?: ProcessInfo
    appVersion?: string
  }
) {
  const [appStore, appStoreForUi] = await fixtureAppStore(appState);
  const useAppState = createAppStateHook(appStoreForUi);
  const processProviderMock: ProcessProvider = {
    getProcessInfo: () => opts?.processInfo || fixtureProcessInfoLinux(),
    getSystemMetrics: jest.fn(),
    execFile: jest.fn(async () => ({ code: 0, stdout: '', stderr: '' }))
  }

  const getMainHotkeyOptionsUseCase = createGetMainHotkeyOptionsUseCase({
    process: processProviderMock
  })
  const closeApplicationSettingsUseCase = jest.fn();
  const updateApplicationSettingsUseCase = jest.fn();
  const saveApplicationSettingsUseCase = jest.fn();
  const showOpenDirDialogUseCase = jest.fn(async () => ({ canceled: true, filePaths: [] }));
  const setLaunchAtStartupUseCase = jest.fn(async () => undefined);
  const applyMcpConfigUseCase = jest.fn(async () => undefined);
  const checkForUpdatesNowUseCase = jest.fn(async () => undefined);
  const applyUpdatesConfigUseCase = jest.fn(async () => undefined);
  const refreshPluginsUseCase = jest.fn(async () => undefined);
  const setPluginEnabledUseCase = jest.fn(async () => undefined);
  const openPluginsFolderUseCase = jest.fn(async () => undefined);
  const installPluginFromNpmUseCase = jest.fn(async (_n: string, _v: string) => ({ ok: true, message: 'Installed x 1.0.0. Enable it to use it.' }));
  const updateNpmPluginUseCase = jest.fn(async (_t: string, _v?: string) => ({ ok: false, message: 'integrity check failed' }));
  const uninstallNpmPluginUseCase = jest.fn(async (_t: string) => ({ ok: true, message: 'Uninstalled x.' }));
  const getAboutInfoUseCase = jest.fn(() => ({
    productInfo: {
      version: opts?.appVersion ?? '3.0.0-alpha.1', builtAt: '', commitHash: '',
      backers: { bronzeSponsors: [], backersPlus: [], backers: [] }
    },
    browser: { name: 'Chrome' as const, ver: '' }
  }));

  const useApplicationSettingsViewModel = createApplicationSettingsViewModelHook({
    useAppState,
    getMainHotkeyOptionsUseCase,
    closeApplicationSettingsUseCase,
    updateApplicationSettingsUseCase,
    saveApplicationSettingsUseCase,
    showOpenDirDialogUseCase,
    setLaunchAtStartupUseCase,
    applyMcpConfigUseCase,
    checkForUpdatesNowUseCase,
    applyUpdatesConfigUseCase,
    getAboutInfoUseCase,
    refreshPluginsUseCase,
    setPluginEnabledUseCase,
    openPluginsFolderUseCase,
    installPluginFromNpmUseCase,
    updateNpmPluginUseCase,
    uninstallNpmPluginUseCase,
  })

  const ApplicationSettings = createApplicationSettingsComponent({
    useApplicationSettingsViewModel
  })
  const comp = render(
    <ApplicationSettings />
  );

  return {
    comp,
    appStore,
    getMainHotkeyOptionsUseCase,
    saveApplicationSettingsUseCase,
    closeApplicationSettingsUseCase,
    updateApplicationSettingsUseCase,
    checkForUpdatesNowUseCase,
    applyUpdatesConfigUseCase,
    applyMcpConfigUseCase,
    refreshPluginsUseCase,
    setPluginEnabledUseCase,
    openPluginsFolderUseCase,
    installPluginFromNpmUseCase,
    updateNpmPluginUseCase,
    uninstallNpmPluginUseCase,
  }
}

describe('<ApplicationSettings />', () => {
  it('should not display the settings dialog, if the appConfig is null', async () => {
    await setup(fixtureAppState({
      ui: {
        appConfig: fixtureAppConfig(),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            applicationSettings: fixtureApplicationSettings({
              appConfig: null
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Application Settings')).not.toBeInTheDocument();
  })

  it('should display the settings dialog, if the appConfig is set', async () => {
    await setup(fixtureAppState({
      ui: {
        appConfig: fixtureAppConfig(),
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            applicationSettings: fixtureApplicationSettings({
              appConfig: fixtureAppConfig(),
            })
          })
        })
      }
    }));

    expect(screen.queryByText('Application Settings')).toBeInTheDocument();
  })

  it('should call a right usecase when clicking the close button', async () => {
    const {closeApplicationSettingsUseCase} = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            applicationSettings: fixtureApplicationSettings({
              appConfig: fixtureAppConfig(),
            })
          })
        })
      }
    }));

    const elButton = screen.getByRole('button', {
      name: /cancel/i
    });

    expect(closeApplicationSettingsUseCase).toBeCalledTimes(0);

    fireEvent.click(elButton);

    expect(closeApplicationSettingsUseCase).toBeCalledTimes(1);
  })

  it('should call a right usecase with right params when clicking the save button', async () => {
    const {saveApplicationSettingsUseCase} = await setup(fixtureAppState({
      ui: {
        modalScreens: fixtureModalScreens({
          data: fixtureModalScreensData({
            applicationSettings: fixtureApplicationSettings({
              appConfig: fixtureAppConfig(),
            })
          })
        })
      }
    }));

    const elButton = screen.getByRole('button', {
      name: /ok/i
    });

    expect(saveApplicationSettingsUseCase).toBeCalledTimes(0);

    fireEvent.click(elButton);

    expect(saveApplicationSettingsUseCase).toBeCalledTimes(1);
  })

  describe('Settings Controls', () => {
    it('should fill inputs with right values', async () => {
      const appConfig = fixtureAppConfig({mainHotkey: '', uiTheme: 'light'});
      const {getMainHotkeyOptionsUseCase, appStore} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              applicationSettings: fixtureApplicationSettings({
                appConfig,
              })
            })
          })
        }
      }));
      const mainHotkeyOptions= getMainHotkeyOptionsUseCase()

      expect(screen.getByRole('combobox', { name: /^Hotkey Combination$/i })).toHaveValue(appConfig.mainHotkey);
      expect(screen.getByRole('combobox', { name: /^User Interface Theme$/i })).toHaveValue(appConfig.uiTheme);

      const appConfig2 = fixtureAppConfig({mainHotkey: mainHotkeyOptions[1].value, uiTheme: 'dark'});
      act(() => appStore.set(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              applicationSettings: fixtureApplicationSettings({
                appConfig: appConfig2,
              })
            })
          })
        }
      })))

      expect(screen.getByRole('combobox', { name: /^Hotkey Combination$/i })).toHaveValue(appConfig2.mainHotkey);
      expect(screen.getByRole('combobox', { name: /^User Interface Theme$/i })).toHaveValue(appConfig2.uiTheme);
    })

    it('should call updateApplicationSettingsUseCase with right args when editing the hotkey', async () => {
      const curHotkey = '';
      const appConfig = fixtureAppConfig({ mainHotkey: curHotkey });
      const {updateApplicationSettingsUseCase, getMainHotkeyOptionsUseCase} = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              applicationSettings: fixtureApplicationSettings({
                appConfig,
              })
            })
          })
        }
      }));
      const hotkeyOptions = getMainHotkeyOptionsUseCase();
      const select = screen.getByRole('combobox', { name: /^Hotkey Combination$/i })

      await userEvent.selectOptions(select, hotkeyOptions[1].caption);

      expect(updateApplicationSettingsUseCase).toBeCalledTimes(1);
      expect(updateApplicationSettingsUseCase).toBeCalledWith({
        ...appConfig,
        mainHotkey: hotkeyOptions[1].value
      })
    })
  })

  describe('Updates', () => {
    function stateWithSettings(updates = fixtureAppConfig().updates, updateCheck?: AppState['ui']['updateCheck']) {
      return fixtureAppState({
        ui: {
          ...(updateCheck ? { updateCheck } : {}),
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              applicationSettings: fixtureApplicationSettings({
                appConfig: fixtureAppConfig({ updates }),
              })
            })
          })
        }
      });
    }

    it('shows automatic checks on, and the automatic channel resolved to pre-releases for an alpha build', async () => {
      await setup(stateWithSettings(), { appVersion: '3.0.0-alpha.1' });
      expect(screen.getByRole('checkbox', { name: /Check for updates automatically/ })).toBeChecked();
      expect(screen.getByRole('combobox', { name: /^Update channel$/ })).toHaveValue('prerelease');
      expect(screen.getByTestId('update-check-status')).toHaveTextContent('Not checked yet.');
    })

    it('resolves the automatic channel to stable for a release build', async () => {
      await setup(stateWithSettings(), { appVersion: '3.0.0' });
      expect(screen.getByRole('combobox', { name: /^Update channel$/ })).toHaveValue('stable');
    })

    it('shows an explicit channel choice', async () => {
      await setup(stateWithSettings({ checkAutomatically: false, includePrereleases: false, dismissedVersion: '' }), { appVersion: '3.0.0-alpha.1' });
      expect(screen.getByRole('checkbox', { name: /Check for updates automatically/ })).not.toBeChecked();
      expect(screen.getByRole('combobox', { name: /^Update channel$/ })).toHaveValue('stable');
    })

    it('stores changes of the checkbox and the channel', async () => {
      const { updateApplicationSettingsUseCase } = await setup(stateWithSettings());
      fireEvent.click(screen.getByRole('checkbox', { name: /Check for updates automatically/ }));
      expect(updateApplicationSettingsUseCase).toHaveBeenLastCalledWith(expect.objectContaining({
        updates: { checkAutomatically: false, includePrereleases: null, dismissedVersion: '' }
      }));
      fireEvent.change(screen.getByRole('combobox', { name: /^Update channel$/ }), { target: { value: 'stable' } });
      expect(updateApplicationSettingsUseCase).toHaveBeenLastCalledWith(expect.objectContaining({
        updates: { checkAutomatically: true, includePrereleases: false, dismissedVersion: '' }
      }));
    })

    it('Check now runs a check with the channel being edited', async () => {
      const { checkForUpdatesNowUseCase } = await setup(stateWithSettings({ checkAutomatically: true, includePrereleases: true, dismissedVersion: '' }));
      fireEvent.click(screen.getByRole('button', { name: 'Check now' }));
      expect(checkForUpdatesNowUseCase).toHaveBeenCalledWith(true);
    })

    it('disables Check now and shows progress while checking, then the result', async () => {
      const { appStore } = await setup(stateWithSettings(), {});
      act(() => {
        const st = appStore.get();
        appStore.set({ ...st, ui: { ...st.ui, updateCheck: { checking: true, lastResult: null, availableUpdate: null } } });
      });
      expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled();
      expect(screen.getByTestId('update-check-status')).toHaveTextContent('Checking for updates…');
      act(() => {
        const st = appStore.get();
        appStore.set({ ...st, ui: { ...st.ui, updateCheck: { checking: false, lastResult: { status: 'up-to-date', currentVersion: '3.0.0-alpha.1', checkedAt: 1 }, availableUpdate: null } } });
      });
      expect(screen.getByRole('button', { name: 'Check now' })).toBeEnabled();
      expect(screen.getByTestId('update-check-status')).toHaveTextContent('You have the latest version (3.0.0-alpha.1).');
    })

    it('OK hands the update settings to main', async () => {
      const updates = { checkAutomatically: false, includePrereleases: true, dismissedVersion: '' };
      const { applyUpdatesConfigUseCase } = await setup(stateWithSettings(updates));
      fireEvent.click(screen.getByRole('button', { name: /ok/i }));
      expect(applyUpdatesConfigUseCase).toHaveBeenCalledWith(updates);
    })
  })
  describe('Plugins', () => {
    const counter: PluginInfo = {
      dir: 'counter', path: '/data/plugins/counter', status: 'disabled', hash: 'a'.repeat(64),
      manifest: { name: 'freeter-plugin-counter', version: '1.2.3', description: 'pkg desc', typeId: 'io.freeter.example.counter', widgetName: 'Counter', widgetDescription: 'Counts clicks', minW: 2, minH: 2, main: 'index.js', settings: [], httpAllowedOrigins: [] },
    };
    const broken: PluginInfo = { dir: 'broken', path: '/data/plugins/broken', status: 'invalid', error: 'package.json is not valid JSON' };

    function stateWith(list: PluginInfo[]) {
      return fixtureAppState({
        ui: {
          appConfig: fixtureAppConfig(),
          plugins: { list, loaded: true },
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              applicationSettings: fixtureApplicationSettings({ appConfig: fixtureAppConfig() })
            })
          })
        }
      });
    }

    it('should list the plugins with name, version, description, path, status and errors, and warn about third-party code', async () => {
      await setup(stateWith([counter, broken]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      expect(screen.getByText(/Plugins are third-party code/)).toBeInTheDocument();
      const items = screen.getAllByTestId('plugin-item');
      expect(items).toHaveLength(2);
      expect(items[0]).toHaveTextContent('Counter');
      expect(items[0]).toHaveTextContent('freeter-plugin-counter 1.2.3');
      expect(items[0]).toHaveTextContent('Counts clicks');
      expect(items[0]).toHaveTextContent('/data/plugins/counter');
      expect(items[0]).toHaveTextContent('Disabled');
      expect(items[1]).toHaveTextContent('Invalid');
      expect(items[1]).toHaveTextContent('package.json is not valid JSON');
      // an invalid plugin can't be enabled
      expect(screen.getAllByRole('checkbox', { name: /Enable plugin/ })).toHaveLength(1);
    })

    it('should enable and disable a plugin through the use case (main asks for consent)', async () => {
      const { setPluginEnabledUseCase } = await setup(stateWith([counter, { ...counter, dir: 'b', status: 'enabled', manifest: { ...counter.manifest!, typeId: 'com.example.b', widgetName: 'B' } }]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      const cb = screen.getByRole('checkbox', { name: 'Enable plugin Counter' });
      expect(cb).not.toBeChecked();
      fireEvent.click(cb);
      expect(setPluginEnabledUseCase).toHaveBeenCalledWith('io.freeter.example.counter', true);
      const cbB = screen.getByRole('checkbox', { name: 'Enable plugin B' });
      expect(cbB).toBeChecked();
      fireEvent.click(cbB);
      expect(setPluginEnabledUseCase).toHaveBeenCalledWith('com.example.b', false);
    })

    it('should mark a changed plugin as needing re-approval', async () => {
      await setup(stateWith([{ ...counter, status: 'changed' }]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      expect(screen.getByTestId('plugin-item')).toHaveTextContent(/Changed since approval/);
      expect(screen.getByRole('checkbox', { name: 'Enable plugin Counter' })).not.toBeChecked();
    })

    it('should show the web access of each plugin', async () => {
      await setup(stateWith([{ ...counter, manifest: { ...counter.manifest!, httpAllowedOrigins: ['https://api.example.com', 'https://b.example.com'] } }]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      expect(screen.getByTestId('plugin-web-access')).toHaveTextContent('Web access: https://api.example.com, https://b.example.com');
    })

    it('should install from npm through the use case and show the outcome', async () => {
      const { installPluginFromNpmUseCase } = await setup(stateWith([]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      fireEvent.click(screen.getByRole('button', { name: 'Install from npm…' }));
      const install = screen.getByRole('button', { name: 'Install' });
      expect(install).toBeDisabled();
      fireEvent.change(screen.getByLabelText('npm package'), { target: { value: '@acme/clock' } });
      fireEvent.change(screen.getByLabelText('Version (optional)'), { target: { value: '1.0.0' } });
      fireEvent.click(install);
      expect(installPluginFromNpmUseCase).toHaveBeenCalledWith('@acme/clock', '1.0.0');
      expect(await screen.findByText('Installed x 1.0.0. Enable it to use it.')).toBeInTheDocument();
      expect(screen.getByLabelText('npm package')).toHaveValue('');
    })

    it('should offer Update and Uninstall for npm-installed plugins only, and show failures', async () => {
      const npmPlugin: PluginInfo = { ...counter, npm: { name: 'freeter-plugin-counter', version: '1.2.3', publisher: 'alice', integrity: 'sha512-x' } };
      const { updateNpmPluginUseCase, uninstallNpmPluginUseCase } = await setup(stateWith([npmPlugin, { ...counter, dir: 'b', manifest: { ...counter.manifest!, typeId: 'com.example.b', widgetName: 'B' } }]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      expect(screen.getAllByTestId('plugin-item')[0]).toHaveTextContent('From npm: freeter-plugin-counter 1.2.3, published by alice');
      expect(screen.queryByRole('button', { name: 'Update plugin B' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Update plugin Counter' }));
      expect(updateNpmPluginUseCase).toHaveBeenCalledWith('io.freeter.example.counter', '');
      expect(await screen.findByText('integrity check failed')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Update version for Counter'), { target: { value: '2.0.0' } });
      fireEvent.click(screen.getByRole('button', { name: 'Update plugin Counter' }));
      expect(updateNpmPluginUseCase).toHaveBeenLastCalledWith('io.freeter.example.counter', '2.0.0');
      await screen.findByText('integrity check failed');
      fireEvent.click(screen.getByRole('button', { name: 'Uninstall plugin Counter' }));
      expect(uninstallNpmPluginUseCase).toHaveBeenCalledWith('io.freeter.example.counter');
      expect(await screen.findByText('Uninstalled x.')).toBeInTheDocument();
    })

    it('should warn about a publisher change on the plugin item', async () => {
      await setup(stateWith([{ ...counter, status: 'changed', npm: { name: 'freeter-plugin-counter', version: '1.3.0', publisher: 'mallory', previousPublisher: 'alice', integrity: 'sha512-x' } }]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      expect(screen.getByTestId('plugin-publisher-changed')).toHaveTextContent('Publisher changed from alice to mallory — this can mean the package was taken over.');
    })

    it('should open the plugins folder and reload the plugins', async () => {
      const { openPluginsFolderUseCase, refreshPluginsUseCase } = await setup(stateWith([]));
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      expect(screen.getByText(/No plugins found/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Open Plugins Folder' }));
      expect(openPluginsFolderUseCase).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: 'Reload Plugins' }));
      expect(refreshPluginsUseCase).toHaveBeenCalledTimes(1);
    })
  })
})
