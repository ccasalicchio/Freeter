/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { actionsAllowed, AppStateDoc, buildWebhookRequest, cleanNotificationText, maskWidgetSettings, selectLinkOpenerUrls, withCurrentMcpConfig, redactUrlForDisplay, summarizeMonitorSettings, monitorWidgetTypes } from '@/infra/mcpServer/mcpState';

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

describe('buildWebhookRequest', () => {
  const noDecrypt = (_c: string): string => {
    throw new Error('should not decrypt');
  };

  it('should mirror the widget: POST with JSON body', () => {
    expect(buildWebhookRequest({ url: 'https://h.example/x', method: 'POST', body: '{}' }, noDecrypt)).toEqual({
      request: { url: 'https://h.example/x', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
    });
  });

  it('should default an unknown method to POST and send no body for GET', () => {
    expect(buildWebhookRequest({ url: 'https://h.example/x', method: 'DELETE' }, noDecrypt)).toEqual({
      request: { url: 'https://h.example/x', method: 'POST', headers: undefined, body: undefined }
    });
    expect(buildWebhookRequest({ url: 'https://h.example/x', method: 'GET', body: 'b' }, noDecrypt)).toEqual({
      request: { url: 'https://h.example/x', method: 'GET', headers: undefined, body: undefined }
    });
  });

  it('should decrypt enc:v1: values and fail closed', () => {
    expect(buildWebhookRequest({ url: 'enc:v1:C', method: 'PUT', body: 'enc:v1:B' }, c => c === 'C' ? 'https://d.example' : '{"b":1}')).toEqual({
      request: { url: 'https://d.example', method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"b":1}' }
    });
    expect(buildWebhookRequest({ url: 'enc:v1:C' }, noDecrypt)).toEqual({ error: 'decrypt-failed' });
  });

  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'ftp://h.example', 'not a url'])('should refuse %s', url => {
    expect(buildWebhookRequest({ url }, noDecrypt)).toEqual({ error: 'invalid-url' });
  });

  it('should report a missing URL', () => {
    expect(buildWebhookRequest({}, noDecrypt)).toEqual({ error: 'not-configured' });
  });
});

describe('selectLinkOpenerUrls', () => {
  const settings = { urls: ['https://a.example', '', 'b.example', 'file:///C:/x', 'ms-msdt:/id', 'javascript:alert(1)'] };

  it('should select the non-empty http(s) URLs, adding https:// like the shell use case', () => {
    expect(selectLinkOpenerUrls(settings)).toEqual({ open: ['https://a.example', 'https://b.example'], refused: 3 });
  });

  it('should index over the non-empty URLs', () => {
    expect(selectLinkOpenerUrls(settings, 1)).toEqual({ open: ['https://b.example'], refused: 0 });
    expect(selectLinkOpenerUrls(settings, 2)).toEqual({ open: [], refused: 1 });
    expect(selectLinkOpenerUrls(settings, 5)).toEqual({ error: 'bad-index', count: 5 });
  });

  it('should report no URLs', () => {
    expect(selectLinkOpenerUrls({ urls: [''] })).toEqual({ error: 'not-configured', count: 0 });
    expect(selectLinkOpenerUrls({})).toEqual({ error: 'not-configured', count: 0 });
  });
});

describe('cleanNotificationText', () => {
  it('should strip control characters and truncate', () => {
    expect(cleanNotificationText(' a\u0000b\u001Bc ', 10)).toBe('abc');
    expect(cleanNotificationText('abcdef', 4)).toBe('abc…');
  });
});

describe('redactUrlForDisplay', () => {
  it('should strip user info and mask secret-looking query values', () => {
    expect(redactUrlForDisplay('https://u:p@h.example/x?token=t&access_key=a&page=2')).toBe('https://h.example/x?token=***&access_key=***&page=2');
  });

  it('should mask ciphertext and pass non-URLs through', () => {
    expect(redactUrlForDisplay('enc:v1:ABC')).toBe('***');
    expect(redactUrlForDisplay('localhost:9090')).toBe('localhost:9090');
    expect(redactUrlForDisplay(undefined)).toBe('');
  });
});

