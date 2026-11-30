/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  ipcPluginsGetDirChannel, IpcPluginsGetDirArgs, IpcPluginsGetDirRes,
  ipcPluginsListChannel, IpcPluginsListArgs, IpcPluginsListRes,
  ipcPluginsSetEnabledChannel, IpcPluginsSetEnabledArgs, IpcPluginsSetEnabledRes,
  ipcPluginsHttpRequestChannel, IpcPluginsHttpRequestArgs, IpcPluginsHttpRequestRes,
  ipcPluginsNpmInstallChannel, IpcPluginsNpmInstallArgs, IpcPluginsNpmInstallRes,
  ipcPluginsNpmUpdateChannel, IpcPluginsNpmUpdateArgs, IpcPluginsNpmUpdateRes,
  ipcPluginsNpmUninstallChannel, IpcPluginsNpmUninstallArgs, IpcPluginsNpmUninstallRes,
  ipcPluginsNpmSearchChannel, IpcPluginsNpmSearchArgs, IpcPluginsNpmSearchRes,
  ipcPluginsUpdatesGetStatusChannel, IpcPluginsUpdatesGetStatusArgs, IpcPluginsUpdatesGetStatusRes,
  IpcPluginsNpmRes,
} from '@common/ipc/channels';
import { PluginProvider } from '@/infra/pluginProvider/pluginProvider';
import { PluginHttpBroker } from '@/infra/pluginProvider/pluginHttp';
import { NpmInstallResult, PluginInstaller } from '@/infra/pluginProvider/pluginInstaller';
import { describeNpmProvenance, describeNpmSignature, PluginInfo, PluginManifest, PluginUpdatesStatus } from '@common/base/plugin';

type Deps = {
  pluginProvider: PluginProvider;
  /** asks the user (native dialog owned by main) to allow running the plugin's code */
  confirmEnable: (info: PluginInfo & { manifest: PluginManifest }) => Promise<boolean>;
  ensureDir: (dir: string) => Promise<void>;
  pluginHttpBroker: PluginHttpBroker;
  pluginInstaller: PluginInstaller;
  /** asks the user (native dialog owned by main) to confirm deleting an npm-installed plugin */
  confirmUninstall: (info: PluginInfo & { manifest: PluginManifest }) => Promise<boolean>;
  /** the last plugin update check (no network) */
  getUpdatesStatus: () => PluginUpdatesStatus | null;
}

async function npmResult(run: () => Promise<NpmInstallResult>): Promise<IpcPluginsNpmRes> {
  try {
    const { list, message } = await run();
    return { ok: true, list, message };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'failed' };
  }
}

export function createPluginControllers({
  pluginProvider,
  confirmEnable,
  ensureDir,
  pluginHttpBroker,
  pluginInstaller,
  confirmUninstall,
  getUpdatesStatus,
}: Deps): [
    Controller<IpcPluginsListArgs, IpcPluginsListRes>,
    Controller<IpcPluginsSetEnabledArgs, IpcPluginsSetEnabledRes>,
    Controller<IpcPluginsGetDirArgs, IpcPluginsGetDirRes>,
    Controller<IpcPluginsHttpRequestArgs, IpcPluginsHttpRequestRes>,
    Controller<IpcPluginsNpmInstallArgs, IpcPluginsNpmInstallRes>,
    Controller<IpcPluginsNpmUpdateArgs, IpcPluginsNpmUpdateRes>,
    Controller<IpcPluginsNpmUninstallArgs, IpcPluginsNpmUninstallRes>,
    Controller<IpcPluginsNpmSearchArgs, IpcPluginsNpmSearchRes>,
    Controller<IpcPluginsUpdatesGetStatusArgs, IpcPluginsUpdatesGetStatusRes>,
  ] {
  return [{
    channel: ipcPluginsListChannel,
    handle: async () => pluginProvider.list()
  }, {
    channel: ipcPluginsSetEnabledChannel,
    handle: async (_event, typeId, enabled) => {
      if (typeof typeId !== 'string' || typeof enabled !== 'boolean') {
        return pluginProvider.list();
      }
      return pluginProvider.setEnabled(typeId, enabled, confirmEnable);
    }
  }, {
    channel: ipcPluginsGetDirChannel,
    handle: async () => {
      await ensureDir(pluginProvider.pluginsDir);
      return pluginProvider.pluginsDir;
    }
  }, {
    channel: ipcPluginsHttpRequestChannel,
    handle: async (_event, typeId, request) => {
      if (typeof typeId !== 'string') {
        return { ok: false, error: 'invalid request' };
      }
      try {
        return { ok: true, response: await pluginHttpBroker.request(typeId, request) };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : 'request failed' };
      }
    }
  }, {
    channel: ipcPluginsNpmInstallChannel,
    handle: async (_event, name, version) => {
      if (typeof name !== 'string' || (version !== undefined && typeof version !== 'string')) {
        return { ok: false, error: 'invalid request' };
      }
      return npmResult(() => pluginInstaller.install(name.trim(), version));
    }
  }, {
    channel: ipcPluginsNpmUpdateChannel,
    handle: async (_event, typeId, version) => {
      if (typeof typeId !== 'string' || (version !== undefined && typeof version !== 'string')) {
        return { ok: false, error: 'invalid request' };
      }
      return npmResult(() => pluginInstaller.update(typeId, version));
    }
  }, {
    channel: ipcPluginsNpmUninstallChannel,
    handle: async (_event, typeId) => {
      if (typeof typeId !== 'string') {
        return { ok: false, error: 'invalid request' };
      }
      return npmResult(() => pluginInstaller.uninstall(typeId, confirmUninstall));
    }
  }, {
    channel: ipcPluginsNpmSearchChannel,
    handle: async (_event, query, from) => {
      if (typeof query !== 'string' || typeof from !== 'number' || query.length > 1000) {
        return { ok: false, error: 'invalid request' };
      }
      try {
        return { ok: true, page: await pluginInstaller.search(query, from) };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : 'search failed' };
      }
    }
  }, {
    channel: ipcPluginsUpdatesGetStatusChannel,
    handle: async () => getUpdatesStatus()
  }]
}

