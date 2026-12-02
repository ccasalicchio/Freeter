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
import { PluginInfo, PluginUpdateInfo } from '@common/base/plugin';
import { PluginCatalogueEntry } from '@common/base/pluginCatalogue';
import { PluginCatalogueSearchResult } from '@/application/useCases/plugins/pluginCatalogue';

async function setup(
  appState: AppState,
  opts?: {
    processInfo?: ProcessInfo
    appVersion?: string
    search?: (q: string, from?: number) => Promise<PluginCatalogueSearchResult>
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
  const searchPluginCatalogueUseCase = jest.fn(opts?.search
    ?? (async (_q: string, _from?: number): Promise<PluginCatalogueSearchResult> => ({ ok: true, page: { entries: [], total: 0, from: 0 } })));
  const openPluginCatalogueLinkUseCase = jest.fn((_e: Pick<PluginCatalogueEntry, 'name' | 'repositoryUrl'>, _url: string) => true);
  const copyTextToClipboardUseCase = jest.fn(async (_text: string) => undefined);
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
    searchPluginCatalogueUseCase,
    openPluginCatalogueLinkUseCase,
    copyTextToClipboardUseCase,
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
    searchPluginCatalogueUseCase,
    openPluginCatalogueLinkUseCase,
    copyTextToClipboardUseCase,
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
      await setup(stateWithSettings({ checkAutomatically: false, includePrereleases: false, dismissedVersion: '', checkPlugins: true }), { appVersion: '3.0.0-alpha.1' });
      expect(screen.getByRole('checkbox', { name: /Check for updates automatically/ })).not.toBeChecked();
      expect(screen.getByRole('combobox', { name: /^Update channel$/ })).toHaveValue('stable');
    })

    it('stores changes of the checkbox and the channel', async () => {
      const { updateApplicationSettingsUseCase } = await setup(stateWithSettings());
      fireEvent.click(screen.getByRole('checkbox', { name: /Check for updates automatically/ }));
      expect(updateApplicationSettingsUseCase).toHaveBeenLastCalledWith(expect.objectContaining({
        updates: { checkAutomatically: false, includePrereleases: null, dismissedVersion: '', checkPlugins: true }
      }));
      fireEvent.change(screen.getByRole('combobox', { name: /^Update channel$/ }), { target: { value: 'stable' } });
      expect(updateApplicationSettingsUseCase).toHaveBeenLastCalledWith(expect.objectContaining({
        updates: { checkAutomatically: true, includePrereleases: false, dismissedVersion: '', checkPlugins: true }
      }));
    })

    it('stores the "Check plugins for updates" setting (default on)', async () => {
      const { updateApplicationSettingsUseCase } = await setup(stateWithSettings());
      const cb = screen.getByRole('checkbox', { name: /Check plugins for updates/ });
      expect(cb).toBeChecked();
      fireEvent.click(cb);
      expect(updateApplicationSettingsUseCase).toHaveBeenLastCalledWith(expect.objectContaining({
        updates: { checkAutomatically: true, includePrereleases: null, dismissedVersion: '', checkPlugins: false }
      }));
    })

    it('stores the "Show widget names on Shelf buttons" setting (default on)', async () => {
      const { updateApplicationSettingsUseCase } = await setup(stateWithSettings());
      const cb = screen.getByRole('checkbox', { name: /Show widget names on Shelf buttons/ });
      expect(cb).toBeChecked();
      fireEvent.click(cb);
      expect(updateApplicationSettingsUseCase).toHaveBeenLastCalledWith(expect.objectContaining({ shelfShowNames: false }));
    })

    it('Check now runs a check with the channel being edited', async () => {
      const { checkForUpdatesNowUseCase } = await setup(stateWithSettings({ checkAutomatically: true, includePrereleases: true, dismissedVersion: '', checkPlugins: true }));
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
      const updates = { checkAutomatically: false, includePrereleases: true, dismissedVersion: '', checkPlugins: true };
      const { applyUpdatesConfigUseCase } = await setup(stateWithSettings(updates));
      fireEvent.click(screen.getByRole('button', { name: /ok/i }));
      expect(applyUpdatesConfigUseCase).toHaveBeenCalledWith(updates);
    })
  })
  describe('MCP: connecting from WSL', () => {
    it('shows the WSL steps for the current port and token, and copies them', async () => {
      const { copyTextToClipboardUseCase } = await setup(fixtureAppState({
        ui: {
          modalScreens: fixtureModalScreens({
            data: fixtureModalScreensData({
              applicationSettings: fixtureApplicationSettings({
                appConfig: fixtureAppConfig({ mcp: { enabled: true, port: 40001, token: 'tok-123', allowExternal: false, allowActions: false } }),
              })
            })
          })
        }
      }));
      const text = (screen.getByRole('textbox', { name: /Connecting from WSL/ }) as HTMLTextAreaElement).value;
      expect(text).toContain('networkingMode=mirrored');
      expect(text).toContain('http://127.0.0.1:40001/mcp --header "Authorization: Bearer tok-123"');
      expect(text).toContain('-LocalPort 40001 -InterfaceAlias "vEthernet (WSL*"');
      fireEvent.click(screen.getByRole('button', { name: 'Copy WSL Setup' }));
      expect(copyTextToClipboardUseCase).toHaveBeenCalledWith(text);
      expect(await screen.findByText(/Copied\./)).toBeInTheDocument();
    })
  });

  describe('Plugins', () => {
    const counter: PluginInfo = {
      dir: 'counter', path: '/data/plugins/counter', status: 'disabled', hash: 'a'.repeat(64),
      manifest: { name: 'freeter-plugin-counter', version: '1.2.3', description: 'pkg desc', typeId: 'io.freeter.example.counter', widgetName: 'Counter', widgetDescription: 'Counts clicks', minW: 2, minH: 2, main: 'index.js', settings: [], httpAllowedOrigins: [] },
    };
    const broken: PluginInfo = { dir: 'broken', path: '/data/plugins/broken', status: 'invalid', error: 'package.json is not valid JSON' };

    function stateWith(list: PluginInfo[], updates: PluginUpdateInfo[] = []) {
      return fixtureAppState({
        ui: {
          appConfig: fixtureAppConfig(),
          plugins: { list, loaded: true, updates },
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

    const entry = (name: string, over: Partial<PluginCatalogueEntry> = {}): PluginCatalogueEntry => ({
      name, version: '1.2.0', description: 'A clock', publisher: 'alice', date: '2026-03-01T10:00:00.000Z',
      npmUrl: `https://www.npmjs.com/package/${name}`, repositoryUrl: 'https://github.com/acme/clock', ...over,
    });

    it('should browse plugins: search, show results as text, open validated links, install through the regular flow', async () => {
      const hostile = entry('freeter-plugin-hostile', {
        description: '<img src=x onerror="window.pwned=1"><b>bold</b>', publisher: '<script>alert(1)</script>', repositoryUrl: undefined,
      });
      const search = jest.fn(async (_q: string, _from?: number): Promise<PluginCatalogueSearchResult> => ({ ok: true, page: { entries: [entry('freeter-plugin-clock'), hostile], total: 2, from: 0 } }));
      const { installPluginFromNpmUseCase, openPluginCatalogueLinkUseCase, comp } = await setup(stateWith([]), { search });
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      fireEvent.click(screen.getByRole('button', { name: 'Browse plugins…' }));
      fireEvent.change(screen.getByLabelText('Search npm plugins'), { target: { value: 'clock' } });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      expect(search).toHaveBeenCalledWith('clock', 0);
      const items = await screen.findAllByTestId('plugin-catalogue-item');
      expect(items).toHaveLength(2);
      expect(items[0]).toHaveTextContent('freeter-plugin-clock 1.2.0');
      expect(items[0]).toHaveTextContent('A clock');
      expect(items[0]).toHaveTextContent('Published by alice on 2026-03-01');
      expect(screen.getByTestId('plugin-catalogue-status')).toHaveTextContent('Showing 2 of 2 plugins.');
      // untrusted text is text: no element is created from it
      expect(items[1]).toHaveTextContent('<img src=x onerror="window.pwned=1"><b>bold</b>');
      expect(items[1]).toHaveTextContent('Published by <script>alert(1)</script>');
      expect(comp.container.querySelector('img, script, b')).toBeNull();
      expect(comp.container.querySelector('a[href]')).toBeNull();
      // links go through the use case, which validates them
      fireEvent.click(screen.getByRole('button', { name: 'Open the npm page of freeter-plugin-clock' }));
      expect(openPluginCatalogueLinkUseCase).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'freeter-plugin-clock' }), 'https://www.npmjs.com/package/freeter-plugin-clock');
      fireEvent.click(screen.getByRole('button', { name: 'Open the repository of freeter-plugin-clock' }));
      expect(openPluginCatalogueLinkUseCase).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'freeter-plugin-clock' }), 'https://github.com/acme/clock');
      expect(screen.queryByRole('button', { name: 'Open the repository of freeter-plugin-hostile' })).not.toBeInTheDocument();
      // Install is the regular install (main verifies, installs disabled)
      fireEvent.click(screen.getByRole('button', { name: 'Install freeter-plugin-clock' }));
      expect(installPluginFromNpmUseCase).toHaveBeenCalledWith('freeter-plugin-clock', '1.2.0');
      expect(await screen.findByText('Installed x 1.0.0. Enable it to use it.')).toBeInTheDocument();
    })

    it('should page through results, and show search errors', async () => {
      const search = jest.fn(async (_q: string, from = 0): Promise<PluginCatalogueSearchResult> => from === 0
        ? { ok: true, page: { entries: [entry('freeter-plugin-a')], total: 30, from: 0 } }
        : from === 20 ? { ok: true, page: { entries: [entry('freeter-plugin-b')], total: 30, from: 20 } } : { ok: false, message: 'too many searches' });
      await setup(stateWith([]), { search });
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      fireEvent.click(screen.getByRole('button', { name: 'Browse plugins…' }));
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await screen.findByText('freeter-plugin-a');
      fireEvent.click(screen.getByRole('button', { name: 'More results' }));
      await screen.findByText('freeter-plugin-b');
      expect(search).toHaveBeenLastCalledWith('', 20);
      expect(screen.getAllByTestId('plugin-catalogue-item')).toHaveLength(2);
      // 40 >= 30: no more pages
      expect(screen.queryByRole('button', { name: 'More results' })).not.toBeInTheDocument();
      search.mockResolvedValueOnce({ ok: false, message: 'too many searches' });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      expect(await screen.findByText('too many searches')).toBeInTheDocument();
    })

    it('should mark results that are already installed', async () => {
      const npmPlugin: PluginInfo = { ...counter, npm: { name: 'freeter-plugin-counter', version: '1.2.3', publisher: 'alice', integrity: 'sha512-x' } };
      await setup(stateWith([npmPlugin]), { search: async () => ({ ok: true, page: { entries: [entry('freeter-plugin-counter')], total: 1, from: 0 } }) });
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      fireEvent.click(screen.getByRole('button', { name: 'Browse plugins…' }));
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      expect(await screen.findByRole('button', { name: 'Install freeter-plugin-counter' })).toBeDisabled();
    })

    it('should show "Update available" and a count on the Plugins tab, never installing anything', async () => {
      const npmPlugin: PluginInfo = { ...counter, npm: { name: 'freeter-plugin-counter', version: '1.2.3', publisher: 'alice', integrity: 'sha512-x', signature: { keyids: ['k'] }, provenance: { status: 'none' } } };
      const { updateNpmPluginUseCase, installPluginFromNpmUseCase } = await setup(stateWith([npmPlugin], [
        { dir: 'counter', typeId: counter.manifest!.typeId, name: 'freeter-plugin-counter', current: '1.2.3', latest: '1.3.0' },
        // stale: for a plugin that is no longer installed
        { dir: 'gone', typeId: 'com.example.gone', name: 'gone', current: '1.0.0', latest: '2.0.0' },
      ]));
      expect(screen.getByTestId('plugins-update-count')).toHaveTextContent('1');
      expect(screen.getByRole('tab', { name: /Plugins.*1 plugin update available/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('tab', { name: /Plugins/ }));
      expect(screen.getByTestId('plugin-update-available')).toHaveTextContent('Update available: 1.2.3 → 1.3.0');
      expect(screen.getByTestId('plugin-npm-signature')).toHaveTextContent('npm registry signature: verified');
      expect(screen.getByTestId('plugin-provenance')).toHaveTextContent('No provenance');
      expect(updateNpmPluginUseCase).not.toHaveBeenCalled();
      expect(installPluginFromNpmUseCase).not.toHaveBeenCalled();
    })

    it('should not show a notice once the installed version caught up', async () => {
      const npmPlugin: PluginInfo = { ...counter, npm: { name: 'freeter-plugin-counter', version: '1.3.0', publisher: 'alice', integrity: 'sha512-x' } };
      await setup(stateWith([npmPlugin], [{ dir: 'counter', typeId: counter.manifest!.typeId, name: 'freeter-plugin-counter', current: '1.2.3', latest: '1.3.0' }]));
      expect(screen.queryByTestId('plugins-update-count')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
      expect(screen.queryByTestId('plugin-update-available')).not.toBeInTheDocument();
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
