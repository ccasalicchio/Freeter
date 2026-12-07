/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button, CreateSettingsState, IconPicker, InstalledBrowser, List, ReactComponent, SettingsEditorReactComponentProps, addItemToList, delete14Svg, removeItemFromList, SettingBlock, SettingRow, SettingActions } from '@/widgets/appModules';
import { useEffect, useRef, useState } from 'react';

export type IconMode = 'default' | 'favicon' | 'custom' | 'glyph';

export interface Settings {
  urls: List<string>,
  iconMode: IconMode,
  customIcon: string,
  glyph: string,
  glyphColor: string,
  browserPath: string,
  /** arguments before the URL, from a detected browser (e.g. flatpak run ...); empty for a custom path */
  browserArgs: string[],
}

export const createSettingsState: CreateSettingsState<Settings> = (settings) => ({
  urls: Array.isArray(settings.urls) ? settings.urls.map(path=>typeof path==='string'?path:'') : [''],
  iconMode: (settings.iconMode === 'favicon' || settings.iconMode === 'custom' || settings.iconMode === 'glyph') ? settings.iconMode : 'default',
  customIcon: typeof settings.customIcon === 'string' ? settings.customIcon : '',
  glyph: typeof settings.glyph === 'string' ? settings.glyph : 'link',
  glyphColor: typeof settings.glyphColor === 'string' ? settings.glyphColor : '',
  browserPath: typeof settings.browserPath === 'string' ? settings.browserPath : '',
  browserArgs: Array.isArray(settings.browserArgs) ? settings.browserArgs.filter((a): a is string => typeof a === 'string') : [],
})

const defaultBrowserValue = '';
const otherBrowserValue = 'other';

/** the dropdown value for the saved browser: default, one of the detected ones, or other (a custom path) */
export function browserSelectValue(browserPath: string, browserArgs: string[], browsers: InstalledBrowser[] | null): string {
  if (browserPath === '') {
    return defaultBrowserValue;
  }
  const i = (browsers ?? []).findIndex(b => b.path === browserPath && JSON.stringify(b.args) === JSON.stringify(browserArgs));
  return i >= 0 ? `browser:${i}` : otherBrowserValue;
}

