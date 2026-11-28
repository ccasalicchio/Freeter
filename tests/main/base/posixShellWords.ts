/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Test helper: splits a POSIX shell command line into words the way sh does
 * for quoting (single quotes, double quotes, backslash). Throws on any
 * UNQUOTED character that would make the shell do more than run one simple
 * command (expansion, substitution, chaining, redirection, globbing), so a
 * line that parses here can't break out.
 */
export function posixShellWords(line: string): string[] {
  const words: string[] = [];
  let word: string | null = null;
  let i = 0;
  const live = /[$`;&|<>()*?[\]{}~!#\n]/;
  while (i < line.length) {
    const c = line[i];
    if (c === "'") {
      const end = line.indexOf("'", i + 1);
      if (end < 0) {
        throw new Error('unterminated single quote');
      }
      word = (word ?? '') + line.slice(i + 1, end);
      i = end + 1;
    } else if (c === '"') {
      let j = i + 1;
      let out = '';
      while (j < line.length && line[j] !== '"') {
        if (line[j] === '$' || line[j] === '`') {
          throw new Error(`expansion inside double quotes at ${j}`);
        }
        if (line[j] === '\\' && /["\\$`]/.test(line[j + 1] ?? '')) {
          j++;
        }
        out += line[j];
        j++;
      }
      if (j >= line.length) {
        throw new Error('unterminated double quote');
      }
      word = (word ?? '') + out;
      i = j + 1;
    } else if (c === '\\') {
      word = (word ?? '') + (line[i + 1] ?? '');
      i += 2;
    } else if (c === ' ' || c === '\t') {
      if (word !== null) {
        words.push(word);
        word = null;
      }
      i++;
    } else if (live.test(c)) {
      throw new Error(`unquoted shell metacharacter ${JSON.stringify(c)} at ${i}`);
    } else {
      word = (word ?? '') + c;
      i++;
    }
  }
  if (word !== null) {
    words.push(word);
  }
  return words;
}
