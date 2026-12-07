/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { join } from 'node:path';
import { cpSync, existsSync } from 'node:fs';
import { installFatalErrorHandlers, reportFatalError } from '@/infra/errorReporter/errorReporter';
import { initFileLog, logToFile } from '@/infra/logger/fileLog';
import { hostFreeterApp, schemeFreeterFile } from '@common/infra/network';
import { channelPrefix } from '@common/ipc/ipc';
import { createIpcMain } from '@/infra/ipcMain/ipcMain';
import { randomUUID } from 'node:crypto';
import { app, BrowserWindow as ElectronBrowserWindow, dialog, powerMonitor, session } from 'electron';
import { createIpcMainEventValidator } from '@/infra/ipcMain/ipcMainEventValidator';
import { createAppFileProtocol } from '@/infra/protocolHandler/registerAppFileProtocol';
import { registerProtocols } from '@/infra/protocolHandler/protocolHandler';
import { registerControllers } from '@/controllers/controller';
import { createAppDataStorageControllers } from '@/controllers/appDataStorage';
import { createGetTextFromAppDataStorageUseCase } from '@/application/useCases/appDataStorage/getTextFromAppDataStorage';
import { createSetTextInAppDataStorageUseCase } from '@/application/useCases/appDataStorage/setTextInAppDataStorage';
import { copyFileDataStorage, createFileDataStorage } from '@/infra/dataStorage/fileDataStorage';
import { createContextMenuControllers } from '@/controllers/contextMenu';
import { createPopupContextMenuUseCase } from '@/application/useCases/contextMenu/popupContextMenu';
import { createContextMenuProvider } from '@/infra/contextMenuProvider/contextMenuProvider';
import { createClipboardControllers } from '@/controllers/clipboard';
import { createShellControllers } from '@/controllers/shell';
import { createBrowsersControllers } from '@/controllers/browsers';
import { createInstalledBrowsersProvider } from '@/infra/installedBrowsersProvider/installedBrowsersProvider';
import { createListInstalledBrowsersUseCase } from '@/application/useCases/browsers/listInstalledBrowsers';
import { createWriteTextIntoClipboardUseCase } from '@/application/useCases/clipboard/writeTextIntoClipboard';
import { createReadTextFromClipboardUseCase } from '@/application/useCases/clipboard/readTextFromClipboard';
import { createClipboardProvider } from '@/infra/clipboardProvider/clipboardProvider';
import { createOpenExternalUrlUseCase } from '@/application/useCases/shell/openExternalUrl';
import { createShellProvider } from '@/infra/shellProvider/shellProvider';
import { createProcessControllers } from '@/controllers/process';
import { createGetProcessInfoUseCase } from '@/application/useCases/process/getProcessInfo';
import { createGetSystemMetricsUseCase } from '@/application/useCases/process/getSystemMetrics';
import { createProcessProvider } from '@/infra/processProvider/processProvider';
import { createWriteBookmarkIntoClipboardUseCase } from '@/application/useCases/clipboard/writeBookmarkIntoClipboard';
import { createObjectManager } from '@common/base/objectManager';
import { createGetTextFromWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/getTextFromWidgetDataStorage';
import { createSetTextInWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/setTextInWidgetDataStorage';
import { createWidgetDataStorageControllers } from '@/controllers/widgetDataStorage';
import { createDeleteInWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/deleteInWidgetDataStorage';
import { createClearWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/clearWidgetDataStorage';
import { createGetKeysFromWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/getKeysFromWidgetDataStorage';
import { createDialogControllers } from '@/controllers/dialog';
import { createShowMessageBoxUseCase } from '@/application/useCases/dialog/showMessageBox';
import { createDialogProvider } from '@/infra/dialogProvider/dialogProvider';
import { createAppMenuControllers } from '@/controllers/appMenu';
import { createAppMenuProvider } from '@/infra/appMenuProvider/appMenuProvider';
import { createSetAppMenuUseCase } from '@/application/useCases/appMenu/setAppMenu';
import { createSetAppMenuAutoHideUseCase } from '@/application/useCases/appMenu/setAppMenuAutoHide';
import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { AppWindows, createAppWindows, showWindow } from '@/infra/windows/appWindows';
import { parseRestoreSet, selectProjectsToRestore, windowsRestoreStateKey } from '@/application/windows/windowRestore';
import { createAppStateSync } from '@/application/appStateSync/appStateSync';
import { createAppStateSyncControllers } from '@/controllers/appStateSync';
import { createWindowsControllers } from '@/controllers/windows';
import { createWidgetDataChangeNotifier } from '@/application/windows/widgetDataChangeNotifier';
import { createGlobalShortcutControllers } from '@/controllers/globalShortcut';
import { createSetMainShortcutUseCase } from '@/application/useCases/globalShortcut/setMainShortcut';
import { createGlobalShortcutProvider } from '@/infra/globalShortcut/globalShortcutProvider';
import { createTrayProvider } from '@/infra/trayProvider/trayProvider';
import { createInitTrayUseCase } from '@/application/useCases/tray/initTray';
import { createSetTrayMenuUseCase } from '@/application/useCases/tray/setTrayMenu';
import { createTrayMenuControllers } from '@/controllers/trayMenu';
import { createBrowserWindowControllers } from '@/controllers/browserWindow';
import { createShowBrowserWindowUseCase } from '@/application/useCases/browserWindow/showBrowserWindow';
import { createShowOpenFileDialogUseCase } from '@/application/useCases/dialog/showOpenFileDialog';
import { createShowSaveFileDialogUseCase } from '@/application/useCases/dialog/showSaveFileDialog';
import { createShowOpenDirDialogUseCase } from '@/application/useCases/dialog/showOpenDirDialog';
import { createTerminalControllers } from '@/controllers/terminal';
import { createExecCmdLinesInTerminalUseCase } from '@/application/useCases/terminal/execCmdLinesInTerminal';
import { createRunSnippetInTerminalUseCase } from '@/application/useCases/snippetRunner/runSnippetInTerminal';
import { createSnippetRunnerControllers } from '@/controllers/snippetRunner';
import { createSnippetTempFilesProvider } from '@/infra/snippetTempFiles/snippetTempFiles';
import { createAppsProvider } from '@/infra/appsProvider/appsProvider';
import { createChildProcessProvider } from '@/infra/childProcessProvider/childProcessProvider';
import { createOpenPathUseCase } from '@/application/useCases/shell/openPath';
import { createCopyWidgetDataStorageUseCase } from '@/application/useCases/widgetDataStorage/copyWidgetDataStorage';
import { createOpenAppUseCase } from '@/application/useCases/shell/openApp';
import { createSafeStorageControllers } from '@/controllers/safeStorage';
import { createUpdateCheckControllers } from '@/controllers/updateCheck';
import { createCheckForUpdatesUseCase } from '@/application/useCases/updateCheck/checkForUpdates';
import { createUpdateCheckScheduler } from '@/application/useCases/updateCheck/updateCheckScheduler';
import { createGithubReleasesProvider } from '@/infra/releasesProvider/githubReleasesProvider';
import { sanitizeUpdateCheckConfig, updateReleasesApiUrl, UpdateCheckResult } from '@common/base/updateCheck';
import { ipcAppStateRemotePatchChannel, ipcPluginsUpdatesChangedChannel, ipcUpdateStatusChangedChannel, ipcWidgetDataChangedChannel } from '@common/ipc/channels';
import { createSafeStorageEncryptUseCase, createSafeStorageDecryptUseCase } from '@/application/useCases/safeStorage/safeStorage';
import { createSafeStorageProvider } from '@/infra/safeStorageProvider/safeStorageProvider';
import { createProfileControllers } from '@/controllers/profile';
import { createFindInPageControllers } from '@/controllers/findInPage';
import { createLoginItemControllers } from '@/controllers/loginItem';
import { createHttpRequestControllers } from '@/controllers/httpRequest';
import { createFsListDirControllers } from '@/controllers/fsListDir';
import { createMcpConfigControllers } from '@/controllers/mcpConfig';
import { createNotificationControllers } from '@/controllers/notification';
import { createDownloadsControllers } from '@/controllers/downloads';
import { createDownloadManager } from '@/application/downloads/downloadManager';
import { resolveWebviewGuest } from '@/infra/downloads/webviewGuest';
import { ipcDownloadChangedChannel } from '@common/ipc/channels';
import { createExecFileControllers } from '@/controllers/execFile';
import { createFreeterMcpServer } from '@/infra/mcpServer/mcpServer';
import { createAutoBackup } from '@/infra/autoBackup/autoBackup';
import { performHttpRequest } from '@/infra/httpRequest/httpRequest';
import { showDesktopNotification } from '@/infra/notifications/notifications';
import { createPluginControllers, pluginConsentMessage, pluginUninstallMessage } from '@/controllers/plugin';
import { createPluginProvider } from '@/infra/pluginProvider/pluginProvider';
import { createPluginProtocolHandler } from '@/infra/pluginProvider/pluginProtocol';
import { isPluginPermissionRequester, pluginSchemePrivileges } from '@/infra/pluginProvider/pluginSecurity';
import { schemeFreeterPlugin } from '@common/base/plugin';
import { createPluginHttpBroker } from '@/infra/pluginProvider/pluginHttp';
import { resolvePluginE2eMode } from '@/infra/pluginProvider/pluginE2eMode';
import { createPluginInstaller } from '@/infra/pluginProvider/pluginInstaller';
import { createPluginUpdateScheduler } from '@/application/useCases/pluginUpdateCheck/pluginUpdateScheduler';
import { mkdir } from 'node:fs/promises';
import { resolveUserDataPaths, userDataOverrideEnvVar } from '@/infra/userDataPaths/userDataPaths';

// the app's windows (T020: one primary window, plus per-project windows)
let appWindows: AppWindows | null = null;

// Distinct app identity so Freeter 3 runs side-by-side with Freeter 1.x/2.x:
// its own userData dir (cache, single-instance lock) and its own data dir.
app.setName('Freeter 3');
// FREETER_E2E_USER_DATA (e2e tests only) moves the whole profile elsewhere.
const { userDataDir, dataDirRoot, v2DataDirRoot } = resolveUserDataPaths(app.getPath('appData'));
app.setPath('userData', userDataDir);

// one-time migration: adopt existing v2/imported data on first run
if (v2DataDirRoot && !existsSync(dataDirRoot) && existsSync(v2DataDirRoot)) {
  try {
    cpSync(v2DataDirRoot, dataDirRoot, { recursive: true });
  } catch {
    // fall back to a fresh profile if the copy fails
  }
}

// third-party widget plugins: <data dir>/plugins/<dir>/package.json (docs/plugins.md).
// The user's consent (enabled set + code hashes) is kept in userData, outside the
// data dir, so profile imports, backups and MCP state writes never carry it.
// e2e mode (FREETER_E2E_USER_DATA, see pluginE2eMode): plugins may also use
// http://127.0.0.1:<port> origins, so the suite can test the http broker
// against a local server. Normal runs accept https origins only.
const pluginE2e = resolvePluginE2eMode(process.env);
const pluginOriginPolicy = { allowLoopbackHttp: pluginE2e.allowLoopbackHttp };
const pluginInstallsFilePath = join(userDataDir, 'plugin-installs.json');
const pluginProvider = createPluginProvider({
  pluginsDir: join(dataDirRoot, 'plugins'),
  approvalsFilePath: join(userDataDir, 'plugin-approvals.json'),
  installsFilePath: pluginInstallsFilePath,
  originPolicy: pluginOriginPolicy,
});

// plain-text app log: <appData>/freeter3/freeter-data/logs/freeter.log
initFileLog(join(dataDirRoot, 'logs', 'freeter.log'));
installFatalErrorHandlers();

if (!app.requestSingleInstanceLock()) {
  // there is another instance of the app running
  app.quit();
} {
  app.on('second-instance', (_event, _commandLine, _workingDirectory, _additionalData) => {
    // focus the primary window
    const primary = appWindows?.getPrimaryWindow();
    if (primary) {
      showWindow(primary);
    }
  })

  const globalShortcutProvider = createGlobalShortcutProvider();

  const processProvider = createProcessProvider();
  const processInfo = processProvider.getProcessInfo();
  const { isDevMode } = processInfo;

  // registerSchemesAsPrivileged() can be called only once: all schemes go here
  registerProtocols([
    createAppFileProtocol(isDevMode),
    {
      scheme: schemeFreeterPlugin,
      privileges: pluginSchemePrivileges,
      handler: createPluginProtocolHandler(typeId => pluginProvider.getFrame(typeId)),
    },
  ]);

  // Some keypoints for the user-agent spoofing.
  // 1. User agent cannot be modified on per website basis, as it will cause
  //    failed verifications on captcha-less web challenge services (which
  //    require the same UA for both the webpage and web worker services)
  //    This is the highest priority as there are many websites depending
  //    on the web challenge.
  // 2. If it will be needed in the future to add some flexibility in the
  //    UA control, then it might be done by changing UA on per-session basis,
  //    in that case both the webpage and the web worker will share the same UA.
  // 3. 'Electron' in the user agent causes "unsupported browser" error on some websites.
  // 4. 'Electron' removal causes issues on some websites (such as google's ones).
  //    For such websites we have to add exceptions and use the original UA.
  // 5. Currently the original UA for the excepted websites is set on per-website
  //    basis. This might break someday (see point 1), in that case consider
  //    implementing the UA change on per-session basis (see point 2).
  const uaOriginal = app.userAgentFallback;
  app.userAgentFallback = app.userAgentFallback.replace(/[Ee]lectron.*?\s/g, '');

  app.on('will-quit', () => {
    // Unregister global shortcuts
    globalShortcutProvider.destroy();
  })

  app.whenReady().then(async () => {
    const ipcMainEventValidator = createIpcMainEventValidator(channelPrefix, hostFreeterApp);
    const ipcMain = createIpcMain(ipcMainEventValidator);

    const appDataStorage = await createFileDataStorage('string', dataDirRoot);
    // T020: the single writer of the `app` key; every other main-process writer
    // of it (MCP, profile import, the legacy set-text IPC) goes through its lock
    const appStateSync = createAppStateSync({
      appDataStorage,
      broadcast: (seq, patch, senderId) => appWindows?.broadcast(ipcAppStateRemotePatchChannel, [seq, patch], senderId),
      log: (level, msg) => logToFile(level, msg),
    });
    const lockedAppDataStorage = appStateSync.wrapDataStorage(appDataStorage);
    const getTextFromAppDataStorageUseCase = createGetTextFromAppDataStorageUseCase({ appDataStorage: lockedAppDataStorage });
    const setTextInAppDataStorageUseCase = createSetTextInAppDataStorageUseCase({ appDataStorage: lockedAppDataStorage });

    const getWidgetDataStoragePath = (id: string) => join(dataDirRoot, 'widgets', id);
    const widgetDataStorageManager = createObjectManager(
      (id) => createFileDataStorage('string', getWidgetDataStoragePath(id)),
      (fromId, toId) => copyFileDataStorage(getWidgetDataStoragePath(fromId), getWidgetDataStoragePath(toId))
    );

    // apply the persisted launch-at-startup preference
    try {
      const appJson = await appDataStorage.getText('app');
      if (appJson) {
        const launch = JSON.parse(appJson)?.obj?.ui?.appConfig?.launchAtStartup;
        if (typeof launch === 'boolean') {
          app.setLoginItemSettings({ openAtLogin: launch });
        }
      }
    } catch {
      // ignore malformed state
    }

    // daily/on-close profile backups (configured in Application Settings)
    const autoBackup = createAutoBackup(appDataStorage, widgetDataStorageManager);
    autoBackup.start();

    // OS keychain encryption (widget safeStorage API, secret widget settings written over MCP)
    const safeStorageProvider = createSafeStorageProvider();

    // shell (open URLs/paths): IPC controllers and the MCP freeter_open_link action
    const shellProvider = createShellProvider();

    // terminal (commander widget): IPC controllers and the MCP freeter_run_commander action
    const appsProvider = createAppsProvider();
    const childProcessProvider = createChildProcessProvider();
    const execCmdLinesInTerminalUseCase = createExecCmdLinesInTerminalUseCase({ appsProvider, childProcessProvider, processProvider })

    // Code Snippet "Run": temp files in a per-user app-owned dir (Windows: the
    // local per-user temp, as cmd.exe can't start in a roamed UNC AppData;
    // elsewhere userData, never the shared /tmp). Files of earlier sessions go at start.
    const snippetTempFilesProvider = createSnippetTempFilesProvider(process.platform === 'win32'
      ? join(app.getPath('temp'), 'freeter3-snippets')
      : join(app.getPath('userData'), 'snippet-runs'));
    void snippetTempFilesProvider.cleanup(0);
    const runSnippetInTerminalUseCase = createRunSnippetInTerminalUseCase({ snippetTempFilesProvider, processProvider, execCmdLinesInTerminalUseCase });

    // localhost MCP server for AI clients (Settings > AI / MCP)
    const mcpServer = createFreeterMcpServer({
      appDataStorage: lockedAppDataStorage,
      widgetDataStorageManager,
      safeStorageProvider,
      appVersion: app.getVersion(),
      dataDir: dataDirRoot,
      // action tools (opt-in: Settings > AI "Allow AI to trigger actions")
      httpRequest: performHttpRequest,
      openExternalUrl: url => shellProvider.openExternal(url),
      showNotification: showDesktopNotification,
      backupNow: opts => autoBackup.runNow(opts),
      execCmdLines: execCmdLinesInTerminalUseCase,
      // every window, after each one sent its pending edits (merged onto the MCP write)
      reloadRenderer: () => { void appWindows?.reloadAll(true); }
    });
    try {
      const appJson = await appDataStorage.getText('app');
      const mcpCfg = appJson ? JSON.parse(appJson)?.obj?.ui?.appConfig?.mcp : undefined;
      if (mcpCfg && typeof mcpCfg === 'object') {
        mcpServer.start({ enabled: !!mcpCfg.enabled, port: Number(mcpCfg.port) || 39587, token: String(mcpCfg.token ?? ''), allowExternal: !!mcpCfg.allowExternal, allowActions: mcpCfg.allowActions === true });
      }
    } catch {
      // malformed state: leave the MCP server off
    }
    let onCloseBackupDone = false;
    app.on('before-quit', evt => {
      if (!onCloseBackupDone) {
        evt.preventDefault();
        // T023: freeze the windows to reopen (saved live) before quitting
        // closes them, so a quit reopens every window that was open
        (appWindows?.freezeRestoreSet() ?? Promise.resolve())
          // every window sends its pending edits first (T020), then the on-close backup
          .then(() => appWindows?.flushAll())
          .catch(() => undefined)
          .then(() => autoBackup.runOnCloseIfEnabled())
          .finally(() => {
            onCloseBackupDone = true;
            app.quit();
          });
      }
    });
    const widgetDataChangeNotifier = createWidgetDataChangeNotifier({
      notify: (widgetId, writerId) => appWindows?.broadcast(ipcWidgetDataChangedChannel, [widgetId], writerId) ?? [],
      now: () => Date.now(),
    });
    const getTextFromWidgetDataStorageUseCase = createGetTextFromWidgetDataStorageUseCase({ widgetDataStorageManager });
    const setTextInWidgetDataStorageUseCase = createSetTextInWidgetDataStorageUseCase({ widgetDataStorageManager });
    const deleteInWidgetDataStorageUseCase = createDeleteInWidgetDataStorageUseCase({ widgetDataStorageManager });
    const clearWidgetDataStorageUseCase = createClearWidgetDataStorageUseCase({ widgetDataStorageManager });
    const getKeysFromWidgetDataStorageUseCase = createGetKeysFromWidgetDataStorageUseCase({ widgetDataStorageManager });
    const copyWidgetDataStorageUseCase = createCopyWidgetDataStorageUseCase({ widgetDataStorageManager });

    const contextMenuProvider = createContextMenuProvider();
    const popupContextMenuUseCase = createPopupContextMenuUseCase({ contextMenuProvider });

    const clipboardProvider = createClipboardProvider();
    const writeBookmarkIntoClipboardUseCase = createWriteBookmarkIntoClipboardUseCase({ clipboardProvider });
    const writeTextIntoClipboardUseCase = createWriteTextIntoClipboardUseCase({ clipboardProvider });
    const readTextFromClipboardUseCase = createReadTextFromClipboardUseCase({ clipboardProvider });

    const openExternalUrlUseCase = createOpenExternalUrlUseCase({ shellProvider });
    const openPathUseCase = createOpenPathUseCase({ shellProvider })

    const getProcessInfoUseCase = createGetProcessInfoUseCase({ processProvider });
    const getSystemMetricsUseCase = createGetSystemMetricsUseCase({ processProvider });
    const { isLinux } = await getProcessInfoUseCase();

    const dialogProvider = createDialogProvider();
    const dialogShowMessageBoxUseCase = createShowMessageBoxUseCase({ dialogProvider });
    const showOpenFileDialogUseCase = createShowOpenFileDialogUseCase({ dialogProvider });
    const showSaveFileDialogUseCase = createShowSaveFileDialogUseCase({ dialogProvider });
    const showOpenDirDialogUseCase = createShowOpenDirDialogUseCase({ dialogProvider });

    const appMenuProvider = createAppMenuProvider();
    const setAppMenuUseCase = createSetAppMenuUseCase({ appMenuProvider });
    const setAppMenuAutoHideUseCase = createSetAppMenuAutoHideUseCase({ appMenuProvider })
    // e2e tests only: a window's app menu (Electron has no getter for a
    // BrowserWindow's own menu, and on Windows/Linux there is no application menu)
    if (process.env[userDataOverrideEnvVar]) {
      (globalThis as unknown as { freeterE2E: unknown }).freeterE2E = {
        getWindowMenu: (webContentsId?: number) =>
          appMenuProvider.getMenu(webContentsId ?? appWindows?.registry.getActive()?.id ?? -1),
      };
    }

    const setMainShortcutUseCase = createSetMainShortcutUseCase({ globalShortcutProvider });

    // Assets are bundled next to the compiled main script (dist/main/assets),
    // both in the packaged asar and in local prod runs — app.getAppPath()
    // points at the app root, where no assets/ dir exists.
    const trayProvider = createTrayProvider(join(__dirname, 'assets', 'app-icons', '16.png'));
    const setTrayMenuUseCase = createSetTrayMenuUseCase({ trayProvider });
    const initTrayUseCase = createInitTrayUseCase({ trayProvider, setTrayMenuUseCase });

    const showBrowserWindowUseCase = createShowBrowserWindowUseCase();

    // T020: the main shortcut acts on the focused Freeter window (else the last
    // focused one, else the primary)
    const getActiveWindow = () => appWindows?.getActiveWindow() ?? null;
    const activeWindowTarget: BrowserWindow = {
      isMinimized: () => !!getActiveWindow()?.isMinimized(),
      restore: () => getActiveWindow()?.restore(),
      focus: () => getActiveWindow()?.focus(),
      hide: () => getActiveWindow()?.hide(),
      show: () => getActiveWindow()?.show(),
      isVisible: () => !!getActiveWindow()?.isVisible(),
      isFocused: () => !!getActiveWindow()?.isFocused(),
    };


    const openAppUseCase = createOpenAppUseCase({ childProcessProvider, processProvider })

    const safeStorageEncryptUseCase = createSafeStorageEncryptUseCase({ safeStorageProvider });
    const safeStorageDecryptUseCase = createSafeStorageDecryptUseCase({ safeStorageProvider });

    // plugin frames get no permissions (camera, notifications, clipboard, ...);
    // everything else keeps Electron's default (granted)
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback, details) => {
      callback(!isPluginPermissionRequester(details.requestingUrl));
    });
    session.defaultSession.setPermissionCheckHandler((_wc, _permission, requestingOrigin, details) =>
      !isPluginPermissionRequester(details.requestingUrl, requestingOrigin));

    // Webpage widget downloads (will-download of the webview sessions)
    const downloadManager = createDownloadManager({
      getDownloadsDir: () => app.getPath('downloads'),
      pathExists: path => existsSync(path),
      shell: shellProvider,
      emit: info => appWindows?.broadcast(ipcDownloadChangedChannel, [info]),
      newId: () => randomUUID(),
      now: () => Date.now()
    });
    // notify-only update check (GitHub Releases API, unauthenticated; no
    // download/install code). Results go to the app log and the renderer.
    // own in-memory session: no cookies from app/webview sessions (e.g. a
    // github.com login) can ride along, and no app request handlers apply
    const updateCheckSession = session.fromPartition('freeter-update-check', { cache: false });
    const checkForUpdatesUseCase = createCheckForUpdatesUseCase({
      releasesProvider: createGithubReleasesProvider({
        fetch: (url, init) => updateCheckSession.fetch(url, init),
        url: updateReleasesApiUrl,
        userAgent: `Freeter/${app.getVersion()}`,
      }),
      appVersion: app.getVersion(),
      log: logToFile,
    });
    const pushUpdateResult = (result: UpdateCheckResult) => appWindows?.broadcast(ipcUpdateStatusChangedChannel, [result]);
    const updateCheckScheduler = createUpdateCheckScheduler({
      check: checkForUpdatesUseCase.checkForUpdates,
      onResult: pushUpdateResult,
    });
    // apply the persisted setting at startup (default: on, automatic channel);
    // the renderer re-applies it on load and on Settings OK
    let savedUpdatesConfig: ReturnType<typeof sanitizeUpdateCheckConfig> = null;
    try {
      const appJson = await appDataStorage.getText('app');
      savedUpdatesConfig = sanitizeUpdateCheckConfig(appJson ? JSON.parse(appJson)?.obj?.ui?.appConfig?.updates : undefined);
    } catch {
      savedUpdatesConfig = null;
    }
    updateCheckScheduler.configure(savedUpdatesConfig ?? { checkAutomatically: true, includePrereleases: null });

    // plugin consent / uninstall prompts: native warning dialogs owned by main,
    // parented to the window the user is in (multi-window), else the primary
    const showPluginDialog = async ({ title, message, detail, buttons, defaultId, cancelId }: {
      title: string; message: string; detail: string; buttons: string[]; defaultId: number; cancelId: number;
    }) => {
      const opts = { type: 'warning' as const, title, message, detail, buttons, defaultId, cancelId, noLink: true };
      const win = (ElectronBrowserWindow.getFocusedWindow() ?? appWindows?.getPrimaryWindow() ?? null) as unknown as ElectronBrowserWindow | null;
      const { response } = win && !win.isDestroyed()
        ? await dialog.showMessageBox(win, opts)
        : await dialog.showMessageBox(opts);
      return response;
    };
    // "Install from npm" (Settings > Plugins); the registry is the public one
    // unless e2e mode points it at a loopback stub (see pluginE2eMode)
    // signatures are checked against the public registry's keys only
    // (a loopback stub's test key only in e2e mode)
    const pluginInstaller = createPluginInstaller({
      pluginsDir: pluginProvider.pluginsDir,
      installsFilePath: pluginInstallsFilePath,
      registryUrl: pluginE2e.npmRegistryUrl,
      keysUrl: pluginE2e.npmKeysUrl,
      originPolicy: pluginOriginPolicy,
      provider: pluginProvider,
      request: performHttpRequest,
      log: logToFile,
    });
    void pluginInstaller.cleanup();
    // notify-only plugin update check (Settings > Updates, "Check plugins for
    // updates", default on): registry metadata of npm-installed plugins only
    const pluginUpdateScheduler = createPluginUpdateScheduler({
      check: () => pluginInstaller.checkUpdates(),
      onResult: status => appWindows?.broadcast(ipcPluginsUpdatesChangedChannel, [status]),
      ...(pluginE2e.pluginUpdateInitialDelayMs !== undefined ? { initialDelayMs: pluginE2e.pluginUpdateInitialDelayMs } : {}),
    });
    pluginUpdateScheduler.configure(savedUpdatesConfig?.checkPlugins !== false);

    registerControllers(ipcMain, [
      ...createAppDataStorageControllers({ getTextFromAppDataStorageUseCase, setTextInAppDataStorageUseCase }),
      ...createWidgetDataStorageControllers({
        getTextFromWidgetDataStorageUseCase,
        setTextInWidgetDataStorageUseCase,
        clearWidgetDataStorageUseCase,
        deleteInWidgetDataStorageUseCase,
        getKeysFromWidgetDataStorageUseCase,
        copyWidgetDataStorageUseCase,
        // T020: the other windows remount the widget to re-read its data
        onWidgetDataChanged: (widgetId, event) => widgetDataChangeNotifier.changed(widgetId, event.sender.id ?? -1),
      }),
      ...createContextMenuControllers({ popupContextMenuUseCase }),
      ...createClipboardControllers({ writeBookmarkIntoClipboardUseCase, writeTextIntoClipboardUseCase, readTextFromClipboardUseCase }),
      ...createShellControllers({ openExternalUrlUseCase, openPathUseCase, openAppUseCase }),
      ...createBrowsersControllers({
        listInstalledBrowsersUseCase: createListInstalledBrowsersUseCase({ installedBrowsersProvider: createInstalledBrowsersProvider() })
      }),
      ...createProcessControllers({ getProcessInfoUseCase, getSystemMetricsUseCase }),
      ...createDialogControllers({
        showMessageBoxUseCase: dialogShowMessageBoxUseCase,
        showOpenDirDialogUseCase,
        showOpenFileDialogUseCase,
        showSaveFileDialogUseCase
      }),
      ...createAppMenuControllers({ setAppMenuUseCase, setAppMenuAutoHideUseCase }),
      // T020: the primary window sets the main shortcut, which shows/hides the active window
      ...createGlobalShortcutControllers({
        setMainShortcutUseCase,
        resolveTarget: event => appWindows?.registry.isPrimary(event.sender.id ?? -1) ? activeWindowTarget : null
      }),
      ...createTrayMenuControllers({
        setTrayMenuUseCase,
        isTrayOwner: event => !!appWindows?.registry.isPrimary(event.sender.id ?? -1)
      }),
      ...createBrowserWindowControllers({ showBrowserWindowUseCase }),
      ...createTerminalControllers({ execCmdLinesInTerminalUseCase }),
      ...createSnippetRunnerControllers({
        runSnippetInTerminalUseCase,
        isSnippetCodeWrittenByMcp: (widgetId, code) => mcpServer.isSnippetCodeWrittenByMcp(widgetId, code)
      }),
      ...createSafeStorageControllers({ safeStorageEncryptUseCase, safeStorageDecryptUseCase }),
      ...createPluginControllers({
        pluginProvider,
        pluginInstaller,
        getUpdatesStatus: () => pluginUpdateScheduler.getStatus(),
        confirmUninstall: async info => (await showPluginDialog(pluginUninstallMessage(info))) === 0,
        pluginHttpBroker: createPluginHttpBroker({
          getApprovedOrigins: typeId => pluginProvider.getApprovedHttpOrigins(typeId),
          request: performHttpRequest,
          log: logToFile,
          policy: pluginOriginPolicy,
        }),
        ensureDir: async dir => { await mkdir(dir, { recursive: true }); },
        confirmEnable: async info => (await showPluginDialog(pluginConsentMessage(info))) === 0,
      }),
      ...createProfileControllers({
        // an import replaces the state: locked, but never rebased on window patches
        appDataStorage: appStateSync.wrapDataStorage(appDataStorage, { rebaseWrites: false }),
        widgetDataStorageManager,
        // the composition root knows the runtime window is a real Electron
        // BrowserWindow; the sender's window is typed as the narrow app interface
        getBrowserWindow: event => event.getSenderBrowserWindow() as unknown as ElectronBrowserWindow | null,
        // every window has stale state, the importing one included: main reloads
        // them all (a window can't reload itself: will-navigate cancels
        // location.reload()). No flush first: pending edits predate the import.
        onImported: () => { void appWindows?.reloadAll(false); }
      }),
      ...createFindInPageControllers({
        getBrowserWindow: event => event.getSenderBrowserWindow() as unknown as ElectronBrowserWindow | null
      }),
      ...createLoginItemControllers(),
      ...createHttpRequestControllers(),
      ...createMcpConfigControllers({
        applyMcpConfig: (config) => mcpServer.start(config)
      }),
      ...createExecFileControllers(),
      ...createFsListDirControllers(),
      ...createNotificationControllers(),
      ...createDownloadsControllers({ downloadManager, resolveGuest: resolveWebviewGuest }),
      ...createUpdateCheckControllers({
        checkForUpdates: checkForUpdatesUseCase.checkForUpdates,
        getLastResult: checkForUpdatesUseCase.getLastResult,
        configureScheduler: cfg => {
          updateCheckScheduler.configure(cfg);
          pluginUpdateScheduler.configure(cfg.checkPlugins !== false);
        },
        onResult: pushUpdateResult,
      }),
      ...createAppStateSyncControllers({
        appStateSync,
        flushDone: requestId => appWindows?.flushDone(requestId),
      }),
      ...createWindowsControllers({
        getWindowInfo: id => appWindows?.getWindowInfo(id) ?? { isSecondary: false, projectId: '' },
        openProjectWindow: async (projectId, candidates) => !!appWindows && appWindows.openProjectWindow(projectId, candidates),
        setWindowProject: (id, projectId, name) => appWindows?.setWindowProject(id, projectId, name),
        focusProjectWindow: (projectId, exceptId) => !!appWindows?.focusProjectWindow(projectId, exceptId),
        getOtherWindowsProjects: exceptId => appWindows?.getOtherWindowsProjects(exceptId) ?? [],
      }),
    ])

    appWindows = createAppWindows({
      // preload is built to dist/preload, next to dist/main (__dirname)
      preload: join(__dirname, '..', 'preload', 'preload.js'),
      url: `${schemeFreeterFile}://${hostFreeterApp}/index.html`,
      icon: isLinux ? join(__dirname, 'assets', 'app-icons', '256.png') : undefined,
      uaOriginal,
      devTools: isDevMode,
      appDataStorage,
      onFocus: webContentsId => appMenuProvider.activate(webContentsId),
    });

    app.on('browser-window-created', (_e, win) => {
      // Disable menu in child windows (webview popups), not in Freeter windows;
      // checked once the window is registered (this fires inside its constructor)
      setImmediate(() => {
        if (!win.isDestroyed() && !appWindows?.isFreeterWindow(win)) {
          win.removeMenu();
        }
      });
    });

    // T023: the windows of the last session, read before any window opens (the
    // set is saved live, so opening windows rewrites it)
    const savedRestoreSet = await appDataStorage.getText(windowsRestoreStateKey).catch(() => undefined);

    const primaryWindow = await appWindows.openPrimary();
    initTrayUseCase(primaryWindow as unknown as BrowserWindow);
    // Linux/macOS: the system shuts down (Windows: per window, see appWindows)
    powerMonitor.on('shutdown', () => { void appWindows?.sessionEnded(); });

    // T023: reopen the secondary windows of the last session, after the primary
    try {
      const appDocText = await lockedAppDataStorage.getText('app');
      const projectIds = selectProjectsToRestore(parseRestoreSet(savedRestoreSet), appDocText);
      if (projectIds.length > 0) {
        await appWindows.restoreProjectWindows(projectIds);
      }
    } catch (err) {
      logToFile('warn', `reopening the windows of the last session failed: ${err}`);
    }
  }).catch(err => reportFatalError('startup', err));

}
