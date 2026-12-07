/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * @fileoverview
 * IPC channel definitions for Freeter.
 * Each channel has typed Args (arguments sent from renderer to main)
 * and Res (response value sent from main to renderer).
 * All channels are prefixed with 'freeter:' by makeIpcChannelName().
 */

import { MenuItemsIpc } from '@common/base/menu';
import { ProcessInfo, SystemMetrics } from '@common/base/process';
import { PluginInfo, PluginUpdatesStatus } from '@common/base/plugin';
import { PluginCataloguePage } from '@common/base/pluginCatalogue';
import { PluginHttpRequest, PluginHttpResult } from '@common/base/pluginHttp';
import { makeIpcChannelName } from '@common/ipc/ipc';
import { HttpRequestConfig, HttpResponse } from '@common/base/http';
import { ExecFileResult } from '@common/base/exec';
import { RunSnippetResult } from '@common/base/snippetRunner';
import { UpdateCheckConfig, UpdateCheckResult } from '@common/base/updateCheck';
import { MessageBoxConfig, MessageBoxResult, OpenDialogResult, OpenDirDialogConfig, OpenFileDialogConfig, SaveDialogResult, SaveFileDialogConfig } from '@common/base/dialog';
import { FsListDirResult } from '@common/base/fsEntries';
import { InstalledBrowser } from '@common/base/installedBrowsers';
import { DownloadInfo, DownloadSavePolicy } from '@common/base/download';
import { AppStatePatch } from '@common/base/appStatePatch';
import { WindowInfo } from '@common/base/windowInfo';

/** Get a text value from application-level data storage. */
export const ipcAppDataStorageGetTextChannel = makeIpcChannelName('app-data-storage-get-text');
export type IpcAppDataStorageGetTextArgs = [key: string];
export type IpcAppDataStorageGetTextRes = string | undefined;

/** Set a text value in application-level data storage. */
export const ipcAppDataStorageSetTextChannel = makeIpcChannelName('app-data-storage-set-text');
export type IpcAppDataStorageSetTextArgs = [key: string, text: string];
export type IpcAppDataStorageSetTextRes = void;

export const ipcAppDataStorageDeleteChannel = makeIpcChannelName('app-data-storage-delete');
export type IpcAppDataStorageDeleteArgs = [key: string];
export type IpcAppDataStorageDeleteRes = void;

export const ipcAppDataStorageClearChannel = makeIpcChannelName('app-data-storage-clear');
export type IpcAppDataStorageClearArgs = [];
export type IpcAppDataStorageClearRes = void;

export const ipcAppDataStorageGetKeysChannel = makeIpcChannelName('app-data-storage-get-keys');
export type IpcAppDataStorageGetKeysArgs = [];
export type IpcAppDataStorageGetKeysRes = string[];

export const ipcWidgetDataStorageGetTextChannel = makeIpcChannelName('widget-data-storage-get-text');
export type IpcWidgetDataStorageGetTextArgs = [widgetId: string, key: string];
export type IpcWidgetDataStorageGetTextRes = string | undefined;

export const ipcWidgetDataStorageSetTextChannel = makeIpcChannelName('widget-data-storage-set-text');
export type IpcWidgetDataStorageSetTextArgs = [widgetId: string, key: string, text: string];
export type IpcWidgetDataStorageSetTextRes = void;

export const ipcWidgetDataStorageDeleteChannel = makeIpcChannelName('widget-data-storage-delete');
export type IpcWidgetDataStorageDeleteArgs = [widgetId: string, key: string];
export type IpcWidgetDataStorageDeleteRes = void;

export const ipcWidgetDataStorageClearChannel = makeIpcChannelName('widget-data-storage-clear');
export type IpcWidgetDataStorageClearArgs = [widgetId: string];
export type IpcWidgetDataStorageClearRes = void;