describe('summarizeMonitorSettings', () => {
  it('should return null for non-monitor types', () => {
    expect(summarizeMonitorSettings('note', {})).toBeNull();
    expect(summarizeMonitorSettings('password-vault', { url: 'x' })).toBeNull();
  });

  it('should report prometheus targets and auth without credentials', () => {
    const res = summarizeMonitorSettings('prometheus-stat', { baseUrl: 'https://prom.example', query: 'up', mode: 'instant', refreshSecs: 15, authType: 'basic', username: 'bob', password: 'pw' });
    expect(res).toEqual({ target: { baseUrl: 'https://prom.example/', query: 'up', mode: 'instant', warn: null, crit: null }, refreshSecs: 15, usesAuth: true });
    expect(JSON.stringify(res)).not.toMatch(/bob|pw/);
  });

  it('should cover port-watcher, grafana-alerts and github-prs', () => {
    expect(summarizeMonitorSettings('port-watcher', { host: 'localhost', ports: '80,443', refreshSecs: 5 })).toEqual({ target: { host: 'localhost', ports: '80,443' }, refreshSecs: 5 });
    expect(summarizeMonitorSettings('grafana-alerts', { baseUrl: 'https://g.example', token: '', refreshSecs: 60 })?.usesAuth).toBe(false);
    expect(summarizeMonitorSettings('github-prs', { repo: 'o/r', token: 'enc:v1:X' })).toEqual({ target: { repo: 'o/r' }, refreshSecs: null, usesAuth: true });
  });

  it('should summarize uptime-status for Uptime Kuma (public page, no auth) and Healthchecks (API key never shown)', () => {
    expect(summarizeMonitorSettings('uptime-status', { provider: 'uptime-kuma', baseUrl: 'https://u:p@kuma.example:3001', slug: 'main', apiKey: 'leftover', refreshSecs: 60 })).toEqual({
      target: { provider: 'uptime-kuma', baseUrl: 'https://kuma.example:3001/', slug: 'main' }, refreshSecs: 60, usesAuth: false,
    });
    const hc = summarizeMonitorSettings('uptime-status', { provider: 'healthchecks', baseUrl: '', apiKey: 'enc:v1:SECRET', refreshSecs: 30 });
    expect(hc).toEqual({ target: { provider: 'healthchecks', baseUrl: 'https://healthchecks.io/' }, refreshSecs: 30, usesAuth: true });
    expect(JSON.stringify(hc)).not.toMatch(/SECRET/);
    expect(summarizeMonitorSettings('uptime-status', { provider: 'healthchecks', apiKey: '' })?.usesAuth).toBe(false);
    expect(monitorWidgetTypes).toContain('uptime-status');
  });

  it('should summarize loki-logs with the credentials scrubbed and auth reported', () => {
    const res = summarizeMonitorSettings('loki-logs', {
      baseUrl: 'https://u:pw@loki.example:3100/?token=abc', query: '{app="web"} |= "error"', lookbackMins: 15, refreshSecs: 10,
      tenantId: 'team-a', notifyOnMatch: true, authType: 'basic', username: '12345', password: 'enc:v1:SECRET',
    });
    expect(res).toEqual({
      target: { baseUrl: 'https://loki.example:3100/?token=***', query: '{app="web"} |= "error"', lookbackMins: 15, tenantId: 'team-a', notifyOnMatch: true },
      refreshSecs: 10, usesAuth: true,
    });
    expect(JSON.stringify(res)).not.toMatch(/SECRET|12345|pw@|abc/);
    expect(summarizeMonitorSettings('loki-logs', { baseUrl: 'http://l', authType: 'none' })?.usesAuth).toBe(false);
    expect(summarizeMonitorSettings('loki-logs', { baseUrl: 'http://l', authType: 'bearer', token: 'x' })?.usesAuth).toBe(true);
    expect(monitorWidgetTypes).toContain('loki-logs');
  });

  it('should summarize influxdb-stat with the URL scrubbed and the token never shown', () => {
    const res = summarizeMonitorSettings('influxdb-stat', {
      baseUrl: 'https://u:pw@influx.example:8086', org: 'acme', token: 'enc:v1:SECRET',
      query: 'from(bucket: "b") |> last()', warn: 70, crit: 90, refreshSecs: 30, unit: '%',
    });
    expect(res).toEqual({
      target: { baseUrl: 'https://influx.example:8086/', org: 'acme', query: 'from(bucket: "b") |> last()', warn: 70, crit: 90 },
      refreshSecs: 30, usesAuth: true,
    });
    expect(JSON.stringify(res)).not.toMatch(/SECRET|pw@/);
    expect(summarizeMonitorSettings('influxdb-stat', { baseUrl: 'http://i', token: '' })?.usesAuth).toBe(false);
    expect(monitorWidgetTypes).toContain('influxdb-stat');
  });
});
