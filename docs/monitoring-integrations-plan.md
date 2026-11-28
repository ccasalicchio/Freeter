# Monitoring & Reporting Integrations — Spec and Plan

Integrating Freeter with Grafana, Prometheus, and other monitoring/reporting
tools, so dashboards can show live health of externally connected apps.

Status: **specced, not started** · Author: v3 upgrade effort · Date: 2026-08-12

---

## 1. Why Freeter is a good fit (validated against the current architecture)

| Existing capability | Why it matters here |
|---|---|
| `http` widget API — requests run in the **main process** (`src/main/controllers/httpRequest.ts`) | No CORS/CSP limits. Prometheus/Grafana/Alertmanager APIs are directly callable — browsers can't do this without a proxy. Supports `timeoutMs`. |
| `safeStorage` widget API (OS keychain encryption; used by password-vault) | API tokens/service-account keys stored encrypted per widget, never in plaintext JSON. |
| **HTTP Monitor widget** (shipped 2026-08-12) | Established the poll-loop + status-dot + history-strip pattern all monitor widgets reuse. |
| Webpage widget (webview) | Fallback path for iframe-embedding full Grafana dashboards. |
| MCP server (own HTTP listener in main, bearer auth, stateless) | Reusable listener pattern for an inbound **webhook ingest** endpoint (alerts pushed *to* Freeter). |
| `dataStorage` per widget | Persist metric history/last-known state across restarts. |

**Gap to fill once, shared by all these widgets:** a tiny chart renderer.
Phase A ships an inline-SVG `Sparkline`/`BarStrip` helper (no dependency);
if richer charts are needed later, add **uPlot** (~45 KB, MIT) — not before.

---

## 2. Widget specs

### Phase A — foundations + Prometheus (highest value, zero server-side setup)

**A1. `prometheus-stat` — Prometheus Query widget** — ✅ shipped (2026-08-13)
- Settings: `baseUrl`, `query` (PromQL), `mode: 'instant' | 'range'`,
  `rangeMinutes` (default 60), `refreshSecs` (default 30, min 5), `unit`
  (suffix string), `thresholds: { warn?: number; crit?: number; invert?: bool }`,
  `authType: 'none' | 'basic' | 'bearer'` + credentials (safeStorage).
- Behavior: `GET {baseUrl}/api/v1/query?query=...` (instant) or
  `/api/v1/query_range?start=...&end=...&step=...` (range). Render: big value
  (first result series) colored by thresholds + sparkline of the range +
  series label. Multi-series: legend list, up to 5 series.
- API is stable Prometheus HTTP API v1 — also works as-is for **VictoriaMetrics,
  Thanos, Mimir, Cortex** (all Prometheus-compatible). One widget, five backends.

**A2. `json-stat` — Generic JSON Metric widget (the "other tools" catch-all)** — ✅ shipped (2026-08-13)
- Settings: `url`, `jsonPath` (dot/bracket path, e.g. `data.stats[0].cpu`),
  `label`, `unit`, `refreshSecs`, thresholds, auth (as A1), optional `headers`.
- Covers any reporting tool with a JSON endpoint (Datadog, New Relic, Zabbix,
  Netdata, custom app health endpoints) without one adapter per vendor.
- Implementation: reuse HTTP Monitor's poll loop; tiny path evaluator
  (no `eval`, no dependency).

**Shared work in Phase A:** ✅ shipped — `src/renderer/widgets/helpers.ts` gained
`usePolling(cb, secs)`, `Sparkline`, `thresholdColor()`, `getJsonPath()`,
`monitorAuthHeaders()`/`sanitizeMonitorAuth()` (auth fields are inlined per
widget for now; `BarStrip` deferred until a widget needs it). Credentials are
plain settings in this batch — safeStorage migration planned.

### Phase B — Grafana + Alertmanager

**B1. `grafana-alerts` — Grafana Alerts widget** — ✅ shipped (2026-08-13)
- Settings: `baseUrl`, service-account token (safeStorage), `stateFilter`
  (firing/pending/all), `labelFilter`, `refreshSecs`.
- API: `GET /api/alertmanager/grafana/api/v2/alerts` (unified alerting,
  Alertmanager-compatible schema). Render: count badge (red when firing > 0) +
  list rows (severity color, alert name, since-time); click → opens Grafana
  in browser (`shell.openExternalUrl`).
- The same widget with a different base path
  (`{baseUrl}/api/v2/alerts`) targets a **standalone Alertmanager** —
  expose as a `source: 'grafana' | 'alertmanager'` setting, one widget for both.