/** The confirmation shown before an npm-installed plugin is deleted. */
export function pluginUninstallMessage(info: PluginInfo & { manifest: PluginManifest }) {
  return {
    title: 'Uninstall Plugin',
    message: `Uninstall the plugin "${info.manifest.widgetName}" (${info.npm?.name ?? info.manifest.name} ${info.manifest.version})?`,
    detail: `Freeter deletes its folder (${info.path}) and its approval. Widgets of this plugin keep their settings and data, `
      + 'and show "Unknown widget type" until you install it again.',
    buttons: ['Uninstall', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  };
}

/** The consent text shown before a plugin is enabled. */
export function pluginConsentMessage(info: PluginInfo & { manifest: PluginManifest }) {
  const m = info.manifest;
  const origins = m.httpAllowedOrigins ?? [];
  const network = origins.length === 0
    ? 'and it can\'t make web requests or load remote content. '
    : 'and it can\'t load remote content. It can send web requests, through Freeter, only to:\n'
      + origins.map(o => `  • ${o}\n`).join('')
      + 'Anything the plugin can see (its widget settings and data) can be sent to these sites. '
      + 'No cookies or saved secrets are sent with these requests.\n\n';
  const npm = info.npm
    ? `Installed from npm: ${info.npm.name} ${info.npm.version}, published by ${info.npm.publisher || 'unknown'}. `
      + 'npm packages are trust-on-install: Freeter checked the download against the registry, not the author.\n'
      + `${describeNpmSignature(info.npm)}.\n`
      + `${describeNpmProvenance(info.npm.provenance)}.\n`
    : '';
  const prev = info.npm?.previousPublisher;
  const publisherWarning = info.npm && prev !== undefined && prev !== info.npm.publisher
    ? `⚠ Publisher changed from ${prev || 'unknown'} to ${info.npm.publisher || 'unknown'} — this can mean the package was taken over.`
    : '';
  return {
    title: 'Enable Plugin',
    // the warning leads the dialog's main (bold) text
    message: publisherWarning
      ? `${publisherWarning}\n\nEnable the plugin "${m.widgetName}" (${m.name} ${m.version}) anyway?`
      : `Enable the plugin "${m.widgetName}" (${m.name} ${m.version})?`,
    detail: (publisherWarning
      ? 'Only enable it if you know why the publisher changed (for example, the project announced a new maintainer).\n\n'
      : '')
      + 'Plugins are third-party code. Freeter runs this plugin in a sandbox: it can read its own widget settings '
      + 'and keep data for its own widgets, but it can\'t access your files, programs, other widgets or saved secrets, '
      + network
      + 'The sandbox can\'t fully rule out every way of sending data out '
      + '(such as WebRTC), so only enable plugins from authors you trust.\n\n'
      + npm
      + `Location: ${info.path}\n`
      + `Code fingerprint (SHA-256): ${info.hash ?? ''}\n\n`
      + 'If the plugin\'s files change, it is disabled again until you re-approve it.',
    buttons: publisherWarning ? ['Enable Anyway', 'Cancel'] : ['Enable', 'Cancel'],
    // declining (Cancel) is the default button, and Esc cancels
    defaultId: 1,
    cancelId: 1,
  };
}
