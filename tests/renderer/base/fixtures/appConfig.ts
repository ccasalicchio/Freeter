/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppConfig } from '@/base/appConfig';
import { deepFreeze } from '@common/helpers/deepFreeze';

const appConfig: AppConfig = {
  mainHotkey: '',
  memSaver: {
    activateWorkflowsOnProjectSwitch: true,
    workflowInactiveAfter: -1
  },
  uiTheme: 'light',
  autoBackup: {
    enabled: false,
    folder: '',
    onClose: false
  },
  launchAtStartup: false,
  reopenWindowsOnStartup: true,
  shelfShowNames: true,
  mcp: { enabled: false, port: 39587, token: '', allowExternal: false, allowActions: false },
  shortcuts: { projectSwitch: 'ctrl', workflowSwitch: 'alt', editModeToggle: 'ctrl+e' },
  themeOverrides: {},
  updates: { checkAutomatically: true, includePrereleases: null, dismissedVersion: '', checkPlugins: true }
}

export const fixtureAppConfig = (testData?: Partial<AppConfig>): AppConfig => deepFreeze({
  ...appConfig,
  ...testData
})
