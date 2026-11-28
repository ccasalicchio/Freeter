/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { Sparkline, Thresholds, secretDecryptErrorText, thresholdColor, usePolling, useSecretSetting } from '@/widgets/helpers';
import { Settings } from './settings';
import { InfluxResult, formatInfluxValue, influxErrorMessage, parseInfluxStat } from './parse';
import styles from './widget.module.scss';
import clsx from 'clsx';
import { useCallback, useEffect, useRef, useState } from 'react';

function WidgetComp({settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { http, safeStorage } = widgetApi;
  const [result, setResult] = useState<InfluxResult | null>(null);
  const [error, setError] = useState('');
  const [asOf, setAsOf] = useState<number | null>(null);
  const sourceKeyRef = useRef('');

  const { baseUrl, org, query, refreshSecs, unit, decimals, warn, crit, invert } = settings;
  const tokenState = useSecretSetting(settings.token, safeStorage);
  // never request with an undecrypted (enc:v1:) token
  const token = tokenState.status === 'ready' ? tokenState.value : null;
  const base = baseUrl.trim().replace(/\/+$/, '');
  const queryTrimmed = query.trim();
  const orgTrimmed = org.trim();

  const sourceKey = `${base}|${orgTrimmed}|${queryTrimmed}`;
  useEffect(() => {
    sourceKeyRef.current = sourceKey;
    setResult(null);
    setError('');
  }, [sourceKey]);

  const refresh = useCallback(async () => {
    if (base === '' || queryTrimmed === '' || orgTrimmed === '' || token === null || token === '') {
      return;
    }
    const requestedFor = sourceKey;
    const res = await http.request({
      url: `${base}/api/v2/query?org=${encodeURIComponent(orgTrimmed)}`,
      method: 'POST',
      headers: {
        Authorization: `Token ${token}`,
        'Content-Type': 'application/vnd.flux',
        Accept: 'application/csv',
      },
      body: queryTrimmed,
      timeoutMs: 20000,
    });
    if (requestedFor !== sourceKeyRef.current) {
      return; // the source changed while the request was in flight
    }
    if (res.error !== undefined && res.error !== '') {
      setError(res.error);
      return;
    }
    if (!res.ok) {
      const msg = influxErrorMessage(res.body);
      setError(`InfluxDB API ${res.status}${res.status === 401 || res.status === 403 ? ' — check the API token' : ''}${msg !== '' ? ` — ${msg}` : ''}`);
      return;
    }
    const parsed = parseInfluxStat(res.body);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError('');
    setResult(parsed.result);
    setAsOf(Date.now());
  }, [http, base, orgTrimmed, queryTrimmed, token, sourceKey]);

  usePolling(refresh, refreshSecs);

  if (base === '' || orgTrimmed === '' || queryTrimmed === '') {
    return <div className={styles['not-configured']}>{'Server URL / organization / query not specified'}</div>;
  }
  if (tokenState.status === 'error') {
    return <div className={styles['error']}>{secretDecryptErrorText}</div>;
  }
  if (tokenState.status === 'ready' && tokenState.value === '') {
    return <div className={styles['not-configured']}>{'API token not specified'}</div>;
  }

  const thresholds: Thresholds = { warn: warn ?? undefined, crit: crit ?? undefined, invert };
  const hasValue = result !== null && result.value !== null;
  const level = hasValue ? thresholdColor(result.value as number, thresholds) : 'ok';

  return (
    <div className={styles['stat']}>
      {error !== '' && <div className={styles['error']}>{error}</div>}
      {error === '' && result === null && <div className={styles['not-configured']}>{'Loading…'}</div>}
      {error === '' && result !== null && result.rowCount === 0 && <div className={styles['not-configured']}>{'No data'}</div>}
      {error === '' && result !== null && result.rowCount > 0 && (
        <>
          <div className={styles['value-row']}>
            {hasValue ? (
              <>
                <span className={clsx(styles['value'], level !== 'ok' && styles[`value-${level}`])}>{formatInfluxValue(result.value as number, decimals)}</span>
                {unit !== '' && <span className={styles['unit']}>{unit}</span>}
              </>
            ) : (
              <span className={styles['value-text']} title='The last _value is not a number'>{result.rawValue !== '' ? result.rawValue : 'N/A'}</span>
            )}
          </div>
          {result.points.length > 1 && <Sparkline points={result.points} width={160} height={30} />}
        </>
      )}
      <div className={styles['footer']}>
        {asOf !== null && <span className={styles['as-of']}>{`as of ${new Date(asOf).toLocaleTimeString()}`}</span>}
        <button type='button' className={styles['refresh']} title='Refresh now' onClick={refresh}>{'↻'}</button>
      </div>
    </div>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