export const ipcWidgetDataStorageGetKeysChannel = makeIpcChannelName('widget-data-storage-get-keys');
export type IpcWidgetDataStorageGetKeysArgs = [widgetId: string];
export type IpcWidgetDataStorageGetKeysRes = string[];

export const ipcCopyWidgetDataStorageChannel = makeIpcChannelName('copt-widget-data-storage');
export type IpcCopyWidgetDataStorageArgs = [srcWidgetId: string, toWidgetId: string];
export type IpcCopyWidgetDataStorageRes = boolean;

export const ipcPopupOsContextMenuChannel = makeIpcChannelName('popup-os-context-menu');
export type IpcPopupOsContextMenuArgs = [menuItems: MenuItemsIpc];
export type IpcPopupOsContextMenuRes = number | undefined;

export const ipcShellOpenAppChannel = makeIpcChannelName('shell-open-app');
export type IpcShellOpenAppArgs = [appPath: string, args?: string[]];
export type IpcShellOpenAppRes = void;

/** the web browsers installed on this computer (Link Opener settings) */
export const ipcListInstalledBrowsersChannel = makeIpcChannelName('browsers-list-installed');
export type IpcListInstalledBrowsersArgs = [];
export type IpcListInstalledBrowsersRes = InstalledBrowser[];

export const ipcShellOpenExternalUrlChannel = makeIpcChannelName('shell-open-external-url');
export type IpcShellOpenExternalUrlArgs = [url: string];
export type IpcShellOpenExternalUrlRes = void;

export const ipcShellOpenPathChannel = makeIpcChannelName('shell-open-path');
export type IpcShellOpenPathArgs = [path: string];
export type IpcShellOpenPathRes = string;

export const ipcWriteBookmarkIntoClipboardChannel = makeIpcChannelName('write-bookmark-into-clipboard');
export type IpcWriteBookmarkIntoClipboardArgs = [title: string, url: string];
export type IpcWriteBookmarkIntoClipboardRes = void;

export const ipcWriteTextIntoClipboardChannel = makeIpcChannelName('write-text-into-clipboard');
export type IpcWriteTextIntoClipboardArgs = [text: string];
export type IpcWriteTextIntoClipboardRes = void;

export const ipcReadTextFromClipboardChannel = makeIpcChannelName('read-text-from-clipboard');
export type IpcReadTextFromClipboardArgs = [];
export type IpcReadTextFromClipboardRes = string;

export const ipcGetProcessInfoChannel = makeIpcChannelName('get-process-info');
export type IpcGetProcessInfoArgs = [];
export type IpcGetProcessInfoRes = ProcessInfo;

export const ipcGetSystemMetricsChannel = makeIpcChannelName('get-system-metrics');
export type IpcGetSystemMetricsArgs = [];
export type IpcGetSystemMetricsRes = SystemMetrics;

export const ipcShowOsMessageBoxChannel = makeIpcChannelName('show-os-message-box');
export type IpcShowOsMessageBoxArgs = [config: MessageBoxConfig];
export type IpcShowOsMessageBoxRes = MessageBoxResult;

export const ipcShowOsOpenFileDialogChannel = makeIpcChannelName('show-os-open-file-dialog');
export type IpcShowOsOpenFileDialogArgs = [config: OpenFileDialogConfig];
export type IpcShowOsOpenFileDialogRes = OpenDialogResult;

export const ipcShowOsSaveFileDialogChannel = makeIpcChannelName('show-os-save-file-dialog');
export type IpcShowOsSaveFileDialogArgs = [config: SaveFileDialogConfig];
export type IpcShowOsSaveFileDialogRes = SaveDialogResult;

export const ipcShowOsOpenDirDialogChannel = makeIpcChannelName('show-os-open-dir-dialog');
export type IpcShowOsOpenDirDialogArgs = [config: OpenDirDialogConfig];
export type IpcShowOsOpenDirDialogRes = OpenDialogResult;

