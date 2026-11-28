/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Controller } from '@/controllers/controller';
import {
  IpcIsSnippetCodeMcpWrittenArgs, IpcIsSnippetCodeMcpWrittenRes, ipcIsSnippetCodeMcpWrittenChannel,
  IpcRunSnippetInTerminalArgs, IpcRunSnippetInTerminalRes, ipcRunSnippetInTerminalChannel
} from '@common/ipc/channels';
import { RunSnippetInTerminalUseCase } from '@/application/useCases/snippetRunner/runSnippetInTerminal';

type Deps = {
  runSnippetInTerminalUseCase: RunSnippetInTerminalUseCase;
  /** B007 record lookup of the MCP server (fails closed: true when unsure) */
  isSnippetCodeWrittenByMcp: (widgetId: string, code: string) => Promise<boolean>;
}

/** Code Snippet "Run". Never logs the code. */
export function createSnippetRunnerControllers({
  runSnippetInTerminalUseCase,
  isSnippetCodeWrittenByMcp,
}: Deps): [
    Controller<IpcRunSnippetInTerminalArgs, IpcRunSnippetInTerminalRes>,
    Controller<IpcIsSnippetCodeMcpWrittenArgs, IpcIsSnippetCodeMcpWrittenRes>,
  ] {
  return [{
    channel: ipcRunSnippetInTerminalChannel,
    handle: async (_, code, language, interpreter) => runSnippetInTerminalUseCase(code, language, interpreter)
  }, {
    channel: ipcIsSnippetCodeMcpWrittenChannel,
    handle: async (_, widgetId, code) => {
      if (typeof widgetId !== 'string' || typeof code !== 'string') {
        return true;
      }
      try {
        return await isSnippetCodeWrittenByMcp(widgetId, code);
      } catch {
        return true;
      }
    }
  }]
}
