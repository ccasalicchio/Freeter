/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button, CreateSettingsState, List, ReactComponent, SettingsEditorReactComponentProps, SettingBlock, SettingRow, SettingActions, addItemToList, moveItemInList, removeItemFromList, arrDown14Svg, browse14Svg, delete14Svg } from '@/widgets/appModules';

/**
 * Quick Menu entries, like the menus of Freeter 1's toolbar:
 * - command: runs command-lines in a terminal (like Commander)
 * - link: opens URLs (like Link Opener)
 * - search: asks for a query, then opens `url` with QUERY replaced (like Web Query)
 * - open: opens a file, folder or app (`args` given: launched with them)
 */
export type QuickMenuEntryKind = 'command' | 'link' | 'search' | 'open';
export const quickMenuEntryKinds: readonly QuickMenuEntryKind[] = ['command', 'link', 'search', 'open'];
const kindLabels: Record<QuickMenuEntryKind, string> = {
  command: 'Command-lines',
  link: 'Links',
  search: 'Search',
  open: 'Open a file or app',
};

export interface QuickMenuEntry {
  kind: QuickMenuEntryKind;
  name: string;
  /** command: the command-lines */
  cmds: List<string>;
  /** command: working directory ('' = default) */
  cwd: string;
  /** link: the URLs */
  urls: List<string>;
  /** search: URL template with QUERY */
  url: string;
  /** search: optional query template with QUERY (e.g. "site:example.com QUERY") */
  query: string;
  /** open: file, folder or app path */
  path: string;
  /** open: launch arguments (double quotes group) */
  args: string;
}

export interface Settings {
  entries: List<QuickMenuEntry>;
}

const str = (v: unknown) => typeof v === 'string' ? v : '';
const strList = (v: unknown) => Array.isArray(v) ? v.map(str) : [];

export function createQuickMenuEntry(kind: QuickMenuEntryKind, props: Partial<QuickMenuEntry> = {}): QuickMenuEntry {
  return { kind, name: '', cmds: [''], cwd: '', urls: [''], url: '', query: '', path: '', args: '', ...props };
}

export function sanitizeQuickMenuEntry(e: unknown): QuickMenuEntry | null {
  if (!e || typeof e !== 'object') {
    return null;
  }
  const v = e as Record<string, unknown>;
  const kind = quickMenuEntryKinds.includes(v.kind as QuickMenuEntryKind) ? v.kind as QuickMenuEntryKind : null;
  if (!kind) {
    return null;
  }
  return {
    kind,
    name: str(v.name),
    cmds: strList(v.cmds),
    cwd: str(v.cwd),
    urls: strList(v.urls),
    url: str(v.url),
    query: str(v.query),
    path: str(v.path),
    args: str(v.args),
  };
}

export const createSettingsState: CreateSettingsState<Settings> = (settings) => ({
  entries: Array.isArray(settings.entries)
    ? settings.entries.map(sanitizeQuickMenuEntry).filter((e): e is QuickMenuEntry => e !== null)
    : []
})

