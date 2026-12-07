/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createDragEndUseCase } from '@/application/useCases/dragDrop/dragEnd';
import { createDragLeaveTargetUseCase } from '@/application/useCases/dragDrop/dragLeaveTarget';
import { createDragOverTopBarListUseCase } from '@/application/useCases/dragDrop/dragOverTopBarList';
import { createDragOverWorktableLayoutUseCase } from '@/application/useCases/dragDrop/dragOverWorktableLayout';
import { createDragWidgetFromPaletteUseCase } from '@/application/useCases/dragDrop/dragWidgetFromPalette';
import { createDragWidgetFromTopBarListUseCase } from '@/application/useCases/dragDrop/dragWidgetFromTopBarList';
import { createDragWidgetFromWorktableLayoutUseCase } from '@/application/useCases/dragDrop/dragWidgetFromWorktableLayout';
import { createDropOnTopBarListUseCase } from '@/application/useCases/dragDrop/dropOnTopBarList';
import { createDropOnWorktableLayoutUseCase } from '@/application/useCases/dragDrop/dropOnWorktableLayout';
import { createResizeLayoutItemUseCase, createResizeLayoutItemEndUseCase, createResizeLayoutItemStartUseCase } from '@/application/useCases/worktable/resizeLayoutItem';
import { uuidv4IdGenerator } from '@/infra/idGenerator/uuidv4IdGenerator';
import { createAppComponent } from '@/ui/components/app';
import { createPaletteComponent } from '@/ui/components/palette';
import { createPaletteViewModelHook } from '@/ui/components/palette/paletteViewModel';
import { createTopBarComponent } from '@/ui/components/topBar';
import { createShelfComponent, createShelfItemComponent } from '@/ui/components/topBar/shelf';
import { createShelfViewModelHook } from '@/ui/components/topBar/shelf/shelfViewModel';
import { createWorktableComponent } from '@/ui/components/worktable';
import { createWidgetLayoutComponent, createWidgetLayoutItemComponent } from '@/ui/components/worktable/widgetLayout';
import { createWidgetLayoutViewModelHook } from '@/ui/components/worktable/widgetLayout/widgetLayoutViewModel';
import { createWorkflowSwitcherComponent, createWorkflowSwitcherViewModelHook } from '@/ui/components/workflowSwitcher';
import { createProjectSwitcherComponent, createProjectSwitcherViewModelHook } from '@/ui/components/projectSwitcher';
import { createSwitchProjectUseCase } from '@/application/useCases/projectSwitcher/switchProject';
import { createSwitchWorkflowUseCase } from '@/application/useCases/workflowSwitcher/switchWorkflow';
import { createDragOverWorkflowSwitcherUseCase } from '@/application/useCases/dragDrop/dragOverWorkflowSwitcher';
import { createDragWorkflowFromWorkflowSwitcherUseCase } from '@/application/useCases/dragDrop/dragWorkflowFromWorkflowSwitcher';
import { createDropOnWorkflowSwitcherUseCase } from '@/application/useCases/dragDrop/dropOnWorkflowSwitcher';
import { registry } from '@/registry/registry';
import { createWidgetComponent, createWidgetViewModelHook } from '@/ui/components/widget';
import { createOpenWidgetSettingsUseCase } from '@/application/useCases/widgetSettings/openWidgetSettings';
import { createWidgetSettingsComponent, createWidgetSettingsViewModelHook } from '@/ui/components/widgetSettings';
import { createCloseWidgetSettingsUseCase } from '@/application/useCases/widgetSettings/closeWidgetSettings';
import { createSaveWidgetSettingsUseCase } from '@/application/useCases/widgetSettings/saveWidgetSettings';
import { createWidgetByIdComponent } from '@/ui/components/widget/widgetById';
import { createWidgetByIdViewModelHook } from '@/ui/components/widget/widgetByIdViewModel';
import { createEditModeToggleComponent, createEditModeToggleViewModelHook } from '@/ui/components/editModeToggle';
import { createToggleEditModeUseCase } from '@/application/useCases/toggleEditMode';
import { createToggleMenuBarUseCase } from '@/application/useCases/toggleMenuBar';
import { createAppStore } from '@/data/appStore';
import { createAppState } from '@/base/state/app';
import { entityStateActions } from '@/base/state/actions';
import { createAppStateHook } from '@/ui/hooks/appState';
import { createSyncedAppStateStorage } from '@/data/syncedAppStateStorage';
import { createAppStateSyncProvider } from '@/infra/appStateSyncProvider/appStateSyncProvider';
import { createWindowProvider } from '@/infra/windowProvider/windowProvider';
import { WindowProvider } from '@/application/interfaces/windowProvider';
import { WindowInfo } from '@common/base/windowInfo';
import { createEnsureFreeCurrentProjectUseCase } from '@/application/useCases/windows/ensureFreeCurrentProject';
import { createInitWindowUseCase } from '@/application/useCases/windows/initWindow';
import { createSwitchProjectInWindowUseCase } from '@/application/useCases/windows/switchProjectInWindow';
import { createOpenProjectInNewWindowUseCase } from '@/application/useCases/windows/openProjectInNewWindow';
import { createShowProjectSwitcherContextMenuUseCase } from '@/application/useCases/windows/showProjectSwitcherContextMenu';
import { createOsContextMenuProvider } from '@/infra/contextMenuProvider/osContextMenuProvider';
import { createClickContextMenuItemUseCase } from '@/application/useCases/contextMenu/clickContextMenuItem';
import { createShowWidgetContextMenuUseCase } from '@/application/useCases/widget/showWidgetContextMenu';
import { createClipboardProvider } from '@/infra/clipboardProvider/clipboardProvider';
import { createCopyTextToClipboardUseCase } from '@/application/useCases/clipboard/copyTextToClipboard';
import { createShellProvider } from '@/infra/shellProvider/shellProvider';
import { createProcessProvider } from '@/infra/processProvider/processProvider';
import { createSafeStorageProvider } from '@/infra/safeStorageProvider/safeStorageProvider';
import { createGetWidgetApiUseCase } from '@/application/useCases/widget/getWidgetApi';
import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { setTextOnlyIfChanged } from '@common/infra/dataStorage/setTextOnlyIfChanged';
import { withJson } from '@common/infra/dataStorage/withJson';
import { createObjectManager } from '@common/base/objectManager';
import { copyWidgetDataStorage, createWidgetDataStorage } from '@/infra/dataStorage/widgetDataStorage';
import { createWorktableViewModelHook } from '@/ui/components/worktable/worktableViewModel';
import { createAppViewModelHook } from '@/ui/components/app/appViewModel';
import { createUpdateWidgetCoreSettingsUseCase } from '@/application/useCases/widgetSettings/updateWidgetCoreSettings';
import { createGetWidgetSettingsApiUseCase } from '@/application/useCases/widgetSettings/getWidgetSettingsApi';
import { createInstalledBrowsersProvider } from '@/infra/installedBrowsersProvider/installedBrowsersProvider';
import { createOpenWorkflowSettingsUseCase } from '@/application/useCases/workflowSettings/openWorkflowSettings';
import { createWorkflowSettingsComponent, createWorkflowSettingsViewModelHook } from '@/ui/components/workflowSettings';
import { createCloseWorkflowSettingsUseCase } from '@/application/useCases/workflowSettings/closeWorkflowSettings';
import { createSaveWorkflowSettingsUseCase } from '@/application/useCases/workflowSettings/saveWorkflowSettings';
import { createUpdateWorkflowSettingsUseCase } from '@/application/useCases/workflowSettings/updateWorkflowSettings';
import { createProjectManagerComponent, createProjectManagerViewModelHook } from '@/ui/components/projectManager';
import { createAddProjectInProjectManagerUseCase } from '@/application/useCases/projectManager/addProjectInProjectManager';
import { createSaveChangesInProjectManagerUseCase } from '@/application/useCases/projectManager/saveChangesInProjectManager';
import { createSwitchProjectInProjectManagerUseCase } from '@/application/useCases/projectManager/switchProjectInProjectManager';
import { createToggleDeletionInProjectManagerUseCase } from '@/application/useCases/projectManager/toggleDeletionInProjectManager';
import { createUpdateProjectSettingsInProjectManagerUseCase } from '@/application/useCases/projectManager/updateProjectSettingsInProjectManager';
import { createUpdateProjectsOrderInProjectManagerUseCase } from '@/application/useCases/projectManager/updateProjectsOrderInProjectManager';
import { createCloseProjectManagerUseCase } from '@/application/useCases/projectManager/closeProjectManager';
import { createManageProjectsButtonComponent, createManageProjectsButtonViewModelHook } from '@/ui/components/manageProjectsButton';
import { createOpenProjectManagerUseCase } from '@/application/useCases/projectManager/openProjectManager';
import { createAddWorkflowUseCase } from '@/application/useCases/workflowSwitcher/addWorkflow';
import { createRenameWorkflowUseCase } from '@/application/useCases/workflowSwitcher/renameWorkflow';
import { createDeleteWorkflowUseCase } from '@/application/useCases/workflowSwitcher/deleteWorkflow';
import { createToggleWorkflowArchivedUseCase } from '@/application/useCases/workflowSwitcher/toggleWorkflowArchived';
import { createPinWorkflowWidgetsToShelfUseCase } from '@/application/useCases/workflowSwitcher/pinWorkflowWidgetsToShelf';
import { createOsDialogProvider } from '@/infra/dialogProvider/osDialogProvider';
import { createDeleteWidgetUseCase } from '@/application/useCases/widget/deleteWidget';
import { createAddWidgetToWorkflowUseCase } from '@/application/useCases/workflow/addWidgetToWorkflow';
import { createInitAppMenuUseCase } from '@/application/useCases/appMenu/initAppMenu';
import { createAppMenuProvider } from '@/infra/appMenuProvider/appMenuProvider';
import { createClickAppMenuItemUseCase } from '@/application/useCases/appMenu/clickAppMenuItem';
import { createInitMainShortcutUseCase } from '@/application/useCases/globalShortcut/initMainShortcut';
import { createGlobalShortcutProvider } from '@/infra/globalShortcut/globalShortcutProvider';
import { createApplicationSettingsComponent, createApplicationSettingsViewModelHook } from '@/ui/components/applicationSettings';
import { createGetMainHotkeyOptionsUseCase } from '@/application/useCases/applicationSettings/getMainHotkeyOptions';
import { createOpenApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/openApplicationSettings';
import { createCloseApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/closeApplicationSettings';
import { createSaveApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/saveApplicationSettings';
import { createUpdateApplicationSettingsUseCase } from '@/application/useCases/applicationSettings/updateApplicationSettings';
import { createInitTrayMenuUseCase } from '@/application/useCases/trayMenu/initTrayMenu';
import { createTrayMenuProvider } from '@/infra/trayMenuProvider/trayMenuProvider';
import { createClickTrayMenuItemUseCase } from '@/application/useCases/trayMenu/clickTrayMenuItem';
import { createShowBrowserWindowUseCase } from '@/application/useCases/browserWindow/showBrowserWindow';
import { createBrowserWindowProvider } from '@/infra/browserWindowProvider/browserWindowProvider';
import { createAboutComponent } from '@/ui/components/about';
import { createAboutViewModelHook } from '@/ui/components/about/aboutViewModel';
import { createCloseAboutUseCase } from '@/application/useCases/about/closeAbout';
import { createOpenAboutUseCase } from '@/application/useCases/about/openAbout';
import { createGetAboutInfoUseCase } from '@/application/useCases/about/getAboutInfo';
import { createProductInfoProvider } from '@/infra/productInfoProvider/productInfoProvider';
import { createProfileProvider } from '@/infra/profileProvider/profileProvider';
import { createFindInPageProvider } from '@/infra/findInPageProvider/findInPageProvider';
import { createLoginItemProvider } from '@/infra/loginItemProvider/loginItemProvider';
import { createHttpProvider } from '@/infra/httpProvider/httpProvider';
import { createFsProvider } from '@/infra/fsProvider/fsProvider';
import { createNotificationProvider } from '@/infra/notificationProvider/notificationProvider';
import { createMcpConfigProvider } from '@/infra/mcpConfigProvider/mcpConfigProvider';
import { createUpdateCheckProvider } from '@/infra/updateCheckProvider/updateCheckProvider';
import { createInitUpdateCheckUseCase } from '@/application/useCases/updateCheck/initUpdateCheck';
import { createCheckForUpdatesNowUseCase } from '@/application/useCases/updateCheck/checkForUpdatesNow';
import { createApplyUpdatesConfigUseCase } from '@/application/useCases/updateCheck/applyUpdatesConfig';
import { createOpenUpdateReleasePageUseCase } from '@/application/useCases/updateCheck/openUpdateReleasePage';
import { createDismissUpdateNoticeUseCase } from '@/application/useCases/updateCheck/dismissUpdateNotice';
import { createUpdateNoticeComponent, createUpdateNoticeViewModelHook } from '@/ui/components/updateNotice';
import { createFindBarComponent } from '@/ui/components/findBar/findBar';
import { createAppToolbarComponent } from '@/ui/components/appToolbar/appToolbar';
import { createCloseCommandPaletteUseCase } from '@/application/useCases/commandPalette/closeCommandPalette';
import { createOpenCommandPaletteUseCase } from '@/application/useCases/commandPalette/openCommandPalette';
import { createOpenSponsorshipUrlUseCase } from '@/application/useCases/about/openSponsorshipUrl';
import { createTerminalProvider } from '@/infra/terminalProvider/terminalProvider';
import { createDownloadsProvider } from '@/infra/downloadsProvider/downloadsProvider';
import { createSnippetRunnerProvider } from '@/infra/snippetRunnerProvider/snippetRunnerProvider';
import { createShowContextMenuUseCase } from '@/application/useCases/contextMenu/showContextMenu';
import { createDuplicateProjectInProjectManagerUseCase } from '@/application/useCases/projectManager/duplicateProjectInProjectManager';
import { createCloneWidgetSubCase } from '@/application/useCases/widget/subs/cloneWidget';
import { createCloneWorkflowSubCase } from '@/application/useCases/workflow/subs/cloneWorkflow';
import { createCloneWidgetLayoutItemSubCase } from '@/application/useCases/workflow/subs/cloneWidgetLayoutItem';
import { createCopyWidgetUseCase } from '@/application/useCases/widget/copyWidget';
import { createCopyWorkflowUseCase } from '@/application/useCases/workflow/copyWorkflow';
import { createPasteWidgetToShelfUseCase } from '@/application/useCases/shelf/pasteWidgetToShelf';
import { createPasteWidgetToWorkflowUseCase } from '@/application/useCases/workflow/pasteWidgetToWorkflow';
import { createPasteWorkflowUseCase } from '@/application/useCases/workflowSwitcher/pasteWorkflow';
import { createAddItemToWidgetListSubCase } from '@/application/useCases/shelf/subs/addItemToWidgetList';
import { createAddItemToWidgetLayoutSubCase } from '@/application/useCases/workflow/subs/addItemToWidgetLayout';
import { createCloneWidgetToWidgetLayoutSubCase } from '@/application/useCases/workflow/subs/cloneWidgetToWidgetLayout';
import { createCloneWidgetToWidgetListSubCase } from '@/application/useCases/shelf/subs/cloneWidgetToWidgetList';
import { createAddWidgetToShelfUseCase } from '@/application/useCases/shelf/addWidgetToShelf';
import { createPinWidgetToShelfUseCase } from '@/application/useCases/shelf/pinWidgetToShelf';
import { createCreateWidgetSubCase } from '@/application/useCases/widget/subs/createWidget';
import { createCreateWorkflowSubCase } from '@/application/useCases/workflow/subs/createWorkflow';
import { createTopBarViewModelHook } from '@/ui/components/topBar/topBarViewModel';
import { createAppManagerComponent, createAppManagerViewModelHook } from '@/ui/components/appManager';
import { createAddAppInAppManagerUseCase } from '@/application/useCases/appManager/addAppInAppManager';
import { createSaveChangesInAppManagerUseCase } from '@/application/useCases/appManager/saveChangesInAppManager';
import { createSwitchAppInAppManagerUseCase } from '@/application/useCases/appManager/switchAppInAppManager';
import { createToggleDeletionInAppManagerUseCase } from '@/application/useCases/appManager/toggleDeletionInAppManager';
import { createDuplicateAppInAppManagerUseCase } from '@/application/useCases/appManager/duplicateAppInAppManager';
import { createUpdateAppSettingsInAppManagerUseCase } from '@/application/useCases/appManager/updateAppSettingsInAppManager';
import { createUpdateAppsOrderInAppManagerUseCase } from '@/application/useCases/appManager/updateAppsOrderInAppManager';
import { createCloseAppManagerUseCase } from '@/application/useCases/appManager/closeAppManager';
import { createOpenAppManagerUseCase } from '@/application/useCases/appManager/openAppManager';
import { createShowOpenFileDialogUseCase } from '@/application/useCases/dialog/showOpenFileDialog';
import { createShowOpenDirDialogUseCase } from '@/application/useCases/dialog/showOpenDirDialog';
import { createInitMemSaverUseCase } from '@/application/useCases/memSaver/initMemSaver';
import { createDeactivateWorkflowUseCase } from '@/application/useCases/memSaver/deactivateWorkflow';
import { createToggleTopBarUseCase } from '@/application/useCases/toggleTopBar';
import { createSetProjectSwitcherPositionUseCase } from '@/application/useCases/projectSwitcher/setProjectSwitcherPosition';
import { createSetEditTogglePositionUseCase } from '@/application/useCases/setEditTogglePosition';
import { createGetWidgetsInCurrentWorkflowUseCase } from '@/application/useCases/widget/widgetApiWidgets/getWidgetsInCurrentWorkflow';
import { createSetExposedApiUseCase } from '@/application/useCases/widget/setExposedApi';
import { createPluginProvider } from '@/infra/pluginProvider/pluginProvider';
import { createRefreshPluginsUseCase } from '@/application/useCases/plugins/refreshPlugins';
import { createSetPluginEnabledUseCase } from '@/application/useCases/plugins/setPluginEnabled';
import { createOpenPluginsFolderUseCase } from '@/application/useCases/plugins/openPluginsFolder';
import { createInstallPluginFromNpmUseCase, createUninstallNpmPluginUseCase, createUpdateNpmPluginUseCase } from '@/application/useCases/plugins/npmPlugins';
import { createOpenPluginCatalogueLinkUseCase, createSearchPluginCatalogueUseCase } from '@/application/useCases/plugins/pluginCatalogue';
import { createInitPluginUpdatesUseCase } from '@/application/useCases/plugins/pluginUpdates';
import { createPluginWidgetType } from '@/ui/components/pluginHost/pluginWidgetType';

function prepareDataStorageForRenderer(dataStorage: DataStorage): DataStorageRenderer {
  return setTextOnlyIfChanged(withJson(dataStorage));
}

function createStore(windowInfo: WindowInfo, windowProvider: WindowProvider, onPrimaryLostCurrentProject: () => void) {
  const { promise: appStoreReady, resolve } = Promise.withResolvers<boolean>();

  const firstRunState = createAppState();

  const stateWithWidgetTypes = entityStateActions.widgetTypes.setAll(firstRunState, registry.getWidgetTypes());
  // the Add Widget palette always offers every registered widget type (sorted by name)
  const appState = {
    ...stateWithWidgetTypes,
    ui: {
      ...stateWithWidgetTypes.ui,
      palette: {
        ...stateWithWidgetTypes.ui.palette,
        widgetTypeIds: [...registry.getWidgetTypes()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(t => t.id)
      }
    }
  };
  // T020: main owns the persisted state; this window sends it patches and
  // merges the other windows' ones (docs/multi-window-plan.md)
  const stateStorage = createSyncedAppStateStorage({
    syncProvider: createAppStateSyncProvider(),
    // the primary picks its fallback project itself (one no other window shows)
    options: { windowLocal: windowInfo.isSecondary, lostProjectFallback: windowInfo.isSecondary ? 'first' : 'none' },
    // this window's project was deleted in another window: a secondary window
    // closes, the primary switches to a project no other window shows
    onLostCurrentProject: windowInfo.isSecondary ? () => windowProvider.closeWindow() : onPrimaryLostCurrentProject,
    log: msg => console.warn(msg),
  });
  const [appStore, appStoreForUi] = createAppStore({
    stateStorage
  }, appState, () => {
    stateStorage.attachStore(appStore);
    resolve(true);
  });
  // best effort for renderer-initiated reloads (main-initiated ones flush first)
  window.addEventListener('pagehide', () => { void stateStorage.flush(); });

  return {
    appStore,
    appStoreForUi,
    appStoreReady,
  } as const;
}

async function createUseCases(store: ReturnType<typeof createStore>, windowInfo: WindowInfo, windowProvider: WindowProvider) {
  const deps = {
    appStore: store.appStore,
    idGenerator: uuidv4IdGenerator,
  }

  const openAppManagerUseCase = createOpenAppManagerUseCase(deps);

  const osDialogProvider = createOsDialogProvider();

  const openWidgetSettingsUseCase = createOpenWidgetSettingsUseCase(deps);
  const closeWidgetSettingsUseCase = createCloseWidgetSettingsUseCase(deps);
  const safeStorageProvider = createSafeStorageProvider();
  const saveWidgetSettingsUseCase = createSaveWidgetSettingsUseCase({ ...deps, safeStorageProvider });
  const getWidgetSettingsApiUseCase = createGetWidgetSettingsApiUseCase({
    ...deps,
    dialogProvider: osDialogProvider,
    openAppManagerUseCase,
    installedBrowsersProvider: createInstalledBrowsersProvider(),
  });
  const updateWidgetCoreSettingsUseCase = createUpdateWidgetCoreSettingsUseCase(deps);

  const resizeLayoutItemUseCase = createResizeLayoutItemUseCase(deps);
  const resizeLayoutItemStartUseCase = createResizeLayoutItemStartUseCase(deps);
  const resizeLayoutItemEndUseCase = createResizeLayoutItemEndUseCase(deps);

  const deactivateWorkflowUseCase = createDeactivateWorkflowUseCase(deps);
  const initMemSaverUseCase = createInitMemSaverUseCase({
    ...deps,
    deactivateWorkflowUseCase
  })

  const switchProjectUseCase = createSwitchProjectUseCase({
    ...deps,
    deactivateWorkflowUseCase
  });

  const createWorkflowSubCase = createCreateWorkflowSubCase(deps)

  const switchWorkflowUseCase = createSwitchWorkflowUseCase({
    ...deps,
    deactivateWorkflowUseCase
  });
  const addWorkflowUseCase = createAddWorkflowUseCase({
    ...deps,
    createWorkflowSubCase,
    deactivateWorkflowUseCase
  });
  const renameWorkflowUseCase = createRenameWorkflowUseCase(deps);
  const openWorkflowSettingsUseCase = createOpenWorkflowSettingsUseCase(deps);
  const closeWorkflowSettingsUseCase = createCloseWorkflowSettingsUseCase(deps);
  const saveWorkflowSettingsUseCase = createSaveWorkflowSettingsUseCase(deps);
  const updateWorkflowSettingsUseCase = createUpdateWorkflowSettingsUseCase(deps);
  const deleteWorkflowUseCase = createDeleteWorkflowUseCase({
    ...deps,
    dialog: osDialogProvider,
    deactivateWorkflowUseCase
  });
  const toggleWorkflowArchivedUseCase = createToggleWorkflowArchivedUseCase({
    ...deps,
    deactivateWorkflowUseCase
  });

  const toggleEditModeUseCase = createToggleEditModeUseCase(deps);
  const toggleMenuBarUseCase = createToggleMenuBarUseCase(deps);
  const toggleTopBarUseCase = createToggleTopBarUseCase(deps);
  const setProjectSwitcherPositionUseCase = createSetProjectSwitcherPositionUseCase(deps);
  const setEditTogglePositionUseCase = createSetEditTogglePositionUseCase(deps);

  const clickContextMenuItemUseCase = createClickContextMenuItemUseCase();
  const osContextMenuProvider = createOsContextMenuProvider({ clickContextMenuItemUseCase });

  const showWidgetContextMenuUseCase = createShowWidgetContextMenuUseCase({
    ...deps,
    contextMenuProvider: osContextMenuProvider,
  });

  const showOpenFileDialogUseCase = createShowOpenFileDialogUseCase({
    ...deps,
    dialog: osDialogProvider
  })
  const showOpenDirDialogUseCase = createShowOpenDirDialogUseCase({
    ...deps,
    dialog: osDialogProvider
  })
  const loginItemProvider = createLoginItemProvider();
  const setLaunchAtStartupUseCase = loginItemProvider.setLaunchAtStartup;
  const mcpConfigProvider = createMcpConfigProvider();
  const applyMcpConfigUseCase = mcpConfigProvider.applyMcpConfig;

  const getWidgetsInCurrentWorkflowUseCase = createGetWidgetsInCurrentWorkflowUseCase(deps);

  const clipboardProvider = createClipboardProvider();
  const shellProvider = createShellProvider();
  const processProvider = await createProcessProvider();
  const widgetDataStorageManager = createObjectManager(
    async widgetId => prepareDataStorageForRenderer(createWidgetDataStorage(widgetId)),
    copyWidgetDataStorage
  )
  const terminalProvider = createTerminalProvider();
  const snippetRunnerProvider = createSnippetRunnerProvider();
  const getWidgetApiUseCase = createGetWidgetApiUseCase({
    clipboardProvider,
    processProvider,
    shellProvider,
    widgetDataStorageManager,
    terminalProvider,
    snippetRunnerProvider,
    downloadsProvider: createDownloadsProvider(),
    getWidgetsInCurrentWorkflowUseCase,
    safeStorageProvider,
    httpProvider: createHttpProvider(),
    fsProvider: createFsProvider(),
    notificationProvider: createNotificationProvider(),
  })
  const deleteWidgetUseCase = createDeleteWidgetUseCase({
    ...deps,
    dialog: osDialogProvider
  })

  const cloneWidgetSubCase = createCloneWidgetSubCase({
    ...deps,
    widgetDataStorageManager
  })
  const cloneWidgetLayoutItemSubCase = createCloneWidgetLayoutItemSubCase({
    ...deps,
    cloneWidgetSubCase
  });
  const cloneWorkflowSubCase = createCloneWorkflowSubCase({
    ...deps,
    cloneWidgetLayoutItemSubCase,
  })

  const addProjectInProjectManagerUseCase = createAddProjectInProjectManagerUseCase(deps);
  const saveChangesInProjectManagerUseCase = createSaveChangesInProjectManagerUseCase({
    ...deps,
    cloneWorkflowSubCase,
    createWorkflowSubCase,
    deactivateWorkflowUseCase,
    windowProvider,
    windowInfo,
  });
  const switchProjectInProjectManagerUseCase = createSwitchProjectInProjectManagerUseCase(deps);
  const toggleDeletionInProjectManagerUseCase = createToggleDeletionInProjectManagerUseCase(deps);
  const duplicateProjectInProjectManagerUseCase = createDuplicateProjectInProjectManagerUseCase(deps);
  const updateProjectSettingsInProjectManagerUseCase = createUpdateProjectSettingsInProjectManagerUseCase(deps);
  const updateProjectsOrderInProjectManagerUseCase = createUpdateProjectsOrderInProjectManagerUseCase(deps);
  const closeProjectManagerUseCase = createCloseProjectManagerUseCase(deps);
  const openProjectManagerUseCase = createOpenProjectManagerUseCase(deps);

  const addAppInAppManagerUseCase = createAddAppInAppManagerUseCase(deps);
  const saveChangesInAppManagerUseCase = createSaveChangesInAppManagerUseCase(deps);
  const switchAppInAppManagerUseCase = createSwitchAppInAppManagerUseCase(deps);
  const toggleDeletionInAppManagerUseCase = createToggleDeletionInAppManagerUseCase(deps);
  const duplicateAppInAppManagerUseCase = createDuplicateAppInAppManagerUseCase(deps);
  const updateAppSettingsInAppManagerUseCase = createUpdateAppSettingsInAppManagerUseCase(deps);
  const updateAppsOrderInAppManagerUseCase = createUpdateAppsOrderInAppManagerUseCase(deps);
  const closeAppManagerUseCase = createCloseAppManagerUseCase(deps);

  const productInfoProvider = createProductInfoProvider();
  const openAboutUseCase = createOpenAboutUseCase(deps);
  const closeAboutUseCase = createCloseAboutUseCase(deps);
  const getAboutInfoUseCase = createGetAboutInfoUseCase({
    ...deps,
    processProvider,
    productInfoProvider
  });
  const openSponsorshipUrlUseCase = createOpenSponsorshipUrlUseCase({ shellProvider });

  // notify-only update check (main queries GitHub Releases; nothing is installed)
  const updateCheckProvider = createUpdateCheckProvider();
  const initUpdateCheckUseCase = createInitUpdateCheckUseCase({ appStore: store.appStore, updateCheckProvider });
  const checkForUpdatesNowUseCase = createCheckForUpdatesNowUseCase({ appStore: store.appStore, updateCheckProvider });
  const applyUpdatesConfigUseCase = createApplyUpdatesConfigUseCase({ updateCheckProvider });
  const openUpdateReleasePageUseCase = createOpenUpdateReleasePageUseCase({ appStore: store.appStore, shellProvider });
  const dismissUpdateNoticeUseCase = createDismissUpdateNoticeUseCase({ appStore: store.appStore });

  const getMainHotkeyOptionsUseCase = createGetMainHotkeyOptionsUseCase({
    ...deps,
    process: processProvider
  })
  const openApplicationSettingsUseCase = createOpenApplicationSettingsUseCase(deps);
  const closeApplicationSettingsUseCase = createCloseApplicationSettingsUseCase(deps);
  const saveApplicationSettingsUseCase = createSaveApplicationSettingsUseCase(deps);
  const updateApplicationSettingsUseCase = createUpdateApplicationSettingsUseCase(deps);

  const clickAppMenuItemUseCase = createClickAppMenuItemUseCase();
  const appMenuProvider = createAppMenuProvider({
    clickAppMenuItemUseCase
  });
  const profileProvider = createProfileProvider();
  const closeCommandPaletteUseCase = createCloseCommandPaletteUseCase(deps);
  const openCommandPaletteUseCase = createOpenCommandPaletteUseCase(deps);
  // T020: multiple windows
  const openProjectInNewWindowUseCase = createOpenProjectInNewWindowUseCase({ ...deps, windowProvider, dialog: osDialogProvider });
  const switchProjectInWindowUseCase = createSwitchProjectInWindowUseCase({ windowProvider, switchProjectUseCase });
  const ensureFreeCurrentProjectUseCase = createEnsureFreeCurrentProjectUseCase({ ...deps, windowProvider, switchProjectUseCase });
  const initWindowUseCase = createInitWindowUseCase({ ...deps, windowProvider, windowInfo, switchProjectUseCase, ensureFreeCurrentProjectUseCase });
  // the switch every UI path (tray, command palette, ...) gets: one window per project
  const switchProjectGuardedUseCase = (projectId: string) => { void switchProjectInWindowUseCase(projectId); };
  const initAppMenuUseCase = createInitAppMenuUseCase({
    ...deps,
    appMenu: appMenuProvider,
    processProvider,
    shellProvider,
    profileProvider,
    openCommandPaletteUseCase,
    toggleEditModeUseCase,
    toggleMenuBarUseCase,
    toggleTopBarUseCase,
    setProjectSwitcherPositionUseCase,
    setEditTogglePositionUseCase,
    openApplicationSettingsUseCase,
    openAboutUseCase,
    openAppManagerUseCase,
    openProjectManagerUseCase,
    openProjectInNewWindowUseCase,
  });

  const browserWindow = createBrowserWindowProvider();
  const showBrowserWindowUseCase = createShowBrowserWindowUseCase({ browserWindow });

  const clickTrayMenuItemUseCase = createClickTrayMenuItemUseCase();
  const trayMenuProvider = createTrayMenuProvider({
    clickTrayMenuItemUseCase
  })
  const initTrayMenuUseCase = createInitTrayMenuUseCase({
    ...deps,
    trayMenu: trayMenuProvider,
    switchProjectUseCase: switchProjectGuardedUseCase,
    showBrowserWindowUseCase,
  });

  const globalShortcutProvider = createGlobalShortcutProvider();
  const initMainShortcutUseCase = createInitMainShortcutUseCase({
    ...deps,
    globalShortcut: globalShortcutProvider
  })

  const showContextMenuUseCase = createShowContextMenuUseCase({ contextMenu: osContextMenuProvider })
  const showProjectSwitcherContextMenuUseCase = createShowProjectSwitcherContextMenuUseCase({
    ...deps,
    showContextMenuUseCase,
    openProjectInNewWindowUseCase
  });

  const createWidgetSubCase = createCreateWidgetSubCase(deps);
  const addItemToWidgetListSubCase = createAddItemToWidgetListSubCase(deps);
  const copyWidgetUseCase = createCopyWidgetUseCase(deps);
  const cloneWidgetToWidgetListSubCase = createCloneWidgetToWidgetListSubCase({
    ...deps,
    addItemToWidgetListSubCase,
    cloneWidgetSubCase
  })
  const addWidgetToShelfUseCase = createAddWidgetToShelfUseCase({
    ...deps,
    addItemToWidgetListSubCase,
    createWidgetSubCase
  })
  const pasteWidgetToShelfUseCase = createPasteWidgetToShelfUseCase({
    ...deps,
    cloneWidgetToWidgetListSubCase
  });
  const pinWorkflowWidgetsToShelfUseCase = createPinWorkflowWidgetsToShelfUseCase({
    ...deps,
    cloneWidgetSubCase,
    addItemToWidgetListSubCase
  });
  const pinWidgetToShelfUseCase = createPinWidgetToShelfUseCase({
    ...deps,
    cloneWidgetSubCase,
    addItemToWidgetListSubCase
  });
  const addItemToWidgetLayoutSubCase = createAddItemToWidgetLayoutSubCase(deps);
  const cloneWidgetToWidgetLayoutSubCase = createCloneWidgetToWidgetLayoutSubCase({
    ...deps,
    addItemToWidgetLayoutSubCase,
    cloneWidgetSubCase
  })
  const pasteWidgetToWorkflowUseCase = createPasteWidgetToWorkflowUseCase({
    ...deps,
    cloneWidgetToWidgetLayoutSubCase
  });

  const copyWorkflowUseCase = createCopyWorkflowUseCase(deps);
  const pasteWorkflowUseCase = createPasteWorkflowUseCase({
    ...deps,
    cloneWorkflowSubCase,
    deactivateWorkflowUseCase,
  });

  const dragWidgetFromWorktableLayoutUseCase = createDragWidgetFromWorktableLayoutUseCase(deps);
  const dragOverWorktableLayoutUseCase = createDragOverWorktableLayoutUseCase(deps);
  const dropOnWorktableLayoutUseCase = createDropOnWorktableLayoutUseCase({
    ...deps,
    cloneWidgetToWidgetLayoutSubCase,
    addItemToWidgetLayoutSubCase,
    createWidgetSubCase
  });
  const dragWidgetFromTopBarListUseCase = createDragWidgetFromTopBarListUseCase(deps);
  const dragOverTopBarListUseCase = createDragOverTopBarListUseCase(deps);
  const dragLeaveTargetUseCase = createDragLeaveTargetUseCase(deps);
  const dropOnTopBarListUseCase = createDropOnTopBarListUseCase({
    ...deps,
    cloneWidgetToWidgetListSubCase,
    addItemToWidgetListSubCase,
    createWidgetSubCase
  });
  const dragWidgetFromPaletteUseCase = createDragWidgetFromPaletteUseCase(deps);
  const addWidgetToWorkflowUseCase = createAddWidgetToWorkflowUseCase({
    ...deps,
    addItemToWidgetLayoutSubCase,
    createWidgetSubCase
  });
  const dragEndUseCase = createDragEndUseCase(deps);
  const dragOverWorkflowSwitcherUseCase = createDragOverWorkflowSwitcherUseCase(deps);
  const dragWorkflowFromWorkflowSwitcherUseCase = createDragWorkflowFromWorkflowSwitcherUseCase(deps);
  const dropOnWorkflowSwitcherUseCase = createDropOnWorkflowSwitcherUseCase(deps);

  const setExposedApiUseCase = createSetExposedApiUseCase(deps);

  // widget plugins: discovery and consent live in main; plugin code only runs in sandboxed frames
  const pluginProvider = createPluginProvider();
  const refreshPluginsUseCase = createRefreshPluginsUseCase({
    ...deps,
    pluginProvider,
    createPluginWidgetType: info => createPluginWidgetType(info, { httpRequest: (typeId, req) => pluginProvider.httpRequest(typeId, req) }),
  });
  const setPluginEnabledUseCase = createSetPluginEnabledUseCase({ pluginProvider, refreshPluginsUseCase });
  const openPluginsFolderUseCase = createOpenPluginsFolderUseCase({ pluginProvider, shellProvider });
  const installPluginFromNpmUseCase = createInstallPluginFromNpmUseCase({ pluginProvider, refreshPluginsUseCase });
  const updateNpmPluginUseCase = createUpdateNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase });
  const uninstallNpmPluginUseCase = createUninstallNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase });
  const searchPluginCatalogueUseCase = createSearchPluginCatalogueUseCase({ pluginProvider });
  const openPluginCatalogueLinkUseCase = createOpenPluginCatalogueLinkUseCase({ shellProvider });
  const copyTextToClipboardUseCase = createCopyTextToClipboardUseCase({ clipboardProvider });
  const initPluginUpdatesUseCase = createInitPluginUpdatesUseCase({ appStore: store.appStore, pluginProvider });

  return {
    initWindowUseCase,
    ensureFreeCurrentProjectUseCase,
    openProjectInNewWindowUseCase,
    switchProjectInWindowUseCase,
    showProjectSwitcherContextMenuUseCase,
    dragWidgetFromWorktableLayoutUseCase,
    dragOverWorktableLayoutUseCase,
    dropOnWorktableLayoutUseCase,
    dragWidgetFromTopBarListUseCase,
    dragOverTopBarListUseCase,
    dragLeaveTargetUseCase,
    dropOnTopBarListUseCase,
    dragWidgetFromPaletteUseCase,
    addWidgetToWorkflowUseCase,
    dragEndUseCase,
    dragOverWorkflowSwitcherUseCase,
    dragWorkflowFromWorkflowSwitcherUseCase,
    dropOnWorkflowSwitcherUseCase,
    openWidgetSettingsUseCase,
    closeWidgetSettingsUseCase,
    saveWidgetSettingsUseCase,
    getWidgetSettingsApiUseCase,
    updateWidgetCoreSettingsUseCase,
    resizeLayoutItemUseCase,
    resizeLayoutItemStartUseCase,
    resizeLayoutItemEndUseCase,
    switchProjectUseCase: switchProjectGuardedUseCase,
    switchWorkflowUseCase,
    addWorkflowUseCase,
    renameWorkflowUseCase,
    openWorkflowSettingsUseCase,
    closeWorkflowSettingsUseCase,
    saveWorkflowSettingsUseCase,
    updateWorkflowSettingsUseCase,
    deleteWorkflowUseCase,
    toggleWorkflowArchivedUseCase,
    pinWorkflowWidgetsToShelfUseCase,

    toggleEditModeUseCase,
    toggleMenuBarUseCase,

    clickContextMenuItemUseCase,

    showWidgetContextMenuUseCase,

    showOpenFileDialogUseCase,
    showOpenDirDialogUseCase,
    setLaunchAtStartupUseCase,
    applyMcpConfigUseCase,

    getWidgetApiUseCase,
    deleteWidgetUseCase,

    addProjectInProjectManagerUseCase,
    saveChangesInProjectManagerUseCase,
    switchProjectInProjectManagerUseCase,
    toggleDeletionInProjectManagerUseCase,
    duplicateProjectInProjectManagerUseCase,
    updateProjectSettingsInProjectManagerUseCase,
    updateProjectsOrderInProjectManagerUseCase,
    closeProjectManagerUseCase,
    openProjectManagerUseCase,

    addAppInAppManagerUseCase,
    saveChangesInAppManagerUseCase,
    switchAppInAppManagerUseCase,
    toggleDeletionInAppManagerUseCase,
    duplicateAppInAppManagerUseCase,
    updateAppSettingsInAppManagerUseCase,
    updateAppsOrderInAppManagerUseCase,
    closeAppManagerUseCase,
    openAppManagerUseCase,

    initAppMenuUseCase,
    initTrayMenuUseCase,
    initMainShortcutUseCase,

    openCommandPaletteUseCase,
    closeCommandPaletteUseCase,
    importProfileUseCase: async () => {
      // on success main reloads every window, this one included
      await profileProvider.importProfile();
    },
    exportProfileUseCase: async () => {
      await profileProvider.exportProfile();
    },

    getMainHotkeyOptionsUseCase,
    openApplicationSettingsUseCase,
    closeApplicationSettingsUseCase,
    saveApplicationSettingsUseCase,
    updateApplicationSettingsUseCase,

    showBrowserWindowUseCase,

    openAboutUseCase,
    closeAboutUseCase,
    getAboutInfoUseCase,
    openSponsorshipUrlUseCase,

    initUpdateCheckUseCase,
    checkForUpdatesNowUseCase,
    applyUpdatesConfigUseCase,
    openUpdateReleasePageUseCase,
    dismissUpdateNoticeUseCase,

    showContextMenuUseCase,

    copyWidgetUseCase,
    pinWidgetToShelfUseCase,
    addWidgetToShelfUseCase,
    pasteWidgetToShelfUseCase,
    pasteWidgetToWorkflowUseCase,
    copyWorkflowUseCase,
    pasteWorkflowUseCase,

    deactivateWorkflowUseCase,
    initMemSaverUseCase,

    setExposedApiUseCase,

    refreshPluginsUseCase,
    setPluginEnabledUseCase,
    openPluginsFolderUseCase,
    installPluginFromNpmUseCase,
    updateNpmPluginUseCase,
    uninstallNpmPluginUseCase,
    searchPluginCatalogueUseCase,
    openPluginCatalogueLinkUseCase,
    copyTextToClipboardUseCase,
    initPluginUpdatesUseCase,
  }
}

