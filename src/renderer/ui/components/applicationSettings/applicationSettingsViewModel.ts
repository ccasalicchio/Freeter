/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CloseApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/closeApplicationSettings';
import { ShowOpenDirDialogUseCase } from '@/application/useCases/dialog/showOpenDirDialog';
import { GetMainHotkeyOptionsUseCase } from '@/application/useCases/applicationSettings/getMainHotkeyOptions';
import { SaveApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/saveApplicationSettings';
import { UpdateApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/updateApplicationSettings';
import { AppConfig } from '@/base/appConfig';
import { memSaverConfigAppActivateOnProjectSwitchOptions, memSaverConfigAppInactiveAfterOptions } from '@/base/memSaver';
import { uiThemes, autoThemeId } from '@/base/uiTheme';
import { UseAppState } from '@/ui/hooks/appState';
import { useCallback, useMemo } from 'react';
import { CheckForUpdatesNowUseCase } from '@/application/useCases/updateCheck/checkForUpdatesNow';
import { ApplyUpdatesConfigUseCase } from '@/application/useCases/updateCheck/applyUpdatesConfig';
import { GetAboutInfoUseCase } from '@/application/useCases/about/getAboutInfo';
import { resolveIncludePrereleases } from '@common/base/updateCheck';
import { describeUpdateCheckResult } from '@/base/updateCheck';
import { RefreshPluginsUseCase } from '@/application/useCases/plugins/refreshPlugins';
import { SetPluginEnabledUseCase } from '@/application/useCases/plugins/setPluginEnabled';
import { OpenPluginsFolderUseCase } from '@/application/useCases/plugins/openPluginsFolder';
import { InstallPluginFromNpmUseCase, UninstallNpmPluginUseCase, UpdateNpmPluginUseCase } from '@/application/useCases/plugins/npmPlugins';
import { OpenPluginCatalogueLinkUseCase, SearchPluginCatalogueUseCase } from '@/application/useCases/plugins/pluginCatalogue';
import { pendingPluginUpdates } from '@/base/plugins';
import { PluginCatalogueEntry } from '@common/base/pluginCatalogue';
import { CopyTextToClipboardUseCase } from '@/application/useCases/clipboard/copyTextToClipboard';
import { buildMcpWslSetupText } from '@/base/mcpWslSetup';

type Deps = {
  useAppState: UseAppState;
  getMainHotkeyOptionsUseCase: GetMainHotkeyOptionsUseCase;
  saveApplicationSettingsUseCase: SaveApplicationSettingsUseCase;
  updateApplicationSettingsUseCase: UpdateApplicationSettingsUseCase;
  closeApplicationSettingsUseCase: CloseApplicationSettingsUseCase;
  showOpenDirDialogUseCase: ShowOpenDirDialogUseCase;
  setLaunchAtStartupUseCase: (enabled: boolean) => Promise<void>;
  applyMcpConfigUseCase: (config: AppConfig['mcp']) => Promise<void>;
  checkForUpdatesNowUseCase: CheckForUpdatesNowUseCase;
  applyUpdatesConfigUseCase: ApplyUpdatesConfigUseCase;
  getAboutInfoUseCase: GetAboutInfoUseCase;
  refreshPluginsUseCase: RefreshPluginsUseCase;
  setPluginEnabledUseCase: SetPluginEnabledUseCase;
  openPluginsFolderUseCase: OpenPluginsFolderUseCase;
  installPluginFromNpmUseCase: InstallPluginFromNpmUseCase;
  updateNpmPluginUseCase: UpdateNpmPluginUseCase;
  uninstallNpmPluginUseCase: UninstallNpmPluginUseCase;
  searchPluginCatalogueUseCase: SearchPluginCatalogueUseCase;
  openPluginCatalogueLinkUseCase: OpenPluginCatalogueLinkUseCase;
  copyTextToClipboardUseCase: CopyTextToClipboardUseCase;
}

export function createApplicationSettingsViewModelHook({
  useAppState,
  getMainHotkeyOptionsUseCase,
  saveApplicationSettingsUseCase,
  updateApplicationSettingsUseCase,
  closeApplicationSettingsUseCase,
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
}: Deps) {
  const appVersion = getAboutInfoUseCase().productInfo.version;
  const hotkeyOptions = getMainHotkeyOptionsUseCase();
  const uiThemeOptions = [{ id: autoThemeId, name: 'Auto (match OS)' }, ...uiThemes];
  const inactiveAfterOptions = memSaverConfigAppInactiveAfterOptions;
  const activateOnProjectSwitchOptions = memSaverConfigAppActivateOnProjectSwitchOptions;

  function useViewModel() {
    const {
      appConfig,
      updateChecking,
      updateLastResult,
      plugins,
      pluginUpdatesFound,
    } = useAppState(state => ({
      appConfig: state.ui.modalScreens.data.applicationSettings.appConfig,
      plugins: state.ui.plugins.list,
      pluginUpdatesFound: state.ui.plugins.updates,
      updateChecking: state.ui.updateCheck.checking,
      updateLastResult: state.ui.updateCheck.lastResult,
    }))

    const updateSettings = useCallback((newAppConfig: AppConfig) => {
      updateApplicationSettingsUseCase(newAppConfig);
    }, [])

    const onOkClickHandler = useCallback(() => {
      if (appConfig) {
        setLaunchAtStartupUseCase(appConfig.launchAtStartup);
        applyMcpConfigUseCase(appConfig.mcp);
        applyUpdatesConfigUseCase(appConfig.updates);
      }
      saveApplicationSettingsUseCase();
    }, [appConfig]);

    const onCancelClickHandler = useCallback(() => {
      closeApplicationSettingsUseCase();
    }, []);

    const browseDir = useCallback(async (): Promise<string | undefined> => {
      const { canceled, filePaths } = await showOpenDirDialogUseCase({ defaultPath: '', multiSelect: false });
      return (!canceled && filePaths[0]) ? filePaths[0] : undefined;
    }, []);

    const onCheckForUpdatesClick = useCallback(() => {
      if (appConfig) {
        checkForUpdatesNowUseCase(appConfig.updates.includePrereleases);
      }
    }, [appConfig]);

    // plugin changes apply at once (main owns the consent), not on OK
    const onPluginEnabledChange = useCallback((typeId: string, enabled: boolean) => {
      void setPluginEnabledUseCase(typeId, enabled);
    }, []);
    const onReloadPluginsClick = useCallback(() => {
      void refreshPluginsUseCase();
    }, []);
    const onOpenPluginsFolderClick = useCallback(() => {
      void openPluginsFolderUseCase();
    }, []);

    // npm actions apply at once too; the component shows the returned message
    const onInstallPluginFromNpm = useCallback((name: string, version: string) => installPluginFromNpmUseCase(name, version), []);
    const onUpdateNpmPlugin = useCallback((typeId: string, version: string) => updateNpmPluginUseCase(typeId, version), []);
    const onUninstallNpmPlugin = useCallback((typeId: string) => uninstallNpmPluginUseCase(typeId), []);
    // Browse plugins: install from a result is the regular install above
    const onSearchPluginCatalogue = useCallback((query: string, from: number) => searchPluginCatalogueUseCase(query, from), []);
    const onOpenPluginCatalogueLink = useCallback((entry: Pick<PluginCatalogueEntry, 'name' | 'repositoryUrl'>, url: string) => openPluginCatalogueLinkUseCase(entry, url), []);
    // Settings > AI: WSL setup steps, copied for the user (Freeter runs none of them)
    const mcpWslSetupText = appConfig ? buildMcpWslSetupText(appConfig.mcp.port, appConfig.mcp.token) : '';
    const onCopyMcpWslSetupClick = useCallback(() => copyTextToClipboardUseCase(mcpWslSetupText), [mcpWslSetupText]);
    // update notices: still-pending ones only (an Update or Uninstall clears them)
    const pluginUpdates = useMemo(() => pendingPluginUpdates(plugins, pluginUpdatesFound), [plugins, pluginUpdatesFound]);

    return {
      appConfig,
      appVersion,
      plugins,
      onInstallPluginFromNpm,
      onUpdateNpmPlugin,
      onUninstallNpmPlugin,
      onSearchPluginCatalogue,
      onOpenPluginCatalogueLink,
      pluginUpdates,
      mcpWslSetupText,
      onCopyMcpWslSetupClick,
      onPluginEnabledChange,
      onReloadPluginsClick,
      onOpenPluginsFolderClick,
      // the channel the select shows (automatic resolves by the app version)
      includePrereleases: appConfig ? resolveIncludePrereleases(appConfig.updates.includePrereleases, appVersion) : false,
      updateChecking,
      updateStatusText: describeUpdateCheckResult(updateLastResult, updateChecking),
      onCheckForUpdatesClick,
      hotkeyOptions,
      updateSettings,
      browseDir,
      onOkClickHandler,
      onCancelClickHandler,
      uiThemeOptions,
      inactiveAfterOptions,
      activateOnProjectSwitchOptions
    }
  }

  return useViewModel;
}

export type ApplicationSettingsViewModelHook = ReturnType<typeof createApplicationSettingsViewModelHook>;
export type ApplicationSettingsViewModel = ReturnType<ApplicationSettingsViewModelHook>;
