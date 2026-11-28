/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/* InfluxDB v2 annotated CSV (https://docs.influxdata.com/influxdb/v2/reference/syntax/annotated-csv/):
 *
 *   #group,false,false,true,...      annotation rows: first cell is the annotation name
 *   #datatype,string,long,double,... (#group, #datatype, #default)
 *   #default,_result,,,...
 *   ,result,table,_time,_value,...   header row: first cell empty (the annotation column)
 *   ,,0,2023-01-01T00:52:00Z,15.43   data rows
 *   <empty line>                     a new table starts after an empty line (and gets its own annotations + header)
 */

export interface CsvTable {
  /** header row cells without the leading annotation column */
  columns: string[];
  /** #datatype values aligned with `columns`, [] when the table had none */
  datatypes: string[];
  /** #default values aligned with `columns` ('' = no default) */
  defaults: string[];
  rows: string[][];
}

/** RFC 4180 record splitter: quoted fields may hold commas, newlines and "" escapes. */
export function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const endField = () => {
    record.push(field);
    field = '';
    fieldStarted = false;
  };
  const endRecord = () => {
    endField();
    records.push(record);
    record = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === ',') {
      endField();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++;
      }
      endRecord();
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  if (field !== '' || fieldStarted || record.length > 0) {
    endRecord();
  }
  return records;
}

function isBlank(record: readonly string[]): boolean {
  return record.every(c => c === '');
}

/**
 * Splits annotated CSV into tables. Annotation rows (`#...`) are collected per
 * table, a blank line or a fresh annotation block after data rows starts a new
 * table, and the first non-annotation row of a table is its header.
 */
export function parseAnnotatedCsv(text: string): CsvTable[] {
  const tables: CsvTable[] = [];
  let current: CsvTable | null = null;
  let annotations: Record<string, string[]> = {};
  const dropFirst = (cells: string[]) => cells.slice(1);
  for (const record of parseCsvRecords(text)) {
    if (isBlank(record)) {
      current = null;
      annotations = {};
      continue;
    }
    const first = record[0];
    if (first.startsWith('#')) {
      if (current !== null && current.rows.length > 0) {
        current = null; // annotations after data rows: a new table without a separating blank line
        annotations = {};
      }
      annotations[first.toLowerCase()] = dropFirst(record);
      continue;
    }
    if (current === null) {
      current = {
        columns: dropFirst(record),
        datatypes: annotations['#datatype'] ?? [],
        defaults: annotations['#default'] ?? [],
        rows: [],
      };
      tables.push(current);
      annotations = {};
    } else {
      current.rows.push(dropFirst(record));
    }
  }
  return tables;
}

export interface InfluxResult {
  /** `_value` of the last row, null when the result has no rows */
  value: number | null;
  /** the last row's `_value` as text (shown when it isn't a number) */
  rawValue: string;
  /** `_time` of the last row, '' when absent */
  time: string;
  /** numeric `_value`s of the table the last row belongs to (for a sparkline) */
  points: number[];
  rowCount: number;
  tableCount: number;
}

export type InfluxParseResult = { ok: true; result: InfluxResult } | { ok: false; error: string };

const numericTypes = new Set(['double', 'long', 'unsignedLong']);

/**
 * Extracts the stat from a Flux query response: the `_value` of the last data
 * row of the last table that has a `_value` column. An error response
 * (`,error,reference` table, which Influx can send with HTTP 200) is reported.
 */
export function parseInfluxStat(csv: string): InfluxParseResult {
  const tables = parseAnnotatedCsv(csv);
  const errTable = tables.find(t => t.columns.includes('error') && !t.columns.includes('_value'));
  if (errTable !== undefined) {
    const idx = errTable.columns.indexOf('error');
    const msg = errTable.rows.length > 0 ? errTable.rows[0][idx] : '';
    return { ok: false, error: msg !== undefined && msg !== '' ? msg : 'Query failed' };
  }
  const valueTables = tables.filter(t => t.columns.includes('_value'));
  if (tables.length > 0 && valueTables.length === 0) {
    return { ok: false, error: 'No _value column in the result — end the Flux query so it returns a _value (e.g. |> last() or |> mean())' };
  }
  let rowCount = 0;
  for (const t of valueTables) {
    rowCount += t.rows.length;
  }
  const last = [...valueTables].reverse().find(t => t.rows.length > 0);
  if (last === undefined) {
    return { ok: true, result: { value: null, rawValue: '', time: '', points: [], rowCount: 0, tableCount: valueTables.length } };
  }
  const vIdx = last.columns.indexOf('_value');
  const tIdx = last.columns.indexOf('_time');
  const cell = (row: string[], idx: number) => {
    const v = idx >= 0 ? row[idx] ?? '' : '';
    return v === '' && idx >= 0 ? last.defaults[idx] ?? '' : v;
  };
  const dtype = last.datatypes[vIdx] ?? '';
  const toNum = (raw: string): number | null => {
    if (raw.trim() === '' || (dtype !== '' && !numericTypes.has(dtype))) {
      return null;
    }
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const lastRow = last.rows[last.rows.length - 1];
  const rawValue = cell(lastRow, vIdx);
  const points = last.rows.map(r => toNum(cell(r, vIdx))).filter((n): n is number => n !== null);
  return {
    ok: true,
    result: {
      value: toNum(rawValue),
      rawValue,
      time: cell(lastRow, tIdx),
      points,
      rowCount,
      tableCount: valueTables.length,
    }
  };
}

/** Formats a stat value: fixed `decimals` when set, otherwise the compact default. */
export function formatInfluxValue(value: number, decimals: number | null): string {
  if (decimals !== null) {
    return value.toFixed(Math.min(10, Math.max(0, decimals)));
  }
  const abs = Math.abs(value);
  return value.toFixed(abs < 10 ? 2 : abs < 100 ? 1 : 0);
}

/** Message of an InfluxDB JSON error body (`{code, message}`), '' when it isn't one. */
export function influxErrorMessage(body: string): string {
  try {
    const json: unknown = JSON.parse(body);
    if (typeof json === 'object' && json !== null && typeof (json as Record<string, unknown>).message === 'string') {
      return (json as { message: string }).message;
    }
  } catch {
    // not JSON
  }
  return '';
}
