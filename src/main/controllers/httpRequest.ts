/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import { ipcHttpRequestChannel, IpcHttpRequestArgs, IpcHttpRequestRes } from '@common/ipc/channels';
import { performHttpRequest } from '@/infra/httpRequest/httpRequest';

export function createHttpRequestControllers(): [
  Controller<IpcHttpRequestArgs, IpcHttpRequestRes>,
] {
  return [{
    channel: ipcHttpRequestChannel,
    handle: async (_event, config) => performHttpRequest(config)
  }]
}
