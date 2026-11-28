/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WidgetType } from '@/widgets/appModules';
import { settingsEditorComp, Settings, createSettingsState } from './settings';
import { widgetComp } from './widget';
import { widgetSvg } from './icons';

const widgetType: WidgetType<Settings> = {
  id: 'influxdb-stat',
  icon: widgetSvg,
  name: 'InfluxDB Stat',
  minSize: {
    w: 2,
    h: 2
  },
  description: 'The InfluxDB Stat widget runs a Flux query against an InfluxDB v2 server and shows the _value of the last result row as a big number with an optional unit, warning/critical thresholds and a sparkline of the result rows.',
  createSettingsState,
  settingsEditorComp,
  widgetComp,
  requiresApi: ['http', 'safeStorage'],
  secretSettings: ['token']
}

export default widgetType;
