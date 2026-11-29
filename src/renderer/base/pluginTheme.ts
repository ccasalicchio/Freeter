/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/*
 * The read-only theme a plugin frame gets: a small, documented set of CSS
 * custom properties taken from the app's current theme (including Theme
 * Editor overrides), plus the font and the color scheme. The widget host
 * sends it over the plugin's port on connect and whenever it changes; the SDK
 * client sets the properties on the frame's <html> (see pluginClient).
 */

/** plugin CSS variable (without `--freeter-`) -> app theme key (`--freeter-<key>` in the app page) */
export const pluginThemeVarSources: Readonly<Record<string, string>> = {
  'background': 'background',
  'component-background': 'componentBackground',
  'component-border': 'componentBorder',
  'text': 'componentColor',
  'accent': 'primary',
  'input-background': 'inputBackground',
  'input-color': 'inputColor',
  'input-border': 'inputBorder',
  'button-background': 'buttonBackground',
  'button-color': 'buttonColor',
  'button-hover-background': 'buttonHoverBackground',
};

export interface PluginTheme {
  /** CSS variable name (without `--freeter-`) -> value */
  vars: Record<string, string>;
  colorScheme: 'light' | 'dark';
  fontFamily: string;
  fontSize: string;
}

/** A CSS value safe to hand over: short, one declaration, no url() (the frame can't load remote resources anyway). */
export function sanitizeThemeValue(v: string): string | undefined {
  const t = v.trim();
  if (t === '' || t.length > 200 || /[;{}<>\\]|url\s*\(|@import|expression\s*\(/i.test(t)) {
    return undefined;
  }
  return t;
}

/** Relative luminance (0-1) of a #rgb/#rrggbb[aa] or rgb()/rgba() colour, undefined when it can't be parsed. */
export function colorLuminance(color: string): number | undefined {
  const c = color.trim().toLowerCase();
  let rgb: number[] | undefined;
  let m = /^#([0-9a-f]{3})$/.exec(c);
  if (m) {
    rgb = m[1].split('').map(h => parseInt(h + h, 16));
  } else if ((m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(c))) {
    rgb = [0, 2, 4].map(i => parseInt(m![1].slice(i, i + 2), 16));
  } else if ((m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(c))) {
    rgb = [m[1], m[2], m[3]].map(Number);
  }
  if (!rgb || rgb.some(x => x > 255)) {
    return undefined;
  }
  const [r, g, b] = rgb.map(x => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const fallbackFonts = 'system-ui, sans-serif';

/**
 * Builds the plugin theme from the app page's computed custom properties.
 * `getAppVar(key)` returns the value of `--freeter-<key>` ('' when unset).
 */
export function buildPluginTheme(getAppVar: (key: string) => string, fontFamily: string, fontSize: string): PluginTheme {
  const vars: Record<string, string> = {};
  for (const [name, key] of Object.entries(pluginThemeVarSources)) {
    const v = sanitizeThemeValue(getAppVar(key));
    if (v !== undefined) {
      vars[name] = v;
    }
  }
  const bg = vars['background'] ?? vars['component-background'];
  const lum = bg ? colorLuminance(bg) : undefined;
  const font = sanitizeThemeValue(fontFamily);
  return {
    vars,
    colorScheme: lum !== undefined && lum < 0.4 ? 'dark' : 'light',
    // the frame can't load the app's web fonts (font-src data:), so system fonts follow
    fontFamily: font ? `${font}, ${fallbackFonts}` : fallbackFonts,
    fontSize: sanitizeThemeValue(fontSize) ?? '13px',
  };
}

export function isSamePluginTheme(a: PluginTheme | undefined, b: PluginTheme): boolean {
  return !!a && JSON.stringify(a) === JSON.stringify(b);
}
