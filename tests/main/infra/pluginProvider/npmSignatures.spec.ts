/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import {
  checkRegistrySignatures, createRegistryKeysCache, describeSignatureFailure, missingPublishTimeCutoff, npmKeysLimits,
  parseRegistryKeys, pickRegistrySignatures, registrySignatureMessage, SignedVersion,
} from '@/infra/pluginProvider/npmSignatures';
import { registryKeysJson, registrySignature, sha512Integrity, testOtherKeyId, testRegistryKeyId } from '@utils/tarball';

/** real data from registry.npmjs.org: its keys (one expired in 2025) and two signed versions */
const real = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'npm-registry-signatures.json'), 'utf-8')) as {
  keys: unknown;
  versions: { name: string; version: string; time: string; dist: { integrity: string; signatures: unknown } }[];
};
const realVersion = (name: string): SignedVersion => {
  const v = real.versions.find(x => x.name === name)!;
  return { name: v.name, version: v.version, integrity: v.dist.integrity, signatures: pickRegistrySignatures(v.dist.signatures), publishedAt: v.time };
};

const integrity = sha512Integrity(Buffer.from('tarball'));
const signed = (over: Partial<SignedVersion> = {}): SignedVersion => ({
  name: '@acme/clock', version: '1.0.0', integrity,
  signatures: [registrySignature('@acme/clock', '1.0.0', integrity)],
  publishedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});
const keys = () => parseRegistryKeys(registryKeysJson());

