# Freeter Roadmap

High-level milestone view for the Freeter v3 upgrade.

---

## Status — updated 2026-11-27

Active sprint plan and burndown: [docs/sprints/backlog.md](docs/sprints/backlog.md)
(state in `docs/sprints/state.json`).

### ✅ Done (verified working in the installed app; all merged to `master`)

**Stability & infrastructure**
- Packaged app starts and renders (fixed the electron-vite migration drift: icon
  paths, dev-mode detection, preload path, missing deps, missing build defines,
  init wiring, CSS-module access) — Windows MSI builds, installs, runs
- "Freeter 3" identity: own name, userData, single-instance lock and data dir
  (`appData/freeter3`) with one-time migration — v1, v2 and v3 run side-by-side
- Diagnostics: app log (`freeter-data/logs/freeter.log`), Windows Event Log
  reporting, fatal-error dialogs, renderer failure capture
- **Developer experience** (Phase 11, T029): Storybook 10 (React + Vite) with the app's theme CSS, a toolbar theme
  switcher over the 8 themes and stories for the shared UI (buttons, action bar, setting blocks, modal screens, icon
  gallery, project switcher) and three widgets (Note, Uptime Status, Prometheus Stat) over a mocked widget API; CI
  builds it and a Vitest smoke test renders every story. Changesets drives the version bump and `CHANGELOG.md`.
  Playwright e2e and the plugin scaffold were already done. Not done from Phase 11: Renovate, TSDoc coverage
- Test suite repaired: Vitest projects, jest→vi migration — 231 files /
  1359 tests green (was fully broken since May)
- Tabbed Application Settings (General / Appearance / Backup)
- Auto-backup: daily + on-close profile backups to a chosen folder (Browse…)
- Launch at OS startup setting

**Freeter 1 migration**
- `.freeterdata` importer (File → Import Profile, auto-detected): projects,
  tabs, widgets, layouts, note contents, to-dos, link icons
- Global pools import as a "Freeter 1 Library" project (Links / Commands /
  Searches / Timers / Tools); engine-id mapping, `site:` scopes, tools become
  App Launcher tiles with their v1 path
- Freeter 1's toolbar comes back on the Shelf: the import pins the first timer and a
  **Quick Menu** per pool (Tools, Commands, Links, Searches), in v1's order; a
  re-import adds the missing ones and keeps the ones the user edited

**Theming & icons**
- 8 themes + Auto (match OS, the default); Theme Editor (per-color overrides)
- Icon gallery: 3,249 glyphs - 225 bundled (IcoMoon-Free, Tabler, Bootstrap) plus
  3,024 Phosphor (1,512 icons x regular/fill, lazily loaded chunk, `ph-<name>` ids);
  search by name/tag/category, set filter, virtualized grid, preset + custom
  colors; used by link tiles, App Launcher, webhook buttons and project icons
- Projects: optional Root Folder (Browse…) and logo/icon (gallery or custom
  image, root-relative paths supported), shown at the project switcher

**Widgets & UX**
- New **App Launcher** widget (exe + args + icon) — v1 app shortcuts
- Link Opener: icon modes (gallery/favicon/custom), per-link browser choice;
  favicons served through an offline disk cache, multi-URL tiles show up to
  4 per-URL mini-favicons (2x2)
- Note: View/Edit/Split toggle (View default), polished markdown (syntax
  highlighting, themed typography, Content Style setting), clickable links
- Global find-in-page (Ctrl+F) across all widgets; CodeMirror search in editors
- Keyboard shortcuts: Ctrl/Cmd+1-9 projects, Alt+1-9 workflows, Ctrl/Cmd+E edit
- Settings → Shortcuts tab (customizable project/workflow/edit-mode bindings)
- Settings → AI tab: **Freeter MCP server** (streamable-HTTP, bearer-token)
  with optional WSL/network access (binds 0.0.0.0; loopback-only by
  default) — verified end-to-end from Claude Code in WSL. **45 tools**:
  navigation/search, project + workflow lifecycle (create, rename,
  duplicate, reorder, archive), widget create/update/resize/delete, content
  tools for notes, to-dos, snippets, kanban and calendar, plus a 20-entry
  undo (persisted across restarts, refused when it would overwrite newer
  manual edits, T013), plus `freeter_get_app_info` / `freeter_set_theme`; secret-looking settings are masked and password-vault widgets are
  excluded. MCP resources `freeter://note/{id}` and `freeter://todo/{id}`
  (see docs/mcp-actions-plan.md, phases 1-4)
