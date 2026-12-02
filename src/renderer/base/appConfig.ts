/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MemSaverConfigApp } from '@/base/memSaver';

export interface AutoBackupConfig {
  enabled: boolean;
  folder: string;
  /** also run a backup when the app closes */
  onClose: boolean;
}

export interface McpConfig {
  enabled: boolean;
  port: number;
  token: string;
  /** also accept connections from WSL / other devices (binds all interfaces) */
  allowExternal: boolean;
  /**
   * let MCP clients trigger actions (fire webhooks, open links, show
   * notifications, run a backup). Off by default; the MCP server reads it
   * from the saved state on every action call.
   */
  allowActions: boolean;
}

export interface ShortcutsConfig {
  /** modifier for project switching with 1..9 */
  projectSwitch: 'ctrl' | 'ctrl+shift' | 'off';
  /** modifier for workflow switching with 1..9 */
  workflowSwitch: 'alt' | 'alt+shift' | 'off';
  /** edit-mode toggle key */
  editModeToggle: 'ctrl+e' | 'off';
}

export interface UpdatesConfig {
  /** check GitHub Releases on startup (after a delay) and every 6 hours */
  checkAutomatically: boolean;
  /**
   * channel: true = include pre-releases, false = stable only,
   * null = automatic (pre-releases while the app itself is a pre-release)
   */
  includePrereleases: boolean | null;
  /** the version whose notice the user dismissed ('' = none) */
  dismissedVersion: string;
  /** check npm-installed plugins for newer versions (shortly after start, then every 12 hours) */
  checkPlugins: boolean;
}

export interface AppConfig {
  mainHotkey: string;
  memSaver: MemSaverConfigApp;
  uiTheme: string;
  autoBackup: AutoBackupConfig;
  launchAtStartup: boolean;
  /** reopen the windows that were open at quit, on the next launch (T023) */
  reopenWindowsOnStartup: boolean;
  /** show the widget names on the Shelf buttons; when off, a button with an icon shows only the icon */
  shelfShowNames: boolean;
  mcp: McpConfig;
  shortcuts: ShortcutsConfig;
  /** per-variable overrides applied on top of the selected theme */
  themeOverrides: Record<string, string>;
  updates: UpdatesConfig;
}

export function createDefaultAutoBackupConfig(): AutoBackupConfig {
  return { enabled: false, folder: '', onClose: false };
}

export function createDefaultMcpConfig(): McpConfig {
  return { enabled: false, port: 39587, token: '', allowExternal: false, allowActions: false };
}

export function createDefaultShortcutsConfig(): ShortcutsConfig {
  return { projectSwitch: 'ctrl', workflowSwitch: 'alt', editModeToggle: 'ctrl+e' };
}

export function createDefaultUpdatesConfig(): UpdatesConfig {
  return { checkAutomatically: true, includePrereleases: null, dismissedVersion: '', checkPlugins: true };
}
