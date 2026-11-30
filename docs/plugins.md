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

**Installing from npm.** In **Settings → Plugins**, click **Install from npm…**, enter
the package name (for example `freeter-plugin-clock` or `@acme/freeter-clock`) and,
optionally, an exact version. Leave the version empty to get the latest. Freeter
downloads the package from the npm registry and installs it into the plugins folder
**disabled**. Enable it as above. The consent warning also shows the npm package,
version and publisher, that the npm registry signature was verified, and the
package's provenance (below). npm packages are *trust-on-install*: Freeter checks that
the download is exactly what the registry signed and lists, not who wrote it. So
check the package page and the publisher before you enable it.

- **Registry signature (required).** Before downloading anything, Freeter checks
  the version's npm registry signature against the registry's published keys. A
  version with no signature, or one that doesn't verify, is refused with
  "registry signature check failed". So is any install while the keys can't be
  fetched: Freeter fails closed.
- **Provenance (shown, not required).** If the package was published with
  provenance (`npm publish --provenance` from CI), the consent warning and the
  plugin list show "Unverified provenance claim: built by GitHub Actions from
  `<repo>@<commit>`". Freeter checks that the claim is about this exact tarball,
  but it does **not** verify the claim's Sigstore signature, so treat it as a hint,
  not a guarantee. A package without provenance shows "No provenance", which is
  normal for many packages.

**Browsing plugins.** **Browse plugins…** in **Settings → Plugins** searches the npm
registry for packages with the `freeter-plugin` keyword. Each result shows the
name, version, description, publisher and date, with buttons that open its npm
page and its declared repository in your browser. Anyone can publish such a
package: the list is not a review. **Install** on a result is the same as **Install
from npm** with that name and version: the same checks, and the plugin is installed
disabled.

**Update notices.** With **Settings → General → Updates → Check plugins for
updates** on (the default), Freeter asks the registry about 30 seconds after it
starts, and then every 12 hours, whether a plugin you installed from npm has a newer
`latest` version. If one does, the plugin shows "Update available: X → Y" and the
**Plugins** tab shows how many updates there are. Nothing is installed automatically:
click **Update** (below), which checks the new version like a new install and needs
your approval again. With no plugin installed from npm, Freeter sends no request.

Plugins installed from npm get two buttons:

- **Update** downloads the latest version, or the exact version you type in the
  box next to it (it may be above "latest", such as a beta). Its code is new, so
  the plugin is *Changed since approval* until you enable it again. Update never
  goes to a lower version (semver order, so `1.0.0-beta` is lower than `1.0.0`). If
  the registry's latest is older than what you have, it refuses and names both
  versions. A version the registry now lists with different contents than you
  installed is refused too.
- **Publisher change.** If the new version was published by a different npm user
  than the version you last approved, the plugin shows "⚠ Publisher changed from
  X to Y — this can mean the package was taken over". The consent warning then
  leads with that line, its buttons are **Enable Anyway** / **Cancel**, and Cancel
  is the default. The warning stays until you approve the new code, even across
  further updates.
- **Uninstall** asks first, then deletes the plugin folder, its approval and its
  install record. Its widgets keep their settings and data and show "Unknown widget
  type" until you install it again.

