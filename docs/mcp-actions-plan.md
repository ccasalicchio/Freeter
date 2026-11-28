# MCP Actions — Gap Analysis, Spec and Plan

What the Freeter MCP server can do today, what's missing, and the order to
build the rest. Date: 2026-08-12.

## Current surface (45 tools + 2 resource templates)

**Read**: `list_projects`, `list_workflows` (incl. isArchived), `list_widgets`,
`get_widget` (full settings of any widget), `read_note`, `read_todo`,
`read_snippet`, `read_kanban`, `read_calendar`, `search`, `list_undo`.
**Write — structure**: `create_widget` (all 23 built-in types),
`update_widget` (rename + merge settings: links, tools, commands, everything),
`move_widget` (between tabs), `resize_widget` (layout rect),
`delete_widget` (undo restores fully; widget content is kept),
`reorder_workflows`, `set_workflow_archived`, `create_workflow`,
`rename_workflow`, `duplicate_workflow` (clones widgets + copies widget
content), `create_project`, `rename_project`, `set_project_archived`.
**Write — content**: `write_note` (replace/append/prepend, markdown),
`add_todo_item`, `update_todo_item`, `delete_todo_item`, `reorder_todo_items`,
`write_snippet` (code + optional language setting), `add_kanban_card`,
`move_kanban_card` (column by index or name, optional position),
`update_kanban_card` (title/description/color), `add_calendar_event`.
**Resources**: `freeter://note/{widgetId}` (text/markdown) and
`freeter://todo/{widgetId}` (application/json) resource templates whose list
handlers enumerate every note / to-do widget across projects (named
"Project / Workflow / Widget").
**Navigation**: `switch_project`, `switch_workflow`.
**Safety**: `undo` (20-deep, covers all MCP mutations, undo-of-undo = redo;
undo never restores the MCP config, so it can't re-enable actions or a revoked token;
persisted across restarts and refused when it would overwrite newer manual edits, see T013).
**Monitoring (read)**: `read_monitors` (configuration-level summary, see T012 below).
**Actions (opt-in, Phase 3)**: `trigger_webhook`, `open_link`,
`run_commander`, `show_notification`, `backup_now` — refused unless Settings →
AI "Allow AI to trigger actions" is on; webhook, link and commander targets
written over MCP are refused until the user edits them (B007).

Non-tool surface on the same listener (added 2026-08-13): `POST
/ingest/{token}` — webhook alert ingest for the `alert-inbox` widget (path
token auth, no bearer; rate-limited, 64 KB cap; writes widget data outside
the undo stack) — and the `freeter:show-notification` IPC channel + main-side
`showDesktopNotification()` used by ingest for OS toasts (and, since Phase 3,
by the `freeter_show_notification` tool).

## Gaps → proposed tools

### Phase 1 — structure completion (safe, state-only; all undo-covered) — SHIPPED 2026-08-13
| Tool | Notes |
|---|---|
| `freeter_create_workflow(projectId, name)` | ✅ Shipped 2026-08-13. New empty tab, made current. |
| `freeter_rename_workflow(workflowId, name)` | ✅ Shipped 2026-08-13. |
| `freeter_duplicate_workflow(workflowId)` | ✅ Shipped 2026-08-13. Clones layout + widget entities (new ids) and copies widget data via `widgetDataStorageManager.copyObjectData`; undo restores structure, copied content files stay as harmless orphans. |
| `freeter_delete_widget(widgetId)` | ✅ Shipped 2026-08-13. Removes widget + layout item (and shelf entry); stored content kept so undo restores fully. |
| `freeter_resize_widget(widgetId, rect)` | ✅ Shipped earlier (before this batch). |
| `freeter_create_project(name)` / `freeter_set_project_archived` / `freeter_rename_project` | ✅ Shipped 2026-08-13. |

### Phase 2 — content breadth — SHIPPED 2026-08-13
| Tool | Notes |
|---|---|
| `freeter_read_snippet / write_snippet(widgetId, code, language?)` | ✅ Shipped 2026-08-13. Code is widget data (key `code`, plain text, same pattern as note); the language lives in widget SETTINGS, so passing `language` writes via the app state (own undo entry "set snippet language"). T017: `language` also accepts `powershell`; code it writes is recorded as MCP-written (see "Code Snippet Run" under the security model). |
| `freeter_read_kanban / add_kanban_card / move_kanban_card / update_kanban_card` | ✅ Shipped 2026-08-13. Real data model: flat `{cards: [{id, title, description, color, columnIdx}], nextCardId}` under key `kanban`; column NAMES are widget settings (`columns`, default To Do/In Progress/Done) referenced by index. Tools accept columns by index or name; move supports optional position (clamped); no per-card done flag — "done" = move to the Done column. `update_kanban` from the plan became the three per-card tools. |
| `freeter_read_calendar / add_calendar_event(widgetId, date, title, description?)` | ✅ Shipped 2026-08-13. Data model: `{events: [{id, title, date: 'YYYY-MM-DD', description}], nextEventId}` under key `events`; all-day events only (no time-of-day field), date validated as a real calendar day. |
| MCP **resources** | ✅ Shipped 2026-08-13. `freeter://note/{widgetId}` (text/markdown) + `freeter://todo/{widgetId}` (application/json) via `registerResource` + `ResourceTemplate`; list callbacks enumerate all note/to-do widgets across projects as "Project / Workflow / Widget". |

