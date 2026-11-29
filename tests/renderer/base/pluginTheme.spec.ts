/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { buildPluginTheme, colorLuminance, isSamePluginTheme, pluginThemeVarSources, sanitizeThemeValue } from '@/base/pluginTheme';
import { darkTheme } from '@/ui/components/app/uiTheme/themes/dark';
import { lightTheme } from '@/ui/components/app/uiTheme/themes/light';

const fromTheme = (t: Record<string, string>) => (key: string) => t[key] ?? '';

describe('buildPluginTheme()', () => {
  it('should map the app theme to the documented plugin variables', () => {
    const theme = buildPluginTheme(fromTheme(darkTheme), 'Roboto', '13px');
    expect(Object.keys(theme.vars).sort()).toEqual(Object.keys(pluginThemeVarSources).sort());
    expect(theme.vars['background']).toBe(darkTheme.background);
    expect(theme.vars['text']).toBe(darkTheme.componentColor);
    expect(theme.vars['accent']).toBe(darkTheme.primary);
    expect(theme.colorScheme).toBe('dark');
    expect(theme.fontFamily).toBe('Roboto, system-ui, sans-serif');
    expect(theme.fontSize).toBe('13px');
  })

  it('should detect a light theme', () => {
    expect(buildPluginTheme(fromTheme(lightTheme), '', '').colorScheme).toBe('light');
  })

  it('should drop unsafe or missing values and fall back', () => {
    const theme = buildPluginTheme(key => (key === 'primary' ? 'red; background: url(https://evil.example/x)' : key === 'background' ? '#000' : ''), 'x}y', '');
    expect(theme.vars).toEqual({ background: '#000' });
    expect(theme.fontFamily).toBe('system-ui, sans-serif');
    expect(theme.fontSize).toBe('13px');
  })

  it('should only send changes', () => {
    const a = buildPluginTheme(fromTheme(darkTheme), 'Roboto', '13px');
    expect(isSamePluginTheme(undefined, a)).toBe(false);
    expect(isSamePluginTheme(a, buildPluginTheme(fromTheme(darkTheme), 'Roboto', '13px'))).toBe(true);
    expect(isSamePluginTheme(a, buildPluginTheme(fromTheme(lightTheme), 'Roboto', '13px'))).toBe(false);
  })
})

describe('sanitizeThemeValue() / colorLuminance()', () => {
  it('should accept colours and refuse declarations, blocks and urls', () => {
    expect(sanitizeThemeValue(' #2488DB40 ')).toBe('#2488DB40');
    expect(sanitizeThemeValue('rgba(100, 100, 100, 0.4)')).toBe('rgba(100, 100, 100, 0.4)');
    for (const bad of ['', 'a;b', 'a{b}', 'url(x)', 'URL (x)', '@import x', 'x'.repeat(201), '<x>', '\\\\61']) {
      expect(sanitizeThemeValue(bad)).toBeUndefined();
    }
  })

  it('should compute the luminance of hex and rgb colours', () => {
    expect(colorLuminance('#fff')).toBeCloseTo(1);
    expect(colorLuminance('#000000')).toBe(0);
    expect(colorLuminance('rgb(255, 255, 255)')).toBeCloseTo(1);
    expect(colorLuminance('transparent')).toBeUndefined();
    expect(colorLuminance('#zzz')).toBeUndefined();
  })
})
