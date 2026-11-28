/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { formatInfluxValue, influxErrorMessage, parseAnnotatedCsv, parseCsvRecords, parseInfluxStat } from '@/widgets/influxdb-stat/parse';

// Shape copied from https://docs.influxdata.com/influxdb/v2/reference/syntax/annotated-csv/ (example output)
const singleTable = [
  '#group,false,false,true,true,false,false,true,true,true,true',
  '#datatype,string,long,dateTime:RFC3339,dateTime:RFC3339,dateTime:RFC3339,double,string,string,string,string',
  '#default,mean,,,,,,,,,',
  ',result,table,_start,_stop,_time,_value,_field,_measurement,host,region',
  ',,0,2022-12-31T05:41:24Z,2023-01-31T05:41:24.001Z,2023-01-01T00:52:00Z,15.43,mem,m,A,east',
  ',,0,2022-12-31T05:41:24Z,2023-01-31T05:41:24.001Z,2023-01-01T01:52:00Z,20.5,mem,m,A,east',
  ',,0,2022-12-31T05:41:24Z,2023-01-31T05:41:24.001Z,2023-01-01T02:52:00Z,42.125,mem,m,A,east',
  '',
  ''
].join('\r\n');

// two tables (one per host) separated by an empty line, each with its own annotations and header
const twoTables = [
  '#group,false,false,true,false,false,true',
  '#datatype,string,long,dateTime:RFC3339,dateTime:RFC3339,double,string',
  '#default,_result,,,,,',
  ',result,table,_start,_time,_value,host',
  ',,0,2023-01-01T00:00:00Z,2023-01-01T00:10:00Z,1,a',
  ',,0,2023-01-01T00:00:00Z,2023-01-01T00:20:00Z,2,a',
  '',
  '#group,false,false,true,false,false,true',
  '#datatype,string,long,dateTime:RFC3339,dateTime:RFC3339,double,string',
  '#default,_result,,,,,',
  ',result,table,_start,_time,_value,host',
  ',,1,2023-01-01T00:00:00Z,2023-01-01T00:10:00Z,10,b',
  ',,1,2023-01-01T00:00:00Z,2023-01-01T00:20:00Z,30,b',
  '',
].join('\n');

describe('Influx CSV parsing', () => {
  it('should split records honoring quotes, escaped quotes, embedded commas and newlines', () => {
    expect(parseCsvRecords('a,"b,c","say ""hi""","line1\nline2",\n,x')).toEqual([
      ['a', 'b,c', 'say "hi"', 'line1\nline2', ''],
      ['', 'x'],
    ]);
    expect(parseCsvRecords('a,b\r\nc,d\r\n')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseCsvRecords('')).toEqual([]);
  })

  it('should read annotations, the header and rows of a single table', () => {
    const tables = parseAnnotatedCsv(singleTable);
    expect(tables).toHaveLength(1);
    expect(tables[0].columns).toEqual(['result', 'table', '_start', '_stop', '_time', '_value', '_field', '_measurement', 'host', 'region']);
    expect(tables[0].datatypes[5]).toBe('double');
    expect(tables[0].defaults[0]).toBe('mean');
    expect(tables[0].rows).toHaveLength(3);
  })

  it('should split multiple tables on empty lines and keep each table\'s annotations', () => {
    const tables = parseAnnotatedCsv(twoTables);
    expect(tables.map(t => t.rows.length)).toEqual([2, 2]);
    expect(tables[1].rows[0][tables[1].columns.indexOf('host')]).toBe('b');
  })

  it('should start a new table at fresh annotations even without an empty line', () => {
    const csv = ['#datatype,string,long,double', ',result,table,_value', ',,0,1', '#datatype,string,long,double', ',result,table,_value', ',,1,2'].join('\n');
    expect(parseAnnotatedCsv(csv).map(t => t.rows.length)).toEqual([1, 1]);
  })
})

describe('Influx stat extraction', () => {
  it('should take _value of the last row, with time and the table\'s values as points', () => {
    const r = parseInfluxStat(singleTable);
    expect(r).toEqual({ ok: true, result: { value: 42.125, rawValue: '42.125', time: '2023-01-01T02:52:00Z', points: [15.43, 20.5, 42.125], rowCount: 3, tableCount: 1 } });
  })

  it('should use the last row of the last table and count rows across tables', () => {
    const r = parseInfluxStat(twoTables);
    expect(r.ok && r.result).toMatchObject({ value: 30, points: [10, 30], rowCount: 4, tableCount: 2 });
  })

  it('should read quoted fields and long values, and ignore quoted commas in other columns', () => {
    const csv = [
      '#datatype,string,long,dateTime:RFC3339,long,string',
      '#group,false,false,false,false,true',
      '#default,_result,,,,',
      ',result,table,_time,_value,note',
      ',,0,2023-01-01T00:00:00Z,"7","has, comma and ""quotes"""',
    ].join('\n');
    expect(parseInfluxStat(csv)).toMatchObject({ ok: true, result: { value: 7, points: [7] } });
  })

  it('should keep a non-numeric last value as text', () => {
    const csv = ['#datatype,string,long,string', ',result,table,_value', ',,0,degraded'].join('\n');
    expect(parseInfluxStat(csv)).toMatchObject({ ok: true, result: { value: null, rawValue: 'degraded', points: [] } });
  })

  it('should fill an empty cell from the #default annotation', () => {
    const csv = ['#datatype,string,long,double', '#default,_result,,5', ',result,table,_value', ',,0,'].join('\n');
    expect(parseInfluxStat(csv)).toMatchObject({ ok: true, result: { value: 5 } });
  })

  it('should report no rows as a null value', () => {
    const csv = ['#datatype,string,long,double', ',result,table,_value', ''].join('\n');
    expect(parseInfluxStat(csv)).toEqual({ ok: true, result: { value: null, rawValue: '', time: '', points: [], rowCount: 0, tableCount: 1 } });
    expect(parseInfluxStat('')).toMatchObject({ ok: true, result: { rowCount: 0 } });
  })

  it('should report an error table (sent with HTTP 200)', () => {
    const csv = '#datatype,string,string\n#group,true,true\n#default,,\n,error,reference\n,"failed to create physical plan: invalid time bounds",897\n';
    expect(parseInfluxStat(csv)).toEqual({ ok: false, error: 'failed to create physical plan: invalid time bounds' });
  })

  it('should complain when the result has no _value column', () => {
    const csv = ['#datatype,string,long,string', ',result,table,name', ',,0,x'].join('\n');
    expect(parseInfluxStat(csv)).toEqual({ ok: false, error: expect.stringMatching(/no _value column/i) });
  })
})

describe('Influx helpers', () => {
  it('should format values with fixed or automatic decimals', () => {
    expect(formatInfluxValue(3.14159, null)).toBe('3.14');
    expect(formatInfluxValue(42.125, null)).toBe('42.1');
    expect(formatInfluxValue(1234.5, null)).toBe('1235');
    expect(formatInfluxValue(42.125, 0)).toBe('42');
    expect(formatInfluxValue(42.125, 3)).toBe('42.125');
  })

  it('should read the message of a JSON error body', () => {
    expect(influxErrorMessage('{"code":"unauthorized","message":"unauthorized access"}')).toBe('unauthorized access');
    expect(influxErrorMessage('<html>')).toBe('');
    expect(influxErrorMessage('{"x":1}')).toBe('');
  })
})
