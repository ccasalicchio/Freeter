# freeter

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
