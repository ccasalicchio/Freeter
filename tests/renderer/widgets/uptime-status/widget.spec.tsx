/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/uptime-status/settings';
import { widgetComp } from '@/widgets/uptime-status/widget'
import { parseHealthchecks, parseKuma, formatSummary, mapKumaStatus, normalizeKumaTime } from '@/widgets/uptime-status/parse';
import { screen, waitFor } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'

function fixtureSettings(settings: Partial<Settings>): Settings {
  return {
    provider: 'uptime-kuma',
    baseUrl: 'http://kuma.local:3001',
    slug: 'main',
    apiKey: '',
    refreshSecs: 60,
    notifyOnDown: false,
    ...settings
  }
}

// Shapes copied from uptime-kuma server/routers/status-page-router.js (GET /api/status-page/:slug and
// /api/status-page/heartbeat/:slug; checked against 2.0.2 and master 3.0.0-beta.3). Heartbeat status: 0 DOWN, 1 UP, 2 PENDING, 3 MAINTENANCE.
const kumaPage = {
  config: { slug: 'main', title: 'Main' },
  incidents: [],
  publicGroupList: [
    { id: 1, name: 'Services', weight: 1, monitorList: [
      { id: 11, name: 'Website', sendUrl: false, type: 'http' },
      { id: 12, name: 'API', sendUrl: false, type: 'http' },
    ] },
    { id: 2, name: 'Infra', weight: 2, monitorList: [
      { id: 13, name: 'Database', sendUrl: false, type: 'port' },
      { id: 14, name: 'Backup job', sendUrl: false, type: 'push' },
      { id: 15, name: 'Brand new', sendUrl: false, type: 'http' },
    ] },
  ],
  maintenanceList: []
};

function kumaHeartbeats(overrides: Record<string, number> = {}) {
  const t = (minsAgo: number) => new Date(Date.now() - minsAgo * 60000).toISOString().replace('T', ' ').replace('Z', '');
  const status = { 11: 1, 12: 1, 13: 1, 14: 3, ...overrides } as Record<string, number>;
  return {
    heartbeatList: {
      11: [{ status: 0, time: t(10), msg: '', ping: null }, { status: status[11], time: t(5), msg: '', ping: 20 }],
      12: [{ status: status[12], time: t(3), msg: '', ping: 30 }],
      13: [{ status: status[13], time: t(120), msg: '', ping: 5 }],
      14: [{ status: status[14], time: t(1), msg: '', ping: null }],
      15: [],
    },
    uptimeList: { '11_24': 0.9993, '12_24': 1, '13_24': 1, '14_24': 1 }
  };
}

// Shape copied from https://healthchecks.io/docs/api/ (GET /api/v3/checks/)
const hcFixture = {
  checks: [
    { name: 'Filesystem Backup', slug: 'filesystem-backup', tags: 'backup fs', grace: 600, n_pings: 1, status: 'up', started: false,
      last_ping: new Date(Date.now() - 2 * 3600000).toISOString(), next_ping: '2099-03-24T15:02:03+00:00', uuid: '31365bce-8da9-4729-8ff3-aaa71d56b712',
      ping_url: 'https://hc-ping.com/31365bce-8da9-4729-8ff3-aaa71d56b712', timeout: 3600 },
    { name: 'Database Backup', slug: 'database-backup', status: 'down', started: false,
      last_ping: new Date(Date.now() - 3 * 86400000).toISOString(), next_ping: null, uuid: '803f680d-e89b-492b-82ef-2be7b774a92d', schedule: '15 5 * * *', tz: 'UTC' },
    { name: 'Late Job', status: 'grace', last_ping: new Date(Date.now() - 60000).toISOString(), uuid: 'u3' },
    { name: 'Old Job', status: 'paused', last_ping: new Date(Date.now() - 86400000).toISOString(), uuid: 'u4' },
    { name: 'Never Pinged', status: 'new', last_ping: null, uuid: 'u5' },
  ]
};

