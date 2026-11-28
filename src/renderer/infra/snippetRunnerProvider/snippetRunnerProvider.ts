/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  IpcIsSnippetCodeMcpWrittenArgs, IpcIsSnippetCodeMcpWrittenRes, ipcIsSnippetCodeMcpWrittenChannel,
  IpcRunSnippetInTerminalArgs, IpcRunSnippetInTerminalRes, ipcRunSnippetInTerminalChannel
} from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { SnippetRunnerProvider } from '@/application/interfaces/snippetRunnerProvider';

export function createSnippetRunnerProvider(): SnippetRunnerProvider {
  return {
    runSnippet: async (code, language, interpreter) => electronIpcRenderer.invoke<IpcRunSnippetInTerminalArgs, IpcRunSnippetInTerminalRes>(
      ipcRunSnippetInTerminalChannel,
      code,
      language,
      interpreter
    ),
    isCodeWrittenByMcp: async (widgetId, code) => electronIpcRenderer.invoke<IpcIsSnippetCodeMcpWrittenArgs, IpcIsSnippetCodeMcpWrittenRes>(
      ipcIsSnippetCodeMcpWrittenChannel,
      widgetId,
      code
    )
  }
}
