# Freeter 3 — Sprint Backlog

Pending work, verified against the code and git on 2026-11-27. Sources:
ROADMAP.md (pending section), docs/mcp-actions-plan.md, docs/monitoring-integrations-plan.md,
docs/developer-features-and-mcp-plan.md, v3-plan.md. ROADMAP.md's status section was stale
(2026-08-12); refreshed in sprint 1.

## Release hygiene
- [x] Merge upgrade/v3-roadmap into master — already done via PRs #19-#28 (2026-08-12..14); filed in error from a stale local ref
- [x] Refresh ROADMAP.md status to match shipped work (monitoring A-C, MCP phases 1-2, port watcher, reminders, shelf bulk-pin, favicon cache) — PR #29
- [x] Auto-update wiring: electron-updater + GitHub release channel (publish config exists, unused) — PR #42 — shipped as a notify-only update check (MSI can't be auto-updated; builds unsigned)
- [ ] MSI code signing — deferred 2026-11-29: ship unsigned for now; needs a purchased certificate

## Security
- [x] Secret widget settings: `secretSettings` keys stored as `enc:v1:` ciphertext, encrypted in the settings-commit use case and in MCP update_widget (the widget safeStorage API itself already exists) — PR #31
- [x] Migrate token fields in github-ci, github-prs, grafana-alerts, grafana-panel, prometheus-stat, json-stat to secretSettings + decrypt-on-use (alert-inbox excluded: generated ingest secret matched in main) — PR #31
- [x] Profile export excludes decrypted secrets (exports encrypted blob, documented as non-portable) — PR #33

## MCP Phase 3 — opt-in action execution
- [x] Settings -> AI "Allow AI to trigger actions" toggle (default off), checked per call — PR #35
- [x] MCP tools: freeter_trigger_webhook, freeter_open_link, freeter_show_notification, freeter_backup_now — PR #35
- [x] MCP tool: freeter_run_commander with per-widget "AI may run this" opt-in — PR #37

## MCP Phase 4 — quality of life
- [x] MCP tools: freeter_get_app_info, freeter_set_theme — PR #32
- [x] MCP tool: freeter_read_monitors (status of all monitor-type widgets) — PR #35
- [x] MCP undo hardening: persist stack to disk + conflict guard (hash compare) — PR #37

## Monitoring long tail (Phase D)
- [x] Loki logs tail widget (LogQL query_range, tail-follow) — PR #38
- [x] Uptime Kuma + Healthchecks.io status tiles — PR #36
- [x] InfluxDB v2 (Flux) stat widget — PR #38

## Developer widgets
- [x] Code Snippet "Run" via configured interpreter (dev plan A6) — PR #39

## Browser widget (Phase 6 remainder)
- [x] Browser widget downloads panel — PR #40
- [x] Browser widget reader mode — PR #40

## Application (Phase 9-11 remainder)
- [x] Multi-window (open a project in its own window) — PR #45 (main-owned persistence; docs/multi-window-plan.md)
- [x] Plugin discovery (Phase 10) — PR #44 (sandboxed frames, consent + code-hash approval; docs/plugins.md)
- [x] Make Playwright E2E real for Electron (currently non-functional scaffolding) — PR #41

## Defects (found during sprints 1-6)
- [x] B001 CI and Build red since 2026-08-13 (lockfile, lint, typecheck) — PR #30
- [x] B002 Freeter 1 importer: searches lose their engine — PR #34
- [x] B003 Freeter 1 re-import duplicates projects; re-sync by name instead — PR #34
- [x] B004 Freeter 1 importer: notes rendered as Markdown hide password characters — PR #34
- [x] B005 (S1) Profile export / auto-backups contained no widget data — PR #33
- [x] B006 get_widget masked secrets by key name only — PR #35
- [x] B007 MCP could retarget a webhook/link/commander and then trigger it — PR #37
- [x] B008 create_widget could not create the monitoring widget types — PR #38
- [x] B009 Preload `removeListener` never removes listeners (listeners leak) — PR #45
- [x] B010 New Window race: quick double request opened the same project twice — PR #50
- [x] B011 (S4, flaky test) the MCP server specs could fail with "fetch failed" under full-suite load: the free port they picked could be taken before the server bound it, and nothing verified the server was theirs. Fixed by `startMcpTestServer` (handshake-verified start with retry on a new port), `closeAllConnections` in `stop()` and a 30 s timeout for the main project

## Gaps closed in sprint 7
- [x] T023 Restore open windows on next launch — PR #53
- [x] T024 Project Manager Save never switches a window onto a project open elsewhere — PR #53
- [x] T025 Per-window app menus on Windows/Linux — PR #53
- [x] T026 Plugin http to approved origins, theme tokens, WebRTC hardening — PR #57
- [x] T027 Install/update/uninstall plugins from npm — PR #57
- [x] T028 Phosphor icons in the gallery — PR #54
- [x] T029 Storybook and Changesets made real — PR #55
- [x] T030 Update notice verified live against the published alpha.1
- [x] T031 Healthchecks provider verified against a self-hosted Healthchecks
- [x] B012 New window closed itself right after creating its project — PR #56
- [x] B013 Six widget icons rendered as solid blocks — PR #58

## Sprint 8 (plugin follow-ups)
- [x] T032 npm registry signatures verified before download; provenance shown as an unverified claim — PR #61
- [x] T033 Browse plugins (npm search, keyword freeter-plugin) — PR #61
- [x] T034 Update notice for npm-installed plugins — PR #61