function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const urlRefs = useRef<Array<HTMLInputElement|null>>([]);
  const {updateSettings} = settingsApi;
  const [triggerLastUrlFocus, setTriggerLastUrlFocus] = useState(false);
  /** detected browsers, null while looking */
  const [browsers, setBrowsers] = useState<InstalledBrowser[] | null>(null);
  /** "Other browser..." picked while no custom path is set yet */
  const [otherPicked, setOtherPicked] = useState(false);

  useEffect(() => {
    let alive = true;
    settingsApi.browsers.listInstalled().then(
      list => alive && setBrowsers(list),
      () => alive && setBrowsers([])
    );
    return () => {
      alive = false;
    };
  }, [settingsApi.browsers]);

  const selectedBrowser = otherPicked ? otherBrowserValue : browserSelectValue(settings.browserPath, settings.browserArgs, browsers);

  useEffect(() => {
    if (triggerLastUrlFocus) {
      urlRefs.current[settings.urls.length-1]?.focus();
      setTriggerLastUrlFocus(false);
    }
  }, [settings.urls.length, triggerLastUrlFocus])

  const updateUrlsSetting = (urls: List<string>) => updateSettings({...settings, urls})

  const updUrl = (i: number, url: string) =>
    updateUrlsSetting(settings.urls.map((_path, _i) => i!==_i ? _path : url))
  const addPath = () =>
    updateUrlsSetting(addItemToList(settings.urls, ''))
  const deletePath = (i: number) =>
    updateUrlsSetting(removeItemFromList(settings.urls, i))

  return (
    <>
      <SettingBlock
        titleForId='url0'
        title='URLs'
        moreInfo='Specify the URLs to open with Web Browser.'
      >
        {settings.urls.map((url, i) => (
          <SettingRow key={i}>
            <input
              ref={(el) => {urlRefs.current[i] = el}}
              id={'url'+i}
              type="text"
              value={url}
              placeholder={'Enter a URL'}
              onChange={e => updUrl(i, e.target.value)}
            />
            <SettingActions
              actions={[{
                id: 'DELETE',
                icon: delete14Svg,
                title: 'Delete URL',
                doAction: async () => deletePath(i)
              }]}
            />
          </SettingRow>
        ))}
        <div>
          <Button
            onClick={_ => {
              addPath();
              setTriggerLastUrlFocus(true);
            }}
            caption={'Add a URL'}
            primary={true}
          ></Button>
        </div>
      </SettingBlock>

      <SettingBlock
        titleForId='link-icon-mode'
        title='Icon'
        moreInfo={'Default shows the built-in link icon. Site Favicon loads each site\'s icon (cached for offline use; tiles with multiple URLs show up to 4 mini-icons). Custom Image uses an image URL or local file path.'}
      >
        <select id='link-icon-mode' value={settings.iconMode} onChange={e => updateSettings({
          ...settings,
          iconMode: (e.target.value === 'favicon' || e.target.value === 'custom' || e.target.value === 'glyph') ? e.target.value : 'default'
        })}>
          <option value='default'>Default Icon</option>
          <option value='glyph'>Icon Gallery</option>
          <option value='favicon'>Site Favicon</option>
          <option value='custom'>Custom Image</option>
        </select>
        {settings.iconMode === 'glyph' && (
          <SettingRow>
            <IconPicker
              glyphId={settings.glyph}
              color={settings.glyphColor}
              onSelectGlyph={glyph => updateSettings({ ...settings, glyph })}
              onSelectColor={glyphColor => updateSettings({ ...settings, glyphColor })}
            />
          </SettingRow>
        )}
        {settings.iconMode === 'custom' && (
          <SettingRow>
            <input
              id='link-custom-icon'
              type='text'
              value={settings.customIcon}
              placeholder='Image URL or local file path'
              onChange={e => updateSettings({ ...settings, customIcon: e.target.value })}
            />
          </SettingRow>
        )}
      </SettingBlock>

      <SettingBlock
        titleForId='link-browser'
        title='Open With Browser'
        moreInfo='The browser that opens the links: the default browser of your system, one of the browsers found on this computer, or another browser program you choose.'
      >
        <select
          id='link-browser'
          value={selectedBrowser}
          onChange={e => {
            const v = e.target.value;
            if (v === otherBrowserValue) {
              setOtherPicked(true);
              updateSettings({ ...settings, browserArgs: [] });
              return;
            }
            setOtherPicked(false);
            const b = v.startsWith('browser:') ? browsers?.[Number(v.slice('browser:'.length))] : undefined;
            updateSettings({ ...settings, browserPath: b?.path ?? '', browserArgs: b ? [...b.args] : [] });
          }}
        >
          <option value={defaultBrowserValue}>Default browser (system setting)</option>
          {browsers === null && <option disabled value='loading'>Looking for browsers…</option>}
          {(browsers ?? []).map((b, i) => <option key={`${b.path} ${b.args.join(' ')}`} value={`browser:${i}`}>{b.name}</option>)}
          <option value={otherBrowserValue}>Other browser…</option>
        </select>
        {selectedBrowser === otherBrowserValue && (
          <SettingRow>
            <input
              id='link-browser-path'
              type='text'
              aria-label='Browser program'
              value={settings.browserPath}
              placeholder='e.g. C:\Program Files\Google\Chrome\Application\chrome.exe'
              onChange={e => updateSettings({ ...settings, browserPath: e.target.value, browserArgs: [] })}
            />
            <Button caption='Browse…' onClick={async () => {
              const { canceled, filePaths } = await settingsApi.dialog.showOpenFileDialog({ defaultPath: settings.browserPath, multiSelect: false });
              if (!canceled && filePaths[0]) {
                updateSettings({ ...settings, browserPath: filePaths[0], browserArgs: [] });
              }
            }} />
          </SettingRow>
        )}
      </SettingBlock>
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
