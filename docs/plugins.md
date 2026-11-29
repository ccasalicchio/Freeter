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
gave that widget, store data for that widget, and follow the app's theme. It has no
access to files, programs, the terminal, the clipboard, other widgets, saved
secrets, the MCP server, or the rest of the Freeter window. It can't load remote
content or open connections itself (fetch, XHR, WebSocket).

**Web access.** A plugin can ask Freeter to send web requests for it, but only to the
sites (origins) its manifest lists, such as `https://api.example.com`. Settings →
Plugins shows them as *Web access*, and the consent warning lists them. Anything the
plugin can see (its widget settings and data) can be sent to those sites. Freeter
sends no cookies, logins or saved secrets with these requests. The sites are part of
the approved fingerprint, so a plugin that changes its list is disabled until you
approve it again. Each request is written to the app log (plugin, method, site and
status; never the address path or the data).

The sandbox can't rule out every way of sending out what the plugin can see. So
only enable plugins from authors you trust.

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
    "http": {
      "allowedOrigins": ["https://api.example.com"]
    },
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
- `http.allowedOrigins` is optional (default: no web access), at most 10 entries.
  Each must be an exact, canonical `https` origin: lowercase, punycode for
  international names, no path, no trailing slash, no `:443`, no user info and no
  wildcards. `https://*.example.com` is refused: a wildcard would let any subdomain,
  including user-content hosts, receive the data, and the user approves exactly what
  they read.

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

Web requests and theme:

```js
// only to an origin listed in freeterWidget.http.allowedOrigins
const res = await api.http.request({
  url: 'https://api.example.com/v1/items',
  method: 'POST',                         // GET (default), HEAD, POST, PUT, PATCH, DELETE
  headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
  body: JSON.stringify({ q: 1 }),
  timeoutMs: 10000,                       // default 15000, max 30000
  responseType: 'text',                   // or 'base64' (bodyBase64), e.g. for a data: image
});
res.status; res.headers['content-type']; res.body; res.url; // HTTP errors resolve; refusals reject

api.onThemeChange(theme => { /* theme.vars, theme.colorScheme, ... */ }); // also fires on connect
api.getTheme();                                                           // null until connected
```

