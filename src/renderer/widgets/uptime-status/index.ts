/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WidgetType } from '@/widgets/appModules';
import { settingsEditorComp, Settings, createSettingsState } from './settings';
import { widgetComp } from './widget';
import { widgetSvg } from './icons';

const widgetType: WidgetType<Settings> = {
  id: 'uptime-status',
  icon: widgetSvg,
  name: 'Uptime Status',
  minSize: {
    w: 2,
    h: 2
  },
  description: 'The Uptime Status widget lists the up/down state of your checks from an Uptime Kuma public status page or a Healthchecks.io account, with a summary line, time since the last ping, and an optional desktop notification when a check goes down.',
  createSettingsState,
  settingsEditorComp,
  widgetComp,
  requiresApi: ['http', 'notification', 'safeStorage'],
  secretSettings: ['apiKey']
}

export default widgetType;