- **MCP actions** — opt-in action tools behind Settings → AI "Allow AI to
  trigger actions" (default off, T008): `freeter_trigger_webhook`,
  `freeter_open_link` (default browser only), `freeter_show_notification`,
  `freeter_backup_now` (T009), `freeter_run_commander` (per-widget "Allow AI
  to run these command-lines" opt-in, T010); `freeter_read_monitors`, a
  config-level monitor summary (T012); `get_widget` masks declared secrets and
  any ciphertext (B006); webhook, link and commander targets written over MCP
  are refused until the user edits them (B007)
- **Code Snippet "Run"** (T017): runs the snippet through a configured or
  per-language default interpreter in a terminal window (Commander infra,
  code passed as a temp file, never on a command line); MCP can't run
  snippets or set the interpreter, and code written over MCP is flagged with
  a confirmation before Run
- **Webpage downloads panel** (T018): the Webpage widget handles `will-download`
  in main per webview session; "Ask where to save each file" (default, system
  save dialog) or "Save to Downloads" (never overwrites); sanitized file names,
  paths confined to the chosen folder, nothing is opened automatically;
  action-bar button with a count badge opens a panel with progress, state,
  Cancel, Open and Show in folder. Session-only list, not persisted
- **Webpage reader mode** (T019): action-bar toggle shows the page's main
  content (title, byline, text, images) in a themed view over the live page.
  The page HTML snapshot is parsed in the renderer with Mozilla Readability
  and sanitized with DOMPurify (no scripts, handlers, styles, forms, frames,
  `javascript:` links); relative URLs resolve against the page URL; links load
  in the webview; leaving reader mode returns to the live page; a message is
  shown when no article is found
- Developer widgets: **Webhook Button**, **Git Status**, **GitHub CI**,
  **GitHub PRs**, **File Explorer**, **HTTP Monitor**, **Port Watcher**,
  **Reminders** (plus earlier API Client, Code Snippet, System Monitor);
  desktop-notification widget API
- **Monitoring** (docs/monitoring-integrations-plan.md, phases A-D):
  **Prometheus Stat**, **JSON Stat**, **Grafana Alerts** (incl.
  Alertmanager mode), **Grafana Panel**, **Uptime Status** (Uptime Kuma
  public status page or Healthchecks.io checks; API key is a secret
  setting; shows in `freeter_read_monitors`), **Loki Logs** (LogQL tail with
  pause/resume and optional new-line notifications), **InfluxDB Stat** (Flux
  query, thresholds, sparkline; token is a secret setting); alert webhook ingest
  (`POST /ingest/<token>` on the MCP listener) feeding the **Alert Inbox**
  widget with desktop notifications
- Project archiving and workflow-tab archiving (hide without deleting);
  archived items excluded from switcher, palette and shortcuts
- Per-project accent color
- Shelf bulk-pin: "Pin Widgets to Shelf" action on workflow tabs, and "Pin to
  Shelf" for one widget (its context menu and More Actions, in edit mode)
- **Quick Menu** widget: a menu of commands, links, searches and files/apps,
  run with a click, with a Manage button that opens its settings (widgets can
  open their own settings through `widgetApi.openSettings()`)
- **Multiple windows**: File → New Window / Open in New Window; each window shows
  its own project, the main process owns persistence (entity-level patches,
  no lost writes across windows; see docs/multi-window-plan.md). The windows
  open at quit reopen on the next launch (Settings → General, on by default),
  every project switch including Project Manager "Save" keeps one window per
  project, and on Windows/Linux each window has its own menu bar
- **Widget plugins**: discovered in `<data dir>/plugins`, disabled until approved
  (code-hash re-approval on change), each running in a sandboxed frame with a
  minimal message API (see docs/plugins.md)
- **Plugin network, theme and WebRTC hardening** (T026): brokered
  `http.request` to the exact https origins a plugin declares
  (`freeterWidget.http.allowedOrigins`, approved in the consent dialog and
  covered by the approval hash). Main performs the request with Node fetch, so
  no session cookies are sent. Redirects are re-checked on every hop and
  credentials are dropped cross-origin. Limits: 1 MB, timeout, 60/min and 4
  in flight per plugin. Requests are logged without bodies. Read-only theme
  tokens (`--freeter-*`, `onThemeChange`). WebRTC: every RTC global is removed,
  the bundle runs only in a realm where the SDK ran (this closes the nested
  srcdoc bypass), and app windows use `disable_non_proxied_udp`
- **Install plugins from npm** (T027): Settings → Plugins → Install from npm…
  The metadata is validated, the tarball must be on the registry's origin, its
  sha512 is checked before extraction, and a hand-written tar reader refuses
  links, devices, traversal and oversize entries. Only `package.json` and the
  bundle are written. No lifecycle scripts run and no dependencies are
  installed. The plugin is installed disabled, and the consent dialog shows
  the package, version and publisher. Update (latest or an exact newer
  version; never a downgrade; needs re-approval; a publisher change is flagged
  as a possible takeover, with Cancel as the default) and Uninstall
- **npm registry signatures and provenance** (T032): before downloading, an npm
  install or update verifies the version's ECDSA P-256 registry signature over
  `name@version:integrity` against `registry.npmjs.org/-/npm/v1/keys` (rules as
  in `npm audit signatures`: every signature must verify, and a key that expired
  before the version was published is refused). Freeter also refuses versions
  with no signature. When the keys can't be fetched it fails closed. The keys are
  cached in memory for 6 hours. An SLSA provenance claim is shown in the consent
  dialog as "Unverified provenance claim: built by GitHub Actions from repo@commit"
  after checking that it is about this tarball. Its Sigstore signature is not
  verified (no `sigstore` dependency); docs/plugins.md explains why
- **Browse plugins** (T033): Settings → Plugins → Browse plugins… searches npm for
  the `freeter-plugin` keyword, with pages of 20, a minute's cache and at most 10
  searches a minute. Results are untrusted text, capped and shown as text.
  Links go only to the package's npm page or its validated https repository,
  through the shell provider. Install runs the regular npm install flow
- **Plugin update notice** (T034): about 30 s after start and then every 12 h,
  Freeter checks the `latest` of each npm-installed plugin. Newer ones show
  "Update available: X → Y" with a count on the Plugins tab. It never installs
  anything (Update stays manual: re-verified, re-approved, never a downgrade)
  and sends no request when no plugin came from npm. It is controlled by
  Settings → General → Updates → "Check plugins for updates" (default on)
- Add Widget palette: the hover menu drops down out of flow and truncates long
  widget names with an ellipsis and a tooltip (a long name used to make it
  flicker and become unusable)
- Top-bar quick-actions toolbar (palette, apps, import/export, settings)
- Click-hold-and-drag scrolling on all scrollable areas (tabs, shelf, lists)
- **Secrets at rest** (#31): token/password settings of GitHub CI/PRs,
  Grafana Alerts/Panel, Prometheus Stat, JSON Stat, Uptime Status, Loki Logs and
  InfluxDB Stat are stored as
  OS-keychain (`safeStorage`) ciphertext, encrypted on save (settings and MCP)
  and decrypted on use
- **Update check, notify-only** (T003): the main process checks this fork's
  GitHub Releases (unauthenticated, `Freeter/<version>` user agent, 15 s
  timeout, rate-limit back-off, at most one request a minute) about a minute
  after start and then every 6 hours. When a newer version is out, a notice
  appears with "What's new" (plain-text notes), "Download" (opens the
  `github.com/ccasalicchio/Freeter/releases/tag/...` page in the browser;
  no other URL is ever opened) and dismiss. Settings → General → Updates:
  automatic checks (default on), channel Stable / Include pre-releases
  (default: pre-releases while running a pre-release), "Check now".
  **No download or install code**: the user runs the MSI. electron-updater is
  not used, because it can't update an MSI and can't verify unsigned builds.
  The release workflow (`cd.yml`) now creates one draft release on a `v*` tag
  in this fork (it used to target the upstream repo) and uploads the
  MSI/zip, dmg and tar.xz; a maintainer publishes it by hand

### 🔜 Pending (specced, not yet built)

Sprints 1-8 are closed (reports in docs/sprints/); sprint 8 delivered T032-T034; remaining items in
[docs/sprints/backlog.md](docs/sprints/backlog.md):

- Code signing for the MSI (T004): **deferred** — Freeter 3 ships unsigned for
  now (decided 2026-11-29; SmartScreen guidance in the README) until a
  code-signing certificate is bought. Silent auto-install stays out of scope until
  then; with signing in place it would also need an NSIS (or msi-wrapped)
  target and a migration path from the MSI
- Plugin follow-up: cryptographic verification of npm provenance bundles
  (Sigstore). T032 shows provenance as an unverified claim; verifying it would
  need the `sigstore` package and its TUF trust root

See **[docs/v1-v2-parity-plan.md](docs/v1-v2-parity-plan.md)** and
**[docs/developer-features-and-mcp-plan.md](docs/developer-features-and-mcp-plan.md)**
for detailed specs of the pending items.

For the full per-phase technical breakdown — IPC contracts, widget designs, security model, library choices, migration steps — see **[v3-plan.md](v3-plan.md)**.

For the complete v2.7.1 feature inventory see **[README.md → Current Features](README.md#current-features-v271)**.

---

### 🔒 Security notes

- **Profile export and auto-backups** (File → Export Profile, daily and
  on-close backups) never contain a plaintext secret:
  - encrypted secret settings (`enc:v1:…`) are exported as-is. The
    ciphertext is bound to the OS keychain of the machine and user that
    saved it (DPAPI on Windows, Keychain on macOS, libsecret on Linux), so
    it is **not portable**. On another machine, or after a Windows profile
    reset, the widget shows "Saved token can't be decrypted on this machine —
    re-enter it in settings" and makes no request until the token is
    re-entered;
  - a secret setting still in plain text (saved before encryption existed,
    or saved while the keychain was unavailable) is exported **blank**;
  - Alert Inbox ingest tokens are exported blank: open the widget settings
    on the restored profile to generate a new one, then update the webhook
    URL in Grafana/Alertmanager;
  - the MCP server bearer token is exported blank and the server as
    disabled: re-enable it in Settings → AI to generate a new token, then
    update your MCP clients ("Allow AI to trigger actions" and every
    Commander's "Allow AI to run these command-lines" are exported off too);
  - the MCP undo history and the record of MCP-written action targets
    (data-dir keys `mcp-undo`, `mcp-action-targets`) are not exported; the
    undo history holds widget content as stored but never the MCP token.
- Widget content (notes, to-dos, kanban, snippets…) is included in exports
  and backups as stored — note text is plain text, so treat backup files as
  sensitive. (Before 2026-11-28 a bug left all widget content out of exports
  and auto-backups.)
- Known gaps: credentials embedded in URLs (e.g. a Webhook Button's Slack
  URL, an HTTP Monitor URL with `user:pass@`), secrets typed into Commander
  command lines or App Launcher arguments, and the headers of API Client
  saved requests are not treated as secrets. Password-vault entries are
  keychain ciphertext and, like secret settings, are not portable.

## Release Milestones

| Release | Phase | Theme |
|---|---|---|
| **3.0.0-alpha.1** | [Phase 0](v3-plan.md#phase-0--foundation--stack-upgrade) | Foundation — Vite, Vitest, CSS Modules, Zustand 5, Electron latest |
| **3.0.0-alpha.2** | [Phase 1](v3-plan.md#phase-1--backup--restore-json) | Backup / Restore (JSON) |
| **3.0.0-beta.1** | [Phase 2](v3-plan.md#phase-2--theme-system--icon-library) | Theme system, CSS tokens, Phosphor icons, OS auto-theme |
| **3.0.0-beta.2** | [Phase 3](v3-plan.md#phase-3--markdown-editor-note-widget-enhanced) | Markdown editor (CodeMirror 6) in Note widget |
| **3.0.0-beta.3** | [Phase 4](v3-plan.md#phase-4--code-highlighting-widget-new) | Code Highlighting widget (Shiki + CodeMirror) |
| **3.0.0-beta.4** | [Phase 5](v3-plan.md#phase-5--password-vault-widget-new) | Password Vault widget (`safeStorage` + OS Keychain) |
| **3.0.0-beta.5** | [Phase 6](v3-plan.md#phase-6--enhanced-webpage--browser-widget) | Browser widget — address bar, find, downloads, zoom, reader mode |
| **3.0.0-beta.6** | [Phase 7](v3-plan.md#phase-7--existing-widget-enhancements) | Timer+, To-Do+, Commander+, Web Query+ enhancements |
| **3.0.0-rc.1** | [Phase 8](v3-plan.md#phase-8--new-widgets) (a) | Calendar, RSS, System Monitor, Clipboard History |
| **3.0.0-rc.2** | [Phase 8](v3-plan.md#phase-8--new-widgets) (b) | Kanban, API Client, Image / Media |
| **3.0.0-rc.3** | [Phase 9](v3-plan.md#phase-9--ux--application-features) | Command palette, global search, multi-window, per-project color |
| **3.0.0-rc.4** | [Phase 10](v3-plan.md#phase-10--plugin--extension-api) | Plugin / extension API, plugin discovery |
| **3.0.0** | [Phase 11](v3-plan.md#phase-11--developer-experience) | Storybook, Playwright E2E, docs, Changesets, plugin scaffold |

---

## Headline Features Landing in v3

- **Markdown editor** — full CodeMirror 6 editor with split preview and toolbar (replaces tiny-markdown-editor)
- **Code highlighting** — new dedicated Code Snippet widget with 13+ languages and 10 themes
- **Password vault** — local password manager backed by the OS Keychain via Electron `safeStorage`
- **Modern browser widget** — address bar, find-in-page, downloads, zoom, mute, reader mode
- **Themes & icons** — 8 built-in themes, theme editor, 3,000+ Phosphor glyphs (1,512 icons, regular + fill), OS auto-theme
- **JSON backup/restore** — human-readable, diff-friendly profile export with merge support
- **New widgets** — Calendar, RSS, System Monitor, Clipboard History, Kanban, API Client, Media
- **Command palette** — `Ctrl+P` to jump to any project, workflow, widget or action
- **Plugin API** — distribute third-party widgets as npm packages

Every existing v2.7.1 widget and application feature is preserved and enhanced. Nothing is removed.

---

## Branch & PR Strategy

- Base branch: `upgrade/v3-roadmap` (this fork) — long-lived integration branch
- One feature branch per phase: `upgrade/v3/<phase>-<short-name>` (e.g. `upgrade/v3/01-backup-restore`)
- Each phase merges into `upgrade/v3-roadmap` via PR with passing tests
- After all phases land and stabilize, `upgrade/v3-roadmap` merges to `master` and is tagged `v3.0.0`

---

## Long-Term (post-3.0)

Items deferred beyond the v3 release:

- Mobile companion app (read-only)
- Cloud sync / collaboration
- Web build (browser-only Freeter without Electron)

See [v3-plan.md → Competitor Analysis](v3-plan.md#competitor-analysis) for context on what was considered and where it landed.
