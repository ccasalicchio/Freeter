/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export type UptimeStatus = 'up' | 'down' | 'grace' | 'paused' | 'unknown';

export interface UptimeCheck {
  /** stable id used to detect state transitions between refreshes */
  id: string;
  name: string;
  status: UptimeStatus;
  /** ISO timestamp of the last ping / heartbeat, null when unknown */
  lastSeen: string | null;
  /** extra hover text (e.g. 24 h uptime) */
  detail?: string;
}

export type ParseResult = { ok: true; checks: UptimeCheck[] } | { ok: false; error: string };

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Uptime Kuma stores heartbeat times as UTC "YYYY-MM-DD HH:mm:ss.SSS" with no
 * zone designator; make that an ISO-8601 UTC string so Date.parse doesn't read
 * it as local time. Values that already carry a zone are left alone.
 */
export function normalizeKumaTime(time: unknown): string | null {
  if (typeof time !== 'string' || time === '') {
    return null;
  }
  const iso = time.includes(' ') && !time.includes('T') ? time.replace(' ', 'T') : time;
  const withZone = /(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`;
  return Number.isNaN(Date.parse(withZone)) ? null : withZone;
}

/** Uptime Kuma heartbeat status: 0 DOWN, 1 UP, 2 PENDING, 3 MAINTENANCE */
export function mapKumaStatus(status: unknown): UptimeStatus {
  switch (status) {
    case 1: return 'up';
    case 0: return 'down';
    case 2: return 'grace';
    case 3: return 'paused';
    default: return 'unknown';
  }
}

/**
 * Parses GET /api/status-page/{slug} (monitor list in publicGroupList[].monitorList[])
 * together with GET /api/status-page/heartbeat/{slug} (heartbeatList / uptimeList).
 */
export function parseKuma(pageJson: unknown, heartbeatJson: unknown): ParseResult {
  if (!isObj(pageJson) || !Array.isArray(pageJson.publicGroupList)) {
    return { ok: false, error: 'Unexpected response — not an Uptime Kuma status page?' };
  }
  if (!isObj(heartbeatJson) || !isObj(heartbeatJson.heartbeatList)) {
    return { ok: false, error: 'Unexpected heartbeat response — not an Uptime Kuma status page?' };
  }
  const heartbeats = heartbeatJson.heartbeatList;
  const uptimes = isObj(heartbeatJson.uptimeList) ? heartbeatJson.uptimeList : {};
  const checks: UptimeCheck[] = [];
  for (const group of pageJson.publicGroupList) {
    const monitors = isObj(group) && Array.isArray(group.monitorList) ? group.monitorList : [];
    for (const monitor of monitors) {
      if (!isObj(monitor) || (typeof monitor.id !== 'number' && typeof monitor.id !== 'string')) {
        continue;
      }
      const beats = heartbeats[String(monitor.id)];
      const last = Array.isArray(beats) && beats.length > 0 ? beats[beats.length - 1] : null;
      const uptime = uptimes[`${monitor.id}_24`];
      checks.push({
        id: String(monitor.id),
        name: typeof monitor.name === 'string' && monitor.name !== '' ? monitor.name : `Monitor ${monitor.id}`,
        status: isObj(last) ? mapKumaStatus(last.status) : 'unknown',
        lastSeen: isObj(last) ? normalizeKumaTime(last.time) : null,
        detail: typeof uptime === 'number' ? `24 h uptime ${(uptime * 100).toFixed(2)}%` : undefined,
      });
    }
  }
  return { ok: true, checks };
}

/** Healthchecks.io status: new / up / grace / down / paused ('new' = never pinged yet) */
export function mapHealthchecksStatus(status: unknown): UptimeStatus {
  switch (status) {
    case 'up': return 'up';
    case 'down': return 'down';
    case 'grace': return 'grace';
    case 'paused': return 'paused';
    default: return 'unknown';
  }
}

/** Parses GET /api/v3/checks/ → `{ checks: [{ name, uuid, status, last_ping, ... }] }`. */
export function parseHealthchecks(json: unknown): ParseResult {
  if (!isObj(json) || !Array.isArray(json.checks)) {
    return { ok: false, error: 'Unexpected response — not a Healthchecks API v3?' };
  }
  const checks: UptimeCheck[] = [];
  json.checks.forEach((c, i) => {
    if (!isObj(c)) {
      return;
    }
    const name = typeof c.name === 'string' && c.name !== '' ? c.name : typeof c.slug === 'string' && c.slug !== '' ? c.slug : '(unnamed)';
    checks.push({
      id: typeof c.uuid === 'string' && c.uuid !== '' ? c.uuid : `${i}:${name}`,
      name,
      status: mapHealthchecksStatus(c.status),
      lastSeen: typeof c.last_ping === 'string' && !Number.isNaN(Date.parse(c.last_ping)) ? c.last_ping : null,
    });
  });
  return { ok: true, checks };
}

export type UptimeSummary = Record<UptimeStatus, number>;

export function summarizeChecks(checks: readonly UptimeCheck[]): UptimeSummary {
  const summary: UptimeSummary = { up: 0, down: 0, grace: 0, paused: 0, unknown: 0 };
  for (const c of checks) {
    summary[c.status]++;
  }
  return summary;
}

/** "12 up · 1 down · 2 grace" — zero counts omitted except "up"; "no checks" when empty. */
export function formatSummary(checks: readonly UptimeCheck[]): string {
  if (checks.length === 0) {
    return 'no checks';
  }
  const s = summarizeChecks(checks);
  const parts = [`${s.up} up`];
  if (s.down > 0) { parts.push(`${s.down} down`); }
  if (s.grace > 0) { parts.push(`${s.grace} grace`); }
  if (s.paused > 0) { parts.push(`${s.paused} paused`); }
  if (s.unknown > 0) { parts.push(`${s.unknown} unknown`); }
  return parts.join(' · ');
}

/** Names of checks that were seen in a non-down state before and are down now. */
export function findNewlyDown(prev: ReadonlyMap<string, UptimeStatus>, checks: readonly UptimeCheck[]): UptimeCheck[] {
  return checks.filter(c => {
    const before = prev.get(c.id);
    return c.status === 'down' && before !== undefined && before !== 'down';
  });
}