The SDK also applies the theme to the frame's `<html>`, so plain CSS can use it:
`var(--freeter-background)`, `--freeter-component-background`,
`--freeter-component-border`, `--freeter-text`, `--freeter-accent`,
`--freeter-input-background`, `--freeter-input-color`, `--freeter-input-border`,
`--freeter-button-background`, `--freeter-button-color`,
`--freeter-button-hover-background`, `--freeter-font-family`, `--freeter-font-size`
and `--freeter-color-scheme`, plus the `color-scheme` property. The frame's default
text colour and font already use them. The values are read-only copies: the app's
own web fonts can't load in the frame, so the font list ends with system fonts.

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
    `base-uri` are all `'none'` (web requests go through the broker below, never
    from the frame)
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
- **HTTP broker.** `http.request` goes plugin port → widget host (app page) → IPC
  `plugins-http-request` → main (`pluginHttp.ts`). The host adds the plugin's
  `typeId` (the plugin can't name one: undeclared parameters are refused). Main
  never takes the allowed origins from the renderer. It re-reads them from the
  manifest of the plugin as approved (enabled, hash unchanged) on every request.
  Main then:
  - accepts only `https:` URLs without user info whose origin is exactly in the
    list. `https://api.example.com:443` is the same origin as
    `https://api.example.com`; `:8443`, `http://`, `api.example.com.evil.com` and
    `api.example.com@evil.com` are not.
  - performs the request with the main-process http helper (`performHttpRequest`,
    Node's `fetch`). Node's `fetch` has no cookie jar and shares nothing with
    Electron sessions, so no cookies or logins of the app or of webpage widgets
    ride along. The broker adds no headers. It sends exactly the plugin's own
    headers, minus refused ones: `host`, `content-length`, `connection`,
    `transfer-encoding`, `te`, `trailer`, `upgrade`, `keep-alive`, `expect`,
    `via`, `proxy-*` and `sec-*`. No `safeStorage` secret is ever involved.
  - follows redirects manually, at most 5. Each hop must again be an allowed
    https origin, otherwise the request fails ("redirect to a non-allowed origin
    refused"). On a cross-origin hop it drops the plugin's `authorization`,
    `cookie` and `proxy-authorization` headers, as browsers do. A 303, or a POST
    answered with 301/302, becomes a GET without a body.
  - limits: GET, HEAD, POST, PUT, PATCH and DELETE only; request body 60 KB;
    response 1 MB, read as a stream and aborted once over; 15 s default timeout,
    30 s max, for the whole redirect chain; 60 requests per minute and 4 in flight
    per plugin, across all its widgets. On top of that the bridge allows 10
    `http.request` calls per second per widget.
  - never returns `set-cookie` to the plugin.
  - logs `plugin http <typeId> <METHOD> <origin> -> <status>`, or the reason for a
    refusal. Paths, queries and bodies are never logged, because they can carry
    secrets.

  DNS rebinding can't turn an allowed origin into a LAN address: the request is
  https, and the TLS certificate must match the allowed host name.
- **Theme.** The host reads the app's computed `--freeter-*` theme properties
  (including Theme Editor overrides) and sends an allow-listed, sanitised subset
  over the port on connect and when they change: a `MutationObserver` watches the
  app's `<html>` style. Values with `;`, braces, `url(` or `@import` are dropped. The
  SDK sets them with `style.setProperty` (CSSOM, which CSP doesn't restrict).
- **WebRTC.** CSP doesn't govern WebRTC: Chromium doesn't implement the CSP3
  `webrtc` directive, and there is no Permissions-Policy feature for it. Freeter
  layers three measures:
  1. The SDK client removes every `RTC*` global (`RTCPeerConnection`,
     `RTCDataChannel`, `RTCRtpSender`, …) before plugin code runs.
  2. *SDK-realm guard.* The CSP allows the hash of the plugin's bundle, so a plugin
     can re-run its own bundle in a nested `srcdoc` frame, which inherits the CSP
     and the sandbox. There the native `RTCPeerConnection` is back: the e2e suite
     showed this before the fix. The `will-frame-navigate` guard doesn't see
     `about:srcdoc`. So Freeter now prefixes the bundle, inside the same hashed
     script, with a statement that throws unless the SDK client already ran in
     that realm (`RTCPeerConnection` undefined, `freeterPlugin.version === 1`).
     Wherever plugin code runs, WebRTC is gone. Other realms are closed already:
     `about:blank` children are cross-origin to the plugin, `blob:`/`data:` frames
     are blocked by `frame-src 'none'`, workers by `worker-src 'none'`, popups by
     the sandbox, and `javascript:` URLs by `script-src`.
  3. *IP handling policy.* Every app window sets
     `webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`. It is a
     renderer preference of the WebContents, and the e2e suite shows it covers the
     out-of-process plugin frames: no ICE candidates are gathered there. This
     blocks UDP (STUN, host candidates, UDP TURN) and local-IP exposure. Per
     Electron's docs, WebRTC "should only use TCP to contact peers or servers
     unless the proxy server supports UDP", so TURN over TCP/TLS to a server is
     still possible. That is why this is defence in depth, not a block. Webpage
     widgets are `<webview>`s with their own WebContents and keep the default.

  Remaining: if a future Chromium exposes WebRTC through a global the client
  doesn't know, layer 1 misses it until the client is updated. Layer 3 still
  stops UDP, and TCP TURN would still work. DNS prefetch hints are a small
  low-bandwidth residual. So assume a determined plugin could send out what it
  can see, which is only its own settings and data, and it can already send those
  to its approved origins anyway.
- **Process.** Chromium isolates sandboxed iframes, so the plugin frame runs in a
  different OS process from the app page that holds the IPC bridge. The e2e suite
  asserts this.

### e2e mode

The e2e suite runs the production build with `FREETER_E2E_USER_DATA` set, which
moves the whole profile, including the plugin approvals, into a temp dir. Only in
that mode do plugins also accept `http://127.0.0.1:<port>` origins, so the suite can
test the broker against a local server. The env var is honoured by packaged builds
too, which is why the allowance is that narrow: IPv4 loopback, http, an explicit
port. It can never act on the plugins approved in the user's real profile. The
manifest parser and broker get this as an explicit policy argument and never read
the environment themselves. Without the env var, only https origins are accepted.

### Testing your plugin

Copy it into the plugins folder, click **Reload Plugins**, then enable it. After
each edit, Freeter marks the plugin *Changed*. Click **Reload Plugins** and enable
it again. Devtools (in dev builds) show the frame as a separate target.