export const ipcSetAppMenuChannel = makeIpcChannelName('set-app-menu');
export type IpcSetAppMenuArgs = [menuItems: MenuItemsIpc];
export type IpcSetAppMenuRes = void;


export const ipcSetAppMenuAutoHideChannel = makeIpcChannelName('set-app-menu-auto-hide');
export type IpcSetAppMenuAutoHideArgs = [autoHide: boolean];
export type IpcSetAppMenuAutoHideRes = void;

export const ipcClickAppMenuActionChannel = makeIpcChannelName('click-app-menu-action');
export type IpcClickAppMenuActionArgs = [actionId: number];

export const ipcSetMainShortcutChannel = makeIpcChannelName('set-main-shortcut');
export type IpcSetMainShortcutArgs = [accelerator: string];
export type IpcSetMainShortcutRes = boolean;

export const ipcSetTrayMenuChannel = makeIpcChannelName('set-tray-menu');
export type IpcSetTrayMenuArgs = [menuItems: MenuItemsIpc];
export type IpcSetTrayMenuRes = void;

export const ipcClickTrayMenuActionChannel = makeIpcChannelName('click-tray-menu-action');
export type IpcClickTrayMenuActionArgs = [actionId: number];

export const ipcShowBrowserWindowChannel = makeIpcChannelName('show-browser-window');
export type IpcShowBrowserWindowArgs = [];
export type IpcShowBrowserWindowRes = void;


export const ipcExecCmdLinesInTerminalChannel = makeIpcChannelName('exec-cmd-lines-in-terminal');
export type IpcExecCmdLinesInTerminalArgs = [cmdLines: ReadonlyArray<string>, cwd?: string];
export type IpcExecCmdLinesInTerminalRes = void;

/** Code Snippet "Run": write the code to a temp file and run it with the interpreter in a terminal window. */
export const ipcRunSnippetInTerminalChannel = makeIpcChannelName('run-snippet-in-terminal');
export type IpcRunSnippetInTerminalArgs = [code: string, language: string, interpreter: string];
export type IpcRunSnippetInTerminalRes = RunSnippetResult;

/** Code Snippet "Run": whether this exact code of the widget was written over MCP (B007 record). */
export const ipcIsSnippetCodeMcpWrittenChannel = makeIpcChannelName('is-snippet-code-mcp-written');
export type IpcIsSnippetCodeMcpWrittenArgs = [widgetId: string, code: string];
export type IpcIsSnippetCodeMcpWrittenRes = boolean;

export const ipcSafeStorageEncryptChannel = makeIpcChannelName('safe-storage-encrypt');
export type IpcSafeStorageEncryptArgs = [plainText: string];
export type IpcSafeStorageEncryptRes = string;

export const ipcSafeStorageDecryptChannel = makeIpcChannelName('safe-storage-decrypt');
export type IpcSafeStorageDecryptArgs = [encryptedText: string];
export type IpcSafeStorageDecryptRes = string;

// Widget plugins (see docs/plugins.md). There is deliberately no channel that
// returns plugin code: plugin code is only ever served to the sandboxed plugin
// frame over freeter-plugin://, by the main process, after the user's consent.
export const ipcPluginsListChannel = makeIpcChannelName('plugins-list');
export type IpcPluginsListArgs = [];
export type IpcPluginsListRes = PluginInfo[];

/** Enabling asks the user for consent (native dialog in main); returns the updated list. */
export const ipcPluginsSetEnabledChannel = makeIpcChannelName('plugins-set-enabled');
export type IpcPluginsSetEnabledArgs = [typeId: string, enabled: boolean];
export type IpcPluginsSetEnabledRes = PluginInfo[];

/** Returns the plugins directory path, creating it if missing. */
export const ipcPluginsGetDirChannel = makeIpcChannelName('plugins-get-dir');
export type IpcPluginsGetDirArgs = [];
export type IpcPluginsGetDirRes = string;