function createUiHooks(store: ReturnType<typeof createStore>, _useCases: Awaited<ReturnType<typeof createUseCases>>) {
  const {
    appStoreForUi,
  } = store;

  return {
    useAppState: createAppStateHook(appStoreForUi),
  }
}

function createUI(stateHooks: ReturnType<typeof createUiHooks>, useCases: Awaited<ReturnType<typeof createUseCases>>) {
  const deps = {
    ...stateHooks,
    ...useCases,
  }

  const useProjectSwitcherViewModel = createProjectSwitcherViewModelHook(deps);
  const ProjectSwitcher = createProjectSwitcherComponent({
    useProjectSwitcherViewModel
  })

  const usePaletteViewModel = createPaletteViewModelHook(deps);
  const Palette = createPaletteComponent({
    usePaletteViewModel
  });

  const useWidgetViewModel = createWidgetViewModelHook(deps);
  const Widget = createWidgetComponent({
    useWidgetViewModel
  });

  const useWidgetByIdViewModel = createWidgetByIdViewModelHook(deps);
  const WidgetById = createWidgetByIdComponent({
    Widget,
    useWidgetByIdViewModel
  })

  const useWidgetLayoutViewModel = createWidgetLayoutViewModelHook(deps);
  const WidgetLayoutItem = createWidgetLayoutItemComponent({
    WidgetById
  })

  const WidgetLayout = createWidgetLayoutComponent({
    WidgetLayoutItem,
    useWidgetLayoutViewModel
  });

  const useEditModeToggleViewModel = createEditModeToggleViewModelHook(deps);
  const EditModeToggle = createEditModeToggleComponent({
    useEditModeToggleViewModel
  })

  const ShelfItem = createShelfItemComponent({
    Widget
  })
  const useShelfViewModel = createShelfViewModelHook(deps);
  const Shelf = createShelfComponent({
    ShelfItem,
    useShelfViewModel
  });

  const useManageProjectsButtonViewModel = createManageProjectsButtonViewModelHook(deps);
  const ManageProjectsButton = createManageProjectsButtonComponent({
    useManageProjectsButtonViewModel
  })

  const useTopBarViewModel = createTopBarViewModelHook(deps);
  const AppToolbar = createAppToolbarComponent(deps);
  const TopBar = createTopBarComponent({
    AppToolbar,
    EditModeToggle,
    ProjectSwitcher,
    ManageProjectsButton,
    Shelf,
    Palette,
    useTopBarViewModel
  });

  const useWidgetSettingsViewModel = createWidgetSettingsViewModelHook(deps);
  const WidgetSettings = createWidgetSettingsComponent({
    Widget,
    useWidgetSettingsViewModel
  })

  const useWorkflowSettingsViewModel = createWorkflowSettingsViewModelHook(deps);
  const WorkflowSettings = createWorkflowSettingsComponent({
    useWorkflowSettingsViewModel
  })

  const useWorkflowSwitcherViewModel = createWorkflowSwitcherViewModelHook(deps);
  const WorkflowSwitcher = createWorkflowSwitcherComponent({
    useWorkflowSwitcherViewModel,
    EditModeToggle,
    ManageProjectsButton,
    Palette,
    ProjectSwitcher,
  })
  const useWorktableViewModel = createWorktableViewModelHook(deps);
  const Worktable = createWorktableComponent({
    WidgetLayout,
    useWorktableViewModel
  });

  const useProjectManagerViewModel = createProjectManagerViewModelHook(deps);
  const ProjectManager = createProjectManagerComponent({
    useProjectManagerViewModel
  })

  const useApplicationSettingsViewModel = createApplicationSettingsViewModelHook(deps);
  const ApplicationSettings = createApplicationSettingsComponent({
    useApplicationSettingsViewModel
  })

  const useAboutViewModel = createAboutViewModelHook(deps);
  const About = createAboutComponent({ useAboutViewModel });

  const useAppManagerViewModel = createAppManagerViewModelHook(deps);
  const AppManager = createAppManagerComponent({
    useAppManagerViewModel
  })
  const useAppViewModel = createAppViewModelHook({
    ...deps,
    WidgetSettings,
    WorkflowSettings,
    ProjectManager,
    ApplicationSettings,
    AppManager,
    About,
    // closeCommandPalette/open* use cases come in via the deps spread
  });

  const findInPageProvider = createFindInPageProvider();
  const FindBar = createFindBarComponent({ findInPageProvider });

  const useUpdateNoticeViewModel = createUpdateNoticeViewModelHook(deps);
  const UpdateNotice = createUpdateNoticeComponent({ useUpdateNoticeViewModel });

  const App = createAppComponent({
    TopBar,
    WorkflowSwitcher,
    Worktable,
    FindBar,
    UpdateNotice,
    useAppViewModel,
  });

  return { App };
}