**B2. `grafana-panel` — Grafana Panel widget (visual embed)** — ✅ shipped (2026-08-13)
Two render modes (user picks; both documented in settings `moreInfo`):
1. **Server-rendered PNG** (default): `GET {baseUrl}/render/d-solo/{dashUid}/{slug}?panelId=N&width=&height=&from=&to=&tz=` with `Authorization: Bearer <sa token>`, fetched via the `http` API (binary → data URI). Requires the
   grafana-image-renderer plugin server-side; renderer enforces ≥1000×500 px
   minimums (we request that and downscale in CSS). Refresh on interval.
2. **Live iframe**: webview pointing at `{baseUrl}/d-solo/{uid}?orgId=1&panelId=N&kiosk`. Requires `allow_embedding = true` in grafana.ini and a
   logged-in session in the webview — zero extra plugins, fully interactive.
- Settings: `baseUrl`, `dashboardUid`, `panelId`, `mode`, `refreshSecs`,
  `timeRange` (e.g. `now-6h`), token (safeStorage).
- Shipped note: image mode required binary-safe HTTP — the `http` widget API
  gained `HttpRequestConfig.binary?: true` → `HttpResponse.bodyBase64`
  (base64 body from the main-process controller; backward compatible).
  Tokens are plain settings for now (safeStorage migration planned, as Phase A).

**B3. Dashboard deep links** — no new widget: document Link Opener tiles to
`{baseUrl}/d/{uid}` with the Grafana glyph (add a Grafana-style SVG to the
icon gallery — check trademark: use a generic "flame/graph" glyph, not the
Grafana logo).

### Phase C — push ingest (alerts come TO Freeter)

**C1. Webhook ingest endpoint on the existing MCP HTTP listener** — ✅ shipped (2026-08-13)
- `POST /ingest/{ingestToken}` on the same `127.0.0.1:39587` server (shares
  the MCP listener — the endpoint is live only while the MCP server is
  enabled). Per-widget random token generated in the widget settings;
  `allowExternal` setting already governs external reachability. No bearer
  auth on this route — the path token is the auth.
- Payload: accepts Grafana webhook contact-point format and Alertmanager
  webhook format (both are JSON with an `alerts[]` array; string status and
  `{state}` object status both handled); any other JSON is stored as one
  generic entry (body = payload JSON, capped at 500 chars).
- **C2. `alert-inbox` widget** — ✅ shipped (2026-08-13): subscribes to an
  ingest token, shows received alerts (ring buffer of 100 newest-first,
  persisted via dataStorage key `alerts`), unread badge, mark-read/clear.
- **Desktop notifications** — ✅ shipped (2026-08-13): Electron
  `Notification` in main via `src/main/infra/notifications/notifications.ts`
  + new IPC channel `freeter:show-notification`
  (`src/main/controllers/notification.ts`). Firing alerts (status
  active/firing, max 3 per request; per-widget `notifyDesktop` setting) →
  OS toast even when Freeter is in tray. The `notification` *widget API
  module* (renderer-side) is not wired yet — main enforces notifications
  directly during ingest.
- This turns Freeter into an alert receiver: Grafana → contact point
  "webhook" → `http://<host>:39587/ingest/<token>` → toast on the desktop.
- Security: ingest tokens are per-widget, revocable (regenerate), constant-time
  compared (`crypto.timingSafeEqual` on padded buffers); payloads size-capped
  (64 KB, request destroyed beyond) and rate-limited (10/min/token, in-memory
  sliding window, 429); invalid token/method/route all answer a uniform 404;
  never rendered as HTML (text only). Pure helpers live in
  `src/main/infra/mcpServer/ingest.ts`; ingest writes are NOT pushed onto the
  MCP undo stack.

### Phase D — long tail (pick by demand)

- **Loki logs tail** widget — ✅ shipped (2026-11-28) as `loki-logs`: LogQL
  `GET {base}/loki/api/v1/query_range` with `query`, `start`, `end`, `limit`,
  `direction` (checked against the Grafana Loki HTTP API reference, docs
  release-3.7.x: nanosecond-epoch times, `direction` forward/backward default
  backward, `resultType: streams` values `[ns-timestamp-string, line]`,
  `X-Scope-OrgID` for multi-tenant). First load fetches the newest `maxLines` of
  the lookback window (backward); later polls fetch forward from the last seen
  timestamp (inclusive) and de-duplicate by timestamp+stream+text, so lines
  sharing a nanosecond are not lost. Newest-first monospace list capped at
  `maxLines` (default 200, max 1000), pause/resume, optional desktop
  notification for new lines containing a filter (never on first load; one toast
  per poll). Auth: none / basic (Grafana Cloud: instance id + API token) /
  bearer; `password` and `token` are secret settings. Matrix/vector results show
  a "expects a log query" error. Lines that arrive late with a timestamp older
  than the last seen one are not picked up. Listed by `freeter_read_monitors`.
