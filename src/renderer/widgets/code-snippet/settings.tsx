import { CreateSettingsState, ReactComponent, SettingBlock, SettingsEditorReactComponentProps, getDefaultSnippetInterpreter, snippetLanguages } from '@/widgets/appModules';

export interface Settings {
  language: string;
  showLineNumbers: boolean;
  wrapLines: boolean;
  /**
   * Interpreter command the Run action executes as `<interpreter> <temp file>`
   * (path and arguments); '' = the language default. User-only: MCP can't set it.
   */
  interpreter: string;
}

const languages: readonly string[] = snippetLanguages;

export const createSettingsState: CreateSettingsState<Settings> = (settings) => ({
  language: typeof settings.language === 'string' && languages.includes(settings.language) ? settings.language : 'typescript',
  showLineNumbers: typeof settings.showLineNumbers === 'boolean' ? settings.showLineNumbers : true,
  wrapLines: typeof settings.wrapLines === 'boolean' ? settings.wrapLines : false,
  interpreter: typeof settings.interpreter === 'string' ? settings.interpreter : '',
})

/** the language defaults for the settings hint, e.g. "python (Windows), python3 (macOS, Linux)" */
export function describeDefaultInterpreter(language: string): string | undefined {
  const win = getDefaultSnippetInterpreter(language, 'win32');
  const mac = getDefaultSnippetInterpreter(language, 'darwin');
  const linux = getDefaultSnippetInterpreter(language, 'linux');
  if (!win && !mac && !linux) {
    return undefined;
  }
  if (win === mac && mac === linux) {
    return win;
  }
  const posix = mac === linux ? [`${mac} (macOS, Linux)`] : [`${mac ?? 'none'} (macOS)`, `${linux ?? 'none'} (Linux)`];
  return [`${win ?? 'none'} (Windows)`, ...posix].join(', ');
}

function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const {updateSettings} = settingsApi;
  return (
    <>
      <SettingBlock
        titleForId='code-snippet-lang'
        title='Language'
        moreInfo='Select the programming language for syntax highlighting.'
      >
        <select id="code-snippet-lang" value={settings.language} onChange={e => {
          updateSettings({...settings, language: e.target.value})
        }}>
          {languages.map(lang => <option key={lang} value={lang}>{lang}</option>)}
        </select>
      </SettingBlock>

      <SettingBlock
        titleForId='code-snippet-interpreter'
        title='Interpreter'
        moreInfo={'The command the Run action executes. Run saves the code to a temporary file and starts '
          + '"<interpreter> <file>" in a terminal window, so path and arguments go here, '
          + 'e.g. "C:\\Python312\\python.exe -X utf8" or "deno run". Leave empty to use the language default.'}
      >
        <input
          type="text"
          id="code-snippet-interpreter"
          value={settings.interpreter}
          placeholder={(() => {
            const def = describeDefaultInterpreter(settings.language);
            return def ? `Default: ${def}` : `No default for ${settings.language}: enter a command to enable Run`;
          })()}
          onChange={e => updateSettings({...settings, interpreter: e.target.value})}
        />
      </SettingBlock>

      <SettingBlock title='Display'>
        <div>
          <label>
            <input type="checkbox" checked={settings.showLineNumbers} onChange={_=>updateSettings({...settings, showLineNumbers: !settings.showLineNumbers})}/>
            {' '}Show Line Numbers
          </label>
        </div>
        <div>
          <label>
            <input type="checkbox" checked={settings.wrapLines} onChange={_=>updateSettings({...settings, wrapLines: !settings.wrapLines})}/>
            {' '}Wrap Lines
          </label>
        </div>
      </SettingBlock>
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
