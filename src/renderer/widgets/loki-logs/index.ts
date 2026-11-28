/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WidgetType } from '@/widgets/appModules';
import { settingsEditorComp, Settings, createSettingsState } from './settings';
import { widgetComp } from './widget';
import { widgetSvg } from './icons';

const widgetType: WidgetType<Settings> = {
  id: 'loki-logs',
  icon: widgetSvg,
  name: 'Loki Logs',
  minSize: {
    w: 3,
    h: 2
  },
  description: 'The Loki Logs widget tails the log lines of a Grafana Loki LogQL query: newest lines in a scrollable monospace list with timestamps, pause and resume, and an optional desktop notification when new lines match a filter.',
  createSettingsState,
  settingsEditorComp,
  widgetComp,
  requiresApi: ['http', 'notification', 'safeStorage'],
  secretSettings: ['password', 'token']
}

export default widgetType;
