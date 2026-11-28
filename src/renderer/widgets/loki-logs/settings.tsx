/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CreateSettingsState, ReactComponent, SettingBlock, SettingsEditorReactComponentProps } from '@/widgets/appModules';
import { MonitorAuthSettings, sanitizeMonitorAuth } from '@/widgets/helpers';
import { SecretInput } from '@/widgets/secretInput';

export const maxLinesLimit = 1000;

// NOTE: `password` and `token` are secret settings (see index.ts secretSettings):
// stored as OS-keychain ciphertext (`enc:v1:…`) and decrypted by the widget on use.
export interface Settings extends MonitorAuthSettings {
  baseUrl: string;
  /** LogQL log query, e.g. {app="web"} |= "error" */
  query: string;
  /** how far back the first load looks, in minutes */
  lookbackMins: number;
  refreshSecs: number;
  /** most lines kept (the oldest are dropped) */
  maxLines: number;
  /** sent as the X-Scope-OrgID header (multi-tenant Loki), empty = not sent */
  tenantId: string;
  notifyOnMatch: boolean;
  /** case-insensitive text a new line must contain to notify, empty = any new line */
  notifyFilter: string;
}

export const createSettingsState: CreateSettingsState<Settings> = (settings) => ({
  baseUrl: typeof settings.baseUrl === 'string' ? settings.baseUrl : '',
  query: typeof settings.query === 'string' ? settings.query : '',
  lookbackMins: typeof settings.lookbackMins === 'number' && settings.lookbackMins > 0 ? settings.lookbackMins : 15,
  refreshSecs: typeof settings.refreshSecs === 'number' && settings.refreshSecs >= 5 ? settings.refreshSecs : 10,
  maxLines: typeof settings.maxLines === 'number' && settings.maxLines >= 10 ? Math.min(maxLinesLimit, Math.floor(settings.maxLines)) : 200,
  tenantId: typeof settings.tenantId === 'string' ? settings.tenantId : '',
  notifyOnMatch: settings.notifyOnMatch === true,
  notifyFilter: typeof settings.notifyFilter === 'string' ? settings.notifyFilter : '',
  ...sanitizeMonitorAuth(settings),
})

function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const {updateSettings} = settingsApi;
  const isBasic = settings.authType === 'basic';

  return (
    <>
      <SettingBlock titleForId='loki-logs-baseurl' title='Loki URL' moreInfo='Base URL of Loki, e.g. http://localhost:3100, or your Grafana Cloud Loki URL (https://logs-prod-XXX.grafana.net). Queried at /loki/api/v1/query_range.'>
        <input id='loki-logs-baseurl' type='text' value={settings.baseUrl} placeholder='http://localhost:3100'
          onChange={e => updateSettings({ ...settings, baseUrl: e.target.value.trim() })} />
      </SettingBlock>
      <SettingBlock titleForId='loki-logs-query' title='LogQL Query' moreInfo='A log query that returns log lines, e.g. {app="web"} |= "error". Metric queries (rate(), count_over_time()) are not supported.'>
        <input id='loki-logs-query' type='text' value={settings.query} placeholder='{job="varlogs"}'
          onChange={e => updateSettings({ ...settings, query: e.target.value })} />
      </SettingBlock>
      <SettingBlock titleForId='loki-logs-lookback' title='Lookback (minutes)' moreInfo='How far back the first load looks. Later refreshes only fetch lines newer than the last one seen.'>
        <input id='loki-logs-lookback' type='number' min={1} value={settings.lookbackMins}
          onChange={e => updateSettings({ ...settings, lookbackMins: Math.max(1, Number.parseInt(e.target.value) || 15) })} />
      </SettingBlock>
      <SettingBlock titleForId='loki-logs-refresh' title='Refresh Every (seconds)' moreInfo='How often to poll for new lines. Minimum 5 seconds.'>
        <input id='loki-logs-refresh' type='number' min={5} value={settings.refreshSecs}
          onChange={e => updateSettings({ ...settings, refreshSecs: Math.max(5, Number.parseInt(e.target.value) || 10) })} />
      </SettingBlock>
      <SettingBlock titleForId='loki-logs-maxlines' title='Max Lines' moreInfo={`How many lines to keep (10-${maxLinesLimit}). The oldest lines are dropped first.`}>
        <input id='loki-logs-maxlines' type='number' min={10} max={maxLinesLimit} value={settings.maxLines}
          onChange={e => updateSettings({ ...settings, maxLines: Math.min(maxLinesLimit, Math.max(10, Number.parseInt(e.target.value) || 200)) })} />
      </SettingBlock>
      <SettingBlock titleForId='loki-logs-notify' title='Notify on New Lines' moreInfo='Show a desktop notification when new lines arrive that contain the filter text below. Nothing is shown for the lines of the first load.'>
        <label>
          <input id='loki-logs-notify' type='checkbox' checked={settings.notifyOnMatch}
            onChange={e => updateSettings({ ...settings, notifyOnMatch: e.target.checked })} />
          {' Show a desktop notification for new matching lines'}
        </label>
      </SettingBlock>
      {settings.notifyOnMatch && (
        <SettingBlock titleForId='loki-logs-notify-filter' title='Notify Filter' moreInfo='Case-insensitive text a new line must contain. Leave empty to notify for every new line.'>
          <input id='loki-logs-notify-filter' type='text' value={settings.notifyFilter} placeholder='error'
            onChange={e => updateSettings({ ...settings, notifyFilter: e.target.value })} />
        </SettingBlock>
      )}
      <SettingBlock titleForId='loki-logs-tenant' title='Tenant ID (X-Scope-OrgID)' moreInfo='Only for multi-tenant Loki: sent as the X-Scope-OrgID header. Leave empty otherwise.'>
        <input id='loki-logs-tenant' type='text' value={settings.tenantId}
          onChange={e => updateSettings({ ...settings, tenantId: e.target.value.trim() })} />
      </SettingBlock>
      <SettingBlock titleForId='loki-logs-auth' title='Authentication' moreInfo='Grafana Cloud uses Basic: your Loki instance ID as the username and an access policy token as the password. The password and token are encrypted with the OS keychain (safeStorage) when the settings are saved.'>
        <select id='loki-logs-auth' value={settings.authType} onChange={e => updateSettings({
          ...settings, authType: e.target.value === 'basic' ? 'basic' : e.target.value === 'bearer' ? 'bearer' : 'none'
        })}>
          <option value='none'>None</option>
          <option value='basic'>Basic</option>
          <option value='bearer'>Bearer Token</option>
        </select>
      </SettingBlock>
      {isBasic && (
        <>
          <SettingBlock titleForId='loki-logs-username' title='Username'>
            <input id='loki-logs-username' type='text' value={settings.username}
              onChange={e => updateSettings({ ...settings, username: e.target.value })} />
          </SettingBlock>
          <SettingBlock titleForId='loki-logs-password' title='Password'>
            <SecretInput id='loki-logs-password' value={settings.password}
              onChange={password => updateSettings({ ...settings, password })} />
          </SettingBlock>
        </>
      )}
      {settings.authType === 'bearer' && (
        <SettingBlock titleForId='loki-logs-token' title='Token'>
          <SecretInput id='loki-logs-token' value={settings.token}
            onChange={token => updateSettings({ ...settings, token })} />
        </SettingBlock>
      )}
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
