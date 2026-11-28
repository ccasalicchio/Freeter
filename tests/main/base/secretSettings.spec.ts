/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { sanitizeAppStateForExport } from '@/base/secretSettings';

function doc(widgets: Record<string, unknown>, ui: Record<string, unknown> = {}) {
  return { ver: 2, obj: { entities: { widgets }, ui } };
}

describe('sanitizeAppStateForExport', () => {
  it('should blank plaintext secret keys of every secret-bearing widget type, and keep ciphertext', () => {
    const input = doc({
      A: { id: 'A', type: 'github-ci', settings: { token: 'plain' } },
      B: { id: 'B', type: 'github-prs', settings: { token: 'enc:v1:QQ==' } },
      C: { id: 'C', type: 'grafana-alerts', settings: { token: 'plain' } },
      D: { id: 'D', type: 'grafana-panel', settings: { token: 'plain' } },
      E: { id: 'E', type: 'prometheus-stat', settings: { password: 'plain', token: 'enc:v1:RQ==' } },
      F: { id: 'F', type: 'json-stat', settings: { password: 'enc:v1:Rg==', token: 'plain', headersJson: '{"X-Api-Key":"k"}' } },
    });

    const res = sanitizeAppStateForExport(input);

    expect(res.obj.entities.widgets).toEqual({
      A: { id: 'A', type: 'github-ci', settings: { token: '' } },
      B: { id: 'B', type: 'github-prs', settings: { token: 'enc:v1:QQ==' } },
      C: { id: 'C', type: 'grafana-alerts', settings: { token: '' } },
      D: { id: 'D', type: 'grafana-panel', settings: { token: '' } },
      E: { id: 'E', type: 'prometheus-stat', settings: { password: '', token: 'enc:v1:RQ==' } },
      F: { id: 'F', type: 'json-stat', settings: { password: 'enc:v1:Rg==', token: '', headersJson: '' } },
    });
  })

  it('should fail closed on non-string secret values, and not add missing keys', () => {
    const res = sanitizeAppStateForExport(doc({
      A: { id: 'A', type: 'github-ci', settings: { token: 12345 } },
      B: { id: 'B', type: 'json-stat', settings: { token: { nested: 'secret' } } },
    }));

    expect(res.obj.entities.widgets).toEqual({
      A: { id: 'A', type: 'github-ci', settings: { token: '' } },
      B: { id: 'B', type: 'json-stat', settings: { token: '' } },
    });
  })

  it('should leave the same-named keys of other widget types alone', () => {
    const widgets = { N: { id: 'N', type: 'webhook-button', settings: { token: 'not-declared', url: 'https://x' } } };

    const res = sanitizeAppStateForExport(doc(widgets));

    expect(res.obj.entities.widgets).toEqual(widgets);
  })

  it('should blank the alert-inbox ingest token', () => {
    const res = sanitizeAppStateForExport(doc({ AI: { id: 'AI', type: 'alert-inbox', settings: { ingestToken: 'abc', maxAlerts: 10 } } }));

    expect(res.obj.entities.widgets).toEqual({ AI: { id: 'AI', type: 'alert-inbox', settings: { ingestToken: '', maxAlerts: 10 } } });
  })

  it('should turn off every commander\'s "Allow AI to run" opt-in', () => {
    const res = sanitizeAppStateForExport(doc({
      C1: { id: 'C1', type: 'commander', settings: { cmds: ['npm test'], cwd: '/repo', allowAiRun: true } },
      C2: { id: 'C2', type: 'commander', settings: { cmds: ['ls'], cwd: '' } },
    }));

    expect(res.obj.entities.widgets).toEqual({
      C1: { id: 'C1', type: 'commander', settings: { cmds: ['npm test'], cwd: '/repo', allowAiRun: false } },
      C2: { id: 'C2', type: 'commander', settings: { cmds: ['ls'], cwd: '' } },
    });
  })

  it('should blank the MCP token and disable the MCP server', () => {
    const res = sanitizeAppStateForExport(doc({}, { appConfig: { uiTheme: 'dark', mcp: { enabled: true, port: 1234, token: 'bearer', allowExternal: true } } }));

    expect(res.obj.ui).toEqual({ appConfig: { uiTheme: 'dark', mcp: { enabled: false, port: 1234, token: '', allowExternal: true, allowActions: false } } });
  })

  it('should not modify the input', () => {
    const input = doc({ A: { id: 'A', type: 'github-ci', settings: { token: 'plain' } } }, { appConfig: { mcp: { enabled: true, token: 't' } } });
    const before = JSON.stringify(input);

    sanitizeAppStateForExport(input);

    expect(JSON.stringify(input)).toBe(before);
  })

  it('should tolerate docs without widgets, settings or app config', () => {
    expect(sanitizeAppStateForExport({})).toEqual({});
    expect(sanitizeAppStateForExport('raw')).toBe('raw');
    expect(sanitizeAppStateForExport(doc({ X: null, Y: { id: 'Y', type: 'github-ci' } }))).toEqual(doc({ X: null, Y: { id: 'Y', type: 'github-ci' } }));
  })
})
