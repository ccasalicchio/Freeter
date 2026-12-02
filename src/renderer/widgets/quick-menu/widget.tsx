/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { FormEvent, useState } from 'react';
import { ReactComponent, SvgIcon, WidgetApi, WidgetReactComponentProps, manage14Svg } from '@/widgets/appModules';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { QuickMenuEntry, Settings } from './settings';
import { kindIcons } from './icons';
import styles from './widget.module.scss';

const queryPlaceholder = 'QUERY';

/** splits an args string honoring double-quoted segments (as App Launcher) */
export function parseArgs(args: string): string[] {
  const result: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(args)) !== null) {
    result.push(m[1] ?? m[2]);
  }
  return result;
}

/** the URL a search entry opens for a typed query; '' when the entry is not usable */
export function buildSearchUrl(entry: Pick<QuickMenuEntry, 'url' | 'query'>, typed: string): string {
  const urlTpl = sanitizeUrl(entry.url.trim());
  // a web search: http(s) only (not javascript:, file: or an app protocol)
  if (!/^https?:\/\//i.test(urlTpl) || !urlTpl.includes(queryPlaceholder)) {
    return '';
  }
  const queryTpl = entry.query.trim();
  const finalQuery = queryTpl !== '' && queryTpl.includes(queryPlaceholder)
    ? queryTpl.replaceAll(queryPlaceholder, typed)
    : typed;
  return urlTpl.replaceAll(queryPlaceholder, encodeURIComponent(finalQuery));
}

/** what an entry can do; null when it isn't configured (shown disabled) */
export function entryAction(entry: QuickMenuEntry, widgetApi: Pick<WidgetApi, 'terminal' | 'shell'>): (() => void) | null {
  switch (entry.kind) {
    case 'command': {
      const cmds = entry.cmds.filter(c => c.trim() !== '');
      return cmds.length > 0
        ? () => { widgetApi.terminal.execCmdLines(cmds, entry.cwd.trim() !== '' ? entry.cwd : undefined); }
        : null;
    }
    case 'link': {
      const urls = entry.urls.filter(u => u.trim() !== '');
      return urls.length > 0
        ? () => urls.forEach(u => { widgetApi.shell.openExternalUrl(u.trim()); })
        : null;
    }
    case 'open': {
      const path = entry.path.trim();
      if (path === '') {
        return null;
      }
      const args = parseArgs(entry.args);
      return args.length > 0
        ? () => { widgetApi.shell.openApp(path, args); }
        : () => { widgetApi.shell.openPath(path); };
    }
    case 'search':
      // a search asks for its query first (the widget shows an input)
      return buildSearchUrl(entry, 'x') !== '' ? () => undefined : null;
    default:
      return null;
  }
}

function WidgetComp({settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const [searchIdx, setSearchIdx] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const { entries } = settings;

  const onSearchSubmit = (e: FormEvent<HTMLFormElement>, entry: QuickMenuEntry) => {
    e.preventDefault();
    const url = buildSearchUrl(entry, typed);
    if (url !== '' && typed.trim() !== '') {
      widgetApi.shell.openExternalUrl(url);
      setTyped('');
      setSearchIdx(null);
    }
  };

  return (
    <div className={styles['quick-menu']}>
      {entries.length === 0
        ? <div className={styles['empty']}>No entries yet. Use Manage to add commands, links, searches or files.</div>
        : <ul className={styles['entries']}>
          {entries.map((entry, i) => {
            const action = entryAction(entry, widgetApi);
            const name = entry.name.trim() || `Entry ${i + 1}`;
            return (
              <li key={i}>
                <button
                  type='button'
                  className={styles['entry']}
                  disabled={!action}
                  title={action ? name : `${name} (not configured)`}
                  aria-expanded={entry.kind === 'search' ? searchIdx === i : undefined}
                  onClick={() => {
                    if (!action) {
                      return;
                    }
                    if (entry.kind === 'search') {
                      setTyped('');
                      setSearchIdx(searchIdx === i ? null : i);
                    } else {
                      action();
                    }
                  }}
                >
                  <SvgIcon svg={kindIcons[entry.kind]} className={styles['entry-icon']} />
                  <span className={styles['entry-name']}>{name}</span>
                </button>
                {entry.kind === 'search' && searchIdx === i && (
                  <form className={styles['search']} onSubmit={e => onSearchSubmit(e, entry)}>
                    <input
                      type='text'
                      aria-label={`${name} query`}
                      placeholder='Type and press Enter'
                      autoFocus
                      value={typed}
                      onChange={e => setTyped(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Escape') { setSearchIdx(null); } }}
                    />
                  </form>
                )}
              </li>
            );
          })}
        </ul>}
      <button type='button' className={styles['manage']} onClick={() => widgetApi.openSettings()}>
        <SvgIcon svg={manage14Svg} className={styles['entry-icon']} />
        Manage
      </button>
    </div>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
