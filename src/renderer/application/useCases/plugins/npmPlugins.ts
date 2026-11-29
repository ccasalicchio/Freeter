/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginNpmResult, PluginProvider } from '@/application/interfaces/pluginProvider';
import { RefreshPluginsUseCase } from '@/application/useCases/plugins/refreshPlugins';

type Deps = {
  pluginProvider: PluginProvider;
  refreshPluginsUseCase: RefreshPluginsUseCase;
}

/** What the Settings > Plugins npm actions show: the outcome, as text. */
export type NpmPluginActionResult = { ok: boolean; message: string };

async function apply(res: Promise<PluginNpmResult>, refreshPluginsUseCase: RefreshPluginsUseCase): Promise<NpmPluginActionResult> {
  let r: PluginNpmResult;
  try {
    r = await res;
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'failed' };
  }
  if (!r.ok) {
    return { ok: false, message: r.error };
  }
  await refreshPluginsUseCase(r.list);
  return { ok: true, message: r.message };
}

/**
 * Installs a plugin from npm. Main downloads, verifies and extracts it; the
 * result is a disabled plugin, so the usual consent applies when it is enabled.
 */
export function createInstallPluginFromNpmUseCase({ pluginProvider, refreshPluginsUseCase }: Deps) {
  return (name: string, version: string) => apply(pluginProvider.npmInstall(name.trim(), version.trim()), refreshPluginsUseCase);
}

/**
 * Re-downloads an npm-installed plugin: the latest, or the exact newer
 * `version` the user typed. Main never downgrades; the new code needs re-approval.
 */
export function createUpdateNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase }: Deps) {
  return (typeId: string, version = '') => apply(pluginProvider.npmUpdate(typeId, version.trim()), refreshPluginsUseCase);
}

/** Deletes an npm-installed plugin and its approval (main asks the user first). */
export function createUninstallNpmPluginUseCase({ pluginProvider, refreshPluginsUseCase }: Deps) {
  return (typeId: string) => apply(pluginProvider.npmUninstall(typeId), refreshPluginsUseCase);
}

export type InstallPluginFromNpmUseCase = ReturnType<typeof createInstallPluginFromNpmUseCase>;
export type UpdateNpmPluginUseCase = ReturnType<typeof createUpdateNpmPluginUseCase>;
export type UninstallNpmPluginUseCase = ReturnType<typeof createUninstallNpmPluginUseCase>;
