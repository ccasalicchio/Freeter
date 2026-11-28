/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  getDefaultSnippetInterpreter, isSnippetLanguage, resolveSnippetInterpreter, snippetFileExtension, snippetLanguages
} from '@common/base/snippetRunner';

describe('snippetRunner language table', () => {
  it.each([
    ['javascript', 'node', 'node', 'node'],
    ['python', 'python', 'python3', 'python3'],
    ['bash', 'bash', 'bash', 'bash'],
    ['powershell', 'powershell -NoProfile -ExecutionPolicy RemoteSigned -File', 'pwsh -NoProfile -File', 'pwsh -NoProfile -File'],
    ['go', 'go run', 'go run', 'go run'],
    ['java', 'java', 'java', 'java'],
  ])('should default %s to win "%s", mac "%s", linux "%s"', (language, win, mac, linux) => {
    expect(getDefaultSnippetInterpreter(language, 'win32')).toBe(win);
    expect(getDefaultSnippetInterpreter(language, 'darwin')).toBe(mac);
    expect(getDefaultSnippetInterpreter(language, 'linux')).toBe(linux);
  });

  const noDefault = ['typescript', 'rust', 'sql', 'json', 'yaml', 'html', 'css', 'csharp', 'cobol', ''];
  it.each(noDefault)('should have no default interpreter for %j', language => {
    for (const os of ['win32', 'darwin', 'linux'] as const) {
      expect(getDefaultSnippetInterpreter(language, os)).toBeUndefined();
    }
  });

  it('should give every language a plain [a-z0-9] extension', () => {
    for (const language of snippetLanguages) {
      expect(snippetFileExtension(language)).toMatch(/^[a-z0-9]{1,10}$/);
    }
    expect(snippetFileExtension('python')).toBe('py');
    expect(snippetFileExtension('powershell')).toBe('ps1');
    expect(snippetFileExtension('bash')).toBe('sh');
    expect(snippetFileExtension('../../evil')).toBe('txt');
  });

  it('should not treat inherited object keys as languages', () => {
    expect(isSnippetLanguage('constructor')).toBe(false);
    expect(getDefaultSnippetInterpreter('constructor', 'linux')).toBeUndefined();
    expect(snippetFileExtension('__proto__')).toBe('txt');
  });

  it('should prefer a non-blank configured interpreter over the default', () => {
    expect(resolveSnippetInterpreter('python', '  C:\\Py312\\python.exe -X utf8 ', 'win32')).toBe('C:\\Py312\\python.exe -X utf8');
    expect(resolveSnippetInterpreter('python', '   ', 'linux')).toBe('python3');
    expect(resolveSnippetInterpreter('rust', '', 'linux')).toBeUndefined();
    expect(resolveSnippetInterpreter('rust', 'rust-script', 'linux')).toBe('rust-script');
  });
});
