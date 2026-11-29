<!--
  Copyright: (c) 2024, Alex Kaul
  GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
-->

# Multiple windows (T020): design note

v3-plan "Multiple Windows": *File → New Window → a second Freeter window for dual-monitor setups.*

## The problem

Each renderer has its own Zustand store, loaded from the single persisted `app` key and
saved back whole, debounced. With two windows, each holds a full copy, so whichever window
saves last silently overwrites the other window's changes. The same is true of widget data
files, such as note text, when one widget is mounted in two windows (shelf widgets are
mounted in every window). The main process also assumes a single window (`appWindow`) for
the following:

- the MCP and ingest `reloadRenderer`
- downloads and update-check pushes
- find in page
- profile dialogs
- the tray
- the global shortcut
- `second-instance`
- window-state persistence

## Options

| | Design | Verdict |
|---|---|---|
| a | **Main owns persistence.** Renderers send entity-level patches, and main applies them to the stored document and broadcasts them to the other windows. | **Chosen** (variant below) |
| b | **Primary/secondary writer.** Only the primary persists, and secondaries forward their changes to it through main. | Rejected. It is the same diff/merge work as (a) plus a renderer-to-renderer relay. While the primary reloads (MCP, import), it can't take writes, and secondary edits made then are lost. |
| c | **Secondary window = separate profile.** | Rejected. It is not what users expect, because projects edited in window 2 would not exist in window 1. |

(a) is the smallest design that removes the overwrite. The unit of a write becomes one
entity, such as a project, workflow, widget or app, or one top-level persisted UI key,
instead of the whole document. Two windows that edit different things therefore never
touch the same record.

## Chosen design

### 1. Patch protocol (pure, `src/common/base/appStatePatch.ts`)

```ts
AppStatePatch = {
  version: number;   // persisted-state version the sender uses
  full?: true;       // replace everything (first save after a migration)
  entities?: { [collection]: { set?: { [id]: entity }; del?: id[] } };
  ui?: { [persistedUiKey]: value };
}
```

`applyAppStatePatch(doc, patch)` applies a patch to the versioned `app` document. It is
pure, and both main and the tests use it.

### 2. Renderer (`src/renderer/base/state/appStateSync.ts`, pure; `src/renderer/data/syncedAppStateStorage.ts`)

- **Base.** The renderer keeps `base`, the last state it knows main has. The collections
  are `apps`, `projects`, `workflows` and `widgets`. The persisted UI keys are `menuBar`,
  `topBar`, `editTogglePos`, `appConfig`, `apps`, `projectSwitcher` and `shelf`.
- **Sending.** On every store change, debounced to 300 ms (it was 5 s), it sends
  `diffAppState(base, store)`. Entities are compared by reference first, then by their
  persisted JSON, so runtime-only changes such as `exposedApi` send nothing. After a send,
  `base` is set to the state that was sent.
- **Receiving.** A remote patch is applied by `rebaseOnRemotePatch(local, base, patch)`:
  - Every remote entity or UI key goes into `base`.
  - It also goes into the store, unless the window has an unsent local change to that same
    entity or key. In that case the local value is kept, because it will reach main after
    the remote one and win there.
  - The result is that every window converges on main's arrival order.
  - Remote patches that arrive before the store has loaded are queued.
- **Window-local state is never synced from a secondary window.** That state is
  `ui.projectSwitcher.currentProjectId`. The secondary's outgoing diff normalises it to
  the base value, and incoming patches keep the window's own value. Because the outgoing
  diff is normalised, two windows can't ping-pong the key. The primary's current project
  is persisted as before, so a restart restores it.
- **Flushing.** Main can request a flush, and the renderer then sends its pending patch at
  once. Main asks before a secondary window closes, before an MCP-triggered reload and on
  quit. A window closing or reloading therefore never drops its last edits. The old 5 s
  debounce dropped them on quit and on every MCP reload.

### 3. Main (`src/main/application/appStateSync/appStateSync.ts`)

- **One serializer for every write to the `app` key.** It covers:
  - renderer patches: read the current text, apply, write, then broadcast to every other
    window
  - the MCP server and ingest, through a lock-wrapped `DataStorage`
  - profile import
- **Read-modify-write.** Each patch re-reads the stored text, so a write made by MCP
  between two patches is merged at entity level, not overwritten.
- **Load.** `load` returns the stored text under the same lock.

### 4. One window per project

`currentWorkflowId` lives on the Project entity. Two windows on the same project would
therefore fight over that entity: switching a workflow in one window would switch it in
the other. So each project is open in at most one window:

