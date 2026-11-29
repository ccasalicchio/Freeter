# Widget plugins

Freeter 3 can load third-party widgets ("plugins") from a folder. A plugin is
third-party code, so it is **disabled until you enable it**, and it runs in a
sandbox with a very small API.

## For users

**Where plugins go.** Each plugin is a folder inside the `plugins` folder of the Freeter data dir:

| OS | plugins folder |
|---|---|
| Windows | `%APPDATA%\freeter3\freeter-data\plugins` |
| macOS | `~/Library/Application Support/freeter3/freeter-data/plugins` |
| Linux | `~/.config/freeter3/freeter-data/plugins` |

**Settings → Plugins → Open Plugins Folder** opens it (and creates it if needed).

**Enabling.**

1. Copy the plugin folder into the plugins folder.
2. In **Settings → Plugins**, click **Reload Plugins**. The tab lists every plugin
   folder with its name, version, description, path and status.
3. Turn on **Enabled**. Freeter shows a warning with the plugin's location and code
   fingerprint (SHA-256). Confirm it only for plugins from authors you trust.
4. In edit mode, the plugin's widget is now in the **Add Widget** palette.

Enabling or disabling a plugin takes effect immediately, without restarting and
without pressing OK.

**Statuses.**

- *Disabled*: the default for every plugin. Its code never runs.
- *Enabled*: you approved exactly this code.
- *Changed since approval*: the plugin's `package.json` or code changed after you
  enabled it. It doesn't run again until you re-enable it and confirm the warning
  for the new code.
- *Invalid*: the manifest failed validation. The reason is shown.

A widget whose plugin is disabled or changed keeps its settings and data, and shows
a notice instead of running. If you delete a plugin folder, its widgets show
"Unknown widget type" until you put the folder back.

**What a plugin can do.** It can draw inside its own widget, read the settings you
gave that widget, and store data for that widget. It has no access to files,
programs, the terminal, the clipboard, other widgets, saved secrets, the MCP
server, or the rest of the Freeter window. It can't make web requests (fetch, XHR,
WebSocket) or load remote content. The sandbox can't rule out every way of sending
out what the plugin can see, which is only its own settings and data. WebRTC is the
known example. So only enable plugins from authors you trust.

Your consent (the list of enabled plugins and their code hashes) is stored in
`plugin-approvals.json` in the Freeter 3 user folder, for example
`%APPDATA%\freeter3\plugin-approvals.json`. That file is outside `freeter-data`, so
profile exports, imports, backups and AI (MCP) edits never carry approvals. AI
clients can't create plugin widgets.

## For developers

Start from `packages/create-freeter-plugin` (template, a counter example and SDK
types). Its README lists the manifest fields.

### Manifest (`package.json`)

```json
{
  "name": "my-freeter-plugin",
  "version": "1.0.0",
  "main": "index.js",
  "freeterPlugin": true,
  "freeterWidget": {
    "typeId": "com.example.my-widget",
    "name": "My Widget",
    "description": "What it does",
    "minW": 2,
    "minH": 2,
    "settings": [
      { "key": "label", "label": "Label", "type": "string", "default": "Hello" }
    ]
  }
}
```

The manifest is validated strictly:

- `freeterPlugin` must be `true`.
- `version` must be semver.
- `typeId` must be a lowercase reverse-domain id with at least three labels, which
  rules out any collision with a built-in widget. If two plugins use the same
  `typeId`, both are refused.
- `main` must be a relative `.js` path inside the folder, at most 2 MB. Symlinks
  that resolve outside the folder are refused.
- Settings must be `string`, `number` or `boolean`, at most 20 of them.

Freeter renders the settings editor itself.

### Runtime

Your `main` file is one classic-script bundle. It runs after Freeter's SDK client
in a document that contains `<div id="root"></div>`. Use the DOM directly, or
bundle a UI library into that file. The only API is `window.freeterPlugin`,
typed in `sdk/freeter-plugin.d.ts`:

```js
const api = window.freeterPlugin;
api.onSettingsChange(settings => render(settings));  // also fires on connect
const settings = await api.getSettings();
await api.storage.set('count', 3);                    // JSON, per widget instance
const count = await api.storage.get('count');         // null if unset
await api.storage.remove('count');
const keys = await api.storage.keys();
```

Storage limits:

- keys: 1–64 characters of `A-Z a-z 0-9 _ -`
- values: JSON only, at most 32 KB each
- at most 128 keys per widget
- requests: at most 64 KB each and 100 per second

### Sandbox (what's enforced, and where)

- **Frame.** Each widget is an `<iframe sandbox="allow-scripts">` without
  `allow-same-origin`, so the document has an opaque origin. It can't read
  `window.parent` (the app page and its `window.freeter` preload bridge), or open
  popups, navigate the app, submit forms or download. The Electron preload doesn't
  run in subframes, and IPC from subframes is rejected by main. A permissions
  policy (`allow="camera 'none'; …"`) turns off powerful features.
- **Document.** Main serves `freeter-plugin://<typeId>/frame.html` from a protocol
  registered with only `standard` and `secure`: no fetch support, CORS, CSP bypass
  or service workers. Main serves the frame only while the plugin is enabled and
  the hash of `package.json` + `main` still matches the approved one. It re-checks
  this on every load. No other file is served, and no IPC channel returns plugin
  code.
- **CSP of the frame document:**
  - `default-src 'none'`
  - `script-src` allows only the hashes of the SDK client and your bundle, so no
    `eval` and no other scripts
  - `connect-src`, `frame-src`, `worker-src`, `object-src`, `form-action` and
    `base-uri` are all `'none'`
  - images, fonts and media only from `data:` and `blob:`
  - inline styles allowed
- **Navigation.** The app page's CSP has `frame-src 'self' freeter-plugin:`, so a
  plugin frame can't load remote pages. A main-process guard
  (`will-frame-navigate`) also cancels any navigation the plugin frame starts
  itself, including to another plugin's frame, and any navigation in frames nested
  inside it.
- **Permissions.** Main denies every permission request and check from a plugin
  frame.
- **API.** The host transfers a `MessagePort` to the frame on each load. Each port
  is created for one widget, so a request can't name a widget. Requests carrying
  undeclared parameters (such as a `widgetId`) or unknown methods are refused.
  Requests must also pass the size and rate limits above.
- **WebRTC.** CSP doesn't govern WebRTC, so the SDK client removes the
  `RTCPeerConnection` constructors before your code runs. Frames a plugin nests
  get their own opaque origin, so the plugin can't reach their globals. This is
  still best effort: assume a determined plugin could send out what it can see,
  which is only its own settings and data. DNS prefetch hints are a similar
  low-bandwidth residual.
- **Process.** Chromium isolates sandboxed iframes, so the plugin frame runs in a
  different OS process from the app page that holds the IPC bridge. The e2e suite
  asserts this.

### Testing your plugin

Copy it into the plugins folder, click **Reload Plugins**, then enable it. After
each edit, Freeter marks the plugin *Changed*. Click **Reload Plugins** and enable
it again. Devtools (in dev builds) show the frame as a separate target.