function res(body: unknown, overrides?: Partial<{ ok: boolean; status: number; body: string; error?: string }>) {
  return { ok: true, status: 200, statusText: 'OK', body: JSON.stringify(body), ...overrides };
}

function kumaRequest(heartbeats: () => unknown = () => kumaHeartbeats()) {
  return jest.fn(async (cfg: { url: string }) => cfg.url.includes('/heartbeat/') ? res(heartbeats()) : res(kumaPage));
}

function setupSut(settings: Settings, optional?: SetupWidgetSutOptional) {
  return setupWidgetSut(widgetComp, settings, optional);
}

describe('Uptime Status parsing', () => {
  it('should parse the Uptime Kuma status page + heartbeat shapes', () => {
    const r = parseKuma(kumaPage, kumaHeartbeats());
    expect(r.ok).toBe(true);
    if (!r.ok) { return; }
    expect(r.checks.map(c => [c.name, c.status])).toEqual([
      ['Website', 'up'], ['API', 'up'], ['Database', 'up'], ['Backup job', 'paused'], ['Brand new', 'unknown'],
    ]);
    expect(r.checks[0].detail).toBe('24 h uptime 99.93%');
    expect(r.checks[4].lastSeen).toBeNull();
  })

  it('should map Uptime Kuma heartbeat statuses', () => {
    expect([0, 1, 2, 3, 9, undefined].map(mapKumaStatus)).toEqual(['down', 'up', 'grace', 'paused', 'unknown', 'unknown']);
  })

  it('should treat Uptime Kuma zone-less heartbeat times as UTC', () => {
    expect(normalizeKumaTime('2026-01-02 03:04:05.000')).toBe('2026-01-02T03:04:05.000Z');
    expect(normalizeKumaTime('2026-01-02T03:04:05.000Z')).toBe('2026-01-02T03:04:05.000Z');
    expect(normalizeKumaTime('garbage')).toBeNull();
  })

  it('should reject unexpected Uptime Kuma shapes', () => {
    expect(parseKuma({ msg: 'Status Page Not Found' }, {}).ok).toBe(false);
    expect(parseKuma(kumaPage, [1]).ok).toBe(false);
  })

  it('should parse the Healthchecks checks shape and map statuses', () => {
    const r = parseHealthchecks(hcFixture);
    expect(r.ok).toBe(true);
    if (!r.ok) { return; }
    expect(r.checks.map(c => [c.name, c.status])).toEqual([
      ['Filesystem Backup', 'up'], ['Database Backup', 'down'], ['Late Job', 'grace'], ['Old Job', 'paused'], ['Never Pinged', 'unknown'],
    ]);
    expect(r.checks[0].id).toBe('31365bce-8da9-4729-8ff3-aaa71d56b712');
    expect(r.checks[4].lastSeen).toBeNull();
    expect(parseHealthchecks({ error: 'nope' }).ok).toBe(false);
  })

  it('should format summary counts', () => {
    const r = parseHealthchecks(hcFixture);
    expect(r.ok && formatSummary(r.checks)).toBe('1 up · 1 down · 1 grace · 1 paused · 1 unknown');
    expect(formatSummary([])).toBe('no checks');
  })
})

