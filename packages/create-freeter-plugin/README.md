# create-freeter-plugin

Starter files and SDK for third-party Freeter 3 widget plugins. The full guide
(contract, sandbox, consent model) is in [`docs/plugins.md`](../../docs/plugins.md).

- `template/`: a minimal plugin to copy and rename.
- `examples/counter/`: a working sample (click counter with per-widget storage).
- `examples/http-status/`: shows a URL's reply, fetched through Freeter's http broker,
  styled with the app theme.
- `sdk/freeter-plugin.d.ts`: types of `window.freeterPlugin`, the only API a plugin has.
- `sdk/freeter-plugin-client.js`: the SDK client. Freeter injects it into every
  plugin frame, so plugins don't bundle it. It's here for reference.

## Quick start

1. Copy `template/` to `<Freeter data>/plugins/my-plugin/`. The data folder is
   `%APPDATA%\freeter3\freeter-data` on Windows,
   `~/Library/Application Support/freeter3/freeter-data` on macOS and
   `~/.config/freeter3/freeter-data` on Linux. **Settings → Plugins → Open Plugins
   Folder** opens it.
2. Edit `package.json`: set a unique reverse-domain `freeterWidget.typeId`, such as
   `com.yourname.my-widget`, plus `name` and `version`.
3. In Freeter, go to **Settings → Plugins**, click **Reload Plugins**, then turn on
   **Enabled** and confirm the warning.
4. In edit mode, add the widget from the **Add Widget** palette.

After you edit the plugin's files, Freeter disables it until you enable it again.

## Publishing to npm

Users can find your plugin in **Settings → Plugins → Browse plugins…** and install it
from there or from **Install from npm…**. Freeter verifies the version's npm registry
signature, then the tarball against the registry's sha512, and installs only
`package.json` and your `main` bundle. It installs the plugin **disabled**, and the
user approves it like any other plugin. Users who installed it see "Update available"
when you publish a newer version.

1. Bundle everything into the one `main` file (esbuild, Rollup, …). Freeter never
   installs `dependencies` and never runs `scripts` (no `postinstall`).
2. Keep `"files": ["index.js"]` and **the keyword `freeter-plugin`** in
   `package.json` (the template has both): **Browse plugins** only lists packages
   with `"keywords": ["freeter-plugin"]`.
3. Choose a name, such as `freeter-plugin-clock` or `@you/freeter-clock`. It becomes
   the plugin folder name (`@you__freeter-clock`), so stick to `a-z 0-9 . _ -`.
4. `npm publish` (`--access public` for a scoped name). Publishing with
   `--provenance` from GitHub Actions or GitLab CI is a good idea: the consent
   warning then shows the repository and commit it was built from, as an unverified
   claim.
5. Bump `version` for every release, and never change `freeterWidget.typeId`: an
   update that changes it is refused. Users press **Update** and re-approve the new
   code.

Check the result locally first: `npm pack`, then make sure the tarball holds only
`package/package.json` and `package/index.js`.

See `docs/plugins.md` ("Install from npm" and "Publishing a plugin to npm") for the
details.

## Contract

`package.json`:

| field | rule |
|---|---|
| `freeterPlugin` | must be `true` |
| `name`, `version` | required; `version` is semver (`1.2.3`) |
| `main` | optional, default `index.js`; one `.js` bundle inside the plugin folder (max 2 MB) |
| `freeterWidget.typeId` | required; lowercase reverse-domain with at least 3 labels (`com.example.clock`) |
| `freeterWidget.name` | required; shown in the palette |
| `freeterWidget.description`, `minW`, `minH` | optional; sizes are 1–12 grid cells (default 2) |
| `freeterWidget.settings` | optional; up to 20 `{ key, label, type: "string" \| "number" \| "boolean", default }` |
| `freeterWidget.http.allowedOrigins` | optional; up to 10 exact https origins (`https://api.example.com`), no wildcards. The only places `freeterPlugin.http.request` can reach |

Freeter renders the editor for the declared settings itself. The plugin reads them with
`freeterPlugin.getSettings()` and `freeterPlugin.onSettingsChange(fn)`.

The bundle runs as a classic script after the SDK client, inside a document that
contains an empty `<div id="root">`. It can use DOM APIs, inline styles,
`data:`/`blob:` images, `freeterPlugin.storage` (JSON values per widget),
`freeterPlugin.http.request` (to the allowed origins only; Freeter performs the
request) and the theme (`--freeter-*` CSS variables, `onThemeChange`). It cannot open
connections itself (fetch, XHR, WebSocket, WebRTC), use `eval`, remote resources or
popups, or nest frames.