/**
 * A plugin's brokered http request, sent by its widget host (the app page),
 * never by the plugin frame. Main checks the plugin is enabled and re-reads
 * its approved allowed origins itself (see pluginHttp).
 */
export const ipcPluginsHttpRequestChannel = makeIpcChannelName('plugins-http-request');
export type IpcPluginsHttpRequestArgs = [typeId: string, request: PluginHttpRequest];
export type IpcPluginsHttpRequestRes = PluginHttpResult;

/** Result of an npm install/update/uninstall: the new plugin list and a status message, or why it failed. */
export type IpcPluginsNpmRes = { ok: true; list: PluginInfo[]; message: string } | { ok: false; error: string };

/** Installs a plugin from npm (disabled; consent applies when it is enabled). */
export const ipcPluginsNpmInstallChannel = makeIpcChannelName('plugins-npm-install');
export type IpcPluginsNpmInstallArgs = [name: string, version: string];
export type IpcPluginsNpmInstallRes = IpcPluginsNpmRes;

/** Re-downloads an npm-installed plugin: the latest, or an exact newer version ('' = latest). Never downgrades; needs re-approval. */
export const ipcPluginsNpmUpdateChannel = makeIpcChannelName('plugins-npm-update');
export type IpcPluginsNpmUpdateArgs = [typeId: string, version: string];
export type IpcPluginsNpmUpdateRes = IpcPluginsNpmRes;

/** Deletes an npm-installed plugin's folder and approval (main asks the user first). */
export const ipcPluginsNpmUninstallChannel = makeIpcChannelName('plugins-npm-uninstall');
export type IpcPluginsNpmUninstallArgs = [typeId: string];
export type IpcPluginsNpmUninstallRes = IpcPluginsNpmRes;

/**
 * Settings > Plugins > Browse plugins: searches npm for packages with the
 * freeter-plugin keyword (main sanitises the results and rate-limits).
 */
export const ipcPluginsNpmSearchChannel = makeIpcChannelName('plugins-npm-search');
export type IpcPluginsNpmSearchArgs = [query: string, from: number];
export type IpcPluginsNpmSearchRes = { ok: true; page: PluginCataloguePage } | { ok: false; error: string };

/** The last plugin update check (null before the first). Notify only: nothing is installed. */
export const ipcPluginsUpdatesGetStatusChannel = makeIpcChannelName('plugins-updates-get-status');
export type IpcPluginsUpdatesGetStatusArgs = [];
export type IpcPluginsUpdatesGetStatusRes = PluginUpdatesStatus | null;

/** main → renderer event: a plugin update check finished. */
export const ipcPluginsUpdatesChangedChannel = makeIpcChannelName('plugins-updates-changed');
export type IpcPluginsUpdatesChangedArgs = [status: PluginUpdatesStatus];

export const ipcExportProfileChannel = makeIpcChannelName('export-profile');
export type IpcExportProfileArgs = [];
export type IpcExportProfileRes = boolean;

export const ipcImportProfileChannel = makeIpcChannelName('import-profile');
export type IpcImportProfileArgs = [];
export type IpcImportProfileRes = string | undefined;

/** Find text on the current page (native Chromium find with highlights). */
export const ipcFindInPageChannel = makeIpcChannelName('find-in-page');
export type IpcFindInPageArgs = [text: string, forward: boolean, findNext: boolean];
export type IpcFindInPageRes = void;

export const ipcStopFindInPageChannel = makeIpcChannelName('stop-find-in-page');
export type IpcStopFindInPageArgs = [];
export type IpcStopFindInPageRes = void;

/** Perform an HTTP request from the main process (no renderer CSP/CORS limits). */
export const ipcHttpRequestChannel = makeIpcChannelName('http-request');
export type IpcHttpRequestArgs = [config: HttpRequestConfig];
export type IpcHttpRequestRes = HttpResponse;

