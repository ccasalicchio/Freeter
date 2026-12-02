/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ApplicationSettingsViewModelHook } from '@/ui/components/applicationSettings/applicationSettingsViewModel';
import clsx from 'clsx';
import styles from './applicationSettings.module.scss';
import settingsScreenStyles from '@/ui/components/basic/settingsScreen/settingsScreen.module.scss'
import { SettingsScreen } from '@/ui/components/basic/settingsScreen/settingsScreen';
import { SettingBlock } from '@/widgets/appModules';
import { memo, useState } from 'react';
import { convertBoolToStr, convertStrToBool } from '@/base/convTypes';
import { describeNpmProvenance, describeNpmSignature, PluginStatus } from '@common/base/plugin';
import { PluginCatalogueEntry, pluginCatalogueLimits } from '@common/base/pluginCatalogue';

type Deps = {
  useApplicationSettingsViewModel: ApplicationSettingsViewModelHook;
}

type SettingsTab = 'general' | 'appearance' | 'shortcuts' | 'backup' | 'ai' | 'plugins';

const pluginStatusText: Record<PluginStatus, string> = {
  disabled: 'Disabled',
  enabled: 'Enabled',
  changed: 'Changed since approval: disabled until you enable it again',
  invalid: 'Invalid',
};

const themeOverrideVars: { key: string; name: string }[] = [
  { key: 'background', name: 'Background' },
  { key: 'componentBackground', name: 'Component Background' },
  { key: 'componentColor', name: 'Text Color' },
  { key: 'primary', name: 'Accent Color' },
  { key: 'buttonBackground', name: 'Button Background' },
  { key: 'buttonColor', name: 'Button Text' },
];

