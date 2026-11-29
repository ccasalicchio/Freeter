/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  ipcPluginsGetDirChannel, IpcPluginsGetDirArgs, IpcPluginsGetDirRes,
  ipcPluginsListChannel, IpcPluginsListArgs, IpcPluginsListRes,
  ipcPluginsSetEnabledChannel, IpcPluginsSetEnabledArgs, IpcPluginsSetEnabledRes,
} from '@common/ipc/channels';
import { PluginProvider } from '@/infra/pluginProvider/pluginProvider';
import { PluginInfo, PluginManifest } from '@common/base/plugin';

type Deps = {
  pluginProvider: PluginProvider;
  /** asks the user (native dialog owned by main) to allow running the plugin's code */
  confirmEnable: (info: PluginInfo & { manifest: PluginManifest }) => Promise<boolean>;
  ensureDir: (dir: string) => Promise<void>;
}

export function createPluginControllers({
  pluginProvider,
  confirmEnable,
  ensureDir,
}: Deps): [
    Controller<IpcPluginsListArgs, IpcPluginsListRes>,
    Controller<IpcPluginsSetEnabledArgs, IpcPluginsSetEnabledRes>,
    Controller<IpcPluginsGetDirArgs, IpcPluginsGetDirRes>,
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
  }]
}

/** The consent text shown before a plugin is enabled. */
export function pluginConsentMessage(info: PluginInfo & { manifest: PluginManifest }) {
  const m = info.manifest;
  return {
    title: 'Enable Plugin',
    message: `Enable the plugin "${m.widgetName}" (${m.name} ${m.version})?`,
    detail: 'Plugins are third-party code. Freeter runs this plugin in a sandbox: it can read its own widget settings '
      + 'and keep data for its own widgets, but it can\'t access your files, programs, other widgets or saved secrets, '
      + 'and it can\'t make web requests or load remote content. The sandbox can\'t fully rule out every way of sending data out '
      + '(such as WebRTC), so only enable plugins from authors you trust.\n\n'
      + `Location: ${info.path}\n`
      + `Code fingerprint (SHA-256): ${info.hash ?? ''}\n\n`
      + 'If the plugin\'s files change, it is disabled again until you re-approve it.',
    buttons: ['Enable', 'Cancel'],
  };
}
