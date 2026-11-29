/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Decorator, Preview } from '@storybook/react-vite';
// the app's global styles (fonts, body background, form controls)
import '@/ui/components/app/globals.scss';
import { UITheme } from '@/ui/components/app/uiTheme/uiTheme';
import { defaultUiThemeId, UiThemeId, uiThemes } from '@/base/uiTheme';

/** applies the theme picked in the toolbar the same way the app does: CSS variables on <html> */
const withTheme: Decorator = (Story, context) => (
  <>
    <UITheme themeId={(context.globals.theme as UiThemeId) ?? defaultUiThemeId} />
    <Story />
  </>
);

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: 'Freeter UI theme',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        dynamicTitle: true,
        items: uiThemes.map(t => ({ value: t.id, title: t.name })),
      },
    },
  },
  initialGlobals: {
    theme: defaultUiThemeId,
  },
  parameters: {
    // the app paints its own backgrounds from the theme variables
    backgrounds: { disabled: true },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    layout: 'centered',
  },
};

export default preview;
