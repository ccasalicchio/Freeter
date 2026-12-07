/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/loki-logs/settings';
import { widgetComp } from '@/widgets/loki-logs/widget'
import { screen, waitFor } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'

function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    baseUrl: 'http://loki.local:3100',
    query: '{app="web"} |= "x"',
    lookbackMins: 15,
    refreshSecs: 60,
    maxLines: 200,
    tenantId: '',
    notifyOnMatch: false,
    notifyFilter: '',
    authType: 'none',
    username: '',
    password: '',
    token: '',
    ...settings
  }
}

/** nanosecond-epoch string for "ms ago" with a unique nanosecond tail */
const ns = (msAgo: number, tail = 0) => `${Date.now() - msAgo}${String(tail).padStart(6, '0')}`;

function streams(...lines: [string, string][]) {
  return { status: 'success', data: { resultType: 'streams', result: [{ stream: { app: 'web' }, values: lines }] } };
}

function res(body: unknown, overrides?: Partial<{ ok: boolean; status: number; body: string; error?: string }>) {
  return { ok: true, status: 200, statusText: 'OK', body: JSON.stringify(body), ...overrides };
}

function setupSut(settings: Settings, optional?: SetupWidgetSutOptional) {
  return setupWidgetSut(widgetComp, settings, optional);
}

const lineTexts = () => Array.from(document.querySelectorAll('.text')).map(e => e.textContent);

