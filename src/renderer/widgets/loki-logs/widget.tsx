/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { monitorAuthHeaders, secretDecryptErrorText, useMonitorAuth, usePolling } from '@/widgets/helpers';
import { Settings } from './settings';
import { LogLine, compareNs, formatLabels, lineMatchesFilter, mergeLines, msToNs, newestTsNs, parseLokiStreams } from './parse';
import styles from './widget.module.scss';
import clsx from 'clsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const maxNotifyChars = 200;

function httpErrorText(status: number, body: string): string {
  const hint = status === 401 || status === 403 ? ' — check credentials / tenant ID' : '';
  // Loki answers query errors (400) with a plain-text message
  const snippet = !body.trimStart().startsWith('<') ? body.trim().slice(0, 200) : '';
  return `Loki API ${status}${hint}${snippet !== '' ? ` — ${snippet}` : ''}`;
}

function WidgetComp({settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { http, notification, safeStorage } = widgetApi;
  const [lines, setLines] = useState<LogLine[] | null>(null);
  const [error, setError] = useState('');
  const [asOf, setAsOf] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const linesRef = useRef<LogLine[]>([]);
  /** newest timestamp (ns) already fetched; the next poll starts here (inclusive, de-duplicated) */
  const cursorRef = useRef<string | null>(null);
  /** true once a load succeeded: later lines may notify, the first load never does */
  const loadedRef = useRef(false);
  const inFlightRef = useRef(false);
  const sourceKeyRef = useRef('');

  const { baseUrl, query, lookbackMins, refreshSecs, maxLines, tenantId, notifyOnMatch, notifyFilter } = settings;
  const authState = useMonitorAuth(settings, safeStorage);
  // never request with undecrypted (enc:v1:) credentials
  const { authType, username, password, token } = authState.status === 'ready' ? authState.auth : { authType: 'none', username: '', password: '', token: '' } as const;
  const authReady = authState.status === 'ready';
  const base = baseUrl.trim().replace(/\/+$/, '');
  const queryTrimmed = query.trim();

  // a different source starts from scratch: nothing notified on its first load
  const sourceKey = `${base}|${queryTrimmed}|${tenantId}|${lookbackMins}`;
  useEffect(() => {
    sourceKeyRef.current = sourceKey;
    linesRef.current = [];
    cursorRef.current = null;
    loadedRef.current = false;
    setLines(null);
    setError('');
  }, [sourceKey]);

  const refresh = useCallback(async () => {
    if (base === '' || queryTrimmed === '' || !authReady || inFlightRef.current) {
      return;
    }
    const requestedFor = sourceKey;
    const nowNs = msToNs(Date.now());
    const cursor = cursorRef.current;
    // first load: the newest `maxLines` of the lookback window; afterwards: everything since the last seen line, oldest first
    const startNs = cursor ?? msToNs(Date.now() - lookbackMins * 60000);
    const direction = cursor === null ? 'backward' : 'forward';
    const url = `${base}/loki/api/v1/query_range?query=${encodeURIComponent(queryTrimmed)}&start=${startNs}&end=${nowNs}&limit=${maxLines}&direction=${direction}`;
    const headers: Record<string, string> = monitorAuthHeaders({ authType, username, password, token });
    if (tenantId !== '') {
      headers['X-Scope-OrgID'] = tenantId;
    }
    inFlightRef.current = true;
    try {
      const res = await http.request({ url, headers, timeoutMs: 15000 });
      if (requestedFor !== sourceKeyRef.current) {
        return; // the source changed while the request was in flight
      }
      if (res.error !== undefined && res.error !== '') {
        setError(res.error);
        return;
      }
      if (!res.ok) {
        setError(httpErrorText(res.status, res.body));
        return;
      }
      let json: unknown;
      try {
        json = JSON.parse(res.body);
      } catch {
        setError('Unexpected response — not a Loki API?');
        return;
      }
      const parsed = parseLokiStreams(json);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      const { lines: merged, added } = mergeLines(linesRef.current, parsed.lines, maxLines);
      if (notifyOnMatch && loadedRef.current) {
        const matches = added.filter(l => lineMatchesFilter(l.text, notifyFilter));
        if (matches.length > 0) {
          const newest = matches[matches.length - 1];
          notification.show(
            matches.length === 1 ? 'New log line' : `${matches.length} new log lines`,
            newest.text.length > maxNotifyChars ? `${newest.text.slice(0, maxNotifyChars)}…` : newest.text
          );
        }
      }
      const newest = newestTsNs(parsed.lines);
      cursorRef.current = newest !== null && (cursor === null || compareNs(newest, cursor) > 0) ? newest : cursor ?? nowNs;
      loadedRef.current = true;
      linesRef.current = merged;
      setError('');
      setLines(merged);
      setAsOf(Date.now());
    } finally {
      inFlightRef.current = false;
    }
  }, [
    http, notification, base, queryTrimmed, authReady, authType, username, password, token,
    tenantId, lookbackMins, maxLines, notifyOnMatch, notifyFilter, sourceKey
  ]);

  // the poller skips ticks while paused; resuming changes `poll`, which makes it fetch immediately
  const poll = useCallback(() => {
    if (!paused) {
      refresh();
    }
  }, [refresh, paused]);
  usePolling(poll, refreshSecs);

  const newestFirst = useMemo(() => (lines !== null ? [...lines].reverse() : null), [lines]);

  if (base === '' || queryTrimmed === '') {
    return <div className={styles['not-configured']}>{'Loki URL / query not specified'}</div>;
  }
  if (authState.status === 'error') {
    return <div className={styles['error']}>{secretDecryptErrorText}</div>;
  }

  return (
    <div className={styles['logs']}>
      <div className={styles['header']}>
        <span className={styles['badge']}>{newestFirst !== null ? `${newestFirst.length} lines` : '…'}</span>
        {paused && <span className={clsx(styles['badge'], styles['badge-paused'])}>{'paused'}</span>}
        {asOf !== null && <span className={styles['as-of']}>{`as of ${new Date(asOf).toLocaleTimeString()}`}</span>}
        <button type='button' className={clsx(styles['btn'], styles['btn-first'])} title={paused ? 'Resume' : 'Pause'} onClick={() => setPaused(p => !p)}>{paused ? '▶' : '⏸'}</button>
        <button type='button' className={styles['btn']} title='Refresh now' onClick={refresh}>{'↻'}</button>
      </div>
      {error !== '' && <div className={styles['error']}>{error}</div>}
      {error === '' && newestFirst === null && <div className={styles['note']}>{'Loading…'}</div>}
      {error === '' && newestFirst !== null && newestFirst.length === 0 && <div className={styles['note']}>{'No log lines'}</div>}
      {newestFirst !== null && newestFirst.length > 0 && (
        <div className={styles['list']}>
          {newestFirst.map(l => (
            <div key={l.key} className={styles['line']} title={formatLabels(l.labels)}>
              <span className={styles['ts']}>{new Date(l.tsMs).toLocaleTimeString()}</span>
              <span className={styles['text']}>{l.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
