/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { actionsAllowed, AppStateDoc, maskWidgetSettings, withCurrentMcpConfig } from '@/infra/mcpServer/mcpState';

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

function stateWithMcp(mcp: unknown): AppStateDoc {
  return {
    ver: 2,
    obj: {
      entities: { projects: {}, workflows: {}, widgets: {} },
      ui: { appConfig: { uiTheme: 'auto', ...(mcp === undefined ? {} : { mcp }) } as AppStateDoc['obj']['ui']['appConfig'] }
    }
  };
}

describe('actionsAllowed', () => {
  it('should be true only for allowActions === true', () => {
    expect(actionsAllowed(stateWithMcp({ enabled: true, allowActions: true }))).toBe(true);
  });

  it.each([
    ['no state', null],
    ['no mcp config', stateWithMcp(undefined)],
    ['field missing', stateWithMcp({ enabled: true })],
    ['false', stateWithMcp({ allowActions: false })],
    ['string "true"', stateWithMcp({ allowActions: 'true' })],
    ['number 1', stateWithMcp({ allowActions: 1 })],
  ])('should be false for %s', (_name, state) => {
    expect(actionsAllowed(state as AppStateDoc | null)).toBe(false);
  });
});

describe('withCurrentMcpConfig', () => {
  const doc = (mcp: unknown, uiTheme = 'dark') => JSON.stringify({ ver: 2, obj: { entities: {}, ui: { appConfig: { uiTheme, mcp } } } });

  it('should restore the snapshot but keep the current mcp config', () => {
    const snapshot = doc({ enabled: true, token: 'OLD', allowActions: true }, 'nord');
    const current = doc({ enabled: true, token: 'NEW', allowActions: false }, 'dark');
    const res = JSON.parse(withCurrentMcpConfig(snapshot, current));
    expect(res.obj.ui.appConfig.uiTheme).toBe('nord');
    expect(res.obj.ui.appConfig.mcp).toEqual({ enabled: true, token: 'NEW', allowActions: false });
  });

  it('should force allowActions off when there is no current mcp config', () => {
    const res = JSON.parse(withCurrentMcpConfig(doc({ allowActions: true }), undefined));
    expect(res.obj.ui.appConfig.mcp.allowActions).toBe(false);
  });

  it('should return an unparsable snapshot unchanged', () => {
    expect(withCurrentMcpConfig('{bad', doc({}))).toBe('{bad');
  });
});