function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const {updateSettings, dialog} = settingsApi;
  const setEntries = (entries: List<QuickMenuEntry>) => updateSettings({...settings, entries});
  const updEntry = (i: number, upd: Partial<QuickMenuEntry>) =>
    setEntries(settings.entries.map((e, _i) => _i === i ? {...e, ...upd} : e));
  const updLine = (lines: List<string>, j: number, val: string) => lines.map((l, _j) => _j === j ? val : l);

  const lineList = (i: number, field: 'cmds' | 'urls', lines: List<string>, placeholder: string, addCaption: string) => (
    <>
      {lines.map((line, j) => (
        <SettingRow key={j}>
          <input
            id={`qm-${i}-${field}-${j}`}
            type='text'
            value={line}
            placeholder={placeholder}
            onChange={e => updEntry(i, {[field]: updLine(lines, j, e.target.value)})}
          />
          <SettingActions actions={[{
            id: 'DELETE',
            icon: delete14Svg,
            title: 'Delete',
            doAction: async () => updEntry(i, {[field]: removeItemFromList(lines, j)})
          }]} />
        </SettingRow>
      ))}
      <div>
        <Button caption={addCaption} onClick={() => updEntry(i, {[field]: addItemToList(lines, '')})} />
      </div>
    </>
  );

  return (
    <>
      {settings.entries.map((entry, i) => (
        <SettingBlock
          key={i}
          titleForId={`qm-${i}-name`}
          title={`Entry ${i + 1}`}
        >
          <SettingRow>
            <input
              id={`qm-${i}-name`}
              aria-label={`Entry ${i + 1} name`}
              type='text'
              value={entry.name}
              placeholder='Name shown in the menu'
              onChange={e => updEntry(i, {name: e.target.value})}
            />
            <SettingActions actions={[{
              id: 'MOVE-DOWN',
              icon: arrDown14Svg,
              title: 'Move Down',
              enabled: i < settings.entries.length - 1,
              doAction: async () => setEntries(moveItemInList(settings.entries, i, i + 1))
            }, {
              id: 'DELETE',
              icon: delete14Svg,
              title: 'Delete Entry',
              doAction: async () => setEntries(removeItemFromList(settings.entries, i))
            }]} />
          </SettingRow>
          <SettingRow>
            <select
              aria-label={`Entry ${i + 1} kind`}
              value={entry.kind}
              onChange={e => updEntry(i, {kind: e.target.value as QuickMenuEntryKind})}
            >
              {quickMenuEntryKinds.map(k => <option key={k} value={k}>{kindLabels[k]}</option>)}
            </select>
          </SettingRow>

          {entry.kind === 'command' && <>
            {lineList(i, 'cmds', entry.cmds, 'Enter a command-line', 'Add a command-line')}
            <SettingRow>
              <input
                id={`qm-${i}-cwd`}
                aria-label={`Entry ${i + 1} working directory`}
                type='text'
                value={entry.cwd}
                placeholder='Working directory (optional)'
                onChange={e => updEntry(i, {cwd: e.target.value})}
              />
              <SettingActions actions={[{
                id: 'SELECT-DIR',
                icon: browse14Svg,
                title: 'Select Directory',
                doAction: async () => {
                  const { canceled, filePaths } = await dialog.showOpenDirDialog({defaultPath: entry.cwd, multiSelect: false});
                  if (!canceled && filePaths[0]) {
                    updEntry(i, {cwd: filePaths[0]});
                  }
                }
              }]} />
            </SettingRow>
          </>}

          {entry.kind === 'link' && lineList(i, 'urls', entry.urls, 'https://...', 'Add a URL')}

          {entry.kind === 'search' && <>
            <SettingRow>
              <input
                id={`qm-${i}-url`}
                aria-label={`Entry ${i + 1} search URL`}
                type='text'
                value={entry.url}
                placeholder='Search URL with QUERY, e.g. https://duckduckgo.com/?q=QUERY'
                onChange={e => updEntry(i, {url: e.target.value})}
              />
            </SettingRow>
            <SettingRow>
              <input
                id={`qm-${i}-query`}
                aria-label={`Entry ${i + 1} query template`}
                type='text'
                value={entry.query}
                placeholder='Query template (optional), e.g. site:example.com QUERY'
                onChange={e => updEntry(i, {query: e.target.value})}
              />
            </SettingRow>
          </>}

          {entry.kind === 'open' && <>
            <SettingRow>
              <input
                id={`qm-${i}-path`}
                aria-label={`Entry ${i + 1} path`}
                type='text'
                value={entry.path}
                placeholder='File, folder or app path'
                onChange={e => updEntry(i, {path: e.target.value})}
              />
              <SettingActions actions={[{
                id: 'SELECT-FILE',
                icon: browse14Svg,
                title: 'Select File',
                doAction: async () => {
                  const { canceled, filePaths } = await dialog.showOpenFileDialog({defaultPath: entry.path, multiSelect: false});
                  if (!canceled && filePaths[0]) {
                    updEntry(i, {path: filePaths[0]});
                  }
                }
              }]} />
            </SettingRow>
            <SettingRow>
              <input
                id={`qm-${i}-args`}
                aria-label={`Entry ${i + 1} arguments`}
                type='text'
                value={entry.args}
                placeholder='Arguments (optional)'
                onChange={e => updEntry(i, {args: e.target.value})}
              />
            </SettingRow>
          </>}
        </SettingBlock>
      ))}
      <div>
        <Button
          caption='Add an entry'
          primary={true}
          onClick={() => setEntries(addItemToList(settings.entries, createQuickMenuEntry('command')))}
        />
      </div>
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
