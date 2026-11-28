/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/influxdb-stat/settings';
import { widgetComp } from '@/widgets/influxdb-stat/widget'
import { screen } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'

function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    baseUrl: 'http://influx.local:8086',
    org: 'acme corp',
    token: 'secret-token',
    query: 'from(bucket: "b") |> range(start: -1h) |> last()',
    refreshSecs: 60,
    unit: '',
    decimals: null,
    warn: null,
    crit: null,
    invert: false,
    ...settings
  }
}

function csv(...values: number[]) {
  return [
    '#group,false,false,true,false,false',
    '#datatype,string,long,dateTime:RFC3339,dateTime:RFC3339,double',
    '#default,_result,,,,',
    ',result,table,_start,_time,_value',
    ...values.map((v, i) => `,,0,2023-01-01T00:00:00Z,2023-01-01T00:0${i}:00Z,${v}`),
    '', ''
  ].join('\r\n');
}

function res(body: string, overrides?: Partial<{ ok: boolean; status: number; error?: string }>) {
  return { ok: true, status: 200, statusText: 'OK', body, ...overrides };
}

function setupSut(settings: Settings, optional?: SetupWidgetSutOptional) {
  return setupWidgetSut(widgetComp, settings, optional);
}

describe('InfluxDB Stat Widget', () => {
  it('should render a "not specified" note without URL, org or query, and without a token', () => {
    const request = jest.fn();
    const { comp } = setupSut(fixtureSettings({ org: '' }), { mockWidgetApi: { http: { request } } });
    expect(screen.getByText(/organization \/ query not specified/i)).toBeInTheDocument();
    comp.unmount();
    setupSut(fixtureSettings({ token: '' }), { mockWidgetApi: { http: { request } } });
    expect(screen.getByText(/api token not specified/i)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  })

  it('should POST the Flux query with token auth and the Flux/CSV content types', async () => {
    const request = jest.fn(async () => res(csv(42)));
    setupSut(fixtureSettings({ baseUrl: 'http://influx.local:8086/' }), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText('42.0')).toBeInTheDocument();
    expect(request).toBeCalledWith(expect.objectContaining({
      url: 'http://influx.local:8086/api/v2/query?org=acme%20corp',
      method: 'POST',
      headers: { Authorization: 'Token secret-token', 'Content-Type': 'application/vnd.flux', Accept: 'application/csv' },
      body: 'from(bucket: "b") |> range(start: -1h) |> last()',
    }));
  })

  it('should show the last row\'s value with unit and decimals, and a sparkline for several rows', async () => {
    const request = jest.fn(async () => res(csv(1, 2, 3.14159)));
    const { comp } = setupSut(fixtureSettings({ unit: 'ms', decimals: 3 }), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText('3.142')).toBeInTheDocument();
    expect(screen.getByText('ms')).toBeInTheDocument();
    expect(comp.container.querySelector('svg polyline')).not.toBeNull();
  })

  it('should not draw a sparkline for a single row', async () => {
    const { comp } = setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request: jest.fn(async () => res(csv(5))) } } });

    await screen.findByText('5.00');
    expect(comp.container.querySelector('svg')).toBeNull();
  })

  it('should color the value by thresholds', async () => {
    const { comp } = setupSut(fixtureSettings({ warn: 50, crit: 90 }), { mockWidgetApi: { http: { request: jest.fn(async () => res(csv(95))) } } });
    expect(await screen.findByText('95.0')).toHaveClass('value-crit');
    comp.unmount();

    setupSut(fixtureSettings({ warn: 50, crit: 90 }), { mockWidgetApi: { http: { request: jest.fn(async () => res(csv(60))) } } });
    expect(await screen.findByText('60.0')).toHaveClass('value-warn');
  })

  it('should invert thresholds when lower is worse', async () => {
    setupSut(fixtureSettings({ warn: 30, crit: 10, invert: true }), { mockWidgetApi: { http: { request: jest.fn(async () => res(csv(5))) } } });
    expect(await screen.findByText('5.00')).toHaveClass('value-crit');
  })

  it('should move through states on refresh: value -> threshold change -> error -> recovery', async () => {
    const request = jest.fn()
      .mockResolvedValueOnce(res(csv(10)))
      .mockResolvedValueOnce(res(csv(95)))
      .mockResolvedValueOnce(res('', { ok: false, status: 0, error: 'Unable to connect' }))
      .mockResolvedValue(res(csv(20)));
    const { userEvent } = setupSut(fixtureSettings({ warn: 50, crit: 90 }), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText('10.0')).not.toHaveClass('value-crit');
    await userEvent.click(screen.getByTitle(/refresh now/i));
    expect(await screen.findByText('95.0')).toHaveClass('value-crit');
    await userEvent.click(screen.getByTitle(/refresh now/i));
    expect(await screen.findByText('Unable to connect')).toBeInTheDocument();
    expect(screen.queryByText('95.0')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTitle(/refresh now/i));
    expect(await screen.findByText('20.0')).not.toHaveClass('value-crit');
    expect(screen.queryByText('Unable to connect')).not.toBeInTheDocument();
  })

  it('should show "No data" for an empty result', async () => {
    setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request: jest.fn(async () => res('#datatype,string,long,double\n,result,table,_value\n\n')) } } });
    expect(await screen.findByText('No data')).toBeInTheDocument();
  })

  it('should show a non-numeric value as text', async () => {
    setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request: jest.fn(async () => res('#datatype,string,long,string\n,result,table,_value\n,,0,degraded\n')) } } });
    expect(await screen.findByText('degraded')).toBeInTheDocument();
  })

  it('should show the query error of a 200 error table', async () => {
    const body = '#datatype,string,string\n#group,true,true\n#default,,\n,error,reference\n,"compilation failed: undefined identifier x",897\n';
    setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request: jest.fn(async () => res(body)) } } });
    expect(await screen.findByText(/compilation failed: undefined identifier x/i)).toBeInTheDocument();
  })

  it('should show the JSON error message with a hint to check the token on 401', async () => {
    const body = JSON.stringify({ code: 'unauthorized', message: 'unauthorized access' });
    setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request: jest.fn(async () => res(body, { ok: false, status: 401 })) } } });
    expect(await screen.findByText('InfluxDB API 401 — check the API token — unauthorized access')).toBeInTheDocument();
  })

  it('should decrypt an encrypted token and send the plaintext, never the ciphertext', async () => {
    const request = jest.fn(async () => res(csv(1)));
    const decryptString = jest.fn(async () => 'plain-token');
    setupSut(fixtureSettings({ token: 'enc:v1:Q0lQSEVS' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    await screen.findByText('1.00');
    expect(request).toBeCalledWith(expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Token plain-token' }) }));
    expect(JSON.stringify(request.mock.calls)).not.toContain('enc:v1:');
  })

  it('should show a re-enter error and make no request when the token can\'t be decrypted', async () => {
    const request = jest.fn(async () => res(csv(1)));
    const decryptString = jest.fn(async () => { throw new Error('decrypt failed'); });
    setupSut(fixtureSettings({ token: 'enc:v1:Rk9SRUlHTg==' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    expect(await screen.findByText(/can't be decrypted on this machine/i)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  })

  it('should make no request while the token is still being decrypted', async () => {
    const request = jest.fn(async () => res(csv(1)));
    let release: (v: string) => void = () => undefined;
    const decryptString = jest.fn(() => new Promise<string>(resolve => { release = resolve; }));
    setupSut(fixtureSettings({ token: 'enc:v1:Q0lQSEVS' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    await screen.findByText('Loading…');
    expect(request).not.toHaveBeenCalled();
    release('late-token');
    await screen.findByText('1.00');
    expect(request).toBeCalledWith(expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Token late-token' }) }));
  })
})
