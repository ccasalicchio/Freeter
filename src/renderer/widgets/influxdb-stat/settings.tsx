/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CreateSettingsState, ReactComponent, SettingBlock, SettingsEditorReactComponentProps } from '@/widgets/appModules';
import { SecretInput } from '@/widgets/secretInput';

// NOTE: `token` is a secret setting (see index.ts secretSettings): stored as
// OS-keychain ciphertext (`enc:v1:…`) and decrypted by the widget on use.
export interface Settings {
  baseUrl: string;
  /** organization name (sent as the `org` query parameter) */
  org: string;
  /** InfluxDB API token */
  token: string;
  /** Flux query */
  query: string;
  refreshSecs: number;
  unit: string;
  /** fixed number of decimals, null = automatic */
  decimals: number | null;
  warn: number | null;
  crit: number | null;
  invert: boolean;
}

export const createSettingsState: CreateSettingsState<Settings> = (settings) => ({
  baseUrl: typeof settings.baseUrl === 'string' ? settings.baseUrl : '',
  org: typeof settings.org === 'string' ? settings.org : '',
  token: typeof settings.token === 'string' ? settings.token : '',
  query: typeof settings.query === 'string' ? settings.query : '',
  refreshSecs: typeof settings.refreshSecs === 'number' && settings.refreshSecs >= 5 ? settings.refreshSecs : 60,
  unit: typeof settings.unit === 'string' ? settings.unit : '',
  decimals: typeof settings.decimals === 'number' && Number.isInteger(settings.decimals) && settings.decimals >= 0 && settings.decimals <= 10 ? settings.decimals : null,
  warn: typeof settings.warn === 'number' ? settings.warn : null,
  crit: typeof settings.crit === 'number' ? settings.crit : null,
  invert: settings.invert === true,
})

function parseThreshold(val: string): number | null {
  if (val.trim() === '') {
    return null;
  }
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const {updateSettings} = settingsApi;

  return (
    <>
      <SettingBlock titleForId='influxdb-stat-baseurl' title='Server URL' moreInfo='Base URL of the InfluxDB v2 server, e.g. http://localhost:8086 or your InfluxDB Cloud URL. Queried at /api/v2/query.'>
        <input id='influxdb-stat-baseurl' type='text' value={settings.baseUrl} placeholder='http://localhost:8086'
          onChange={e => updateSettings({ ...settings, baseUrl: e.target.value.trim() })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-org' title='Organization' moreInfo='The InfluxDB organization name.'>
        <input id='influxdb-stat-org' type='text' value={settings.org}
          onChange={e => updateSettings({ ...settings, org: e.target.value.trim() })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-token' title='API Token' moreInfo='An InfluxDB API token with read access to the bucket. Sent as "Authorization: Token …". Encrypted with the OS keychain (safeStorage) when the settings are saved.'>
        <SecretInput id='influxdb-stat-token' value={settings.token}
          onChange={token => updateSettings({ ...settings, token })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-query' title='Flux Query' moreInfo='The widget shows the _value of the last row of the result. Aggregate in the query, e.g. from(bucket: "b") |> range(start: -1h) |> filter(fn: (r) => r._measurement == "cpu") |> last(). With several rows a sparkline is drawn.'>
        <textarea id='influxdb-stat-query' rows={4} value={settings.query} placeholder={'from(bucket: "example")\n  |> range(start: -1h)\n  |> last()'}
          onChange={e => updateSettings({ ...settings, query: e.target.value })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-refresh' title='Refresh Every (seconds)' moreInfo='How often to re-run the query. Minimum 5 seconds.'>
        <input id='influxdb-stat-refresh' type='number' min={5} value={settings.refreshSecs}
          onChange={e => updateSettings({ ...settings, refreshSecs: Math.max(5, Number.parseInt(e.target.value) || 60) })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-unit' title='Unit' moreInfo='Optional suffix shown after the value, e.g. %, ms, req/s.'>
        <input id='influxdb-stat-unit' type='text' value={settings.unit} placeholder='%'
          onChange={e => updateSettings({ ...settings, unit: e.target.value })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-decimals' title='Decimals' moreInfo='Fixed number of decimals (0-10). Leave empty for automatic.'>
        <input id='influxdb-stat-decimals' type='number' min={0} max={10} value={settings.decimals ?? ''}
          onChange={e => {
            const n = e.target.value.trim() === '' ? null : Number.parseInt(e.target.value);
            updateSettings({ ...settings, decimals: n === null || Number.isNaN(n) ? null : Math.min(10, Math.max(0, n)) });
          }} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-warn' title='Warning Threshold' moreInfo='The value turns orange at or above this number (at or below, when inverted). Leave empty to disable.'>
        <input id='influxdb-stat-warn' type='number' value={settings.warn ?? ''}
          onChange={e => updateSettings({ ...settings, warn: parseThreshold(e.target.value) })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-crit' title='Critical Threshold' moreInfo='The value turns red at or above this number (at or below, when inverted). Leave empty to disable.'>
        <input id='influxdb-stat-crit' type='number' value={settings.crit ?? ''}
          onChange={e => updateSettings({ ...settings, crit: parseThreshold(e.target.value) })} />
      </SettingBlock>
      <SettingBlock titleForId='influxdb-stat-invert' title='Invert Thresholds' moreInfo='When enabled, lower values are worse (e.g. free disk space).'>
        <label>
          <input id='influxdb-stat-invert' type='checkbox' checked={settings.invert}
            onChange={e => updateSettings({ ...settings, invert: e.target.checked })} />
          Lower is worse
        </label>
      </SettingBlock>
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
