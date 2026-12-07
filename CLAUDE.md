# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Context

Freeter is a free, open-source productivity dashboard app (Electron + React + TypeScript). This repo is a **fork** of [FreeterApp/Freeter](https://github.com/FreeterApp/Freeter) carrying a v3 upgrade (released as `3.0.0-alpha.N` pre-releases; the current version is in `package.json`). The v3 roadmap lives in `README.md` and `v3-plan.md`; the guiding principle is that **every v2 feature is preserved** — nothing is removed. Base branch for feature work is `upgrade/v3-roadmap`.

License is GPL-3.0-or-later; source files carry a copyright header comment — include it in new files.

Current status of done/pending v3 work is tracked in `ROADMAP.md`; feature design notes live in `docs/*-plan.md` (MCP, monitoring integrations, v1/v2 parity).

### Working from WSL

The repo lives on the Windows drive and `node_modules` was installed on Windows — it contains only `win32-x64` native binaries (`@rollup/*`, `@esbuild/*`), so `yarn test`/`yarn prod`/`electron-vite` will **not** run from a WSL shell. Run them on the Windows side, e.g.:

```bash
powershell.exe -Command "Set-Location E:\source\repos\Freeter\Freeter; yarn vitest run"
```

`yarn.lock` includes every platform's optional native binaries (fixed 2026-11-27), so a plain `yarn install --frozen-lockfile` on Windows is enough. Yarn isn't on the Windows PATH: use corepack (`corepack yarn ...`). In a git worktree created from WSL, Windows git can't read the worktree's `.git` pointer file, so temporarily rename it while running yarn there.

## Commands

```bash
yarn dev                # Run app in dev mode with HMR (electron-vite)
yarn prod               # Production build to dist/
yarn prod:run           # Run the production build
yarn package            # Package installers (electron-builder)

yarn test               # Vitest (watch mode in a TTY)
yarn vitest run         # Single test-suite pass
yarn vitest run tests/renderer/base/list.spec.ts       # Single file
yarn vitest run -t "test name"                         # Single test by name
yarn test:typecheck     # tsc --noEmit for renderer, main, and common test projects

yarn lint               # ESLint over all areas
yarn lint:renderer      # Per-area: lint:common, lint:main, lint:renderer,
                        # lint:tests:{common,main,renderer,utils}; add :fix to autofix
```

CI (Node 20, yarn) runs `test` → `prod` → `lint` → `test:typecheck`; all four must pass for a change to be green.

Both `yarn.lock` and `package-lock.json` are tracked, but yarn is the package manager (CI uses `yarn install`).

## Architecture

### Electron process split

Three build targets defined in `electron.vite.config.ts`:

- `src/main` — Electron main process. Entry `src/main/index.ts`.
- `src/renderer/preload` — preload script bridging main and renderer.
- `src/renderer` — React 19 UI. Entry `src/renderer/index.tsx` → `init.ts`.
- `src/common` — code shared by both processes.

Path aliases: `@` resolves to the current process root (`src/main` in main, `src/renderer` in renderer/preload), `@common` → `src/common`. Tests add `@tests`, `@testscommon`, `@utils`.

### Clean architecture layering (both main and renderer)

Each process follows the same layered structure; dependencies point inward:

- `base/` — pure domain models and functions (entities, `widget`, `workflow`, `project`, state shape). No I/O, no React.
- `application/interfaces/` — abstract provider/storage interfaces (e.g. `dataStorage`, `shellProvider`, `store`).
- `application/useCases/` — one factory-created use case per action (e.g. `createSwitchProjectUseCase`), taking interfaces as dependencies.
- `infra/` — concrete implementations of the interfaces (IPC-backed providers in renderer; Electron API wrappers in main).
- `data/` — storage/store creation.
- Renderer-only: `ui/` (components, hooks, view-models) and `widgets/`.

Everything is wired by hand-rolled dependency injection in composition roots: `src/renderer/init.ts` builds use cases → view-model hooks → components via `create*` factories; `src/main/index.ts` wires controllers to infra. When adding a feature, follow this chain — a new use case must be created and injected in the composition root, not imported directly by a component.

### IPC

All channels are declared with typed `Args`/`Res` pairs in `src/common/ipc/channels.ts` (prefixed `freeter:`). Main-process handlers live in `src/main/controllers/*`; the renderer never touches `ipcRenderer` directly — it goes through preload plus `src/renderer/infra/*` providers implementing the `application/interfaces` contracts. To add an IPC capability: channel types in common → controller in main → infra provider in renderer → interface in `application/interfaces`.

### State management

A single Zustand vanilla store (`src/renderer/data/appStore`) holds the whole app state, whose shape is defined in `src/renderer/base/state/` (`entities`, `ui`, `shared`). Components read it through the custom `useAppState` hook (`src/renderer/ui/hooks/appState.ts`, shallow-equality by default). State mutations happen only inside use cases via the action helpers in `base/state/actions` — never directly in components. Persistence is JSON text files in the OS app-data directory through the `dataStorage` abstraction; widget data is stored per widget ID.

**Multi-window persistence (main owns it).** Each window has its own store, but renderers never write the `app` key whole: `src/renderer/data/syncedAppStateStorage.ts` sends entity-level patches (debounced 300 ms) to main (`src/main/application/appStateSync/`), which applies them under one lock and broadcasts them to the other windows (sequence numbers keep every window in main's order). The current project is per window; a project is open in at most one window. Before a secondary window closes, an MCP reload or quit, main asks each window to flush: pending app-state patches and pending debounced widget-data saves (`flushPendingDebounced` in `@common/helpers/debounce`). Design: `docs/multi-window-plan.md`. Plugins run in sandboxed frames (`freeter-plugin://`), never in the app renderer: see `docs/plugins.md`.

### Widgets

Each widget is a self-contained module in `src/renderer/widgets/<name>/` with `index.ts` (a `WidgetType` definition), `settings.tsx`, `widget.tsx`, and `icons/`; it is registered in `src/renderer/widgets/index.ts`. Widgets import shared app types/components **only** from `@/widgets/appModules` and reach system capabilities through the `WidgetApi` granted by `requiresApi`. Use `_template/` as a starter and see `docs/widget-development.md` for the full guide. An external-plugin scaffold lives in `packages/create-freeter-plugin`.

Widget API modules (`dataStorage`, `process`, `http`, `fs`, `notification`, `shell`, `terminal`, `widgets`, `safeStorage`) are declared in `WidgetApiModules` in `src/renderer/base/widgetApi.ts` and built in `src/renderer/application/useCases/widget/getWidgetApi.ts`. Anything needing Node/OS access (HTTP without CORS, `execFile`, directory listing, toasts) runs in the main process, so a new module follows the full IPC chain above and then gets a factory entry in `getWidgetApi.ts`.

### MCP server and webhook ingest

`src/main/infra/mcpServer/` hosts an HTTP MCP server (`@modelcontextprotocol/sdk`, bearer-token auth, default port 39587, configured under Settings → AI and stored in `ui.appConfig.mcp`). It exposes `freeter_*` tools registered in `mcpServer.ts`. Key design points:

- **It bypasses the renderer.** Tools read and rewrite the persisted `app` state JSON (and per-widget data files) directly through the main-process `DataStorage`, then reload every window so the UI picks up the change. Their writes go through the same main-process lock as window patches (an MCP whole-document write is merged with window patches it didn't see). Renderer use cases and the Zustand store are not involved.
- Consequently `mcpState.ts` keeps its **own minimal copy of the state shape** and pure (SDK-free, unit-tested) helpers over it. When you change entity/UI state shape in `src/renderer/base/state/` or a widget's data-storage keys (note text, to-do items, kanban, snippets), update `mcpState.ts` / the matching tools too.
- Mutating tools push to a 20-entry undo history (`freeter_undo`) by passing an undo label to `writeState`. It is persisted (DataStorage key `mcp-undo`, path-level diffs, ≤4 MiB) and refuses to undo when the touched paths changed since in Freeter.
- Action tools (webhook, open link, notification, run commander) require Settings → AI "Allow AI to trigger actions" (`ui.appConfig.mcp.allowActions`, checked per call). `freeter_backup_now` doesn't: it writes a new timestamped `-mcp` file (`AutoBackup.runNow({ distinctName: true })`, never overwrites, doesn't move the daily schedule), at most one a minute. Targets written over MCP (webhook URL/body, link URLs, commander lines/cwd, snippet code) are recorded in `mcp-action-targets` and refused (or flagged, for snippets) until the user edits them; MCP can never set commander `allowAiRun`, snippet `interpreter` or link-opener `browserPath`/`browserArgs` (refused on create/update, and `writeState` puts the user's values back via the `keep*UserOnly` helpers in `actionTargets.ts`).
- `allowExternal` binds `0.0.0.0` instead of `127.0.0.1` (needed for WSL clients in NAT mode; with WSL mirrored networking 127.0.0.1 works). Settings → AI "Connecting from WSL" shows both setups (`src/renderer/base/mcpWslSetup.ts`); Freeter never runs the firewall commands.
- Every response is `charset=utf-8` (`utf8Charset.ts` patches `setHeader`/`writeHead`, the SDK transport's included).
- Layout writes never overlap: `freeter_resize_widget` and `freeter_create_widget`'s optional `rect` refuse a rect overlapping another widget (the renderer's grid would push widgets around); `freeter_set_layout` sets a whole tab at once and checks only the end state.
- `glyph` settings must be gallery ids: `glyphCatalog.ts` holds a copy of the renderer's built-in glyph list (a test keeps them equal; update it when adding glyphs) and Phosphor names come from `virtual:phosphor-names` (the phosphor plugin runs in the main build and the main test project too). `freeter_list_glyphs` searches them.
- `freeter_list_widgets` `includeSettings` returns settings masked by `maskWidgetSettings`, never a password vault's; there is no unmasked mode.
- The same listener serves `POST /ingest/<widget-token>` (`ingest.ts`): unauthenticated except for per-Alert-Inbox-widget random tokens, rate-limited, 64 KB body cap, writes widget data without undo.

### Releases and update checks

- **Releasing (Changesets):** every user-visible PR adds a changeset with `yarn changeset` (a small file in `.changeset/`; pick patch/minor/major and write the changelog line). To release, run `yarn changeset:version`: it consumes the changesets, bumps `package.json` `version` and prepends the entry to `CHANGELOG.md`. Commit those, then push a matching tag `vX.Y.Z[-pre]`. For a pre-release series run `yarn changeset pre enter alpha` once (`pre exit` to leave it): versions then come out as `3.0.0-alpha.2` and so on. Never run `changeset publish`: Freeter isn't an npm package (`.changeset/config.json` has `access: restricted`). `changeset status` needs a git checkout that Windows git can read. `cd.yml` then runs its `draft` job, which fails unless the tag equals the version, and creates one draft release in `ccasalicchio/Freeter`, marked pre-release when the version has a `-pre` part. Its id is a job output: the Linux, Windows and macOS jobs package with `yarn package` (`--publish never`) and upload the tar.xz, MSI + zip and dmg to that draft **by id** with `.github/scripts/upload-release-assets.sh`. Not by tag: GitHub's API can lag and not list a fresh draft, and electron-builder's own publisher then created one draft per platform (alpha.5 and alpha.6 each had three; GraphQL lists drafts, REST `/releases` sometimes didn't). A maintainer publishes the draft by hand. Builds are unsigned (T004). After publishing, mark it as the latest release (`gh release edit vX.Y.Z --prerelease=false --latest`; done since 3.0.0-alpha.2 so `/releases/latest` resolves), and bump the versioned MSI download link at the top of `README.md`.
- **Publish target:** it is set explicitly in `electron-builder.config.js` (`githubPublish`). Don't revert to `publish: ['github']`: electron-builder would then take owner/repo from `package.json` `repository`, which is the upstream `FreeterApp/Freeter`. `yarn package` (used by `build.yml`) passes `--publish never`.
- **MSI upgrades between pre-releases work** (verified 2026-11-29: 3.0.0-alpha.2 over alpha.1 and back leaves one install, data intact), but Windows lists every 3.0.0-x as "3.0.0.0" because MSI versions have no pre-release part.
- **Update check is notify-only. There is no electron-updater.** electron-updater can't update an MSI, and it can't verify unsigned builds. Main (`application/useCases/updateCheck/` + `infra/releasesProvider/`) fetches, through its own in-memory session (`freeter-update-check`, `credentials: 'omit'`, so no app or webview cookies are sent), `GET /repos/ccasalicchio/Freeter/releases?per_page=20`. `/releases/latest` won't work because it hides pre-releases. Main owns the schedule (about 60 s after start, then every 6 h), the 60 s throttle, the rate-limit back-off and the last result. It pushes results on `freeter:update-status-changed`, and the renderer pulls the cached result on load, so renderer reloads (MCP edits) cause no extra requests. Drafts are invisible to the check until published.
- **Trust rules** (`src/common/base/updateCheck.ts`): the API response is untrusted. The release page URL is built from a semver-validated `tag_name`, never from `html_url`. Both the use case and the renderer re-check it with `isAllowedReleaseUrl` (https, `github.com`, `/ccasalicchio/Freeter/releases...` only) before `openExternal`. Notes are rendered as plain text. Never add download/install code here without code signing.
- **Settings:** they live in `ui.appConfig.updates` (`checkAutomatically` default true; `includePrereleases` null = automatic, meaning pre-releases while the app version is a pre-release; `dismissedVersion`). `mergeAppStateWithPersistentAppState` merges them one level deep. The check result is `ui.updateCheck`, which is not persisted.

### Tests

`tests/{common,main,renderer}` mirror the `src` structure with `*.spec.ts(x)` files; shared fixtures/builders are in `tests/utils`. Each test area has its own `tsconfig.json` and ESLint config, checked by `yarn test:typecheck` and `yarn lint:tests:*`.

## Gotchas

- **Trust `package.json` over the README for commands.** The README's "Building from Source" section documents scripts that no longer exist (e.g. `yarn dev:no-react-devtools`).
- **webpack→electron-vite drift.** v3 moved the build from webpack to electron-vite, and a recurring bug class is code relying on what webpack used to provide: `DefinePlugin` constants (`VERSION`, `BUILT_AT`, `COMMIT_HASH`, `BACKERS` are now `define`s in `electron.vite.config.ts`), output path layout (preload is `dist/preload/preload.js`; asset paths are `__dirname`-relative), and loader options (CSS modules need `localsConvention: 'camelCase'` because components use kebab-case bracket access). Check this first when a startup or packaged-only bug appears. Dev mode is `!app.isPackaged && NODE_ENV !== 'production'`, because packaged apps have no `NODE_ENV`.
- **CSS modules hash every class name**, including third-party ones: a `.cm-editor` rule in a `*.module.scss` never matches CodeMirror's element. Wrap library classes in `:global(...)`. Body is `user-select: none` with a 3 px scrollbar; text boxes override both in `globals.scss`.
- **Renderer tests use an identity proxy for styles** (`tests/__mocks__/styleMock.js`, via the alias in `vitest.config.ts`). Don't enable real CSS processing: specs rely on hover-hidden elements staying visible to role queries. Specs are Jest-era, with `jest.*` shimmed by `tests/utils/vitestJestCompat.ts`.
- **Packaging identity is load-bearing.** `electron-builder.config.js` sets appId `io.freeter.app.v3` / productName "Freeter 3" so the MSI installs side-by-side with Freeter 1.x/2.x and uses its own data dir (`%APPDATA%\freeter3\freeter-data`, logs in `logs\freeter.log`). Changing it changes the MSI UpgradeCode.
- **Storybook works** (`yarn storybook`, `yarn build-storybook`; CI builds it). Storybook 10 with `@storybook/react-vite` runs its own Vite, so `.storybook/main.ts` repeats the renderer bits of `electron.vite.config.ts` (aliases, SVG sprite plugin, `localsConvention: 'camelCase'`, `define`s, and an alias for the `url('~@/...')` font paths in `_fonts.scss`): keep them in sync. `.storybook/preview.tsx` loads `globals.scss` and has a toolbar theme switcher over `uiThemes` (applied through `UITheme`, as the app does). Stories are `src/renderer/**/*.stories.tsx`, so `typecheck:src` and `lint:renderer` cover them; `.storybook/tsconfig.json` is checked by `test:typecheck:storybook`. Widgets render with `createMockWidgetApi` (canned `http` responses, in-memory `dataStorage`, calls logged to the Actions panel) and `WidgetFrame` from `src/renderer/storybook/`. `tests/renderer/storybook/stories.spec.tsx` discovers every story file, composes the stories (`composeStories`) and renders each in jsdom, so a throwing story fails `yarn test`. Storybook packages are devDependencies and stay out of the packaged app (`files` is `dist/**`). Don't use Hooks inside a story's `render` function (the lint rule rejects it): use a named component.
- **`.changeset/` works** (see Releasing). `jest.config.js` was removed: Vitest via `vitest.config.ts` is the test runner. Only `e2e/` is still described as scaffolding where it isn't (it works, see below).
- **Playwright e2e works** (`e2e/*.e2e.ts`, `playwright.config.ts`): it launches the real Electron app from the production build, so run `yarn prod` first, then `yarn test:e2e` (or `yarn test:e2e:build` for both; Windows side when in WSL). Every test gets a temp profile via the `FREETER_E2E_USER_DATA` env var (honoured in `src/main/index.ts` through `resolveUserDataPaths`; it moves userData + the data dir, so it also gets its own single-instance lock and skips the v2 migration) and never touches the real `freeter3` profile. The top bar (Settings / Export toolbar) is hidden by default: `showTopBar` in `e2e/fixtures.ts` enables it through the native menu. Widgets are inert in edit mode, and the app state (5 s) and Note widget (3 s) save debounced, so tests poll the profile dir before reloading. e2e is not in Vitest's globs; it is linted (`lint:e2e`) and typechecked (`test:typecheck:e2e`). The CI `e2e` job (xvfb) is `continue-on-error`.
