/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { formatSinceTime, secretDecryptErrorText, usePolling, useSecretSetting } from '@/widgets/helpers';
import { healthchecksDefaultUrl, Settings } from './settings';
import { findNewlyDown, formatSummary, parseHealthchecks, parseKuma, ParseResult, UptimeCheck, UptimeStatus } from './parse';
import styles from './widget.module.scss';
import clsx from 'clsx';
import { useCallback, useEffect, useRef, useState } from 'react';

type HttpRes = { ok: boolean; status: number; body: string; error?: string };

function httpError(res: HttpRes, what: string, authHint: boolean): string | null {
  if (res.error !== undefined && res.error !== '') {
    return res.error;
  }
  if (!res.ok) {
    return `${what} ${res.status}${authHint && (res.status === 401 || res.status === 403) ? ' — check the API key' : ''}${res.status === 404 ? ' — not found, check the URL' : ''}`;
  }
  return null;
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function WidgetComp({settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { http, notification, safeStorage } = widgetApi;
  const [checks, setChecks] = useState<UptimeCheck[] | null>(null);
  const [error, setError] = useState('');
  const [asOf, setAsOf] = useState<number | null>(null);
  const prevStates = useRef<Map<string, UptimeStatus> | null>(null);
  const sourceKeyRef = useRef('');

  const { provider, slug, refreshSecs, notifyOnDown } = settings;
  const isKuma = provider === 'uptime-kuma';
  const base = (settings.baseUrl.trim() !== '' ? settings.baseUrl : isKuma ? '' : healthchecksDefaultUrl).replace(/\/+$/, '');
  const slugTrimmed = slug.trim();
  const keyState = useSecretSetting(isKuma ? '' : settings.apiKey, safeStorage);
  // never request with an undecrypted (enc:v1:) key
  const apiKey = keyState.status === 'ready' ? keyState.value : null;

  // a different source starts a fresh transition baseline (nothing notified on its first load)
  const sourceKey = `${provider}|${base}|${slugTrimmed}`;
  useEffect(() => {
    sourceKeyRef.current = sourceKey;
    prevStates.current = null;
    setChecks(null);
    setError('');
  }, [sourceKey]);

  const refresh = useCallback(async () => {
    if (base === '' || apiKey === null || (isKuma ? slugTrimmed === '' : apiKey === '')) {
      return;
    }
    const requestedFor = sourceKey;
    let result: ParseResult;
    if (isKuma) {
      const enc = encodeURIComponent(slugTrimmed);
      const [pageRes, beatRes] = await Promise.all([
        http.request({ url: `${base}/api/status-page/${enc}`, timeoutMs: 15000 }),
        http.request({ url: `${base}/api/status-page/heartbeat/${enc}`, timeoutMs: 15000 }),
      ]);
      const err = httpError(pageRes, 'Status page', false) ?? httpError(beatRes, 'Heartbeat API', false);
      if (err !== null) {
        setError(err);
        return;
      }
      result = parseKuma(parseJson(pageRes.body), parseJson(beatRes.body));
    } else {
      const res = await http.request({ url: `${base}/api/v3/checks/`, headers: { 'X-Api-Key': apiKey }, timeoutMs: 15000 });
      const err = httpError(res, 'Checks API', true);
      if (err !== null) {
        setError(err);
        return;
      }
      result = parseHealthchecks(parseJson(res.body));
    }
    if (requestedFor !== sourceKeyRef.current) {
      return; // the source changed while the request was in flight
    }
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (notifyOnDown && prevStates.current !== null) {
      for (const c of findNewlyDown(prevStates.current, result.checks)) {
        notification.show(`${c.name} is down`, isKuma ? 'Uptime Kuma' : 'Healthchecks.io');
      }
    }
    prevStates.current = new Map(result.checks.map(c => [c.id, c.status]));
    setError('');
    setChecks(result.checks);
    setAsOf(Date.now());
  }, [http, notification, base, apiKey, isKuma, slugTrimmed, notifyOnDown, sourceKey]);

  usePolling(refresh, refreshSecs);

  if (base === '') {
    return <div className={styles['not-configured']}>{'Server URL not specified'}</div>;
  }
  if (isKuma && slugTrimmed === '') {
    return <div className={styles['not-configured']}>{'Status page slug not specified'}</div>;
  }
  if (!isKuma && keyState.status === 'error') {
    return <div className={styles['error']}>{secretDecryptErrorText}</div>;
  }
  if (!isKuma && keyState.status === 'ready' && keyState.value === '') {
    return <div className={styles['not-configured']}>{'API key not specified'}</div>;
  }

  const downCount = checks !== null ? checks.filter(c => c.status === 'down').length : 0;

  return (
    <div className={styles['uptime']}>
      <div className={styles['header']}>
        <span className={clsx(styles['badge'], downCount > 0 ? styles['badge-down'] : styles['badge-ok'])}>
          {checks !== null ? formatSummary(checks) : '…'}
        </span>
        {asOf !== null && <span className={styles['as-of']}>{`checked ${new Date(asOf).toLocaleTimeString()}`}</span>}
        <button type='button' className={styles['refresh']} title='Refresh now' onClick={refresh}>{'↻'}</button>
      </div>
      {error !== '' && <div className={styles['error']}>{error}</div>}
      {error === '' && checks === null && <div className={styles['note']}>{'Loading…'}</div>}
      {error === '' && checks !== null && checks.length === 0 && <div className={styles['note']}>{'No checks'}</div>}
      {checks !== null && checks.length > 0 && (
        <div className={styles['list']}>
          {checks.map(c => {
            const since = c.lastSeen !== null ? formatSinceTime(c.lastSeen) : '';
            return (
              <div key={c.id} className={styles['row']} title={`${c.name} — ${c.status}${c.detail ? ` — ${c.detail}` : ''}`}>
                <span className={clsx(styles['dot'], styles[`dot-${c.status}`])} aria-label={c.status} />
                <span className={styles['name']}>{c.name}</span>
                {since !== '' && <span className={styles['since']}>{`${since} ago`}</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
