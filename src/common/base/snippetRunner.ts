/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Code Snippet "Run" (T017): the languages of the code-snippet widget, the
 * file extension each one's temp file gets and the default interpreter
 * command per OS. Shared by the renderer (Run enabled/disabled, settings
 * hint) and the main process (which resolves the command and writes the
 * temp file). Pure.
 */

import { ProcessInfoOsName } from '@common/base/process';

export const snippetLanguages = [
  'typescript', 'javascript', 'python', 'rust', 'go', 'sql', 'bash',
  'powershell', 'json', 'yaml', 'html', 'css', 'csharp', 'java',
] as const;

export type SnippetLanguage = typeof snippetLanguages[number];

interface SnippetLanguageInfo {
  /** extension of the temp file (no dot); [a-z0-9] only */
  ext: string;
  /** default interpreter command per OS; none = Run needs a configured interpreter */
  interpreter?: Partial<Record<ProcessInfoOsName, string>>;
}

const posixAndWin = (win: string, posix: string): Partial<Record<ProcessInfoOsName, string>> =>
  ({ win32: win, darwin: posix, linux: posix });
const everywhere = (cmd: string) => posixAndWin(cmd, cmd);

const languageInfo: Record<SnippetLanguage, SnippetLanguageInfo> = {
  typescript: { ext: 'ts' },
  javascript: { ext: 'js', interpreter: everywhere('node') },
  // macOS and most Linux distros ship python3 only
  python: { ext: 'py', interpreter: posixAndWin('python', 'python3') },
  rust: { ext: 'rs' },
  go: { ext: 'go', interpreter: everywhere('go run') },
  sql: { ext: 'sql' },
  bash: { ext: 'sh', interpreter: everywhere('bash') },
  // -File alone fails on Windows client editions (execution policy "Restricted");
  // RemoteSigned (process scope) runs the local temp file (no Mark-of-the-Web)
  // and still blocks unsigned downloaded scripts it dot-sources. A Group
  // Policy execution policy still wins over the flag.
  powershell: {
    ext: 'ps1',
    interpreter: posixAndWin('powershell -NoProfile -ExecutionPolicy RemoteSigned -File', 'pwsh -NoProfile -File')
  },
  json: { ext: 'json' },
  yaml: { ext: 'yaml' },
  html: { ext: 'html' },
  css: { ext: 'css' },
  csharp: { ext: 'cs' },
  // Java 11+ single-file source launcher (any file name)
  java: { ext: 'java', interpreter: everywhere('java') },
};

export function isSnippetLanguage(language: unknown): language is SnippetLanguage {
  return typeof language === 'string' && (snippetLanguages as readonly string[]).includes(language);
}

/** extension (no dot) of a language's temp file; 'txt' for an unknown language */
export function snippetFileExtension(language: string): string {
  return isSnippetLanguage(language) ? languageInfo[language].ext : 'txt';
}

/** the default interpreter command of a language on an OS, or undefined when there is none */
export function getDefaultSnippetInterpreter(language: string, os: ProcessInfoOsName): string | undefined {
  return isSnippetLanguage(language) ? languageInfo[language].interpreter?.[os] : undefined;
}

/**
 * The interpreter command a Run uses: the user's setting when it is not
 * blank, else the language default; undefined = Run is not possible.
 */
export function resolveSnippetInterpreter(language: string, configured: string, os: ProcessInfoOsName): string | undefined {
  const trimmed = configured.trim();
  return trimmed !== '' ? trimmed : getDefaultSnippetInterpreter(language, os);
}

/** widget settings key of the interpreter command; only the user can set it (MCP refuses it) */
export const snippetInterpreterKey = 'interpreter';

export type RunSnippetResult = { ok: true } | { ok: false; error: string };
