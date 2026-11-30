/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createPublicKey, KeyObject, verify } from 'node:crypto';

/*
 * npm ECDSA registry signatures (see docs/plugins.md, "How a package is
 * verified"). Pure, except for the keys cache, which is handed its fetch.
 *
 * The format and rules follow npm's own documentation and the npm CLI:
 * - https://docs.npmjs.com/about-registry-signatures: every published version
 *   has `dist.signatures: [{ keyid, sig }]`, an ECDSA P-256 (SHA-256)
 *   signature over `${name}@${version}:${dist.integrity}`; the public keys are
 *   at `<registry>/-/npm/v1/keys` as `{ keys: [{ expires, keyid, keytype,
 *   scheme, key }] }`, `key` a base64 SPKI public key, `expires` null or an
 *   ISO 8601 date, keytype/scheme `ecdsa-sha2-nistp256`.
 * - https://docs.npmjs.com/verifying-registry-signatures (`npm audit
 *   signatures`): a version without signatures is an error when the registry
 *   provides keys.
 * - pacote lib/registry.js (what `npm audit signatures` and
 *   `npm install --verify-signatures` run): every signature must name a known
 *   key, and a key that has an `expires` date is only valid for versions
 *   published BEFORE that date (the publish time is the packument's
 *   `time[version]`, or 2015-01-01 for very old packages that have none).
 *
 * Freeter is stricter than pacote in one way: a version with no signature at
 * all is refused (pacote only checks the signatures present). The registry
 * signs every version, so a missing signature means the metadata did not come
 * from the registry untouched.
 */

/** pacote's MISSING_TIME_CUTOFF: the publish time assumed when the packument has none */
export const missingPublishTimeCutoff = '2015-01-01T00:00:00.000Z';

export const npmKeysLimits = {
  maxResponseBytes: 64 * 1024,
  maxKeys: 16,
  maxSignatures: 8,
  /** how long fetched keys are used before they are fetched again */
  ttlMs: 6 * 60 * 60 * 1000,
  /** an unknown keyid refetches the keys at most this often (npm may have added a key) */
  minRefetchMs: 60 * 1000,
} as const;

export interface RegistryKey {
  keyid: string;
  /** ms since epoch, or null (never expires) */
  expires: number | null;
  publicKey: KeyObject;
}