describe('npm registry signatures', () => {
  describe('known answers (real registry.npmjs.org data)', () => {
    it('should verify a current version signed with the current key', () => {
      expect(checkRegistrySignatures(realVersion('sigstore'), parseRegistryKeys(real.keys)))
        .toEqual({ ok: true, keyids: ['SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U'] });
    })

    it('should accept a version published before its key expired (the 2025 key rotation)', () => {
      const v = realVersion('light-cycle');
      expect(v.publishedAt).toBe('2018-04-13T22:00:36.664Z');
      expect(checkRegistrySignatures(v, parseRegistryKeys(real.keys))).toEqual({ ok: true, keyids: ['SHA256:jl3bwswu80PjjokCgh0o2w5c2U4LhQAE57gj9cz1kzA'] });
    })

    it('should refuse the same signature when the version claims a publish time after the key expired', () => {
      expect(checkRegistrySignatures({ ...realVersion('light-cycle'), publishedAt: '2025-02-01T00:00:00.000Z' }, parseRegistryKeys(real.keys)))
        .toEqual({ ok: false, reason: 'expired-key', keyid: 'SHA256:jl3bwswu80PjjokCgh0o2w5c2U4LhQAE57gj9cz1kzA' });
    })

    it('should refuse a real signature over a tampered integrity, name or version', () => {
      const v = realVersion('sigstore');
      const k = parseRegistryKeys(real.keys);
      expect(checkRegistrySignatures({ ...v, integrity: sha512Integrity(Buffer.from('evil')) }, k)).toMatchObject({ ok: false, reason: 'invalid' });
      expect(checkRegistrySignatures({ ...v, name: 'sigstorf' }, k)).toMatchObject({ ok: false, reason: 'invalid' });
      expect(checkRegistrySignatures({ ...v, version: '4.0.1' }, k)).toMatchObject({ ok: false, reason: 'invalid' });
    })
  })

  it('should sign `${name}@${version}:${integrity}` (npm docs)', () => {
    expect(registrySignatureMessage('@acme/clock', '1.0.0', 'sha512-x')).toBe('@acme/clock@1.0.0:sha512-x');
  })

  it('should accept a good signature', () => {
    expect(checkRegistrySignatures(signed(), keys())).toEqual({ ok: true, keyids: [testRegistryKeyId] });
  })

  it('should refuse a signature over a tampered integrity', () => {
    const r = checkRegistrySignatures(signed({ integrity: sha512Integrity(Buffer.from('tampered')) }), keys());
    expect(r).toEqual({ ok: false, reason: 'invalid', keyid: testRegistryKeyId });
  })

  it('should refuse a signature made with a key the registry does not list (wrong key)', () => {
    expect(checkRegistrySignatures(signed({ signatures: [registrySignature('@acme/clock', '1.0.0', integrity, 'other')] }), keys()))
      .toEqual({ ok: false, reason: 'unknown-key', keyid: testOtherKeyId });
    // and a listed keyid with another key's signature
    const forged = { ...registrySignature('@acme/clock', '1.0.0', integrity, 'other'), keyid: testRegistryKeyId };
    expect(checkRegistrySignatures(signed({ signatures: [forged] }), keys())).toMatchObject({ ok: false, reason: 'invalid' });
  })

  it('should refuse a signature from a key that expired before (or when) the version was published', () => {
    const expired = parseRegistryKeys(registryKeysJson({ expires: '2025-06-01T00:00:00.000Z' }));
    expect(checkRegistrySignatures(signed({ publishedAt: '2025-06-02T00:00:00.000Z' }), expired)).toMatchObject({ ok: false, reason: 'expired-key' });
    expect(checkRegistrySignatures(signed({ publishedAt: '2025-06-01T00:00:00.000Z' }), expired)).toMatchObject({ ok: false, reason: 'expired-key' });
    // a version published while the key was valid stays valid after the key expired
    expect(checkRegistrySignatures(signed({ publishedAt: '2025-05-31T23:59:59.000Z' }), expired)).toMatchObject({ ok: true });
    // an unparsable publish time can't be shown to be before the expiry
    expect(checkRegistrySignatures(signed({ publishedAt: 'yesterday' }), expired)).toMatchObject({ ok: false, reason: 'expired-key' });
    // no publish time at all: pacote's cutoff (2015) applies
    expect(missingPublishTimeCutoff).toBe('2015-01-01T00:00:00.000Z');
    expect(checkRegistrySignatures(signed({ publishedAt: undefined }), expired)).toMatchObject({ ok: true });
    expect(checkRegistrySignatures(signed({ publishedAt: undefined }), parseRegistryKeys(registryKeysJson({ expires: '2014-01-01T00:00:00.000Z' }))))
      .toMatchObject({ ok: false, reason: 'expired-key' });
  })

  it('should refuse a version without signatures', () => {
    expect(checkRegistrySignatures(signed({ signatures: undefined }), keys())).toEqual({ ok: false, reason: 'missing' });
    expect(checkRegistrySignatures(signed({ signatures: [] }), keys())).toEqual({ ok: false, reason: 'missing' });
    expect(pickRegistrySignatures(undefined)).toBeUndefined();
    expect(pickRegistrySignatures([])).toBeUndefined();
    expect(pickRegistrySignatures([{ keyid: 'k' }])).toBeUndefined();
    expect(pickRegistrySignatures([{ keyid: 'k', sig: 'not base64!' }])).toBeUndefined();
    expect(pickRegistrySignatures(Array(npmKeysLimits.maxSignatures + 1).fill({ keyid: 'k', sig: 'AA==' }))).toBeUndefined();
  })

  it('should require every signature to verify', () => {
    const good = registrySignature('@acme/clock', '1.0.0', integrity);
    const bad = registrySignature('@acme/clock', '1.0.0', sha512Integrity(Buffer.from('x')));
    expect(checkRegistrySignatures(signed({ signatures: [good, bad] }), keys())).toMatchObject({ ok: false, reason: 'invalid' });
    expect(checkRegistrySignatures(signed({ signatures: [good, { ...good, sig: 'AAAA' }] }), keys())).toMatchObject({ ok: false, reason: 'invalid' });
  })

  it('should describe failures for the user', () => {
    expect(describeSignatureFailure({ ok: false, reason: 'missing' }, 'a@1.0.0')).toMatch(/^registry signature check failed: a@1.0.0 has no npm registry signature/);
    expect(describeSignatureFailure({ ok: false, reason: 'invalid' }, 'a@1.0.0')).toMatch(/does not match/);
    expect(describeSignatureFailure({ ok: false, reason: 'expired-key' }, 'a@1.0.0')).toMatch(/expired/);
    expect(describeSignatureFailure({ ok: false, reason: 'unknown-key' }, 'a@1.0.0')).toMatch(/does not list/);
  })

  describe('parseRegistryKeys()', () => {
    it('should keep only well-formed P-256 ecdsa-sha2-nistp256 keys', () => {
      const ed = generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
      const p384 = generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
      const good = registryKeysJson().keys[0];
      const parsed = parseRegistryKeys({
        keys: [
          { ...good, keytype: 'ssh-ed25519' },
          { ...good, scheme: 'other' },
          { ...good, key: ed },
          { ...good, key: p384 },
          { ...good, key: 'bm90IGEga2V5' },
          { ...good, keyid: 'no-prefix' },
          { ...good, expires: 'soon' },
          null,
          { ...good, keyid: 'SHA256:theGoodOne0000000000000000', expires: '2030-01-01T00:00:00.000Z' },
        ],
      });
      expect(parsed.map(k => k.keyid)).toEqual(['SHA256:theGoodOne0000000000000000']);
      expect(parsed[0].expires).toBe(Date.parse('2030-01-01T00:00:00.000Z'));
    })

    it('should fail when nothing usable is left, and cap the number of keys', () => {
      expect(() => parseRegistryKeys({ keys: [] })).toThrow(/no usable/);
      expect(() => parseRegistryKeys({})).toThrow(/malformed/);
      expect(() => parseRegistryKeys('x')).toThrow(/malformed/);
      const k = registryKeysJson().keys[0];
      expect(parseRegistryKeys({ keys: Array.from({ length: 40 }, (_, i) => ({ ...k, keyid: `SHA256:key${i}00000000000000000000` })) }))
        .toHaveLength(npmKeysLimits.maxKeys);
    })
  })

  describe('createRegistryKeysCache()', () => {
    it('should fetch once per TTL, share concurrent fetches, and refetch after it', async () => {
      let t = 1000;
      const fetchKeys = jest.fn(async () => registryKeysJson());
      const cache = createRegistryKeysCache({ fetchKeys, now: () => t, ttlMs: 10_000 });
      await Promise.all([cache.get(), cache.get()]);
      expect(fetchKeys).toHaveBeenCalledTimes(1);
      t += 9_999;
      await cache.get();
      expect(fetchKeys).toHaveBeenCalledTimes(1);
      t += 1;
      await cache.get();
      expect(fetchKeys).toHaveBeenCalledTimes(2);
    })

    it('should refetch on request (unknown key), at most once per minute', async () => {
      let t = 0;
      const fetchKeys = jest.fn(async () => registryKeysJson());
      const cache = createRegistryKeysCache({ fetchKeys, now: () => t });
      await cache.get();
      await cache.get(true);
      expect(fetchKeys).toHaveBeenCalledTimes(1);
      t += npmKeysLimits.minRefetchMs;
      await cache.get(true);
      expect(fetchKeys).toHaveBeenCalledTimes(2);
    })

    it('should fail closed: a failed fetch throws and stale keys are never used', async () => {
      let t = 0;
      let fail = false;
      const fetchKeys = jest.fn(async () => {
        if (fail) {
          throw new Error('offline');
        }
        return registryKeysJson();
      });
      const cache = createRegistryKeysCache({ fetchKeys, now: () => t, ttlMs: 100 });
      await expect(cache.get()).resolves.toHaveLength(1);
      fail = true;
      t += 100;
      await expect(cache.get()).rejects.toThrow('offline');
      await expect(cache.get()).rejects.toThrow('offline');
      // a malformed response fails too
      const bad = createRegistryKeysCache({ fetchKeys: async () => ({ keys: 'x' }) });
      await expect(bad.get()).rejects.toThrow(/malformed/);
    })
  })
})
