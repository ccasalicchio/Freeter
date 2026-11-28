/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

// Lives in the renderer test area so the converter's output can be run through
// the widget's real createSettingsState (the main test project can't import
// renderer widget code: its "@" alias points at src/main).
import { convertFreeter1Data, convertSearchSettings, Freeter1Data } from '../../../../src/main/application/useCases/profile/freeter1Converter';
import { createSettingsState, enginesById } from '@/widgets/web-query/settings';

function searchWidgets(searches: NonNullable<NonNullable<Freeter1Data['app']>['searches']>) {
  let n = 0;
  const res = convertFreeter1Data({ freeterVer: '1.2.1', projects: [], app: { searches } }, undefined, () => `ID-${++n}`);
  const widgets = Object.values(JSON.parse(res.appJson).obj.entities.widgets) as { type: string, settings: Record<string, unknown> }[];
  return widgets.filter(w => w.type === 'web-query').map(w => w.settings);
}

describe('Freeter 1 searches -> web-query settings', () => {
  it('maps a known engine to its v3 id, which survives createSettingsState', () => {
    const [s] = searchWidgets([{ name: 'PS', engine: 'google', qryTemplate: 'How to %QUERY% in photoshop' }]);
    expect(s).toEqual({ mode: 1, engine: 'goog', descr: '', url: '', query: 'How to QUERY in photoshop' });
    expect(createSettingsState(s)).toEqual(s);
  })

  it('maps a custom engine to a custom URL, which survives createSettingsState', () => {
    const [s] = searchWidgets([{
      name: 'Funny Shorts', engine: 'custom',
      urlTemplate: 'https://www.google.com/search?tbs=dur:s&tbm=vid&q=funny+%QUERY%'
    }]);
    expect(s).toEqual({
      mode: 1, engine: '', descr: 'Funny Shorts',
      url: 'https://www.google.com/search?tbs=dur:s&tbm=vid&q=funny+QUERY', query: ''
    });
    expect(createSettingsState(s)).toEqual(s);
  })

  it('turns an unknown engine with a urlTemplate into a custom URL', () => {
    const [s] = searchWidgets([{ name: 'X', engine: 'someengine', urlTemplate: 'https://x.example/?q=%QUERY%' }]);
    expect(s.engine).toBe('');
    expect(createSettingsState(s)).toEqual(s);
    expect(createSettingsState(s).url).toBe('https://x.example/?q=QUERY');
  })

  it('keeps the default engine for an unknown engine without a urlTemplate', () => {
    const [s] = searchWidgets([{ name: 'X', engine: 'someengine' }]);
    expect(s.engine).toBe('ddgo');
    expect(createSettingsState(s)).toEqual(s);
  })

  it('prefixes a site: scope onto the query', () => {
    const s = convertSearchSettings({ name: 'S', engine: 'google', qryTemplate: '%QUERY%', site: 'example.com' });
    expect(s.query).toBe('site:example.com QUERY');
    expect(createSettingsState(s).query).toBe('site:example.com QUERY');
  })

  it('only ever emits engine ids that the widget knows (or empty for custom)', () => {
    const names = ['google', 'bing', 'duckduckgo', 'wikipedia', 'wolframalpha', 'youtube', 'github', 'stackoverflow', 'custom', 'nope', '', 'constructor'];
    for (const name of names) {
      const s = convertSearchSettings({ name: 'n', engine: name, urlTemplate: name === 'custom' ? 'https://a/?q=%QUERY%' : undefined });
      expect(s.engine === '' || enginesById[s.engine] !== undefined).toBe(true);
    }
  })
})