describe('Uptime Status Widget (Uptime Kuma)', () => {
  it('should render a "not specified" note without a URL or slug', () => {
    setupSut(fixtureSettings({ baseUrl: '' }));
    expect(screen.getByText(/url not specified/i)).toBeInTheDocument();
  })

  it('should render a "slug not specified" note without a slug', () => {
    setupSut(fixtureSettings({ slug: ' ' }));
    expect(screen.getByText(/slug not specified/i)).toBeInTheDocument();
  })

  it('should request both status page endpoints without credentials, and render checks, summary and time since', async () => {
    const request = kumaRequest();
    setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText('Website')).toBeInTheDocument();
    expect(screen.getByText('Backup job')).toBeInTheDocument();
    expect(screen.getByText('3 up · 1 paused · 1 unknown')).toBeInTheDocument();
    expect(screen.getByText('5m ago')).toBeInTheDocument();
    const urls = request.mock.calls.map(c => c[0].url);
    expect(urls).toContain('http://kuma.local:3001/api/status-page/main');
    expect(urls).toContain('http://kuma.local:3001/api/status-page/heartbeat/main');
    expect(request.mock.calls.every(c => !('headers' in c[0]))).toBe(true);
  })

  it('should render status dots by state and a red badge when something is down', async () => {
    setupSut(fixtureSettings({}), {
      mockWidgetApi: { http: { request: kumaRequest(() => kumaHeartbeats({ 12: 0, 13: 2 })) } }
    });

    const badge = await screen.findByText(/1 up · 1 down · 1 grace/);
    expect(badge).toHaveClass('badge-down');
    const dots = screen.getAllByLabelText(/^(up|down|grace|paused|unknown)$/);
    expect(dots.map(d => d.className.match(/dot-(\w+)/)?.[1])).toEqual(['up', 'down', 'grace', 'paused', 'unknown']);
  })

  it('should render an error state on a non-ok status page', async () => {
    const request = jest.fn(async () => res({}, { ok: false, status: 404 }));
    setupSut(fixtureSettings({}), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText(/status page 404/i)).toBeInTheDocument();
  })

  it('should render an error state on a request error and on a non-JSON body', async () => {
    setupSut(fixtureSettings({}), {
      mockWidgetApi: { http: { request: jest.fn(async () => res({}, { ok: false, status: 0, error: 'Unable to connect' })) } }
    });
    expect(await screen.findByText('Unable to connect')).toBeInTheDocument();
  })

  it('should render an error state when the body is not a status page', async () => {
    setupSut(fixtureSettings({}), {
      mockWidgetApi: { http: { request: jest.fn(async () => res({}, { body: '<html>login</html>' })) } }
    });
    expect(await screen.findByText(/not an uptime kuma status page/i)).toBeInTheDocument();
  })

  it('should notify only on an up -> down transition, not on first load', async () => {
    const show = jest.fn();
    let beats = kumaHeartbeats({ 12: 0 }); // API is already down on first load
    const request = kumaRequest(() => beats);
    const { userEvent } = setupSut(fixtureSettings({ notifyOnDown: true }), {
      mockWidgetApi: { http: { request }, notification: { show } }
    });

    expect(await screen.findByText(/1 down/)).toBeInTheDocument();
    expect(show).not.toBeCalled();

    beats = kumaHeartbeats({ 12: 0, 11: 0 }); // Website goes up -> down; API stays down
    await userEvent.click(screen.getByTitle(/refresh now/i));
    await waitFor(() => expect(show).toBeCalledTimes(1));
    expect(show).toBeCalledWith('Website is down', 'Uptime Kuma');

    beats = kumaHeartbeats({ 12: 0, 11: 0 }); // still down: no repeat
    await userEvent.click(screen.getByTitle(/refresh now/i));
    await screen.findByText(/2 down/);
    expect(show).toBeCalledTimes(1);
  })

  it('should not notify when notifyOnDown is off', async () => {
    const show = jest.fn();
    let beats = kumaHeartbeats();
    const { userEvent } = setupSut(fixtureSettings({ notifyOnDown: false }), {
      mockWidgetApi: { http: { request: kumaRequest(() => beats) }, notification: { show } }
    });
    await screen.findByText(/0 down|3 up/);
    beats = kumaHeartbeats({ 11: 0 });
    await userEvent.click(screen.getByTitle(/refresh now/i));
    await screen.findByText(/1 down/);
    expect(show).not.toBeCalled();
  })
})

