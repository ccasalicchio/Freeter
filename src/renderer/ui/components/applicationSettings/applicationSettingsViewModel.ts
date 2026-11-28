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
import { useCallback } from 'react';
import { CheckForUpdatesNowUseCase } from '@/application/useCases/updateCheck/checkForUpdatesNow';
import { ApplyUpdatesConfigUseCase } from '@/application/useCases/updateCheck/applyUpdatesConfig';
import { GetAboutInfoUseCase } from '@/application/useCases/about/getAboutInfo';
import { resolveIncludePrereleases } from '@common/base/updateCheck';
import { describeUpdateCheckResult } from '@/base/updateCheck';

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
    } = useAppState(state => ({
      appConfig: state.ui.modalScreens.data.applicationSettings.appConfig,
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

    return {
      appConfig,
      appVersion,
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
