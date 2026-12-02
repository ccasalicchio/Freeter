/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WidgetType } from '@/widgets/appModules';
import { settingsEditorComp, Settings, createSettingsState } from './settings';
import { widgetComp } from './widget';
import { widgetSvg } from './icons';

const widgetType: WidgetType<Settings> = {
  id: 'quick-menu',
  icon: widgetSvg,
  name: 'Quick Menu',
  minSize: {
    w: 1,
    h: 2
  },
  description: 'A menu of commands, links, searches and files, like the toolbar of Freeter 1: pin it to the Shelf and click an entry to run it.',
  createSettingsState,
  settingsEditorComp,
  widgetComp,
  requiresApi: ['terminal', 'shell']
}

export default widgetType;