describe('Uptime Status Widget (Healthchecks.io)', () => {
  const hc = (settings: Partial<Settings> = {}) => fixtureSettings({ provider: 'healthchecks', baseUrl: '', apiKey: 'ro-key', ...settings });

  it('should default to healthchecks.io and send the API key as X-Api-Key', async () => {
    const request = jest.fn(async () => res(hcFixture));
    setupSut(hc(), { mockWidgetApi: { http: { request } } });

    expect(await screen.findByText('Filesystem Backup')).toBeInTheDocument();
    expect(request).toBeCalledWith(expect.objectContaining({
      url: 'https://healthchecks.io/api/v3/checks/',
      headers: { 'X-Api-Key': 'ro-key' }
    }));
    expect(screen.getByText('2h ago')).toBeInTheDocument();
    expect(screen.getByText('3d ago')).toBeInTheDocument();
    expect(screen.getByText('1 up · 1 down · 1 grace · 1 paused · 1 unknown')).toHaveClass('badge-down');
  })

  it('should use a self-hosted base URL', async () => {
    const request = jest.fn(async () => res(hcFixture));
    setupSut(hc({ baseUrl: 'https://hc.example.com/' }), { mockWidgetApi: { http: { request } } });

    await screen.findByText('Filesystem Backup');
    expect(request).toBeCalledWith(expect.objectContaining({ url: 'https://hc.example.com/api/v3/checks/' }));
  })

  it('should show a note and not request when the API key is empty', () => {
    const request = jest.fn();
    setupSut(hc({ apiKey: '' }), { mockWidgetApi: { http: { request } } });

    expect(screen.getByText(/api key not specified/i)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  })

  it('should decrypt an encrypted API key and send the plaintext, never the ciphertext', async () => {
    const request = jest.fn(async () => res(hcFixture));
    const decryptString = jest.fn(async () => 'plain-key');
    setupSut(hc({ apiKey: 'enc:v1:Q0lQSEVS' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    await screen.findByText('Filesystem Backup');
    expect(request.mock.calls.every(c => (c as unknown as [{ headers: Record<string, string> }])[0].headers['X-Api-Key'] === 'plain-key')).toBe(true);
    expect(JSON.stringify(request.mock.calls)).not.toContain('enc:v1:');
  })

  it('should show a re-enter error and make no request, when the API key can\'t be decrypted', async () => {
    const request = jest.fn(async () => res(hcFixture));
    const decryptString = jest.fn(async () => { throw new Error('decrypt failed'); });
    setupSut(hc({ apiKey: 'enc:v1:Rk9SRUlHTg==' }), { mockWidgetApi: { http: { request }, safeStorage: { decryptString } } });

    expect(await screen.findByText(/can't be decrypted on this machine/i)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  })

  it('should hint to check the key on 401', async () => {
    setupSut(hc(), { mockWidgetApi: { http: { request: jest.fn(async () => res({}, { ok: false, status: 401 })) } } });

    expect(await screen.findByText(/checks api 401 — check the api key/i)).toBeInTheDocument();
  })

  it('should notify on up -> down only, with nothing on first load', async () => {
    const show = jest.fn();
    const down = { checks: hcFixture.checks.map(c => c.name === 'Filesystem Backup' ? { ...c, status: 'down' } : c) };
    const request = jest.fn()
      .mockResolvedValueOnce(res(hcFixture))
      .mockResolvedValue(res(down));
    const { userEvent } = setupSut(hc({ notifyOnDown: true }), { mockWidgetApi: { http: { request }, notification: { show } } });

    await screen.findByText('1 up · 1 down · 1 grace · 1 paused · 1 unknown');
    expect(show).not.toBeCalled(); // "Database Backup" was already down on first load

    await userEvent.click(screen.getByTitle(/refresh now/i));
    await waitFor(() => expect(show).toBeCalledTimes(1));
    expect(show).toBeCalledWith('Filesystem Backup is down', 'Healthchecks.io');
  })
})