Plugins you copied in by hand have no Update or Uninstall buttons. Manage their
folders yourself.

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
`%APPDATA%\freeter3\plugin-approvals.json`. Where npm-installed plugins came from is
kept next to it, in `plugin-installs.json`. That file is outside `freeter-data`, so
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
- **WebRTC.** CSP doesn't govern WebRTC. The CSP3 draft defines a `webrtc`
  directive, but Chromium doesn't implement it: it logs "Unrecognized
  Content-Security-Policy directive". The evidence is third-party bug trackers
  and references, not a Chromium statement: Mozilla bug 1783489, WebKit bug
  255651 and centralcsp.com's `webrtc` page. No Permissions-Policy feature that
  disables `RTCPeerConnection` was found as of writing. Freeter layers three
  measures:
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
     `webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`
     ([Electron webContents docs](https://www.electronjs.org/docs/latest/api/web-contents)).
     It is a renderer preference of the WebContents, and the e2e suite shows it
     covers the out-of-process plugin frames. In a nested plugin realm where the
     test drives the native API, 0 ICE candidates are gathered, against 1 when the
     test switches the policy back to `default`. This blocks UDP (STUN, host
     candidates, UDP TURN) and local-IP exposure. Electron's docs say that under
     this policy WebRTC "should only use TCP to contact peers or servers unless the
     proxy server supports UDP". So TURN over TCP/TLS to a server is presumably
     still possible. That comes from the docs and hasn't been tested, which would
     need a TURN server. That is why this is defence in depth, not a block.
     Webpage widgets are `<webview>`s with their own WebContents and keep the
     default.

  Remaining: if a future Chromium exposes WebRTC through a global the client
  doesn't know, layer 1 misses it until the client is updated. Layer 3 still
  stops UDP, and TCP TURN would still work. DNS prefetch hints are a small
  low-bandwidth residual. So assume a determined plugin could send out what it
  can see, which is only its own settings and data, and it can already send those
  to its approved origins anyway.
- **Process.** Chromium isolates sandboxed iframes, so the plugin frame runs in a
  different OS process from the app page that holds the IPC bridge. The e2e suite
  asserts this.

### Install from npm (how it's secured)

The main process (`pluginInstaller.ts`, `npmRegistry.ts`, `npmSignatures.ts`,
`npmProvenance.ts`, `tarReader.ts`) does it all, in this order:

1. **Metadata.** `GET https://registry.npmjs.org/<name>` (a scoped name is requested
   as `@scope%2fname`), the full document (`accept: application/json`, which holds
   the publish times). The name must follow npm's rules and the version must be
   exact semver; empty means `dist-tags.latest`. The metadata must name the same
   package, and the chosen version entry must name the same package and version.
   Responses are size-capped (10 MB), and redirects aren't followed.
2. **Registry signature, before the download.** See "How the registry signature is
   verified" below. No valid signature, no download.
3. **Provenance, inform only.** If the version has `dist.attestations`, its bundle
   is fetched from the registry's own origin (the path of `dist.attestations.url`,
   which must be under `/-/npm/v1/attestations/`; 1 MB cap) and its SLSA provenance
   claim is read. See "Provenance" below. A failure here never fails the install.
4. **Tarball.** `dist.tarball` must be on the registry's own origin, so the
   metadata can't point the download elsewhere. `dist.integrity` must hold a
   `sha512-` hash; a package with only a sha1 `shasum` is refused. The download
   is capped at 10 MB.
5. **Integrity before extraction.** The tarball's sha512 is compared, in constant
   time, with `dist.integrity` before a byte of it is decompressed. A mismatch is
   refused and logged.
6. **Decompression** with `zlib.gunzipSync(..., { maxOutputLength })`, against gzip
   bombs.
7. **A hand-written ustar reader**, all in memory. It refuses the whole archive if
   any entry is unsafe:
   - entry types: symlinks, hardlinks, devices, FIFOs, GNU long names and global
     PAX headers are refused (PAX `path` is honoured);
   - paths: absolute paths, drive letters, `..` or `.` segments, backslashes, `:`
     (NTFS alternate streams), control and Windows-reserved characters, device names
     (`CON`, `NUL`, `COM1`…), trailing dots or spaces, and paths that collide
     case-insensitively or as file vs. directory;
   - structure: header checksums must match, base-256 sizes are refused, every
     entry must sit under one root directory (`package/`, stripped), at most 1000
     entries, 5 MB per file and 20 MB in all.
8. **Validation** with the same manifest rules as any plugin. The package's
   `package.json` must match the registry's name and version, and `main` must be
   in the archive (at most 2 MB).
9. **Only two files are written**: `package.json` and the `main` bundle, created
   exclusively (`wx`) in a `.staging-<random>` dot directory under the plugins
   folder (the scan skips dot directories). That directory is then renamed to
   `<plugins>/<name>`, where `@scope/name` becomes `@scope__name`. An existing
   folder is never overwritten, and a package whose `typeId` another plugin
   already uses is refused. Update stages the new version, swaps the folders, and
   restores the old one if the swap fails. Leftover staging folders are removed at
   startup.
10. **No npm lifecycle script runs and no dependency is installed**:
   `scripts`, `dependencies`, `bin` and every other file in the package are
   ignored. The plugin is then subject to the normal consent with the code hash.

The install record (package, version, publisher from the version's `_npmUser.name`,
integrity, the ids of the registry keys that verified it, the provenance claim, and
the previously approved publisher while a publisher change is unacknowledged) is
main-owned and stored in userData, outside the data folder. It is shown only while
the folder still holds that package. Records written before signatures were
checked say "not checked". The publisher name is stripped of control and bidi
characters before it goes into the dialog.

#### How the registry signature is verified

npm signs every version it publishes with an ECDSA P-256 key (sources:
[About ECDSA registry signatures](https://docs.npmjs.com/about-registry-signatures),
[Verifying ECDSA registry signatures](https://docs.npmjs.com/verifying-registry-signatures),
and the npm CLI's verifier,
[pacote `lib/registry.js`](https://github.com/npm/pacote/blob/main/lib/registry.js),
which `npm audit signatures` runs):

- The version's `dist.signatures` is a list of `{ keyid, sig }`. Each `sig` is a
  base64 DER ECDSA signature, with SHA-256, over the text
  `${name}@${version}:${dist.integrity}` (the unescaped name, e.g. `@scope/name`,
  and `dist.integrity` exactly as listed).
- The public keys come from `https://registry.npmjs.org/-/npm/v1/keys`:
  `{ keys: [{ expires, keyid, keytype, scheme, key }] }`. `key` is a base64 SPKI
  public key, and `keytype`/`scheme` must be `ecdsa-sha2-nistp256`. Freeter keeps only
  keys that parse as P-256 keys, at most 16. The keys URL is hard-coded: outside e2e
  mode no setting or environment variable can make Freeter trust other keys.
- Every signature must name a listed key and verify. A version with **no**
  signature is refused too. Here Freeter is stricter than pacote, which checks only
  the signatures present: the registry signs every version, so a missing one means
  the metadata didn't come from it unchanged.
- **Key expiry**, as in pacote: a key with an `expires` date only vouches for
  versions published **before** that date. The publish time is the packument's
  `time[version]` (or 2015-01-01 for very old packages that have none, pacote's
  cutoff). npm rotated its key in January 2025: versions published before then are
  still verified with the old key. A signature from a key that had expired when the
  version was published is refused.
- The keys are cached in memory for 6 hours. An unknown `keyid` refetches them, at
  most once a minute, in case npm added a key. After the cache expires, a failed
  fetch refuses the install (fail closed): stale keys are never used.

Known limitation: the publish time is registry metadata, and it is not itself
signed. Someone who could change the metadata could backdate it past a key's
expiry. npm has the same limitation. Freeter only talks to `registry.npmjs.org`
over https, so that would need control of the registry or its TLS.

#### Provenance

npm's provenance (an SLSA v1 build statement in a Sigstore bundle) says which CI
run built the package. Freeter reads it, checks that its subject is
`pkg:npm/<name>@<version>` with the same sha512 as the registry-signed
`dist.integrity` (else it shows "⚠ … not about this package or tarball: ignored"),
and shows the builder (GitHub Actions or GitLab CI/CD), repository and commit. It
accepts only `https://github.com/<owner>/<repo>` or `https://gitlab.com/...`
repositories and 40-hex commits.

Freeter does **not** verify the bundle's signature. Doing that needs the Sigstore
trust root (fetched and refreshed through TUF), the Fulcio certificate chain, the
Rekor transparency log, and a policy tying the certificate's identity to the claimed
repository: in practice the `sigstore` npm package and its dependency tree (TUF,
HTTP fetch and cache libraries), plus network access to Sigstore's CDN. Provenance is
informational here, so that cost isn't worth paying yet. The claim is therefore
always labelled "Unverified provenance claim" and is never shown as verified.

#### Browse plugins (how it's secured)

- **Search.** Main sends `GET https://registry.npmjs.org/-/v1/search?text=keywords:freeter-plugin <words>&size=20&from=<n>`.
  Qualifiers in the user's words (anything with `:`) are dropped, so the search
  stays on the keyword. Results are cached for a minute per query and page, and at
  most 10 requests a minute go out. Responses are capped at 2 MB and redirects
  aren't followed. "More results" pages up to offset 200.
- **Untrusted results.** A result is kept only if its name is a valid npm name, its
  version is exact semver, and its `keywords` include `freeter-plugin`.
  Description (300) and publisher (100) are stripped of control and bidi characters
  and capped. The UI renders them as text, never HTML, and uses buttons, not
  links.
- **Links.** The npm page URL is built as `https://www.npmjs.com/package/<name>`;
  `links.npm` from the response is ignored. The repository URL (`links.repository`)
  is normalised (`git+https://host/a/b.git` → `https://host/a/b`) and must be https,
  on a DNS host name (no IP literals), with no credentials, port, query or fragment.
  The renderer checks a URL again right before it opens it: it must be exactly the
  result's npm page or normalised repository. It opens through the shell provider,
  that is, the system browser.
- **Install** from a result calls the regular npm install with the result's name and
  version, so every check above applies.

#### Update notices (how they work)

`pluginUpdateScheduler` (main) runs the check 30 seconds after startup and then every
12 hours, like the app's own update check. It does nothing while **Check plugins for
updates** is off. Main reads that setting from the saved profile at startup, and the
renderer re-sends it on load and on Settings OK. The check reads only the
abbreviated metadata (`accept: application/vnd.npm.install-v1+json`) of each
npm-installed plugin, at most 50, and compares `dist-tags.latest` with the installed
version in semver order. With no npm-installed plugin it sends nothing. The result is
pushed to the windows and kept in memory for reloads. The renderer shows a notice
only while the installed version is still older, so an Update clears it. Nothing is
ever downloaded or installed by the check.

### Publishing a plugin to npm

1. Build your plugin into **one self-contained bundle** (the `main` file). Freeter
   installs nothing else, so bundle any libraries into it with esbuild, Rollup,
   etc. Keep it under 2 MB.
2. In `package.json`, keep `freeterPlugin: true` and the `freeterWidget` block. Add
   `"files": ["index.js"]` (your bundle) so the package stays small. **Add the
   keyword `freeter-plugin`** (`"keywords": ["freeter-plugin"]`): **Browse plugins**
   lists only packages that have it. Don't rely on `scripts`
   (`install`/`postinstall` never run) or `dependencies` (never installed).
3. Pick a name. Unscoped names work, as do scoped ones (`@you/freeter-clock`). The
   folder name is derived from it and must fit `A-Z a-z 0-9 _ . @ -` (no `~`),
   at most 100 characters.
4. `npm publish` (add `--access public` for a scoped package). npm records the
   tarball's sha512 in `dist.integrity` and signs it, and Freeter verifies both.
   Consider `npm publish --provenance` from GitHub Actions or GitLab CI, so the
   consent warning can show where it was built.
5. Each release needs a new version. Users press **Update** and re-approve your new
   code. Changing `freeterWidget.typeId` in an update is refused, so keep it stable.

### e2e mode

The e2e suite runs the production build with `FREETER_E2E_USER_DATA` set, which
moves the whole profile, including the plugin approvals, into a temp dir. Only in
that mode:

- plugins may also declare and use `http://127.0.0.1:<port>` origins, so the suite
  can test the broker against a local server;
- `FREETER_E2E_NPM_REGISTRY` may point "Install from npm" at a stub registry on
  `http://127.0.0.1:<port>`. Otherwise it is ignored. The stub can't produce real npm
  signatures, so it serves its own `/-/npm/v1/keys` with a test key and signs with
  it. Only in this mode are the keys taken from the stub (`<stub>/-/npm/v1/keys`).
  Otherwise they always come from `https://registry.npmjs.org/-/npm/v1/keys`, and
  `pluginE2eMode.spec.ts` tests that rule.
- `FREETER_E2E_PLUGIN_UPDATE_DELAY_MS` (100 to 60000) shortens the delay before the
  first automatic plugin update check.

Packaged builds honour these env vars too, which is why the allowances are this
narrow: IPv4 loopback, http, an explicit port. The suite chose loopback http over a
self-signed https certificate because trusting a test CA would need another
process-wide override. Test mode can never act on the plugins approved in the
user's real profile. The manifest parser, broker and installer get the allowances
as explicit arguments and never read the environment themselves. Without the env
var, only https origins, `https://registry.npmjs.org` and its signing keys are used.

### Testing your plugin

Copy it into the plugins folder, click **Reload Plugins**, then enable it. After
each edit, Freeter marks the plugin *Changed*. Click **Reload Plugins** and enable
it again. Devtools (in dev builds) show the frame as a separate target.