/** Execute a program and capture its output (no shell; args passed directly). */
export const ipcExecFileChannel = makeIpcChannelName('exec-file');
export type IpcExecFileArgs = [cmd: string, args: string[], cwd?: string];
export type IpcExecFileRes = ExecFileResult;

/** List a directory's entries from the main process (read-only). */
export const ipcFsListDirChannel = makeIpcChannelName('fs-list-dir');
export type IpcFsListDirArgs = [dirPath: string];
export type IpcFsListDirRes = FsListDirResult;

/** Apply MCP server config (start/stop/restart the localhost MCP endpoint). */
export const ipcSetMcpConfigChannel = makeIpcChannelName('set-mcp-config');
export type IpcSetMcpConfigArgs = [config: { enabled: boolean; port: number; token: string; allowExternal?: boolean; allowActions?: boolean }];
export type IpcSetMcpConfigRes = void;

/** Show an OS desktop notification (toast) via Electron Notification. */
export const ipcShowNotificationChannel = makeIpcChannelName('show-notification');
export type IpcShowNotificationArgs = [title: string, body: string];
export type IpcShowNotificationRes = void;

/** Enable/disable launching Freeter at OS startup. */
export const ipcSetLoginItemSettingsChannel = makeIpcChannelName('set-login-item-settings');
export type IpcSetLoginItemSettingsArgs = [openAtLogin: boolean];
export type IpcSetLoginItemSettingsRes = void;

/**
 * Webpage widget downloads. The renderer refers to downloads by id only; main
 * keeps the file paths and decides where files go. The widget registers its
 * webview (guest webContents id) once it is ready.
 */
export const ipcDownloadsRegisterWebviewChannel = makeIpcChannelName('downloads-register-webview');
export type IpcDownloadsRegisterWebviewArgs = [widgetId: string, webContentsId: number, savePolicy: DownloadSavePolicy];
export type IpcDownloadsRegisterWebviewRes = void;

export const ipcDownloadsListChannel = makeIpcChannelName('downloads-list');
export type IpcDownloadsListArgs = [widgetId: string];
export type IpcDownloadsListRes = DownloadInfo[];

export const ipcDownloadsCancelChannel = makeIpcChannelName('downloads-cancel');
export type IpcDownloadsCancelArgs = [downloadId: string];
export type IpcDownloadsCancelRes = void;

/** Opens a completed download; resolves to '' or an error text. */
export const ipcDownloadsOpenChannel = makeIpcChannelName('downloads-open');
export type IpcDownloadsOpenArgs = [downloadId: string];
export type IpcDownloadsOpenRes = string;

export const ipcDownloadsShowInFolderChannel = makeIpcChannelName('downloads-show-in-folder');
export type IpcDownloadsShowInFolderArgs = [downloadId: string];
export type IpcDownloadsShowInFolderRes = boolean;

/** Removes finished downloads of a widget from the in-memory list. */
export const ipcDownloadsClearFinishedChannel = makeIpcChannelName('downloads-clear-finished');
export type IpcDownloadsClearFinishedArgs = [widgetId: string];
export type IpcDownloadsClearFinishedRes = void;

/** Pushed from main to the renderer whenever a download is added or changes (payload: IpcDownloadChangedArgs). */
export const ipcDownloadChangedChannel = makeIpcChannelName('download-changed');
export type IpcDownloadChangedArgs = [download: DownloadInfo];

/**
 * Notify-only update check (main process queries the GitHub Releases API;
 * nothing is downloaded or installed). Check now: throttled, runs a check
 * with the given channel (null: automatic) and returns the result.
 */
export const ipcUpdateCheckNowChannel = makeIpcChannelName('update-check-now');
export type IpcUpdateCheckNowArgs = [includePrereleases: boolean | null];
export type IpcUpdateCheckNowRes = UpdateCheckResult;

