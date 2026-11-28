/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Code Snippet "Run" (T017): builds the terminal command line that runs a
 * snippet's temp file. Pure, so the quoting is unit-tested per OS.
 *
 * The snippet CODE is never part of a command line: it is written to the
 * temp file. The line is `<interpreter> <file>`, handed to the existing
 * execCmdLinesInTerminal use case (the Commander infra), which re-parses it
 * through more than one shell layer:
 * - win32: `cmd.exe /d /s /c "cmd.exe /s /k "<line>""` (Node `shell: true`
 *   plus the terminal factory). The nested quotes flip cmd's quote state, so
 *   `&|<>^` in a quoted path would be live, and `%VAR%` expands at both
 *   layers whether quoted or not. No quoting is safe there.
 * - linux: `/bin/sh -c '<term> -e bash -c "<line>; exec bash"'`: the outer
 *   sh expands `$(...)` and backticks inside the double quotes.
 * - darwin: `osascript -e 'tell app "Terminal" to do script "<line>"'`; the
 *   AppleScript string escaping is sound, the Terminal shell then parses
 *   `<line>`.
 * So on win32 and linux the line holds only the bare file NAME, a
 * main-generated `snippet_<32 hex>.<ext>` with no metacharacters at all,
 * and the directory travels as the spawn `cwd` option (CreateProcess /
 * chdir, never parsed by a shell). On darwin the terminal factory would put
 * a cwd unquoted into a `cd`, so no cwd is passed; the absolute path is
 * POSIX single-quoted instead (sound inside the AppleScript escaping).
 * The interpreter is the user's own command (like a Commander line) and
 * goes in verbatim; MCP can never set it.
 */

import { ProcessInfoOsName } from '@common/base/process';

/** name of a snippet temp file; extensions come from the snippetRunner language table */
export const snippetTempFileNamePattern = /^snippet_[0-9a-f]{32}\.[a-z0-9]{1,10}$/;

export type SnippetRunCommand = { cmdLine: string; cwd?: string } | { error: string };

/** POSIX shell single-quoting: nothing is special inside '...', a ' becomes '\'' */
export function quotePosixShellArg(arg: string): string {
  return `'${arg.replace(/'/g, '\'\\\'\'')}'`;
}

const lineBreakOrNul = /[\r\n\0]/;

export function buildSnippetRunCommand(os: ProcessInfoOsName, interpreter: string, dir: string, fileName: string): SnippetRunCommand {
  if (!snippetTempFileNamePattern.test(fileName)) {
    return { error: 'Invalid temp file name.' };
  }
  const cmd = interpreter.trim();
  if (cmd === '' || lineBreakOrNul.test(cmd)) {
    return { error: 'The interpreter command must be a single non-empty line.' };
  }
  if (dir === '' || lineBreakOrNul.test(dir)) {
    return { error: 'The temp directory path is not usable.' };
  }
  switch (os) {
    case 'win32':
      // cmd.exe can't start in a UNC directory (it falls back to C:\Windows)
      if (dir.startsWith('\\\\') || dir.startsWith('//')) {
        return { error: 'The temp directory is on a network (UNC) path, which the Windows terminal can\'t start in.' };
      }
      return { cmdLine: `${cmd} ${fileName}`, cwd: dir };
    case 'linux':
      return { cmdLine: `${cmd} ${fileName}`, cwd: dir };
    case 'darwin':
      return { cmdLine: `${cmd} ${quotePosixShellArg(`${dir.replace(/\/+$/, '')}/${fileName}`)}` };
    default:
      return { error: `Unsupported OS: ${String(os)}` };
  }
}