### Phase 3 — action execution (OPT-IN; separate setting) — SHIPPED 2026-11-28 (run_commander: T010, branch `feat/mcp-commander-undo`)
These make external things happen, so they ship behind a toggle in
Settings → AI ("Allow AI to trigger actions", default OFF), stored as
`ui.appConfig.mcp.allowActions`. Every action tool reads it from the SAVED
state on each call (only `=== true` counts), so a change applies without a
restart, AND requires the value last applied by the user (Settings OK sends
the mcp config to main over `set-mcp-config`; startup uses the saved value).
Reason: the renderer saves its state debounced (5 s) with no flush on unload,
and every MCP write reloads the renderer, which would drop a pending save of
OFF. So OFF applies immediately (and main writes it to the saved state at
once); ON applies once the renderer's save lands (up to 5 s).
No state version bump: `mergeAppStateWithPersistentAppState` merges `mcp` one
level deep, so saved configs without the field default to off. Profile
exports/backups store it off; `freeter_undo` keeps the current MCP config.
No tool takes a URL, command or header from MCP input: they act only on what a
widget already has saved. Each call is logged (tool, JSON-quoted widget id,
outcome; never URLs, bodies, toast texts or secrets). No undo (no state change).
| Tool | Notes |
|---|---|
| `freeter_trigger_webhook(widgetId)` | ✅ Shipped. Sends the saved request exactly like the widget (GET/PUT else POST; body + JSON Content-Type only for non-GET with a body) through the same main-process HTTP function as the widget `http` API (`infra/httpRequest`). `enc:v1:` values are decrypted with safeStorage, failure sends nothing. http(s) only. Returns the status only — never the URL (often bearer-equivalent) or response body. |
| `freeter_open_link(widgetId, urlIndex?)` | ✅ Shipped. Opens the saved non-empty URLs (or the `urlIndex`-th) after the same https:// normalization as the shell use case; anything not http(s) (`file:`, `javascript:`, `ms-*:`) is refused. **Deviation:** always the default browser — the widget's custom `browserPath` is NOT honoured over MCP, because the widget spawns it with the URL as an argument and `update_widget` can write both (`powershell.exe` + `https://x;calc` = command execution). |
| `freeter_run_commander(widgetId)` | ✅ Shipped (T010). Runs the widget's saved non-empty command-lines through the same main-process `execCmdLinesInTerminal` use case as the widget's terminal API (each line in its own OS terminal window, saved `cwd`). Three gates, in order: the actions toggle; the per-widget opt-in `allowAiRun` ("Allow AI to run these command-lines" checkbox in the commander settings, default off, only a literal `true` counts); and B007 (any command-line or the cwd written over MCP is refused). MCP can never set the opt-in: `create_widget`/`update_widget` refuse any `allowAiRun` key (also `null`), and every MCP state write (duplicate_workflow clones, undo) turns off an opt-in that is not on in the saved state right now. No command, args or cwd input. Logs tool, widget id, outcome and the number of lines, never the text. **No exit status or output**: the use case spawns each line detached in a terminal window, so no status exists; output stays in that window (capturing it would also hand terminal output, which can contain secrets, to the token holder). |
| `freeter_show_notification(title, body)` | ✅ Shipped. Control characters stripped; title ≤ 100, body ≤ 500 chars (truncated). |
| `freeter_backup_now()` | ✅ Shipped. `AutoBackup.runNow()` writes the same sanitized backup file into the configured folder, even when scheduled backups are off; errors when no folder is set. |

#### T012 — `freeter_read_monitors()` — SHIPPED 2026-11-28 (decision: option a)
None of the monitor widgets (http-monitor, port-watcher, prometheus-stat,
json-stat, grafana-alerts, github-ci, github-prs) persists its last result; it
lives in renderer memory only. Options were (a) a configuration-level summary
or (b) re-running the checks from main. **Chose (a)**: (b) would duplicate
every widget's check logic (PromQL, JSON paths, Grafana and GitHub APIs) in
main, decrypt their tokens, and make a read tool issue network requests —
turning it into an action needing the toggle and an SSRF probe. (a) makes no
network calls, so it stays a read tool and needs **no** actions toggle. Per
widget: id, type, name, project/workflow, target (URLs without user info,
secret-looking query values masked), refresh interval, `usesAuth` (never the
credentials). alert-inbox is the exception with real persisted status: its
stored alerts give count, unread and the latest 5 entries. Live status for the
others would need the widgets to save a last result (future work).