- **Uptime Kuma** (status page API) and **Healthchecks.io** (checks API) tiles — ✅ shipped
  (2026-11-28) as one `uptime-status` widget with a provider select (same
  list-of-checks UI, one summary/notification path). Kuma: public
  `GET /api/status-page/{slug}` + `/api/status-page/heartbeat/{slug}` (no auth;
  checked against 2.0.2 and master 3.0.0-beta.3; heartbeat status 0 down /
  1 up / 2 pending / 3 maintenance). Healthchecks: `GET /api/v3/checks/` with
  `X-Api-Key` (read-only key is enough; self-hosted base URL supported); `apiKey`
  is a secret setting. Optional desktop notification on up→down (not on first
  load). Listed by `freeter_read_monitors`.
- **InfluxDB v2** (Flux query) stat widget — ✅ shipped (2026-11-28) as
  `influxdb-stat`: `POST {base}/api/v2/query?org=…` with
  `Authorization: Token <token>`, `Content-Type: application/vnd.flux`,
  `Accept: application/csv` and the Flux text as the body (checked against the
  InfluxDB OSS v2 docs "Query with the InfluxDB API" and the "Annotated CSV"
  reference). The response is annotated CSV: `#group`/`#datatype`/`#default`
  annotation rows, a header row, data rows, tables separated by an empty line;
  parsed with a quote-aware RFC 4180 splitter. Shows `_value` of the last row of
  the last table (empty cells take the `#default`), optional unit, fixed
  decimals, warn/crit thresholds (with invert) and a sparkline of the numeric
  `_value`s of that table. A `,error,reference` table (an error sent with HTTP
  200) and JSON `{code,message}` errors are shown. `token` is a secret setting.
  Listed by `freeter_read_monitors`.
- **MCP tools**: `freeter_read_monitors` (statuses of all monitor-type widgets)
  so AI assistants can answer "is anything down?" from the dashboard state
- Vendor adapters only if the generic JSON widget proves insufficient
  (Datadog/New Relic/Zabbix all have JSON APIs usable via A2 today)

---

## 3. Cross-cutting rules

- **Secrets**: every token field uses safeStorage encrypt-on-save,
  decrypt-on-use (pattern: password-vault). Exported profiles must **exclude**
  decrypted secrets (they export the encrypted blob, non-portable — document).
  *Done:* `buildProfileBackup` (export + auto-backups) keeps `enc:v1:`
  ciphertext, blanks any plaintext value of a declared secret key, the Alert
  Inbox ingest tokens and the MCP token; ciphertext from another machine shows
  the widget's "can't be decrypted — re-enter" state (see ROADMAP Security
  notes). JSON Stat's Extra Headers are a secret setting too.
- **Polling hygiene**: min interval 5 s; pause when workflow inactive
  (memory-saver already unmounts widgets — verified: intervals die with
  unmount); jitter ±10 % to avoid thundering herd on one server.
- **Failure UX**: every widget shows last-success timestamp and a compact
  error state; never an empty white box.
- **Tests**: mock `http` API responses per widget (fixtures from real
  Prometheus/Grafana payloads); controller tests for notification/ingest IPC.

## 4. Delivery plan

| Batch | Contents | Size |
|---|---|---|
| 1 | Shared helpers (`usePolling`, `Sparkline`, auth sub-component) + `prometheus-stat` + `json-stat` | ~1 session |
| 2 | `grafana-alerts` (incl. Alertmanager mode) + `grafana-panel` + gallery glyph | ~1 session |
| 3 | Ingest endpoint + `alert-inbox` + desktop notifications IPC — ✅ shipped (2026-08-13) | ~1 session |
| 4 | Phase D items on demand | as needed |

Each batch: feature branch → full pipeline (suite + MSI install) → PR → merge,
per the established workflow.

## 5. Open questions (defaults chosen; flag to change)

1. Ingest endpoint shares the MCP port (default: **yes**, one listener, one
   firewall rule) vs its own port.
2. Grafana panel default mode: **PNG render** (works headless with a token)
   vs iframe (needs server config + login). Default PNG.
3. Chart library: **none in phase A** (inline SVG); uPlot only if range
   charts need axes/zoom.