/** The last update check result kept by main (no network); null before the first check. */
export const ipcUpdateGetStatusChannel = makeIpcChannelName('update-get-status');
export type IpcUpdateGetStatusArgs = [];
export type IpcUpdateGetStatusRes = UpdateCheckResult | null;

/** Apply the update-check settings (automatic checks on/off, channel). */
export const ipcUpdateSetConfigChannel = makeIpcChannelName('update-set-config');
export type IpcUpdateSetConfigArgs = [config: UpdateCheckConfig];
export type IpcUpdateSetConfigRes = void;

/** main → renderer event: a (scheduled or manual) update check finished. */
export const ipcUpdateStatusChangedChannel = makeIpcChannelName('update-status-changed');
export type IpcUpdateStatusChangedArgs = [result: UpdateCheckResult];

/**
 * Multi-window app-state sync (T020, docs/multi-window-plan.md). Renderers
 * never write the `app` key whole: they load it here and send entity-level
 * patches, which main applies under one lock and broadcasts to the other
 * windows. Patch results carry main's sequence number of the applied patch.
 */
export const ipcAppStateLoadChannel = makeIpcChannelName('app-state-load');
export type IpcAppStateLoadArgs = [];
export type IpcAppStateLoadRes = string | undefined;

export const ipcAppStatePatchChannel = makeIpcChannelName('app-state-patch');
export type IpcAppStatePatchArgs = [patch: AppStatePatch];
/** the sequence number main gave the applied patch; -1 when rejected */
export type IpcAppStatePatchRes = number;

/** main → renderer: a patch another window made (already applied by main) */
export const ipcAppStateRemotePatchChannel = makeIpcChannelName('app-state-remote-patch');
export type IpcAppStateRemotePatchArgs = [seq: number, patch: AppStatePatch];

/** main → renderer: send the pending patch now, then answer on the flush-done channel */
export const ipcAppStateFlushRequestChannel = makeIpcChannelName('app-state-flush-request');
export type IpcAppStateFlushRequestArgs = [requestId: number];

export const ipcAppStateFlushDoneChannel = makeIpcChannelName('app-state-flush-done');
export type IpcAppStateFlushDoneArgs = [requestId: number];
export type IpcAppStateFlushDoneRes = void;

/** main → renderer: another window changed this widget's data (remount to re-read it) */
export const ipcWidgetDataChangedChannel = makeIpcChannelName('widget-data-changed');
export type IpcWidgetDataChangedArgs = [widgetId: string];

/** This window's role and the project it was opened for (secondary windows only) */
export const ipcGetWindowInfoChannel = makeIpcChannelName('get-window-info');
export type IpcGetWindowInfoArgs = [];
export type IpcGetWindowInfoRes = WindowInfo;

/** Opens a project in a new window, or focuses the window already showing it; '' = the first candidate no window shows */
export const ipcOpenProjectWindowChannel = makeIpcChannelName('open-project-window');
export type IpcOpenProjectWindowArgs = [projectId: string, candidateProjectIds: string[]];
/** false when nothing was opened (no project left that isn't open in a window) */
export type IpcOpenProjectWindowRes = boolean;

/** Reports the project the sender window shows (main keeps one window per project) */
export const ipcSetWindowProjectChannel = makeIpcChannelName('set-window-project');
export type IpcSetWindowProjectArgs = [projectId: string, projectName: string];
export type IpcSetWindowProjectRes = void;

/** If another window shows the project, focuses it and returns true */
export const ipcFocusProjectWindowChannel = makeIpcChannelName('focus-project-window');
export type IpcFocusProjectWindowArgs = [projectId: string];
export type IpcFocusProjectWindowRes = boolean;

/** The projects the other windows show or are opening (T024: a window's project switch skips them) */
export const ipcGetOtherWindowsProjectsChannel = makeIpcChannelName('get-other-windows-projects');
export type IpcGetOtherWindowsProjectsArgs = [];
export type IpcGetOtherWindowsProjectsRes = string[];