### Phase 4 — quality of life
- ✅ `freeter_get_app_info()` — version, theme, data dir, current project/workflow in one call. Shipped 2026-11-28; also lists valid theme ids, never returns the MCP token or widget settings.
- ✅ `freeter_read_monitors()` — shipped 2026-11-28 as T012 (see Phase 3 section).
- ✅ `freeter_set_theme(themeId)` — switch theme (`ui.appConfig.uiTheme`: `auto` or one of 8 themes; unknown ids rejected with the valid list; undo-covered). Shipped 2026-11-28.
- Batch variant of `update_widget` (array input) if tool-call round-trips prove slow in practice.
- ✅ Undo hardening (T013, branch `feat/mcp-commander-undo`) — see the T013 section below.

#### T013 — persistent undo with a conflict guard — SHIPPED (decisions)
- **Persisted** in main-process DataStorage key `mcp-undo` (`{v:1, entries}`),
  loaded once and kept in memory as the source of truth, rewritten after each
  change; all bookkeeping runs under one async lock (no lost entries from
  concurrent requests). Not part of profile exports/backups (only `app` is).
- **Diffs, not snapshots** (`src/main/infra/mcpServer/undoHistory.ts`): an
  app-state entry stores only the paths the change touched, down to
  `obj.entities.<collection>.<id>` and `obj.ui.<section>.<key>`, each with the
  value before and a signature of the value the change produced. A typical
  entry is one widget/workflow (hundreds of bytes) instead of the whole state.
  Widget-content entries store the previous text plus a hash of the written text.
- **Bound**: at most 20 entries AND at most 4 MiB of serialized JSON (oldest
  evicted first); a single entry bigger than the cap (e.g. replacing a huge
  note) is not recorded, so that change is not undoable (logged). The cap is
  injectable (`undoMaxBytes`) for tests.
- **Conflict guard**: undo is refused, with nothing changed and the history
  kept, when any touched path no longer holds what the MCP change produced
  (canonical sorted-key JSON hashes, so the renderer's key reordering doesn't
  count). Per path rather than one whole-state hash: the renderer rewrites
  the state on every save (key order, defaults, tab switches), so a
  whole-state hash would refuse nearly every undo, and unrelated edits are not
  at risk because undo only writes the touched paths. Entity paths compare per
  key and per settings key, ignoring keys the produced value didn't have
  (renderer defaults added on load). Residual: a user edit that only ADDS a
  settings key the MCP write didn't set is not detected.
- **No `force`**: the guard protects exactly the user's newer manual edits;
  a forced undo would let a token holder revert them (e.g. turn a commander's
  "Allow AI to run" back on after the user switched it off).
- The MCP config (`ui.appConfig.mcp`: token, toggle) is never diffed, stored or
  restored, so the bearer token never lands in `mcp-undo` and undo keeps the
  current config. Undo also never turns a commander opt-in back on.
- Undo-of-undo still toggles (redo); it does not walk deeper.