export async function init() {
  const windowProvider = createWindowProvider();
  const windowInfo: WindowInfo = await windowProvider.getWindowInfo().catch(() => ({ isSecondary: false, projectId: '' }));
  // bound once the use cases exist (the store is created before them)
  let onPrimaryLostCurrentProject = () => { /* not ready yet */ };
  const store = createStore(windowInfo, windowProvider, () => onPrimaryLostCurrentProject());
  const useCases = await createUseCases(store, windowInfo, windowProvider);
  onPrimaryLostCurrentProject = () => { void useCases.ensureFreeCurrentProjectUseCase(); };

  const {
    initAppMenuUseCase, initMainShortcutUseCase, initTrayMenuUseCase, initMemSaverUseCase, initUpdateCheckUseCase,
    refreshPluginsUseCase, initWindowUseCase, initPluginUpdatesUseCase
  } = useCases;
  store.appStoreReady.then(_ => {
    initWindowUseCase();
    // after the persisted state is loaded, so the plugin widget types aren't overwritten
    void refreshPluginsUseCase();
    void initPluginUpdatesUseCase();
    if (!windowInfo.isSecondary) {
      // the primary window owns the tray menu and the main shortcut
      initMainShortcutUseCase();
      initTrayMenuUseCase();
    }
    initAppMenuUseCase();
    initMemSaverUseCase();
    void initUpdateCheckUseCase();
  })

  const stateHooks = createUiHooks(store, useCases);
  const { App } = createUI(stateHooks, useCases);

  return { App };
}
