/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/*
 * Third-party widget plugins (v3 Phase 10). See docs/plugins.md.
 *
 * A plugin is a directory under <freeter data>/plugins holding a package.json
 * with `freeterPlugin: true` and a `freeterWidget` block. Its code never runs in
 * the app renderer: it runs in a sandboxed, opaque-origin iframe served by the
 * main process over the freeter-plugin:// protocol, and talks to its widget
 * host only through a MessagePort (see pluginBridge).
 */

/** The protocol serving plugin frames (registered in the main process). */
export const schemeFreeterPlugin = 'freeter-plugin';

/** The one document path a plugin frame is served at. */
export const pluginFramePath = '/frame.html';

/**
 * A plugin widget type id: reverse-domain notation, lowercase, at least three
 * dot-separated labels (e.g. `com.example.counter`). Built-in widget ids are
 * dot-free kebab-case, so a valid plugin id can never collide with one. The id
 * is also the host of the plugin's frame URL, hence lowercase only (standard
 * schemes lowercase the host).
 */
export const rePluginTypeId = /^[a-z][a-z0-9-]{0,62}(\.[a-z0-9][a-z0-9-]{0,62}){2,}$/;
export const maxPluginTypeIdLength = 100;

export function isPluginTypeId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= maxPluginTypeIdLength && rePluginTypeId.test(id);
}

export type PluginSettingType = 'string' | 'number' | 'boolean';

/** A widget setting a plugin declares; the app renders a generic editor for it. */
export interface PluginSettingDecl {
  key: string;
  label: string;
  type: PluginSettingType;
  default: string | number | boolean;
}

export interface PluginManifest {
  /** package.json `name` */
  name: string;
  /** package.json `version` (semver) */
  version: string;
  description: string;
  /** freeterWidget.typeId: the widget type id of the plugin (reverse-domain) */
  typeId: string;
  widgetName: string;
  widgetDescription: string;
  minW: number;
  minH: number;
  /** the single JS bundle the frame runs, relative to the plugin directory */
  main: string;
  settings: PluginSettingDecl[];
  /**
   * freeterWidget.http.allowedOrigins: the exact origins (e.g.
   * `https://api.example.com`) the plugin may send requests to through the
   * main-process broker. Empty: no network at all. Part of package.json, so
   * covered by the approval hash.
   */
  httpAllowedOrigins: string[];
}

/**
 * - disabled: valid, never enabled (the default for every plugin)
 * - enabled: the user approved exactly this code
 * - changed: was enabled, but package.json or the code changed since; not run until re-approved
 * - invalid: the manifest failed validation; never run
 */
export type PluginStatus = 'disabled' | 'enabled' | 'changed' | 'invalid';

export interface PluginInfo {
  /** directory name under the plugins dir */
  dir: string;
  /** absolute path of the plugin directory */
  path: string;
  status: PluginStatus;
  /** why the plugin is invalid (status 'invalid') */
  error?: string;
  /** present unless the manifest could not be validated */
  manifest?: PluginManifest;
  /** sha-256 (hex) over package.json and the main bundle, as on disk now */
  hash?: string;
  /** set when the plugin was installed from npm (Settings > Plugins > Install from npm) */
  npm?: PluginNpmInfo;
}

/** Where an npm-installed plugin came from (main-owned record, shown in the consent dialog). */
export interface PluginNpmInfo {
  /** npm package name, e.g. `freeter-plugin-clock` or `@scope/name` */
  name: string;
  version: string;
  /** the npm user who published this version (`_npmUser.name`), as the registry reports it */
  publisher: string;
  /** dist.integrity (sha512 SRI) of the installed tarball */
  integrity: string;
  /**
   * Set when an update brought a different publisher than the one of the
   * version the user last approved: that publisher. The consent dialog warns
   * (possible account takeover); cleared once the user approves the plugin.
   */
  previousPublisher?: string;
  /**
   * The npm ECDSA registry signature(s) Freeter verified before downloading
   * the tarball (the keys' ids). Absent on records written before Freeter
   * verified signatures.
   */
  signature?: { keyids: string[] };
  /** the package's SLSA provenance claim, unverified (see npmProvenance); absent on older records */
  provenance?: PluginNpmProvenance;
}

/**
 * What a version's provenance attestation claims. Freeter checks that the
 * claim is about this exact tarball, but not its Sigstore signature, so a
 * `claim` is never shown as verified.
 * - none: the version has no provenance (not an error)
 * - unavailable: it lists one, but it could not be fetched or read
 * - mismatch: the claim is about another package, version or tarball
 * - claim: built by `builder` from `repository` at `commit`
 */
export type PluginNpmProvenance =
  | { status: 'none' }
  | { status: 'unavailable' }
  | { status: 'mismatch' }
  | { status: 'claim'; builder: string; repository: string; commit: string; workflow?: string };

/** One line for the consent dialog and the plugin list. */
export function describeNpmProvenance(p: PluginNpmProvenance | undefined): string {
  switch (p?.status) {
    case 'claim':
      return `Unverified provenance claim: built by ${p.builder} from ${p.repository}@${p.commit}`
        + ' (Freeter did not verify its Sigstore signature)';
    case 'mismatch':
      return '⚠ The package\'s provenance claim is not about this package or tarball: ignored';
    case 'unavailable':
      return 'Provenance: the package lists a provenance attestation, but it could not be read';
    case 'none':
      return 'No provenance';
    default:
      return 'Provenance: not checked (installed before Freeter read provenance)';
  }
}

/** One line on the registry signature, for the consent dialog and the plugin list. */
export function describeNpmSignature(info: PluginNpmInfo): string {
  return info.signature
    ? 'npm registry signature: verified'
    : 'npm registry signature: not checked (installed before Freeter verified signatures)';
}

/** An npm-installed plugin whose registry `latest` is newer (Settings > Plugins "Update available"). */
export interface PluginUpdateInfo {
  /** the plugin directory */
  dir: string;
  typeId: string;
  /** npm package name */
  name: string;
  /** the installed version */
  current: string;
  /** the registry's `latest` */
  latest: string;
}

/** The last plugin update check (main-owned, pushed to the renderer). */
export interface PluginUpdatesStatus {
  checkedAt: number;
  updates: PluginUpdateInfo[];
}

/** The URL of a plugin's frame. The hash makes a re-approved version a new URL. */
export function pluginFrameUrl(typeId: string, hash: string): string {
  return `${schemeFreeterPlugin}://${typeId}${pluginFramePath}?v=${hash.slice(0, 16)}`;
}
