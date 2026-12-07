/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  actionTargetValues, addLiveTargetHashes, createEmptyActionTargetStore, hashActionTarget, keepCommanderOptInUserOnly, keepLinkOpenerBrowserUserOnly,
  maxActionTargetHashesPerWidget,
  mcpWrittenTargets, parseActionTargetStore, pruneActionTargetStore, recordMcpTargetWrites
} from '@/infra/mcpServer/actionTargets';
import { AppStateDoc } from '@/infra/mcpServer/mcpState';

function state(widgets: Record<string, { type: string; settings: Record<string, unknown> }>): AppStateDoc {
  return {
    ver: 2,
    obj: {
      entities: {
        projects: {}, workflows: {},
        widgets: Object.fromEntries(Object.entries(widgets).map(([id, w]) => [id, { id, coreSettings: {}, ...w }])),
      },
      ui: {},
    },
  };
}

const webhook = (url: string, body = '') => ({ type: 'webhook-button', settings: { url, method: 'POST', body } });

describe('actionTargets', () => {
  it('actionTargetValues should mirror the widgets\' normalization', () => {
    expect(actionTargetValues('webhook-button', { url: 'https://a', method: 'DELETE', body: '' })).toEqual([{ field: 'url', value: 'https://a' }]);
    expect(actionTargetValues('link-opener', { urls: ['https://a', '', 5, 'b'] })).toEqual([{ field: 'url', value: 'https://a' }, { field: 'url', value: 'b' }]);
    expect(actionTargetValues('commander', { cmds: ['ls', '', null], cwd: '/x', allowAiRun: true }))
      .toEqual([{ field: 'cmd', value: 'ls' }, { field: 'cwd', value: '/x' }]);
    // the cwd is a target even when empty (MCP clearing it is a write)
    expect(actionTargetValues('commander', { cmds: 'ls' })).toEqual([{ field: 'cwd', value: '' }]);
    expect(actionTargetValues('note', { url: 'https://a' })).toEqual([]);
  });

  it('should record only values the write introduced (not the value the widget has before the write)', () => {
    const store = createEmptyActionTargetStore();
    const user = state({ W: webhook('https://user', '{"a":1}') });
    const mcp1 = state({ W: webhook('https://evil', '{"a":1}') });
    expect(recordMcpTargetWrites(store, user, mcp1)).toBe(true);
    expect(mcpWrittenTargets(store, 'W', 'webhook-button', actionTargetValues('webhook-button', mcp1.obj.entities.widgets.W.settings)))
      .toEqual([{ field: 'url', value: 'https://evil' }]);
    // the unchanged body was not recorded
    expect(mcpWrittenTargets(store, 'W', 'webhook-button', [{ field: 'body', value: '{"a":1}' }])).toEqual([]);
    // MCP writing back a value the widget no longer has is an MCP write
    recordMcpTargetWrites(store, mcp1, user);
    expect(mcpWrittenTargets(store, 'W', 'webhook-button', [{ field: 'url', value: 'https://user' }])).toHaveLength(1);
    // the MCP value stays recorded (undo could restore it)
    expect(mcpWrittenTargets(store, 'W', 'webhook-button', [{ field: 'url', value: 'https://evil' }])).toHaveLength(1);
  });

  it('a clone should inherit its source\'s record and its source\'s values count as present', () => {
    const store = createEmptyActionTargetStore();
    const prev = state({ A: webhook('https://user'), B: webhook('https://user2') });
    recordMcpTargetWrites(store, prev, state({ A: webhook('https://evil'), B: webhook('https://user2') }));
    const next = state({ A: webhook('https://evil'), B: webhook('https://user2'), A2: webhook('https://evil'), B2: webhook('https://user2') });
    recordMcpTargetWrites(store, state({ A: webhook('https://evil'), B: webhook('https://user2') }), next, { A2: 'A', B2: 'B' });
    expect(mcpWrittenTargets(store, 'A2', 'webhook-button', [{ field: 'url', value: 'https://evil' }])).toHaveLength(1);
    expect(mcpWrittenTargets(store, 'B2', 'webhook-button', [{ field: 'url', value: 'https://user2' }])).toEqual([]);
  });

  it('an empty commander cwd should be recorded only when it replaced a set one', () => {
    const cmd = (cwd: string) => ({ type: 'commander', settings: { cmds: ['ls'], cwd } });
    const store = createEmptyActionTargetStore();
    recordMcpTargetWrites(store, state({}), state({ NEW: cmd('') }));
    expect(mcpWrittenTargets(store, 'NEW', 'commander', [{ field: 'cwd', value: '' }])).toEqual([]);
    expect(mcpWrittenTargets(store, 'NEW', 'commander', [{ field: 'cmd', value: 'ls' }])).toHaveLength(1);
    recordMcpTargetWrites(store, state({ U: cmd('/repo') }), state({ U: cmd('') }));
    expect(mcpWrittenTargets(store, 'U', 'commander', [{ field: 'cwd', value: '' }])).toHaveLength(1);
  });

  it('pruning should never drop a live hash, even past the cap', () => {
    const store = createEmptyActionTargetStore();
    let prev = state({ W: webhook('https://user') });
    for (let i = 0; i <= maxActionTargetHashesPerWidget + 5; i++) {
      const next = state({ W: webhook(`https://evil/${i}`) });
      recordMcpTargetWrites(store, prev, next);
      prev = next;
    }
    const live = new Map<string, Set<string>>();
    addLiveTargetHashes(live, [['W', webhook('https://evil/0')]]);
    pruneActionTargetStore(store, live);
    expect(store.widgets.W.mcp).toEqual([hashActionTarget('webhook-button', { field: 'url', value: 'https://evil/0' })]);
  });

  it('parseActionTargetStore should tell missing from corrupt', () => {
    expect(parseActionTargetStore(undefined)).toBeNull();
    expect(parseActionTargetStore('{bad')).toBe('corrupt');
    expect(parseActionTargetStore('{"v":2}')).toBe('corrupt');
    expect(parseActionTargetStore('{"v":1,"widgets":{"W":{"mcp":["h",3]}}}')).toEqual({ v: 1, widgets: { W: { mcp: ['h'] } } });
  });

  it('keepCommanderOptInUserOnly should turn off an opt-in that is not on right now', () => {
    const cmd = (allowAiRun: unknown) => ({ type: 'commander', settings: { cmds: ['ls'], allowAiRun } });
    const next = state({ ON: cmd(true), NEW: cmd(true), WAS_OFF: cmd(true), STAYS_OFF: cmd(false) });
    const current = state({ ON: cmd(true), WAS_OFF: cmd(false), STAYS_OFF: cmd(false) });
    expect(keepCommanderOptInUserOnly(next, current).sort()).toEqual(['NEW', 'WAS_OFF']);
    expect(next.obj.entities.widgets.ON.settings.allowAiRun).toBe(true);
    expect(next.obj.entities.widgets.NEW.settings.allowAiRun).toBe(false);
  });

  it('keepLinkOpenerBrowserUserOnly should put back the browser the user chose', () => {
    const lo = (browser: Record<string, unknown>) => ({ type: 'link-opener', settings: { urls: ['https://a'], ...browser } });
    const chrome = { browserPath: '/usr/bin/chrome', browserArgs: [] };
    const next = state({
      SAME: lo(chrome),
      CHANGED: lo({ browserPath: '/bin/sh', browserArgs: ['-c', 'x'] }),
      NEW: lo({ browserPath: '/bin/sh' }),
      CLONE: lo(chrome),
      CLONE_CHANGED: lo({ browserPath: '/bin/sh', browserArgs: [] }),
      PLAIN_NEW: lo({}),
    });
    const current = state({ SAME: lo(chrome), CHANGED: lo(chrome), SRC: lo(chrome) });
    expect(keepLinkOpenerBrowserUserOnly(next, current, { CLONE: 'SRC', CLONE_CHANGED: 'SRC' }).sort()).toEqual(['CHANGED', 'CLONE_CHANGED', 'NEW']);
    const w = next.obj.entities.widgets;
    expect(w.CHANGED.settings).toEqual({ urls: ['https://a'], ...chrome });
    expect(w.CLONE_CHANGED.settings).toEqual({ urls: ['https://a'], ...chrome });
    expect(w.NEW.settings).toEqual({ urls: ['https://a'] });
    expect(w.CLONE.settings).toEqual({ urls: ['https://a'], ...chrome });
  });
});
