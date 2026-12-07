/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import { IpcListInstalledBrowsersArgs, ipcListInstalledBrowsersChannel, IpcListInstalledBrowsersRes } from '@common/ipc/channels';
import { ListInstalledBrowsersUseCase } from '@/application/useCases/browsers/listInstalledBrowsers';

type Deps = {
  listInstalledBrowsersUseCase: ListInstalledBrowsersUseCase;
}

export function createBrowsersControllers({ listInstalledBrowsersUseCase }: Deps): [
  Controller<IpcListInstalledBrowsersArgs, IpcListInstalledBrowsersRes>,
] {
  return [{
    channel: ipcListInstalledBrowsersChannel,
    handle: async () => listInstalledBrowsersUseCase()
  }]
}
