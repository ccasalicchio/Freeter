# freeter

## 3.0.0-alpha.10

### Patch Changes

- Fixed a blank, unresponsive window when opening, in Manage Projects, a project created by an AI client over MCP (it lacked the memory-saver settings). Such projects are repaired when Freeter loads, and MCP now creates complete projects.

## 3.0.0-alpha.9

### Minor Changes

- Link Opener: choose the browser from a dropdown of the browsers installed on this computer (Windows registry, macOS Applications, Linux desktop entries incl. Flatpak and Snap), the system default, or another browser program. The browser of a Link Opener can no longer be set over MCP: only in its settings.

## 3.0.0-alpha.8

### Minor Changes

- Timer widget: quick time-box buttons (15m, 25m, 50m, 1h 30m by default; choose them in the settings, up to 4h) pick the next time box without opening the settings, and a new "Work/break cycles" mode alternates focus boxes with breaks, with a long break every few rounds, an optional auto-start, and a Skip button. While idle the timer now shows the length of the time box it will start.

## 3.0.0-alpha.7

### Minor Changes

- MCP server improvements for AI clients: responses declare UTF-8 (accented names no longer garble in PowerShell clients); moving or resizing a widget onto another one is refused with the widget's name, and the new freeter_set_layout rearranges a whole tab in one step; freeter_create_widget can place the widget directly; freeter_list_widgets can include every widget's settings in one call (secrets stay masked); icon ids are checked, and freeter_list_glyphs lists them; freeter_backup_now works even with AI actions off and always writes a new file instead of replacing a backup.

### Patch Changes

- Settings > AI shows how to connect an AI client running in WSL (mirrored networking, or a firewall rule for the WSL network only), with a Copy button.

## 3.0.0-alpha.6

### Minor Changes

- Shelf buttons can show only their icon: turn off "Show widget names on Shelf buttons" in Settings. A button's name then appears when you point at it, and buttons without an icon keep their name.

### Patch Changes

- The Quick Actions toolbar icons in the top bar (command palette, apps, import, export, settings) are larger.

## 3.0.0-alpha.5

### Minor Changes

- Shelf buttons can show an icon: pick one (and its color) under Icon in a widget's settings, from the same icon gallery as project icons, or remove it. The Freeter 1 import gives its toolbar buttons icons (timer, tools, commands, links, searches).

### Patch Changes

- Importing a profile or Freeter 1 data shows the result right away again: the window that ran the import now reloads too (it kept showing the old state until Freeter was restarted).

## 3.0.0-alpha.4

### Minor Changes

- Freeter 1's toolbar is back. The new Quick Menu widget is a menu of commands, links, searches and files or apps that run with a click, with a Manage button to edit it. Importing (or re-importing) Freeter 1 data pins your first timer and a Tools, Commands, Links and Searches menu to the Shelf, like Freeter 1's toolbar, and Freeter 1 tools now keep their path. Any widget can be pinned to the Shelf with "Pin to Shelf" (in edit mode, from its context menu or More Actions).

## 3.0.0-alpha.3

### Patch Changes

- Text boxes are easier to scroll: notes scroll inside their editor, and notes and text areas have a scrollbar wide enough to grab with the mouse (the app's 3 px scrollbar was too thin).
- Text boxes (input and text fields) can be selected with the mouse again; they had inherited the app-wide `user-select: none`, so only the keyboard could select their text.

## 3.0.0-alpha.2

### Minor Changes

- 7b15813: Plugins from npm are now checked against the npm registry's signature before they are downloaded. A version with a missing or invalid signature is refused, and so is any install while the registry's signing keys can't be fetched. The consent dialog shows that the signature was verified. It also shows the package's build provenance, if it has any, as an unverified claim ("built by GitHub Actions from repo@commit"). New in Settings → Plugins: **Browse plugins…** searches npm for packages with the `freeter-plugin` keyword and installs one through the usual checks, disabled. Plugins installed from npm now show "Update available: X → Y", with a count on the Plugins tab, when a newer version is out. Nothing is installed automatically. To turn the check off, use Settings → General → Updates → "Check plugins for updates".
- Multiple windows: windows that were open when Freeter quit (including on Windows shutdown) reopen on the next launch; a window you close yourself stays closed (Settings → General → "Reopen windows on startup"). Project Manager Save never moves a window onto a project open in another window, and each window has its own menu on Windows and Linux. A new window opened right after creating its project no longer closes itself.

  Plugins can call websites you approve (listed in the plugin and shown in the consent dialog), receive the app's theme colours, and can be installed, updated (never downgraded) and uninstalled from npm; a change of npm publisher is flagged. WebRTC is blocked more thoroughly inside plugin frames.

  The icon gallery adds the Phosphor icon set (3,024 icons, searchable, loaded on demand). Six widget icons that drew as solid blocks (API Request, Code Snippet, Kanban, Password Vault, System Monitor) are fixed, and long widget names no longer break the Add Widget menu.

## 3.0.0-alpha.1

### Major Changes

- Freeter 3: a fork of Freeter 2.x with the v3 upgrade. Every v2 feature is kept. It installs side by side with Freeter 1.x and 2.x ("Freeter 3", its own data directory), and the Freeter 1 `.freeterdata` importer brings projects, tabs, widgets and notes across.

### Minor Changes

- Stack: Electron + Vite (electron-vite), React 19, Zustand 5, CSS Modules, Vitest (231 files and 1359 tests at the time of writing) and Playwright end-to-end smoke tests.
- Diagnostics: app log file, Windows Event Log reporting, fatal-error dialogs and renderer failure capture.
- Application settings in tabs (General, Appearance, Backup, Shortcuts, AI), a launch-at-startup option, and daily and on-close auto-backups of the profile to a chosen folder.
- Eight themes plus Auto (match the OS), a Theme Editor with per-color overrides, and an icon gallery (about 224 glyphs, with preset and custom colors) used by link tiles, the App Launcher and projects.
- Projects: optional root folder and logo or icon, per-project accent color, archiving of projects and workflow tabs, multiple windows, a command palette and global find-in-page.
- Keyboard shortcuts for projects, workflows and edit mode, customizable in Settings.
- Widgets: App Launcher; Link Opener icon modes and per-link browser; Note with View, Edit and Split modes and polished Markdown (CodeMirror 6); Code Snippet with a "Run" button; Webpage downloads panel and reader mode.
- Developer and monitoring widgets: Webhook Button, Git Status, GitHub CI, GitHub PRs, File Explorer, HTTP Monitor, Port Watcher, Reminders, API Client, System Monitor, Prometheus Stat, JSON Stat, Grafana Alerts, Grafana Panel, Uptime Status, Loki Logs, InfluxDB Stat and Alert Inbox (fed by `POST /ingest/<token>`).
- MCP server (Settings, AI): 45 `freeter_*` tools, resources for notes and to-dos, persistent undo, opt-in action tools (webhook, link, notification, backup, Commander) and a masked view of secret settings. Bearer-token auth, loopback-only unless external access is enabled.
- Plugins: widgets discovered in the data directory, disabled until approved, running in sandboxed frames, with a scaffold in `packages/create-freeter-plugin`.
- Update check: a notify-only check of this fork's GitHub Releases, with a "What's new" notice and a Download link. There is no download or install code and no electron-updater.
- Secrets at rest: token and password settings are stored as OS-keychain (`safeStorage`) ciphertext. Profile exports and backups never contain a plaintext secret.
- Developer experience: Storybook, Playwright end-to-end tests, Changesets, a widget development guide and the plugin scaffold.
