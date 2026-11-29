/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginProvider } from '@/application/interfaces/pluginProvider';
import { ShellProvider } from '@/application/interfaces/shellProvider';

type Deps = {
  pluginProvider: PluginProvider;
  shellProvider: ShellProvider;
}

/** Opens <freeter data>/plugins in the OS file manager (creating it first). */
export function createOpenPluginsFolderUseCase({ pluginProvider, shellProvider }: Deps) {
  return async () => {
    const dir = await pluginProvider.getPluginsDir();
    await shellProvider.openPath(dir);
  }
}

export type OpenPluginsFolderUseCase = ReturnType<typeof createOpenPluginsFolderUseCase>;
