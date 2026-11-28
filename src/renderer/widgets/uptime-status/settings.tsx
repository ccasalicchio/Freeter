/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CreateSettingsState, ReactComponent, SettingBlock, SettingsEditorReactComponentProps } from '@/widgets/appModules';
import { SecretInput } from '@/widgets/secretInput';

export type UptimeProvider = 'uptime-kuma' | 'healthchecks';

export const healthchecksDefaultUrl = 'https://healthchecks.io';

// NOTE: `apiKey` is a secret setting (see index.ts secretSettings): stored as
// OS-keychain ciphertext (`enc:v1:…`) and decrypted by the widget on use.
export interface Settings {
  provider: UptimeProvider;
  /** Uptime Kuma server URL, or a self-hosted Healthchecks URL (empty = healthchecks.io) */
  baseUrl: string;
  /** Uptime Kuma status page slug */
  slug: string;
  /** Healthchecks.io API key (read-only is enough) */
  apiKey: string;
  refreshSecs: number;
  notifyOnDown: boolean;
}

export const createSettingsState: CreateSettingsState<Settings> = (settings) => ({
  provider: settings.provider === 'healthchecks' ? 'healthchecks' : 'uptime-kuma',
  baseUrl: typeof settings.baseUrl === 'string' ? settings.baseUrl : '',
  slug: typeof settings.slug === 'string' ? settings.slug : '',
  apiKey: typeof settings.apiKey === 'string' ? settings.apiKey : '',
  refreshSecs: typeof settings.refreshSecs === 'number' && settings.refreshSecs >= 5 ? settings.refreshSecs : 60,
  notifyOnDown: typeof settings.notifyOnDown === 'boolean' ? settings.notifyOnDown : false,
})

function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const {updateSettings} = settingsApi;
  const isKuma = settings.provider === 'uptime-kuma';

  return (
    <>
      <SettingBlock titleForId='uptime-status-provider' title='Provider' moreInfo='Uptime Kuma reads a public status page (no login needed). Healthchecks.io reads the checks of an account through its API.'>
        <select id='uptime-status-provider' value={settings.provider} onChange={e => updateSettings({
          ...settings, provider: e.target.value === 'healthchecks' ? 'healthchecks' : 'uptime-kuma'
        })}>
          <option value='uptime-kuma'>Uptime Kuma</option>
          <option value='healthchecks'>Healthchecks.io</option>
        </select>
      </SettingBlock>
      <SettingBlock titleForId='uptime-status-baseurl' title='Server URL' moreInfo={isKuma
        ? 'Base URL of the Uptime Kuma server, e.g. http://localhost:3001.'
        : `Leave empty for ${healthchecksDefaultUrl}, or enter the URL of a self-hosted Healthchecks instance.`}>
        <input id='uptime-status-baseurl' type='text' value={settings.baseUrl}
          placeholder={isKuma ? 'http://localhost:3001' : healthchecksDefaultUrl}
          onChange={e => updateSettings({ ...settings, baseUrl: e.target.value.trim() })} />
      </SettingBlock>
      {isKuma && (
        <SettingBlock titleForId='uptime-status-slug' title='Status Page Slug' moreInfo='The slug of a published status page: the last part of its URL, http://host:3001/status/<slug>.'>
          <input id='uptime-status-slug' type='text' value={settings.slug} placeholder='default'
            onChange={e => updateSettings({ ...settings, slug: e.target.value.trim() })} />
        </SettingBlock>
      )}
      {!isKuma && (
        <SettingBlock titleForId='uptime-status-apikey' title='API Key' moreInfo='A Healthchecks project API key. A read-only key is enough. Sent as an X-Api-Key header. Encrypted with the OS keychain (safeStorage) when the settings are saved.'>
          <SecretInput id='uptime-status-apikey' value={settings.apiKey}
            onChange={apiKey => updateSettings({ ...settings, apiKey })} />
        </SettingBlock>
      )}
      <SettingBlock titleForId='uptime-status-refresh' title='Refresh Every (seconds)' moreInfo='How often to re-fetch the checks. Minimum 5 seconds.'>
        <input id='uptime-status-refresh' type='number' min={5} value={settings.refreshSecs}
          onChange={e => updateSettings({ ...settings, refreshSecs: Math.max(5, Number.parseInt(e.target.value) || 60) })} />
      </SettingBlock>
      <SettingBlock titleForId='uptime-status-notify' title='Notify on Down' moreInfo='Show a desktop notification when a check goes from up (or grace/paused) to down. Nothing is shown for checks that are already down when the widget first loads.'>
        <label>
          <input id='uptime-status-notify' type='checkbox' checked={settings.notifyOnDown}
            onChange={e => updateSettings({ ...settings, notifyOnDown: e.target.checked })} />
          {' Show a desktop notification when a check goes down'}
        </label>
      </SettingBlock>
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