describe('Loki Logs Widget', () => {
  it('should render a "not specified" note without a URL or a query', () => {
    setupSut(fixtureSettings({ baseUrl: '' }));
    expect(screen.getByText(/url \/ query not specified/i)).toBeInTheDocument();
  })

  it('should request query_range with a lookback window, backward, and show the newest line first', async () => {
    const request = jest.fn(async () => res(streams([ns(5000, 1), 'older line'], [ns(1000, 2), 'newer line'])));
    const before = Date.now();
    setupSut(fixtureSettings({ maxLines: 50 }), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText('newer line')).toBeInTheDocument();
    expect(lineTexts()).toEqual(['newer line', 'older line']);
    expect(screen.getByText('2 lines')).toBeInTheDocument();
    const { url, headers } = (request.mock.calls[0] as unknown as [{ url: string; headers: Record<string, string> }])[0];
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe('http://loki.local:3100/loki/api/v1/query_range');
    expect(u.searchParams.get('query')).toBe('{app="web"} |= "x"');
    expect(u.searchParams.get('limit')).toBe('50');
    expect(u.searchParams.get('direction')).toBe('backward');
    const startMs = Number(u.searchParams.get('start')) / 1e6;
    expect(startMs).toBeGreaterThanOrEqual(before - 15 * 60000 - 1);
    expect(startMs).toBeLessThanOrEqual(Date.now() - 15 * 60000 + 1000);
    expect(Number(u.searchParams.get('end')) / 1e6).toBeGreaterThanOrEqual(before);
    expect(headers).toEqual({});
  })

  it('should poll forward from the last seen timestamp and de-duplicate overlapping lines', async () => {
    const t1 = ns(3000, 1);
    const t2 = ns(2000, 2);
    const request = jest.fn()
      .mockResolvedValueOnce(res(streams([t1, 'one'])))
      .mockResolvedValue(res(streams([t1, 'one'], [t2, 'two']))); // the overlap re-sends "one"
    const { userEvent } = setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request } } });

    await screen.findByText('one');
    await userEvent.click(screen.getByTitle(/refresh now/i));
    await screen.findByText('two');
    expect(lineTexts()).toEqual(['two', 'one']);
    const second = new URL((request.mock.calls[1] as unknown as [{ url: string }])[0].url);
    expect(second.searchParams.get('direction')).toBe('forward');
    expect(second.searchParams.get('start')).toBe(t1);
  })

  it('should keep at most maxLines lines, dropping the oldest', async () => {
    const request = jest.fn(async () => res(streams(...Array.from({ length: 15 }, (_, i) => [ns(20000 - i * 1000, i), `line ${i}`] as [string, string]))));
    setupSut(fixtureSettings({ maxLines: 10 }), { mockWidgetApi: { http: { request } } });

    await screen.findByText('10 lines');
    expect(lineTexts()[0]).toBe('line 14');
    expect(lineTexts()[9]).toBe('line 5');
  })

  it('should show an error for a metric query', async () => {
    const request = jest.fn(async () => res({ status: 'success', data: { resultType: 'matrix', result: [] } }));
    setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText(/expects a log query/i)).toBeInTheDocument();
  })

  it('should show the API error text for a 400 and a hint for a 401', async () => {
    setupSut(fixtureSettings({}), {
      mockWidgetApi: { http: { request: jest.fn(async () => res({}, { ok: false, status: 400, body: 'parse error at line 1, col 2: syntax error' })) } }
    });
    expect(await screen.findByText(/loki api 400 — parse error at line 1/i)).toBeInTheDocument();
  })

  it('should hint to check credentials on 401, and show a request error', async () => {
    const { comp } = setupSut(fixtureSettings({}), {
      mockWidgetApi: { http: { request: jest.fn(async () => res({}, { ok: false, status: 401, body: 'no org id' })) } }
    });
    expect(await screen.findByText(/loki api 401 — check credentials/i)).toBeInTheDocument();
    comp.unmount();
    setupSut(fixtureSettings({}), {
      mockWidgetApi: { http: { request: jest.fn(async () => res({}, { ok: false, status: 0, error: 'Unable to connect' })) } }
    });
    expect(await screen.findByText('Unable to connect')).toBeInTheDocument();
  })

  it('should recover from an error on the next refresh', async () => {
    const request = jest.fn()
      .mockResolvedValueOnce(res({}, { ok: false, status: 0, error: 'Unable to connect' }))
      .mockResolvedValue(res(streams([ns(1000, 1), 'back'])));
    const { userEvent } = setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request } } });

    await screen.findByText('Unable to connect');
    await userEvent.click(screen.getByTitle(/refresh now/i));
    expect(await screen.findByText('back')).toBeInTheDocument();
    expect(screen.queryByText('Unable to connect')).not.toBeInTheDocument();
  })

  it('should send basic auth and the X-Scope-OrgID header', async () => {
    const request = jest.fn(async () => res(streams()));
    setupSut(fixtureSettings({ authType: 'basic', username: '12345', password: 'tok', tenantId: 'team-a' }), { mockWidgetApi: { http: { request } } });

    await screen.findByText(/no log lines/i);
    expect(request).toBeCalledWith(expect.objectContaining({
      headers: { Authorization: `Basic ${btoa('12345:tok')}`, 'X-Scope-OrgID': 'team-a' }
    }));
  })

  it('should send a bearer token', async () => {
    const request = jest.fn(async () => res(streams()));
    setupSut(fixtureSettings({ authType: 'bearer', token: 'abc' }), { mockWidgetApi: { http: { request } } });

    await screen.findByText(/no log lines/i);
    expect(request).toBeCalledWith(expect.objectContaining({ headers: { Authorization: 'Bearer abc' } }));
  })

  it('should decrypt secrets and send the plaintext, never the ciphertext', async () => {
    const request = jest.fn(async () => res(streams()));
    const decryptString = jest.fn(async () => 'plain-token');
    setupSut(fixtureSettings({ authType: 'bearer', token: 'enc:v1:Q0lQSEVS' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    await screen.findByText(/no log lines/i);
    expect(request).toBeCalledWith(expect.objectContaining({ headers: { Authorization: 'Bearer plain-token' } }));
    expect(JSON.stringify(request.mock.calls)).not.toContain('enc:v1:');
  })

  it('should show a re-enter error and make no request when a secret can\'t be decrypted', async () => {
    const request = jest.fn(async () => res(streams()));
    const decryptString = jest.fn(async () => { throw new Error('decrypt failed'); });
    setupSut(fixtureSettings({ authType: 'basic', username: 'u', password: 'enc:v1:Rk9SRUlHTg==' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    expect(await screen.findByText(/can't be decrypted on this machine/i)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  })

  it('should make no request while a secret is still being decrypted', async () => {
    const request = jest.fn(async () => res(streams()));
    let release: (v: string) => void = () => undefined;
    const decryptString = jest.fn(() => new Promise<string>(resolve => { release = resolve; }));
    setupSut(fixtureSettings({ authType: 'bearer', token: 'enc:v1:Q0lQSEVS' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    await waitFor(() => expect(decryptString).toBeCalled());
    expect(request).not.toHaveBeenCalled();
    release('late-token');
    await waitFor(() => expect(request).toBeCalledTimes(1));
    expect(request).toBeCalledWith(expect.objectContaining({ headers: { Authorization: 'Bearer late-token' } }));
  })

  it('should not notify on the first load, then only for new lines that match the filter', async () => {
    const show = jest.fn();
    // built once: ns() reads the clock, so building it twice could give the
    // "same" lines new timestamps when a millisecond passes in between
    const later = res(streams([ns(2000, 2), 'all fine'], [ns(1500, 3), 'an Error happened']));
    const request = jest.fn()
      .mockResolvedValueOnce(res(streams([ns(5000, 1), 'ERROR already there'])))
      .mockResolvedValueOnce(later)
      .mockResolvedValue(later); // nothing new
    const { userEvent } = setupSut(fixtureSettings({ notifyOnMatch: true, notifyFilter: 'error' }), {
      mockWidgetApi: { http: { request }, notification: { show } }
    });

    await screen.findByText('ERROR already there');
    expect(show).not.toBeCalled();

    await userEvent.click(screen.getByTitle(/refresh now/i));
    await screen.findByText('an Error happened');
    expect(show).toBeCalledTimes(1);
    expect(show).toBeCalledWith('New log line', 'an Error happened');

    await userEvent.click(screen.getByTitle(/refresh now/i));
    await waitFor(() => expect(request).toBeCalledTimes(3));
    expect(show).toBeCalledTimes(1); // duplicates do not notify again
  })

  it('should not notify when notifyOnMatch is off', async () => {
    const show = jest.fn();
    const request = jest.fn()
      .mockResolvedValueOnce(res(streams([ns(5000, 1), 'a'])))
      .mockResolvedValue(res(streams([ns(1000, 2), 'error b'])));
    const { userEvent } = setupSut(fixtureSettings({ notifyOnMatch: false, notifyFilter: 'error' }), {
      mockWidgetApi: { http: { request }, notification: { show } }
    });
    await screen.findByText('a');
    await userEvent.click(screen.getByTitle(/refresh now/i));
    await screen.findByText('error b');
    expect(show).not.toBeCalled();
  })

  it('should summarize several matching lines in one notification', async () => {
    const show = jest.fn();
    const request = jest.fn()
      .mockResolvedValueOnce(res(streams([ns(5000, 1), 'a'])))
      .mockResolvedValue(res(streams([ns(2000, 2), 'boom 1'], [ns(1000, 3), 'boom 2'])));
    const { userEvent } = setupSut(fixtureSettings({ notifyOnMatch: true, notifyFilter: '' }), {
      mockWidgetApi: { http: { request }, notification: { show } }
    });
    await screen.findByText('a');
    await userEvent.click(screen.getByTitle(/refresh now/i));
    await screen.findByText('boom 2');
    expect(show).toBeCalledTimes(1);
    expect(show).toBeCalledWith('2 new log lines', 'boom 2');
  })

  it('should stop polling while paused and fetch again on resume', async () => {
    const request = jest.fn(async () => res(streams([ns(1000, 1), 'one'])));
    const { userEvent } = setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request } } });

    await screen.findByText('one');
    expect(request).toBeCalledTimes(1);

    await userEvent.click(screen.getByTitle('Pause'));
    expect(screen.getByText('paused')).toBeInTheDocument();
    expect(request).toBeCalledTimes(1);

    await userEvent.click(screen.getByTitle('Resume'));
    await waitFor(() => expect(request).toBeCalledTimes(2));
    expect(screen.queryByText('paused')).not.toBeInTheDocument();
  })
})