function colorInputValue(val: string | undefined): string {
  return (val && /^#[0-9a-fA-F]{6}/.test(val)) ? val.slice(0, 7) : '#000000';
}

export function createApplicationSettingsComponent({
  useApplicationSettingsViewModel,
}: Deps) {
  function ApplicationSettings() {
    const [tab, setTab] = useState<SettingsTab>('general');

    const {
      appConfig,
      appVersion,
      plugins,
      onInstallPluginFromNpm,
      onUpdateNpmPlugin,
      onUninstallNpmPlugin,
      onSearchPluginCatalogue,
      onOpenPluginCatalogueLink,
      pluginUpdates,
      onPluginEnabledChange,
      onReloadPluginsClick,
      onOpenPluginsFolderClick,
      mcpWslSetupText,
      onCopyMcpWslSetupClick,
      includePrereleases,
      updateChecking,
      updateStatusText,
      onCheckForUpdatesClick,
      hotkeyOptions,
      updateSettings,
      onOkClickHandler,
      onCancelClickHandler,
      browseDir,
      uiThemeOptions,
      inactiveAfterOptions,
      activateOnProjectSwitchOptions
    } = useApplicationSettingsViewModel();

    // Install from npm: a small inline form (native dialogs have no text input)
    const [npmFormOpen, setNpmFormOpen] = useState(false);
    const [wslSetupCopied, setWslSetupCopied] = useState(false);
    const [npmName, setNpmName] = useState('');
    const [npmVersion, setNpmVersion] = useState('');
    const [npmBusy, setNpmBusy] = useState(false);
    const [npmStatus, setNpmStatus] = useState<{ ok: boolean; message: string } | null>(null);
    // per npm plugin: the exact version to update to ('' = latest)
    const [updateVersions, setUpdateVersions] = useState<Record<string, string>>({});
    const runNpm = async (action: () => Promise<{ ok: boolean; message: string }>, busyText: string) => {
      setNpmBusy(true);
      setNpmStatus({ ok: true, message: busyText });
      const res = await action();
      setNpmBusy(false);
      setNpmStatus(res.message ? res : null);
      return res;
    };

    // Browse plugins: npm search results (untrusted text, rendered as text only)
    const [catalogueOpen, setCatalogueOpen] = useState(false);
    const [catalogueQuery, setCatalogueQuery] = useState('');
    const [catalogueBusy, setCatalogueBusy] = useState(false);
    const [catalogueError, setCatalogueError] = useState<string | null>(null);
    const [catalogue, setCatalogue] = useState<{ query: string; entries: PluginCatalogueEntry[]; total: number; next: number } | null>(null);
    const searchCatalogue = async (query: string, from: number) => {
      setCatalogueBusy(true);
      setCatalogueError(null);
      const res = await onSearchPluginCatalogue(query, from);
      setCatalogueBusy(false);
      if (!res.ok) {
        setCatalogueError(res.message);
        return;
      }
      setCatalogue(prev => ({
        query,
        entries: from > 0 && prev ? [...prev.entries, ...res.page.entries.filter(e => !prev.entries.some(x => x.name === e.name))] : res.page.entries,
        total: res.page.total,
        next: res.page.from + pluginCatalogueLimits.pageSize,
      }));
    };

    if (!appConfig) {
      return null;
    }

    const tabs: { id: SettingsTab; name: string }[] = [
      { id: 'general', name: 'General' },
      { id: 'appearance', name: 'Appearance' },
      { id: 'shortcuts', name: 'Shortcuts' },
      { id: 'backup', name: 'Backup' },
      { id: 'ai', name: 'AI / MCP' },
      { id: 'plugins', name: 'Plugins' },
    ];

    return (<SettingsScreen title='Application Settings' onOkClick={onOkClickHandler} onCancelClick={onCancelClickHandler}>
      <div className={clsx(settingsScreenStyles['settings-screen-panel'], styles['settings-editor'])}>
        <div className={styles['settings-tabs']} role='tablist'>
          {tabs.map(t => (
            <button
              key={t.id}
              role='tab'
              aria-selected={tab === t.id}
              className={clsx(styles['settings-tab'], tab === t.id && styles['is-active'])}
              onClick={() => setTab(t.id)}
            >{t.name}{t.id === 'plugins' && pluginUpdates.size > 0 && <span
              className={styles['settings-tab-badge']}
              data-testid='plugins-update-count'
              aria-label={`${pluginUpdates.size} plugin update${pluginUpdates.size === 1 ? '' : 's'} available`}
            >{pluginUpdates.size}</span>}</button>
          ))}
        </div>

        <div className={clsx(styles['settings-tab-panel'], tab === 'general' && styles['is-active'])}>
          <SettingBlock
            titleForId='main-hot-key'
            title='Hotkey Combination'
            moreInfo='Hotkey enables you to bring Freeter to the front of the screen by pressing the specified key
                      combination.'
          >
            <select id="main-hot-key" value={appConfig.mainHotkey} onChange={e => updateSettings({
              ...appConfig,
              mainHotkey: e.target.value
            })}>
              {hotkeyOptions.map(item=>(
                <option key={item.value} value={item.value}>{item.caption}</option>
              ))}
            </select>
          </SettingBlock>

          <SettingBlock
            titleForId='launch-at-startup'
            title='Launch At Startup'
            moreInfo='Start Freeter automatically when you log into your computer.'
          >
            <div>
              <label>
                <input type='checkbox' id='launch-at-startup' checked={appConfig.launchAtStartup} onChange={_ => updateSettings({
                  ...appConfig,
                  launchAtStartup: !appConfig.launchAtStartup
                })} />
                {' Start Freeter when I log in'}
              </label>
            </div>
          </SettingBlock>

          <SettingBlock
            titleForId='reopen-windows-on-startup'
            title='Windows'
            moreInfo='When Freeter starts, reopen the project windows that were open when you quit it. A window you close yourself is not reopened.'
          >
            <div>
              <label>
                <input type='checkbox' id='reopen-windows-on-startup' checked={appConfig.reopenWindowsOnStartup} onChange={_ => updateSettings({
                  ...appConfig,
                  reopenWindowsOnStartup: !appConfig.reopenWindowsOnStartup
                })} />
                {' Reopen windows on startup'}
              </label>
            </div>
          </SettingBlock>

          <SettingBlock
            titleForId='shelf-show-names'
            title='Shelf'
            moreInfo='Show the widget names on the Shelf buttons in the top bar. When off, a button with an icon (set under Icon in the widget settings) shows only the icon, and its name appears when you point at it. Buttons without an icon always show their name.'
          >
            <div>
              <label>
                <input type='checkbox' id='shelf-show-names' checked={appConfig.shelfShowNames !== false} onChange={_ => updateSettings({
                  ...appConfig,
                  shelfShowNames: appConfig.shelfShowNames === false
                })} />
                {' Show widget names on Shelf buttons'}
              </label>
            </div>
          </SettingBlock>

          <SettingBlock
            titleForId='updates-check-automatically'
            title='Updates'
            moreInfo={`Freeter checks GitHub Releases for a newer version on startup and every 6 hours, and shows a notice when one is out. Nothing is downloaded or installed automatically: Download opens the release page, and you run the installer yourself. You have ${appVersion}. "Check plugins for updates" also asks the npm registry, shortly after start and every 12 hours, whether the plugins you installed from npm have a newer version, and shows it in Settings > Plugins; it never installs anything (use the plugin's Update button).`}
          >
            <div>
              <label>
                <input type='checkbox' id='updates-check-automatically' checked={appConfig.updates.checkAutomatically} onChange={_ => updateSettings({
                  ...appConfig,
                  updates: { ...appConfig.updates, checkAutomatically: !appConfig.updates.checkAutomatically }
                })} />
                {' Check for updates automatically'}
              </label>
            </div>
            <div>
              <label>
                <input type='checkbox' id='updates-check-plugins' checked={appConfig.updates.checkPlugins !== false} onChange={_ => updateSettings({
                  ...appConfig,
                  updates: { ...appConfig.updates, checkPlugins: appConfig.updates.checkPlugins === false }
                })} />
                {' Check plugins for updates'}
              </label>
            </div>
            <SettingBlock
              titleForId='updates-channel'
              title='Update channel'
              moreInfo='Pre-releases are alpha/beta builds. By default pre-releases are included while you run a pre-release, and only stable releases otherwise.'
            >
              <select id='updates-channel' value={includePrereleases ? 'prerelease' : 'stable'} onChange={e => updateSettings({
                ...appConfig,
                updates: { ...appConfig.updates, includePrereleases: e.target.value === 'prerelease' }
              })}>
                <option value='stable'>Stable</option>
                <option value='prerelease'>Include pre-releases</option>
              </select>
            </SettingBlock>
            <div>
              <button onClick={onCheckForUpdatesClick} disabled={updateChecking}>Check now</button>
              {' '}
              <span role='status' data-testid='update-check-status'>{updateStatusText}</span>
            </div>
          </SettingBlock>

          <SettingBlock
            title='Memory Saver'
            moreInfo='Freeter frees up memory from inactive workflows.
                      This gives active workflows more computer resources and keeps Freeter
                      fast. Your inactive workflows automatically become active again when
                      you go back to them.'
          >
            <SettingBlock
              titleForId='mem-saver-inactive'
              title='Workflow becomes inactive after'
              moreInfo='This setting defines when workflows become inactive.'
            >
              <select id="mem-saver-inactive" value={appConfig.memSaver.workflowInactiveAfter} onChange={e => updateSettings({
                ...appConfig,
                memSaver: {
                  ...appConfig.memSaver,
                  workflowInactiveAfter: Number.parseInt(e.target.value)
                }
              })}>
                {inactiveAfterOptions.map(item=>(
                  <option key={item.val} value={item.val}>{item.name}</option>
                ))}
              </select>
            </SettingBlock>
            <SettingBlock
              titleForId='mem-saver-activate-on-project'
              title='Activate all workflows when switching project'
              moreInfo='When turned on, switching to a project will activate all of its workflows.'
            >
              <select id="mem-saver-activate-on-project" value={convertBoolToStr(appConfig.memSaver.activateWorkflowsOnProjectSwitch)} onChange={e => updateSettings({
                ...appConfig,
                memSaver: {
                  ...appConfig.memSaver,
                  activateWorkflowsOnProjectSwitch: convertStrToBool(e.target.value)
                }
              })}>
                {activateOnProjectSwitchOptions.map(item=>(
                  <option key={convertBoolToStr(item.val)} value={convertBoolToStr(item.val)}>{item.name}</option>
                ))}
              </select>
            </SettingBlock>
          </SettingBlock>
        </div>

        <div className={clsx(styles['settings-tab-panel'], tab === 'appearance' && styles['is-active'])}>
          <SettingBlock
            titleForId='ui-theme'
            title='User Interface Theme'
            moreInfo='The interface theme defines the appearance of all visual elements of the user interface.'
          >
            <select id="ui-theme" value={appConfig.uiTheme} onChange={e => updateSettings({
              ...appConfig,
              uiTheme: e.target.value
            })}>
              {uiThemeOptions.map(item=>(
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </SettingBlock>

          <SettingBlock
            title='Theme Editor'
            moreInfo='Override individual colors of the selected theme. Cleared overrides fall back to the theme defaults.'
          >
            {themeOverrideVars.map(v => (
              <div key={v.key} className={styles['theme-override-row']}>
                <input
                  type='color'
                  id={`theme-override-${v.key}`}
                  value={colorInputValue(appConfig.themeOverrides[v.key])}
                  onChange={e => updateSettings({
                    ...appConfig,
                    themeOverrides: { ...appConfig.themeOverrides, [v.key]: e.target.value }
                  })}
                />
                <label htmlFor={`theme-override-${v.key}`}>{v.name}{appConfig.themeOverrides[v.key] ? '' : ' (theme default)'}</label>
                {appConfig.themeOverrides[v.key] && (
                  <button onClick={() => {
                    const rest = { ...appConfig.themeOverrides };
                    delete rest[v.key];
                    updateSettings({ ...appConfig, themeOverrides: rest });
                  }}>Reset</button>
                )}
              </div>
            ))}
          </SettingBlock>
        </div>


        <div className={clsx(styles['settings-tab-panel'], tab === 'shortcuts' && styles['is-active'])}>
          <SettingBlock
            titleForId='shortcut-project'
            title='Switch Project'
            moreInfo='Keyboard shortcut for switching to projects 1-9.'
          >
            <select id='shortcut-project' value={appConfig.shortcuts.projectSwitch} onChange={e => updateSettings({
              ...appConfig,
              shortcuts: { ...appConfig.shortcuts, projectSwitch: (e.target.value === 'ctrl+shift' || e.target.value === 'off') ? e.target.value : 'ctrl' }
            })}>
              <option value='ctrl'>Ctrl/Cmd + 1..9</option>
              <option value='ctrl+shift'>Ctrl/Cmd + Shift + 1..9</option>
              <option value='off'>Disabled</option>
            </select>
          </SettingBlock>
          <SettingBlock
            titleForId='shortcut-workflow'
            title='Switch Workflow'
            moreInfo='Keyboard shortcut for switching to workflows 1-9 of the current project.'
          >
            <select id='shortcut-workflow' value={appConfig.shortcuts.workflowSwitch} onChange={e => updateSettings({
              ...appConfig,
              shortcuts: { ...appConfig.shortcuts, workflowSwitch: (e.target.value === 'alt+shift' || e.target.value === 'off') ? e.target.value : 'alt' }
            })}>
              <option value='alt'>Alt + 1..9</option>
              <option value='alt+shift'>Alt + Shift + 1..9</option>
              <option value='off'>Disabled</option>
            </select>
          </SettingBlock>
          <SettingBlock
            titleForId='shortcut-edit'
            title='Toggle Edit Mode'
          >
            <select id='shortcut-edit' value={appConfig.shortcuts.editModeToggle} onChange={e => updateSettings({
              ...appConfig,
              shortcuts: { ...appConfig.shortcuts, editModeToggle: e.target.value === 'off' ? 'off' : 'ctrl+e' }
            })}>
              <option value='ctrl+e'>Ctrl/Cmd + E</option>
              <option value='off'>Disabled</option>
            </select>
          </SettingBlock>
        </div>
        <div className={clsx(styles['settings-tab-panel'], tab === 'backup' && styles['is-active'])}>
          <SettingBlock
            titleForId='auto-backup-enabled'
            title='Automatic Backups'
            moreInfo='When enabled, Freeter writes a daily backup of your profile (projects, workflows, widgets and their data) to the folder below.'
          >
            <div>
              <label>
                <input type='checkbox' id='auto-backup-enabled' checked={appConfig.autoBackup.enabled} onChange={_ => updateSettings({
                  ...appConfig,
                  autoBackup: { ...appConfig.autoBackup, enabled: !appConfig.autoBackup.enabled }
                })} />
                {' Enable daily backups'}
              </label>
            </div>
          </SettingBlock>
          <SettingBlock
            titleForId='auto-backup-folder'
            title='Backup Folder'
            moreInfo='Full path of the folder to store backups in (e.g. a synced cloud folder).'
          >
            <input
              type='text'
              id='auto-backup-folder'
              value={appConfig.autoBackup.folder}
              placeholder='e.g. C:\Users\me\Box\FreeterBackups'
              onChange={e => updateSettings({
                ...appConfig,
                autoBackup: { ...appConfig.autoBackup, folder: e.target.value }
              })}
            />
            <button onClick={async () => {
              const dir = await browseDir();
              if (dir) {
                updateSettings({ ...appConfig, autoBackup: { ...appConfig.autoBackup, folder: dir } });
              }
            }}>Browse…</button>
          </SettingBlock>
          <SettingBlock
            titleForId='auto-backup-on-close'
            title='Back Up On Close'
            moreInfo='Also write a backup every time the app closes.'
          >
            <div>
              <label>
                <input type='checkbox' id='auto-backup-on-close' checked={appConfig.autoBackup.onClose} onChange={_ => updateSettings({
                  ...appConfig,
                  autoBackup: { ...appConfig.autoBackup, onClose: !appConfig.autoBackup.onClose }
                })} />
                {' Back up when the app closes'}
              </label>
            </div>
          </SettingBlock>
        </div>

        <div className={clsx(styles['settings-tab-panel'], tab === 'ai' && styles['is-active'])}>
          <SettingBlock
            titleForId='mcp-enabled'
            title='MCP Server'
            moreInfo='Expose a local MCP endpoint so AI assistants (Claude Code, Claude Desktop, and other MCP clients) can read and update your projects, notes and to-dos. The server only listens on this computer (127.0.0.1) and requires the token below.'
          >
            <div>
              <label>
                <input type='checkbox' id='mcp-enabled' checked={appConfig.mcp.enabled} onChange={_ => updateSettings({
                  ...appConfig,
                  mcp: {
                    ...appConfig.mcp,
                    enabled: !appConfig.mcp.enabled,
                    token: appConfig.mcp.token || crypto.randomUUID()
                  }
                })} />
                {' Enable the MCP server'}
              </label>
            </div>
          </SettingBlock>
          <SettingBlock
            titleForId='mcp-allow-external'
            title='Allow WSL / Network Connections'
            moreInfo='By default the MCP server only accepts connections from this computer (127.0.0.1). Enable this to accept token-authenticated connections from WSL or other devices on your network. Keep the access token secret.'
          >
            <div>
              <label>
                <input type='checkbox' id='mcp-allow-external' checked={appConfig.mcp.allowExternal} onChange={_ => updateSettings({
                  ...appConfig,
                  mcp: { ...appConfig.mcp, allowExternal: !appConfig.mcp.allowExternal }
                })} />
                {' Accept connections from WSL and the local network'}
              </label>
            </div>
          </SettingBlock>
          <SettingBlock
            titleForId='mcp-allow-actions'
            title='Allow AI to Trigger Actions'
            moreInfo='Let MCP clients make things happen outside Freeter: fire a Webhook Button, open a Link Opener in your default browser, or show a desktop notification. Off by default. (Taking a backup is always allowed: it only adds a new file to your backup folder.) Every action uses only what the widget already has saved; the AI cannot supply URLs or commands. Commander widgets are never run.'
          >
            <div>
              <label>
                <input type='checkbox' id='mcp-allow-actions' checked={!!appConfig.mcp.allowActions} onChange={_ => updateSettings({
                  ...appConfig,
                  mcp: { ...appConfig.mcp, allowActions: !appConfig.mcp.allowActions }
                })} />
                {' Allow AI to trigger actions'}
              </label>
            </div>
          </SettingBlock>
          <SettingBlock
            titleForId='mcp-port'
            title='Port'
          >
            <input type='number' id='mcp-port' value={appConfig.mcp.port} onChange={e => updateSettings({
              ...appConfig,
              mcp: { ...appConfig.mcp, port: Number.parseInt(e.target.value) || 39587 }
            })} />
          </SettingBlock>
          <SettingBlock
            titleForId='mcp-token'
            title='Access Token'
            moreInfo='Clients must send this as a Bearer token. Regenerate to revoke access.'
          >
            <input type='text' id='mcp-token' readOnly value={appConfig.mcp.token} placeholder='(generated when enabled)' />
            <button onClick={() => updateSettings({
              ...appConfig,
              mcp: { ...appConfig.mcp, token: crypto.randomUUID() }
            })}>Regenerate</button>
          </SettingBlock>
          <SettingBlock
            title='Client Configuration'
            moreInfo='Add this to your MCP client. For Claude Code: claude mcp add freeter --transport http http://127.0.0.1:PORT/mcp --header "Authorization: Bearer TOKEN" (replace PORT and TOKEN).'
          >
            <textarea readOnly rows={6} value={JSON.stringify({
              mcpServers: {
                freeter: {
                  type: 'http',
                  url: `http://127.0.0.1:${appConfig.mcp.port}/mcp`,
                  headers: { Authorization: `Bearer ${appConfig.mcp.token || '<enable to generate token>'}` }
                }
              }
            }, null, 2)} />
          </SettingBlock>
          <SettingBlock
            titleForId='mcp-wsl-setup'
            title='Connecting from WSL'
            moreInfo='WSL runs on its own network, so an MCP client in WSL cannot reach 127.0.0.1 of Windows by default. These are the steps (Freeter does not run any of them): mirrored networking if your Windows has it, or else allowing connections from WSL plus a firewall rule for the WSL network only.'
          >
            <textarea id='mcp-wsl-setup' readOnly rows={12} value={mcpWslSetupText} />
            <div>
              <button onClick={() => {
                void onCopyMcpWslSetupClick().then(() => setWslSetupCopied(true), () => setWslSetupCopied(false));
              }}>Copy WSL Setup</button>
              {wslSetupCopied && <span role='status'>{' Copied.'}</span>}
            </div>
          </SettingBlock>
        </div>
        <div className={clsx(styles['settings-tab-panel'], tab === 'plugins' && styles['is-active'])}>
          <SettingBlock
            title='Widget Plugins'
            moreInfo='A plugin is a folder with a package.json (freeterPlugin: true) in the plugins folder. Plugins are disabled until you enable them here. Enabling or disabling a plugin applies at once.'
          >
            <p className={styles['plugins-warning']}>
              {'Plugins are third-party code. Freeter runs each plugin in a sandbox where it can read its own widget settings and store data for its own widgets, but can\'t access files, programs, other widgets or saved secrets. It can make web requests only to the sites listed for it below (Freeter sends them, without your cookies or saved secrets). The sandbox can\'t rule out every way of sending data out (such as WebRTC), so only enable plugins from authors you trust. A plugin whose files change is disabled again until you re-approve it.'}
            </p>
            <div className={styles['plugins-actions']}>
              <button onClick={onOpenPluginsFolderClick}>Open Plugins Folder</button>
              <button onClick={onReloadPluginsClick}>Reload Plugins</button>
              <button onClick={() => setNpmFormOpen(!npmFormOpen)} aria-expanded={npmFormOpen}>Install from npm…</button>
              <button onClick={() => setCatalogueOpen(!catalogueOpen)} aria-expanded={catalogueOpen}>Browse plugins…</button>
            </div>
            {catalogueOpen && <div className={styles['plugins-catalogue']} data-testid='plugin-catalogue'>
              <form
                className={styles['plugins-npm-form']}
                role='search'
                aria-label='Browse plugins'
                onSubmit={e => {
                  e.preventDefault();
                  if (!catalogueBusy) {
                    void searchCatalogue(catalogueQuery, 0);
                  }
                }}
              >
                <label>{'Search npm plugins'}<input
                  type='search'
                  value={catalogueQuery}
                  placeholder='e.g. clock'
                  spellCheck={false}
                  maxLength={pluginCatalogueLimits.maxQueryLength}
                  onChange={e => setCatalogueQuery(e.target.value)}
                /></label>
                <button type='submit' disabled={catalogueBusy}>Search</button>
              </form>
              <p className={styles['plugins-warning']}>
                {'Lists npm packages that have the freeter-plugin keyword. Anyone can publish one: the list is not a review or a recommendation. Installing a plugin from here is the same as Install from npm: it is checked against the registry\'s signature and sha512 and installed disabled.'}
              </p>
              <p role='status' className={clsx(catalogueError && styles['plugins-error'])} data-testid='plugin-catalogue-status'>
                {catalogueBusy
                  ? 'Searching…'
                  : catalogueError ?? (catalogue
                    ? (catalogue.entries.length === 0 ? 'No plugins found.' : `Showing ${catalogue.entries.length} of ${catalogue.total} plugin${catalogue.total === 1 ? '' : 's'}.`)
                    : '')}
              </p>
              {catalogue && catalogue.entries.length > 0 && <ul className={styles['plugins-catalogue-list']} aria-label='Plugin search results'>
                {catalogue.entries.map(entry => {
                  const installed = plugins.some(p => p.npm?.name === entry.name);
                  return <li key={entry.name} className={styles['plugins-catalogue-item']} data-testid='plugin-catalogue-item'>
                    <div><strong>{entry.name}</strong>{` ${entry.version}`}</div>
                    {entry.description && <div>{entry.description}</div>}
                    <div>{`Published by ${entry.publisher || 'unknown'}${entry.date ? ` on ${entry.date.slice(0, 10)}` : ''}`}</div>
                    <div className={styles['plugins-item-actions']}>
                      <button
                        disabled={npmBusy || installed}
                        aria-label={`Install ${entry.name}`}
                        onClick={() => void runNpm(() => onInstallPluginFromNpm(entry.name, entry.version), `Installing ${entry.name}…`)}
                      >{installed ? 'Installed' : 'Install'}</button>
                      <button aria-label={`Open the npm page of ${entry.name}`} onClick={() => onOpenPluginCatalogueLink(entry, entry.npmUrl)}>npm</button>
                      {entry.repositoryUrl && <button
                        aria-label={`Open the repository of ${entry.name}`}
                        title={entry.repositoryUrl}
                        onClick={() => onOpenPluginCatalogueLink(entry, entry.repositoryUrl!)}
                      >Repository</button>}
                    </div>
                  </li>;
                })}
              </ul>}
              {catalogue && catalogue.next < catalogue.total && catalogue.next <= pluginCatalogueLimits.maxFrom && <button
                disabled={catalogueBusy}
                onClick={() => void searchCatalogue(catalogue.query, catalogue.next)}
              >More results</button>}
            </div>}
            {npmFormOpen && <form
              className={styles['plugins-npm-form']}
              aria-label='Install from npm'
              onSubmit={e => {
                e.preventDefault();
                if (npmName.trim() && !npmBusy) {
                  void runNpm(() => onInstallPluginFromNpm(npmName, npmVersion), `Installing ${npmName.trim()}…`).then(res => {
                    if (res.ok) {
                      setNpmName('');
                      setNpmVersion('');
                    }
                  });
                }
              }}
            >
              <label>{'npm package'}<input type='text' value={npmName} placeholder='freeter-plugin-example' spellCheck={false} onChange={e => setNpmName(e.target.value)} /></label>
              <label>{'Version (optional)'}<input type='text' value={npmVersion} placeholder='latest' spellCheck={false} onChange={e => setNpmVersion(e.target.value)} /></label>
              <button type='submit' disabled={npmBusy || !npmName.trim()}>Install</button>
            </form>}
            {npmFormOpen && <p className={styles['plugins-warning']}>
              {'Freeter downloads the package from the npm registry, checks it against the registry\'s sha512, and installs only its package.json and its one bundle: no install scripts, no dependencies. npm packages are trust-on-install, so check the package and its publisher. The plugin is installed disabled.'}
            </p>}
            {npmStatus && <p role='status' className={clsx(!npmStatus.ok && styles['plugins-error'])} data-testid='plugin-npm-status'>{npmStatus.message}</p>}
          </SettingBlock>
          {plugins.length === 0
            ? <p>{'No plugins found. Copy a plugin folder into the plugins folder, then click Reload Plugins.'}</p>
            : <ul className={styles['plugins-list']} aria-label='Plugins'>
              {plugins.map(p => {
                const m = p.manifest;
                const label = m?.widgetName ?? p.dir;
                return <li key={p.dir} className={styles['plugins-item']} data-testid='plugin-item'>
                  <div>
                    <strong>{label}</strong>
                    {m && <span>{` ${m.name} ${m.version}`}</span>}
                    {' — '}<span>{pluginStatusText[p.status]}</span>
                  </div>
                  {m && (m.widgetDescription || m.description) && <div>{m.widgetDescription || m.description}</div>}
                  <div className={styles['plugins-path']}>{p.path}</div>
                  {m && <div data-testid='plugin-web-access'>{m.httpAllowedOrigins.length === 0
                    ? 'Web access: none'
                    : `Web access: ${m.httpAllowedOrigins.join(', ')}`}</div>}
                  {p.npm && <div>{`From npm: ${p.npm.name} ${p.npm.version}, published by ${p.npm.publisher || 'unknown'}`}</div>}
                  {p.npm && <div data-testid='plugin-npm-signature'>{describeNpmSignature(p.npm)}</div>}
                  {p.npm && <div data-testid='plugin-provenance'>{describeNpmProvenance(p.npm.provenance)}</div>}
                  {pluginUpdates.get(p.dir) && <div className={styles['plugins-update']} data-testid='plugin-update-available'>
                    {`Update available: ${pluginUpdates.get(p.dir)!.current} → ${pluginUpdates.get(p.dir)!.latest}`}
                  </div>}
                  {p.npm?.previousPublisher !== undefined && p.npm.previousPublisher !== p.npm.publisher && <div className={styles['plugins-error']} data-testid='plugin-publisher-changed'>
                    {`⚠ Publisher changed from ${p.npm.previousPublisher || 'unknown'} to ${p.npm.publisher || 'unknown'} — this can mean the package was taken over.`}
                  </div>}
                  {p.npm && m && <div className={styles['plugins-item-actions']}>
                    <input
                      type='text'
                      aria-label={`Update version for ${label}`}
                      placeholder='latest'
                      spellCheck={false}
                      size={10}
                      value={updateVersions[m.typeId] ?? ''}
                      onChange={e => setUpdateVersions({ ...updateVersions, [m.typeId]: e.target.value })}
                    />
                    <button
                      disabled={npmBusy}
                      aria-label={`Update plugin ${label}`}
                      onClick={() => void runNpm(() => onUpdateNpmPlugin(m.typeId, updateVersions[m.typeId] ?? ''), `Updating ${p.npm?.name}…`)}
                    >Update</button>
                    <button disabled={npmBusy} aria-label={`Uninstall plugin ${label}`} onClick={() => void runNpm(() => onUninstallNpmPlugin(m.typeId), `Uninstalling ${p.npm?.name}…`)}>Uninstall</button>
                  </div>}
                  {p.error && <div className={styles['plugins-error']}>{p.error}</div>}
                  {m && p.status !== 'invalid' && <label>
                    <input
                      type='checkbox'
                      aria-label={`Enable plugin ${label}`}
                      checked={p.status === 'enabled'}
                      onChange={e => onPluginEnabledChange(m.typeId, e.target.checked)}
                    />
                    {' Enabled'}
                  </label>}
                </li>;
              })}
            </ul>}
        </div>
      </div>
    </SettingsScreen>)
  }

  return memo(ApplicationSettings);
}

export type ApplicationSettingsComponent = ReturnType<typeof createApplicationSettingsComponent>;
