/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { RunSnippetResult } from '@common/base/snippetRunner';

/** Code Snippet "Run" (main process: temp file + terminal window) */
export interface SnippetRunnerProvider {
  runSnippet: (code: string, language: string, interpreter: string) => Promise<RunSnippetResult>;
  isCodeWrittenByMcp: (widgetId: string, code: string) => Promise<boolean>;
}
