/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface LogLine {
  /** nanosecond unix epoch as a decimal string (exceeds Number precision) */
  tsNs: string;
  /** the same instant in milliseconds, for display */
  tsMs: number;
  text: string;
  /** the Loki stream labels the line came from */
  labels: Record<string, string>;
  /** de-duplication key: timestamp + stream + text */
  key: string;
}

export type ParseResult = { ok: true; lines: LogLine[] } | { ok: false; error: string };

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Compares two non-negative decimal-integer strings numerically (no BigInt needed). */
export function compareNs(a: string, b: string): number {
  if (a.length !== b.length) {
    return a.length < b.length ? -1 : 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Adds 1 to a non-negative decimal-integer string. */
export function incrementNs(ns: string): string {
  const digits = ns.split('');
  let i = digits.length - 1;
  while (i >= 0) {
    if (digits[i] === '9') {
      digits[i] = '0';
      i--;
    } else {
      digits[i] = String(Number(digits[i]) + 1);
      return digits.join('');
    }
  }
  return `1${digits.join('')}`;
}

/** Epoch milliseconds as a nanosecond-epoch string. */
export function msToNs(ms: number): string {
  return `${Math.max(0, Math.floor(ms))}000000`;
}

function labelsKey(labels: Record<string, string>): string {
  return JSON.stringify(Object.keys(labels).sort().map(k => [k, labels[k]]));
}

/**
 * Parses the JSON body of GET /loki/api/v1/query_range (or /query) for a log
 * query: `{status:'success', data:{resultType:'streams', result:[{stream:{...}, values:[[ns, line], ...]}]}}`.
 * Lines of all streams are merged and returned oldest first. A metric query
 * (`resultType: 'matrix'` / `'vector'`) is rejected: the widget tails logs.
 */
export function parseLokiStreams(json: unknown): ParseResult {
  if (!isObj(json)) {
    return { ok: false, error: 'Unexpected response — not a Loki API?' };
  }
  if (json.status !== 'success') {
    const msg = typeof json.error === 'string' && json.error !== '' ? json.error : typeof json.message === 'string' ? json.message : '';
    return { ok: false, error: msg !== '' ? msg : 'Query failed' };
  }
  if (!isObj(json.data)) {
    return { ok: false, error: 'Unexpected response — not a Loki API?' };
  }
  const { resultType, result } = json.data;
  if (resultType !== 'streams') {
    return { ok: false, error: 'This widget expects a log query (one returning log lines), not a metric query such as rate() or count_over_time()' };
  }
  if (!Array.isArray(result)) {
    return { ok: false, error: 'Unexpected response — not a Loki API?' };
  }
  const lines: LogLine[] = [];
  for (const stream of result) {
    if (!isObj(stream) || !Array.isArray(stream.values)) {
      continue;
    }
    const labels: Record<string, string> = {};
    if (isObj(stream.stream)) {
      for (const [k, v] of Object.entries(stream.stream)) {
        labels[k] = String(v);
      }
    }
    const lk = labelsKey(labels);
    for (const entry of stream.values) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !/^\d+$/.test(entry[0]) || typeof entry[1] !== 'string') {
        continue;
      }
      const tsNs = entry[0];
      lines.push({
        tsNs,
        tsMs: Math.floor(Number(tsNs.length > 6 ? tsNs.slice(0, -6) : '0')),
        text: entry[1],
        labels,
        key: `${tsNs}|${lk}|${entry[1]}`,
      });
    }
  }
  lines.sort((a, b) => compareNs(a.tsNs, b.tsNs));
  return { ok: true, lines };
}

/**
 * Merges newly fetched lines into the kept ones: de-duplicated by
 * (timestamp, stream, text), oldest first, trimmed to the newest `max`.
 * `added` are the incoming lines that were not already kept (oldest first).
 */
export function mergeLines(existing: readonly LogLine[], incoming: readonly LogLine[], max: number): { lines: LogLine[]; added: LogLine[] } {
  const seen = new Set(existing.map(l => l.key));
  const added: LogLine[] = [];
  for (const l of incoming) {
    if (!seen.has(l.key)) {
      seen.add(l.key);
      added.push(l);
    }
  }
  const merged = [...existing, ...added].sort((a, b) => compareNs(a.tsNs, b.tsNs));
  return { lines: merged.length > max ? merged.slice(merged.length - max) : merged, added };
}

/** Newest timestamp (ns string) among the lines, or null when there are none. */
export function newestTsNs(lines: readonly LogLine[]): string | null {
  let newest: string | null = null;
  for (const l of lines) {
    if (newest === null || compareNs(l.tsNs, newest) > 0) {
      newest = l.tsNs;
    }
  }
  return newest;
}

/** Case-insensitive substring match; an empty filter matches every line. */
export function lineMatchesFilter(text: string, filter: string): boolean {
  const f = filter.trim();
  return f === '' || text.toLowerCase().includes(f.toLowerCase());
}

/** Compact "k=v, k=v" form of the stream labels for tooltips. */
export function formatLabels(labels: Record<string, string>): string {
  return Object.entries(labels).map(([k, v]) => `${k}="${v}"`).join(', ');
}