## Security model (decided)
- Read/structure/content tools: token-auth only, as today. All mutations undo-covered.
- Action-execution tools: additional opt-in setting; commander execution additionally per-widget opt-in. Rationale: an exfiltrated token must not become arbitrary command execution.
- Secrets in widget settings (github tokens, vault entries): `get_widget` REDACTS keys named token/password/secret (mask to `***`), and `update_widget` accepts writes to them. Password-vault widgets are excluded from get/update entirely. **(Phase 1 hardening, do first.)**
- B006 (2026-11-28): `get_widget` masking also covers every key declared secret for the widget type (`src/main/base/secretSettings.ts`, so legacy plaintext such as a pre-#33 json-stat `headersJson` is masked) and any `enc:v1:` ciphertext under any key at any depth.
- Action tools never take a URL/command/header from MCP input and never run a program path from widget settings (link-opener `browserPath` ignored).
- **B007 (decided, closes the retarget-then-trigger residual)**: action tools act only on targets the USER set. `src/main/infra/mcpServer/actionTargets.ts`, record in main DataStorage key `mcp-action-targets` (not app state: the renderer normalizes and rewrites that).
  - Granularity: per widget, per value — webhook `url` and `body` (the body only when it is sent, i.e. non-GET), each link-opener URL, each commander line and the `cwd`. Per value, so a cosmetic edit of one field (body, cwd, name) doesn't approve an MCP-written value in another, and `open_link` with `urlIndex` still opens the user's own URLs. The webhook method is not a target (GET/PUT/POST changes neither destination nor payload, and tainting a 3-value field would lock the user out of re-selecting it).
  - Values are hashed (sha256, no plaintext in the record) after the same normalization the renderer's `createSettingsState` and the action apply, so the renderer's normalize-and-resave after an MCP reload can't wash a value clean.
  - Recording: every MCP state write (`writeState`, so create/update/duplicate and any future tool) compares each webhook/link/commander widget with the saved state before the write; values not present in that widget before are recorded as MCP-written. So MCP writing the value the widget has right now locks nothing, but a value the user had earlier and removed (a deleted command line, an old URL; also A→B→A) is MCP-written when MCP puts it back: there is deliberately no "known user value" exemption, which would let MCP resurrect what the user deleted. An empty commander `cwd` is a target too (the lines would run in Freeter's own working directory), recorded only when MCP cleared a set cwd, so commanders MCP creates without a cwd don't lock a legitimately empty one. The record is persisted BEFORE the state is written; if saving it fails nothing is written.
  - The record is never cleared by undo: MCP-written values stay refused when undo/redo brings them back (a single "last hash" would be bypassable by write X, write Y, undo). Hashes still in the state or restorable by undo are never pruned; only non-live ones go, beyond 64 per widget / 1000 widgets.
  - `duplicate_workflow` copies each source widget's record to its clone (an MCP-written webhook stays refused in the copy; a copy of a user widget stays usable) and turns off cloned commander opt-ins.
  - Allowed again once the user edits the value in Freeter (the hash no longer matches). Re-saving unchanged stays refused (indistinguishable from not reviewing); the refusal says to edit.
  - Fail closed: an unreadable record taints every current target (the user re-edits what AI should fire; clicking widgets in Freeter is unaffected). A missing record (first run) trusts the targets already in the state.
  - Residuals: copying an MCP-written widget by hand in the UI, or importing a profile/backup holding an MCP-written target into an install whose record doesn't cover it (another machine, a fresh install, or a record pruned since), yields an untracked target (all need the user's action). Exports and backups turn every commander opt-in off, so a restore never brings back runnable command lines.
- **Code Snippet "Run" (T017, decided)**: the code-snippet widget's Run button (user click only) writes the code to a temp file and runs `<interpreter> <file>` in a terminal window through the Commander terminal infra. **There is no MCP tool that runs a snippet.**
  - **Interpreter rule: MCP can never set the interpreter.** `create_widget`/`update_widget` refuse any `interpreter` key on a code-snippet (also `null`, which would reset it to the language default), like the commander `allowAiRun` opt-in; and every MCP state write (`keepSnippetInterpreterUserOnly` in `writeState`) puts back the saved interpreter of a snippet whose value differs (a new widget gets `''`, a `duplicate_workflow` clone its source's). Otherwise an AI could set it to `cmd /c <anything>` and wait for the user to click Run. Undo needs no pass: every interpreter it can restore was saved by the user. MCP may still change the language (a fixed list, and so the default interpreter), but that flags the snippet's current code as MCP-written (below): a reviewed python/bash polyglot relabeled to bash asks again before Run.
  - **MCP-written code is flagged, not refused** (running it is the user's decision): `write_snippet` records sha256 hashes of the code texts it writes in the same B007 record, and every MCP state write that changes a snippet's `language` (`update_widget`, `write_snippet`'s language) records that snippet's current code too (`code` list per widget, persisted before the text is written), with the B007 semantics (writing the current text records nothing; A→B→A counts; undo never clears). The renderer asks main (`is-snippet-code-mcp-written` IPC) for the widget's current text: when it matches, the widget shows "Written by an AI client (over MCP), not edited in Freeter since" and Run asks first ("Run anyway" / "Cancel"). Asked again at click time; a failing lookup counts as MCP-written. Editing the code clears it.
  - The code hashes are widget data, not state, so they are bounded by recency (newest 64 per widget) instead of the state-liveness pruning: every text undo can restore is among that widget's last ~20 MCP writes. A live snippet's record is never dropped by the 1000-widget cap; `duplicate_workflow` copies the hashes to the clone; an unreadable record flags every current snippet text (fail closed).
  - Residuals: same as B007 (copying the widget by hand in the UI or importing a profile yields unflagged code), plus an `interpreter` value MCP might have written through `update_widget` before this release (the key had no meaning then).

## Open questions (defaults chosen)
1. Delete tools for workflows/projects — **not planned**; archive covers the need, delete stays UI-only.
2. Undo depth 20 — persisted across restarts with a 4 MiB cap and a conflict guard since T013.
3. Resources vs tools for content — tools first (universal client support), resources in Phase 2.
