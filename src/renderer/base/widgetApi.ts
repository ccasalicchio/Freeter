/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * @fileoverview Widget API interfaces for Freeter widgets.
 * These interfaces define the communication layer between widgets and the Freeter application.
 */

import { InstalledBrowser } from '@common/base/installedBrowsers';
import { EntityId } from '@/base/entity';
import { WidgetContextMenuFactory } from '@/base/widget';
import { ActionBarItems } from './actionBar';
import { ProcessInfo, SystemMetrics } from '@common/base/process';
import { HttpRequestConfig, HttpResponse } from '@common/base/http';
import { FsListDirResult } from '@common/base/fsEntries';
import { ExecFileResult } from '@common/base/exec';
import { OpenDialogResult, OpenDirDialogConfig, OpenFileDialogConfig } from '@common/base/dialog';
import { RunSnippetResult } from '@common/base/snippetRunner';
import { DownloadInfo, DownloadSavePolicy } from '@common/base/download';

/**
 * Common API methods available to all widgets.
 * These are always present regardless of requiresApi configuration.
 */
interface WidgetApiCommon {
  /** Update the action bar items displayed for this widget. */
  readonly updateActionBar: (actionBarItems: ActionBarItems) => void;
  /** Set a factory function that creates context menu items for this widget. */
  readonly setContextMenuFactory: (factory: WidgetContextMenuFactory) => void;
  /**
   * Expose an API object for consumption by other widgets.
   * Other widgets can access this via WidgetAPI.widgets.getWidgetsInCurrentWorkflow().
   */
  readonly exposeApi: <T extends object>(api: T) => void;
  /** Open this widget's settings screen (e.g. a "Manage" button). No-op in previews. */
  readonly openSettings: () => void;
}

/**
 * Represents another widget's exposed API, retrieved via WidgetAPI.widgets.
 */
export interface WidgetApiWidget<T extends object = object> {
  id: EntityId;
  name: string;
  /** The API exposed by the widget via exposeApi(). */
  api: Partial<T>;
}

/**
 * API modules available to widgets via the requiresApi configuration.
 * Request access by adding module names to the WidgetType.requiresApi array.
 */
interface WidgetApiModules {
  /** Clipboard operations for reading/writing text and bookmarks. */
  readonly clipboard: {
    /** Write a bookmark (title + URL) to the system clipboard (macOS/Windows). */
    writeBookmark: (title: string, url: string) => Promise<void>;
    /** Write plain text to the system clipboard. */
    writeText: (text: string) => Promise<void>;
    /** Read plain text from the system clipboard. */
    readText: () => Promise<string>;
  };
  /** Per-widget persistent key-value storage. Each widget has isolated storage. */
  readonly dataStorage: {
    getText: (key: string) => Promise<string | undefined>;
    setText: (key: string, value: string) => Promise<void>;
    getJson: (key: string) => Promise<unknown | undefined>;
    setJson: (key: string, value: unknown) => Promise<void>;
    remove: (key: string) => Promise<void>;
    clear: () => Promise<void>;
    getKeys: () => Promise<string[]>;
  };
  readonly process: {
    getProcessInfo: () => ProcessInfo;
    getSystemMetrics: () => Promise<SystemMetrics>;
    execFile: (cmd: string, args: string[], cwd?: string) => Promise<ExecFileResult>;
  };
  readonly http: {
    request: (config: HttpRequestConfig) => Promise<HttpResponse>;
  };
  /** Read-only file system access (directory listing). */
  readonly fs: {
    listDir: (dirPath: string) => Promise<FsListDirResult>;
  };
  /** OS desktop notifications (toasts). */
  readonly notification: {
    /** Show a desktop notification with the given title and body. */
    show: (title: string, body: string) => void;
  };
  readonly shell: {
    openApp: (appPath: string, args?: string[]) => Promise<void>;
    openExternalUrl: (url: string) => Promise<void>;
    openPath: (path: string) => Promise<string>;
  };
  readonly terminal: {
    execCmdLines: (cmdLines: ReadonlyArray<string>, cwd?: string) => void;
  }
  /** Code Snippet "Run": runs code through an interpreter in an OS terminal window. */
  readonly snippetRunner: {
    /** the default interpreter command of a language on this OS, or undefined when there is none */
    getDefaultInterpreter: (language: string) => string | undefined;
    /**
     * Writes `code` to a temp file and runs `<interpreter> <file>` in a
     * terminal window; `interpreter` '' means the language default.
     */
    run: (code: string, language: string, interpreter: string) => Promise<RunSnippetResult>;
    /** whether this exact code of the widget was last written by an AI client over MCP (true when unsure) */
    isCodeWrittenByMcp: (code: string) => Promise<boolean>;
  }
  /** Downloads started by the widget's <webview>. Main owns file paths: downloads are addressed by id only. */
  readonly downloads: {
    /** hands the widget's webview (guest webContents id) over to the download handler of main */
    registerWebview: (webContentsId: number, savePolicy: DownloadSavePolicy) => Promise<void>;
    /** the downloads of this widget made during the app session */
    list: () => Promise<DownloadInfo[]>;
    cancel: (downloadId: string) => Promise<void>;
    /** opens a completed download with the OS default app; resolves to '' or an error text */
    open: (downloadId: string) => Promise<string>;
    showInFolder: (downloadId: string) => Promise<boolean>;
    /** removes finished downloads from the list */
    clearFinished: () => Promise<void>;
    /** subscribes to changes of this widget's downloads; returns the unsubscribe function */
    onChanged: (listener: (download: DownloadInfo) => void) => () => void;
  }
  readonly widgets: {
    getWidgetsInCurrentWorkflow<T extends object>(widgetTypeId: string): ReadonlyArray<WidgetApiWidget<T>>;
  }
  readonly safeStorage: {
    encryptString: (plainText: string) => Promise<string>;
    decryptString: (encryptedText: string) => Promise<string>;
  }
}

