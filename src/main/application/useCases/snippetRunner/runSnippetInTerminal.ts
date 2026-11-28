/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ProcessProvider } from '@/application/interfaces/processProvider';
import { SnippetTempFile, SnippetTempFilesProvider } from '@/application/interfaces/snippetTempFilesProvider';
import { ExecCmdLinesInTerminalUseCase } from '@/application/useCases/terminal/execCmdLinesInTerminal';
import { buildSnippetRunCommand } from '@/base/snippetRunner';
import { resolveSnippetInterpreter, RunSnippetResult, snippetFileExtension } from '@common/base/snippetRunner';

interface Deps {
  snippetTempFilesProvider: SnippetTempFilesProvider;
  processProvider: ProcessProvider;
  execCmdLinesInTerminalUseCase: ExecCmdLinesInTerminalUseCase;
}

/**
 * The terminal runs detached and may still be starting the interpreter, so a
 * temp file is not deleted after the launch: each run (and app start) sweeps
 * the files older than this.
 */
export const snippetTempFileMaxAgeMs = 60 * 60 * 1000;

/**
 * Code Snippet "Run": writes the code to a new temp file and runs
 * `<interpreter> <file>` in an OS terminal window through the Commander
 * terminal infra (output shows in that window). The code never enters a
 * command line; see buildSnippetRunCommand for the quoting.
 */
export function createRunSnippetInTerminalUseCase({ snippetTempFilesProvider, processProvider, execCmdLinesInTerminalUseCase }: Deps) {
  return async function runSnippetInTerminalUseCase(code: unknown, language: unknown, interpreter: unknown): Promise<RunSnippetResult> {
    if (typeof code !== 'string' || typeof language !== 'string' || typeof interpreter !== 'string') {
      return { ok: false, error: 'Invalid arguments.' };
    }
    if (code.trim() === '') {
      return { ok: false, error: 'The snippet is empty.' };
    }
    const os = processProvider.getProcessInfo().os.name;
    const cmd = resolveSnippetInterpreter(language, interpreter, os);
    if (!cmd) {
      return { ok: false, error: `No interpreter is configured for ${language}. Set one in the widget settings.` };
    }
    await snippetTempFilesProvider.cleanup(snippetTempFileMaxAgeMs).catch(() => 0);
    let file: SnippetTempFile;
    try {
      file = await snippetTempFilesProvider.write(code, snippetFileExtension(language));
    } catch {
      return { ok: false, error: 'Could not write the snippet temp file.' };
    }
    const built = buildSnippetRunCommand(os, cmd, file.dir, file.fileName);
    if ('error' in built) {
      await snippetTempFilesProvider.remove(file);
      return { ok: false, error: built.error };
    }
    await execCmdLinesInTerminalUseCase([built.cmdLine], built.cwd);
    return { ok: true };
  }
}

export type RunSnippetInTerminalUseCase = ReturnType<typeof createRunSnippetInTerminalUseCase>;
