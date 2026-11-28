import { WidgetType } from '@/widgets/appModules';
import { settingsEditorComp, Settings, createSettingsState } from './settings';
import { widgetComp } from './widget';
import { widgetSvg } from './icons';

const widgetType: WidgetType<Settings> = {
  id: 'code-snippet',
  icon: widgetSvg,
  name: 'Code Snippet',
  minSize: {
    w: 3,
    h: 2
  },
  description: 'The Code Snippet widget lets you store and edit code snippets with language-specific display, line numbers, copy-to-clipboard support, and run them with a configured interpreter in a terminal window.',
  maximizable: true,
  createSettingsState,
  settingsEditorComp,
  widgetComp,
  requiresApi: ['clipboard', 'dataStorage', 'snippetRunner']
}

export default widgetType;