export interface RegistrySignature {
  keyid: string;
  sig: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const reKeyId = /^SHA256:[A-Za-z0-9+/=]{20,100}$/;
const reBase64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Validates the `/-/npm/v1/keys` response. Malformed entries are dropped:
 * only ecdsa-sha2-nistp256 keys that parse as P-256 SPKI keys are kept, at
 * most `maxKeys`. Throws when nothing usable is left (the caller fails closed).
 */
export function parseRegistryKeys(json: unknown): RegistryKey[] {
  if (!isPlainObject(json) || !Array.isArray(json.keys)) {
    throw new Error('the registry\'s signing keys are malformed');
  }
  const keys: RegistryKey[] = [];
  for (const k of json.keys.slice(0, npmKeysLimits.maxKeys * 2)) {
    if (keys.length >= npmKeysLimits.maxKeys) {
      break;
    }
    if (!isPlainObject(k) || typeof k.keyid !== 'string' || !reKeyId.test(k.keyid)
      || k.keytype !== 'ecdsa-sha2-nistp256' || k.scheme !== 'ecdsa-sha2-nistp256'
      || typeof k.key !== 'string' || k.key.length > 1024 || !reBase64.test(k.key)) {
      continue;
    }
    let expires: number | null = null;
    if (k.expires !== null && k.expires !== undefined) {
      expires = typeof k.expires === 'string' ? Date.parse(k.expires) : NaN;
      if (Number.isNaN(expires)) {
        continue;
      }
    }
    let publicKey: KeyObject;
    try {
      publicKey = createPublicKey({ key: Buffer.from(k.key, 'base64'), format: 'der', type: 'spki' });
    } catch {
      continue;
    }
    if (publicKey.asymmetricKeyType !== 'ec' || publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
      continue;
    }
    keys.push({ keyid: k.keyid, expires, publicKey });
  }
  if (keys.length === 0) {
    throw new Error('the registry provided no usable signing keys');
  }
  return keys;
}

/** `dist.signatures`, validated; undefined when absent or malformed */
export function pickRegistrySignatures(v: unknown): RegistrySignature[] | undefined {
  if (!Array.isArray(v) || v.length === 0 || v.length > npmKeysLimits.maxSignatures) {
    return undefined;
  }
  const out: RegistrySignature[] = [];
  for (const s of v) {
    if (!isPlainObject(s) || typeof s.keyid !== 'string' || typeof s.sig !== 'string'
      || s.keyid.length > 200 || s.sig.length > 512 || !reBase64.test(s.sig)) {
      return undefined;
    }
    out.push({ keyid: s.keyid, sig: s.sig });
  }
  return out;
}

export interface SignedVersion {
  name: string;
  version: string;
  /** dist.integrity exactly as the registry lists it (the signed message includes it verbatim) */
  integrity: string;
  signatures: RegistrySignature[] | undefined;
  /** the packument's time[version] (ISO), if any */
  publishedAt: string | undefined;
}

export type SignatureCheck =
  | { ok: true; keyids: string[] }
  | { ok: false; reason: 'missing' | 'unknown-key' | 'expired-key' | 'invalid'; keyid?: string };

/** The message npm signs: `${name}@${version}:${integrity}` */
export function registrySignatureMessage(name: string, version: string, integrity: string): string {
  return `${name}@${version}:${integrity}`;
}

/**
 * Checks the registry signatures of a version against the registry's keys.
 * Every signature must verify (as in pacote); none at all is refused.
 */
export function checkRegistrySignatures(v: SignedVersion, keys: RegistryKey[]): SignatureCheck {
  if (!v.signatures || v.signatures.length === 0) {
    return { ok: false, reason: 'missing' };
  }
  const message = Buffer.from(registrySignatureMessage(v.name, v.version, v.integrity), 'utf8');
  const published = Date.parse(v.publishedAt ?? missingPublishTimeCutoff);
  for (const s of v.signatures) {
    const key = keys.find(k => k.keyid === s.keyid);
    if (!key) {
      return { ok: false, reason: 'unknown-key', keyid: s.keyid };
    }
    // a key that expired before (or when) the version was published can't vouch for it;
    // an unparsable publish time can't be shown to be before the expiry
    if (key.expires !== null && !(published < key.expires)) {
      return { ok: false, reason: 'expired-key', keyid: s.keyid };
    }
    let valid = false;
    try {
      valid = verify('sha256', message, key.publicKey, Buffer.from(s.sig, 'base64'));
    } catch {
      valid = false;
    }
    if (!valid) {
      return { ok: false, reason: 'invalid', keyid: s.keyid };
    }
  }
  return { ok: true, keyids: v.signatures.map(s => s.keyid) };
}

/** The error text for a failed check (shown in Settings > Plugins). */
export function describeSignatureFailure(check: SignatureCheck & { ok: false }, id: string): string {
  switch (check.reason) {
    case 'missing':
      return `registry signature check failed: ${id} has no npm registry signature`;
    case 'unknown-key':
      return `registry signature check failed: ${id} is signed with a key the registry does not list`;
    case 'expired-key':
      return `registry signature check failed: ${id} is signed with a registry key that had expired when it was published`;
    default:
      return `registry signature check failed: the signature of ${id} does not match its integrity`;
  }
}

export interface RegistryKeysCache {
  /** the keys, fetched again after the TTL (or, with `refresh`, unless fetched within `minRefetchMs`); throws when unavailable */
  get: (refresh?: boolean) => Promise<RegistryKey[]>;
}

/**
 * In-memory cache of the registry keys: one fetch per TTL, concurrent
 * callers share it, at most `maxKeys` keys. Fails closed: when the keys can't
 * be fetched (or parsed) after the TTL, `get` throws; stale keys are never used.
 */
export function createRegistryKeysCache({
  fetchKeys,
  now = Date.now,
  ttlMs = npmKeysLimits.ttlMs,
}: {
  /** fetches and returns the parsed JSON of the keys endpoint (throws on network/HTTP errors) */
  fetchKeys: () => Promise<unknown>;
  now?: () => number;
  ttlMs?: number;
}): RegistryKeysCache {
  let cached: { at: number; keys: RegistryKey[] } | null = null;
  let inFlight: Promise<RegistryKey[]> | null = null;

  function load(): Promise<RegistryKey[]> {
    if (!inFlight) {
      inFlight = (async () => {
        try {
          const keys = parseRegistryKeys(await fetchKeys());
          cached = { at: now(), keys };
          return keys;
        } catch (e) {
          cached = null;
          throw e;
        }
      })().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  return {
    get: async (refresh = false) => {
      const t = now();
      if (cached && t - cached.at < ttlMs && !(refresh && t - cached.at >= npmKeysLimits.minRefetchMs)) {
        return cached.keys;
      }
      return load();
    },
  };
}
