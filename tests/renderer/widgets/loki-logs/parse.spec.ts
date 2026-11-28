/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { compareNs, incrementNs, lineMatchesFilter, mergeLines, msToNs, newestTsNs, parseLokiStreams } from '@/widgets/loki-logs/parse';

// Shape copied from https://grafana.com/docs/loki/latest/reference/loki-http-api/ (GET /loki/api/v1/query_range, resultType "streams")
const streamsBody = {
  status: 'success',
  data: {
    resultType: 'streams',
    result: [
      { stream: { app: 'web', level: 'error' }, values: [['1700000000000000003', 'boom'], ['1700000000000000001', 'first']] },
      { stream: { app: 'api' }, values: [['1700000000000000002', 'api line'], ['1700000000000000002', 'api line']] },
    ],
    stats: {}
  }
};

describe('Loki parsing', () => {
  it('should merge streams into lines sorted oldest first, keeping labels and the nanosecond timestamp', () => {
    const r = parseLokiStreams(streamsBody);
    expect(r.ok).toBe(true);
    if (!r.ok) { return; }
    expect(r.lines.map(l => [l.tsNs, l.text])).toEqual([
      ['1700000000000000001', 'first'],
      ['1700000000000000002', 'api line'],
      ['1700000000000000002', 'api line'],
      ['1700000000000000003', 'boom'],
    ]);
    expect(r.lines[0].labels).toEqual({ app: 'web', level: 'error' });
    expect(r.lines[0].tsMs).toBe(1700000000000);
  })

  it('should reject a metric (matrix / vector) result with a log-query message', () => {
    const matrix = parseLokiStreams({ status: 'success', data: { resultType: 'matrix', result: [] } });
    expect(matrix).toEqual({ ok: false, error: expect.stringMatching(/expects a log query/i) });
    expect(parseLokiStreams({ status: 'success', data: { resultType: 'vector', result: [] } }).ok).toBe(false);
  })

  it('should surface a failed status and reject non-Loki shapes', () => {
    expect(parseLokiStreams({ status: 'error', error: 'parse error' })).toEqual({ ok: false, error: 'parse error' });
    expect(parseLokiStreams({ status: 'error' }).ok).toBe(false);
    expect(parseLokiStreams([1]).ok).toBe(false);
    expect(parseLokiStreams({ status: 'success' }).ok).toBe(false);
    expect(parseLokiStreams({ status: 'success', data: { resultType: 'streams', result: 'x' } }).ok).toBe(false);
  })

  it('should skip malformed entries', () => {
    const r = parseLokiStreams({ status: 'success', data: { resultType: 'streams', result: [
      { stream: {}, values: [['abc', 'bad ts'], [123, 'num ts'], ['5000000', 5], ['5000000000', 'ok']] }, 'junk', { stream: {} }
    ] } });
    expect(r.ok && r.lines.map(l => l.text)).toEqual(['ok']);
  })

  it('should return no lines for an empty result', () => {
    expect(parseLokiStreams({ status: 'success', data: { resultType: 'streams', result: [] } })).toEqual({ ok: true, lines: [] });
  })
})

describe('Loki helpers', () => {
  it('should compare and increment nanosecond strings beyond Number precision', () => {
    expect(compareNs('1700000000000000001', '1700000000000000002')).toBe(-1);
    expect(compareNs('999', '1000')).toBe(-1);
    expect(compareNs('5', '5')).toBe(0);
    expect(incrementNs('1700000000000000009')).toBe('1700000000000000010');
    expect(incrementNs('999')).toBe('1000');
    expect(msToNs(1700000000123)).toBe('1700000000123000000');
  })

  it('should de-duplicate on merge, sort, cap to the newest lines and report what was added', () => {
    const first = parseLokiStreams(streamsBody);
    if (!first.ok) { throw new Error('fixture'); }
    const kept = mergeLines([], first.lines, 100);
    expect(kept.lines.map(l => l.text)).toEqual(['first', 'api line', 'boom']); // the repeated "api line" is one line
    expect(kept.added).toHaveLength(3);

    // an overlapping poll: the same lines again plus one new
    const overlap = parseLokiStreams({ status: 'success', data: { resultType: 'streams', result: [
      { stream: { app: 'web', level: 'error' }, values: [['1700000000000000003', 'boom'], ['1700000000000000004', 'new']] }
    ] } });
    if (!overlap.ok) { throw new Error('fixture'); }
    const next = mergeLines(kept.lines, overlap.lines, 100);
    expect(next.added.map(l => l.text)).toEqual(['new']);
    expect(next.lines.map(l => l.text)).toEqual(['first', 'api line', 'boom', 'new']);

    const capped = mergeLines(next.lines, [], 2);
    expect(capped.lines.map(l => l.text)).toEqual(['boom', 'new']);
    expect(newestTsNs(capped.lines)).toBe('1700000000000000004');
    expect(newestTsNs([])).toBeNull();
  })

  it('should treat the same text in different streams or at different times as different lines', () => {
    const r = parseLokiStreams({ status: 'success', data: { resultType: 'streams', result: [
      { stream: { a: '1' }, values: [['10000000', 'x']] },
      { stream: { a: '2' }, values: [['10000000', 'x']] },
      { stream: { a: '1' }, values: [['20000000', 'x']] },
    ] } });
    expect(r.ok && mergeLines([], r.lines, 10).lines).toHaveLength(3);
  })

  it('should match filters case-insensitively, empty = everything', () => {
    expect(lineMatchesFilter('Fatal ERROR here', 'error')).toBe(true);
    expect(lineMatchesFilter('all fine', 'error')).toBe(false);
    expect(lineMatchesFilter('anything', '  ')).toBe(true);
  })
})