- Choosing, in the switcher, a project that is open in another window focuses that window.
- "Open in New Window" on a project that is already open focuses its window.
- File → New Window opens the first non-archived project that no window shows. If every
  project is already open, a message box says so.
- Main tracks which project each window shows, as reported by the renderer.

This also keeps a workflow's widgets, and so their data files, in one window. The
exception is shelf widgets, which are global.

### 5. Widget data

Main broadcasts `widget-data-changed(widgetId)` to every window except the writer. This
happens after each set, delete, clear or copy of widget data through IPC. A window that has
the widget mounted remounts it, so the widget re-reads its data. A remount drops any edit
in that window that has not been saved yet, with each widget's own debounce (3 s for
notes). So a note edited in two windows at the same moment is last-writer-wins per data
key. The second view always picks up the other window's saved text. Nothing is ever merged
character by character.

Some widgets write on mount, such as an RSS refresh or a clipboard poll. Without a guard,
two windows would remount each other in a loop. Main therefore does not pass on a write
that a window makes within 2 s of being told about that widget. The write is still saved
(`src/main/application/windows/widgetDataChangeNotifier.ts`).

MCP and ingest writes to widget data reload all windows, as before.

### 6. Windows and integrations

- **Window registry** (`src/main/application/windows/windowRegistry.ts`, pure). It
  records, for each window, its id, its role (primary or secondary), the project it shows
  and its last focus time.
- **Primary window.** It is the first window. It keeps the old behaviour: close hides it to
  the tray, it uses the `window` state key and it owns the tray menu.
  `second-instance` and the tray's "Show Freeter" focus it.
- **Secondary windows.** Close flushes and then really closes. The window's geometry is
  stored per project (`window-prj-<projectId>`), so reopening a project in a window
  restores its size and position. A reload, for example after an MCP write, reopens the
  project the window shows now.
- **Global shortcut** (show/hide toggle): it acts on the focused Freeter window, else the
  last-focused one, else the primary. Only the primary registers it.
- **App menu.** The application menu is global, so main keeps each window's menu and
  installs the focused window's menu. Clicks therefore reach the window they were made in.
  `browser-window-created` no longer strips the menu from Freeter windows, only from
  webview popups.
- **MCP / ingest `reloadRenderer`.** Flush all windows, then reload all of them.
  Downloads and update-check pushes go to all windows. Find in page and the profile
  dialogs use the window that sent the request. Profile import reloads the other windows.
- **Not implemented:** restoring all windows on the next launch (optional). Only the
  primary window opens at start-up.

## UX (delivered)

- File → **New Window** (Ctrl/Cmd+Shift+N).
- Right-click the project switcher → **Open in New Window ▸ \<project\>**.
- A secondary window's title is "Freeter 3 — \<project name\>".

## Known limits

- **Same entity or key, edited in two windows at the same moment.** This is
  last-writer-wins at entity granularity, for example the same app in App Manager in both
  windows. Changes to different entities are never lost.
- **MCP tools** read the state, compute, then write the whole document. A window patch
  can land between an MCP tool's read and its write.
  - **What main does.** Main keeps the before-values of the window patches from the last
    5 s. For each of those keys, if the MCP document still holds the before-value, main
    keeps the current value instead. A key the MCP tool changed itself stays MCP's.
  - **The remaining edge case.** An MCP tool may deliberately write back the exact value
    an entity had before a window edit made in the previous 5 s. That write is taken as
    stale.
  - **Profile import.** It replaces the state and is never rebased.
- **Project Manager "Save"** may switch a window to a project that is open elsewhere.
  The project switcher, the tray menu and the project hotkeys all focus the other window
  instead. Project Manager does not.
- **Menu bar on Windows/Linux.** The installed application menu is the focused window's,
  so every window's menu bar shows that window's menu state, such as the Edit Mode
  label.

## Estimate (done in this sprint)

| Item | Estimate |
|---|---|
| Patch layer and renderer diff/rebase, with unit tests | 0.75 d |
| Main sync service, controllers, lock-wrapped storage for MCP and import, with tests | 0.75 d |
| Window registry, secondary windows, close/flush, per-window state | 0.75 d |
| Retargeting (menu, tray, shortcut, find, profile, downloads, updates, MCP) | 0.5 d |
| Renderer UX (New Window, switcher menu, one window per project) | 0.5 d |
| Widget-data change broadcast and remount | 0.25 d |
| e2e and the check suite | 0.5 d |
| **Total** | **about 4 d** (under the 1-week cap, so it shipped in one piece) |

Phase 2 candidates:

- restore open windows on launch
- per-window menu-bar state on Windows/Linux
- enforce one window per project in Project Manager "Save" as well
- live, unmount-free widget data refresh
