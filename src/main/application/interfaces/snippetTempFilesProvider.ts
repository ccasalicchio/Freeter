/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface SnippetTempFile {
  /** the app-owned temp directory */
  dir: string;
  /** random `snippet_<32 hex>.<ext>` name inside `dir` */
  fileName: string;
}

/** Code Snippet "Run" temp files (one per run, in an app-owned directory) */
export interface SnippetTempFilesProvider {
  /** writes `code` into a new randomly named file with the given extension (no dot) */
  write: (code: string, ext: string) => Promise<SnippetTempFile>;
  /** deletes one temp file (best effort) */
  remove: (file: SnippetTempFile) => Promise<void>;
  /** deletes the snippet temp files older than `maxAgeMs` (best effort); returns how many */
  cleanup: (maxAgeMs: number) => Promise<number>;
}
