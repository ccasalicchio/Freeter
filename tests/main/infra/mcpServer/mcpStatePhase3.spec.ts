/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { maskWidgetSettings } from '@/infra/mcpServer/mcpState';

describe('maskWidgetSettings', () => {
  it('should mask legacy plaintext of a declared secret key that has no secret-looking name (json-stat headersJson)', () => {
    const res = maskWidgetSettings('json-stat', { url: 'https://x', headersJson: '{"X-Api":"abc"}', token: '' });
    expect(res).toEqual({ url: 'https://x', headersJson: '***', token: '' });
  });

  it('should mask non-string values under declared secret keys', () => {
    const res = maskWidgetSettings('json-stat', { headersJson: { 'X-Api': 'abc' } });
    expect(res.headersJson).toBe('***');
  });

  it('should mask export-only blanked keys (alert-inbox ingestToken)', () => {
    expect(maskWidgetSettings('alert-inbox', { ingestToken: 'abc', notifyDesktop: true })).toEqual({ ingestToken: '***', notifyDesktop: true });
  });

  it('should keep the key-name heuristic for every widget type', () => {
    const res = maskWidgetSettings('some-plugin', { apiKey: 'k', myPassword: 'p', clientSecret: 's', name: 'n' });
    expect(res).toEqual({ apiKey: '***', myPassword: '***', clientSecret: '***', name: 'n' });
  });

  it('should mask enc:v1: ciphertext under any key and at any depth', () => {
    const res = maskWidgetSettings('webhook-button', {
      url: 'enc:v1:AAAA',
      list: ['plain', 'enc:v1:BBBB'],
      nested: { deep: { v: 'enc:v1:CCCC', keep: 1 } },
    });
    expect(res).toEqual({ url: '***', list: ['plain', '***'], nested: { deep: { v: '***', keep: 1 } } });
    expect(JSON.stringify(res)).not.toContain('enc:v1:');
  });

  it('should leave empty declared secrets visible as not set', () => {
    expect(maskWidgetSettings('github-ci', { token: '', repo: 'a/b' })).toEqual({ token: '', repo: 'a/b' });
  });

  it('should not modify the input', () => {
    const input = { token: 'x', list: ['enc:v1:A'] };
    maskWidgetSettings('github-ci', input);
    expect(input).toEqual({ token: 'x', list: ['enc:v1:A'] });
  });
});