export type WidgetApiModuleName = keyof WidgetApiModules;

export interface WidgetApi extends WidgetApiCommon, WidgetApiModules { }

export type WidgetApiUpdateActionBarHandler = (actionBarItems: ActionBarItems) => void;
export type WidgetApiSetContextMenuFactoryHandler = (factory: WidgetContextMenuFactory) => void;
export type WidgetApiExposeApiHandler = (api: object) => void;
export type WidgetApiOpenSettingsHandler = () => void;
export type WidgetApiCommonFactory = (
  widgetId: EntityId,
  updateActionBarHandler: WidgetApiUpdateActionBarHandler,
  setContextMenuFactoryHandler: WidgetApiSetContextMenuFactoryHandler,
  exposeApiHandler: WidgetApiExposeApiHandler,
  openSettingsHandler: WidgetApiOpenSettingsHandler
) => WidgetApiCommon;
type WidgetApiModuleFactory<N extends WidgetApiModuleName> = (widgetId: EntityId) => WidgetApiModules[N];
export type WidgetApiModuleFactories = {
  [N in WidgetApiModuleName]: WidgetApiModuleFactory<N>;
};

export type WidgetApiFactory = (
  widgetId: EntityId,
  updateActionBarHandler: WidgetApiUpdateActionBarHandler,
  setContextMenuFactoryHandler: WidgetApiSetContextMenuFactoryHandler,
  exposeApiHandler: WidgetApiExposeApiHandler,
  availableModules: WidgetApiModuleName[],
  openSettingsHandler?: WidgetApiOpenSettingsHandler
) => WidgetApi;

export function createWidgetApiFactory(commonFactory: WidgetApiCommonFactory, moduleFactories: WidgetApiModuleFactories): WidgetApiFactory {
  return (
    widgetId: EntityId,
    updateActionBarHandler: WidgetApiUpdateActionBarHandler,
    setContextMenuFactoryHandler: WidgetApiSetContextMenuFactoryHandler,
    exposeApiHandler: WidgetApiExposeApiHandler,
    availableModules: WidgetApiModuleName[],
    openSettingsHandler: WidgetApiOpenSettingsHandler = () => undefined
  ) => ({
    ...commonFactory(widgetId, updateActionBarHandler, setContextMenuFactoryHandler, exposeApiHandler, openSettingsHandler),
    ...Object.fromEntries(availableModules.map(featName => ([featName, moduleFactories[featName](widgetId)])))
  } as WidgetApi);
}

export interface WidgetSettingsApi<TSettings> {
  readonly updateSettings: (newSettings: TSettings) => void;
  readonly dialog: {
    showAppManager: () => void;
    showOpenFileDialog: (cfg: OpenFileDialogConfig) => Promise<OpenDialogResult>;
    showOpenDirDialog: (cfg: OpenDirDialogConfig) => Promise<OpenDialogResult>;
  }
  readonly browsers: {
    /** the web browsers installed on this computer */
    listInstalled: () => Promise<InstalledBrowser[]>;
  }
}
