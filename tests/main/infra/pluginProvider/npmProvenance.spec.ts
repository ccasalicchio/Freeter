/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { npmAttestationsUrl, npmPurl, parseNpmProvenance } from '@/infra/pluginProvider/npmProvenance';
import { describeNpmProvenance } from '@common/base/plugin';
import { provenanceBundle, sha512Integrity } from '@utils/tarball';

const registry = 'https://registry.npmjs.org';
const integrity = sha512Integrity(Buffer.from('tarball'));

describe('npm provenance (inform only)', () => {
  it('should read the claim of the real sigstore@4.0.0 attestation (registry.npmjs.org)', () => {
    const json = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'npm-attestations-sigstore-4.0.0.json'), 'utf-8'));
    const p = parseNpmProvenance(json, 'sigstore', '4.0.0', 'sha512-Gw/FgHtrLM9WP8P5lLcSGh9OQcrTruWCELAiS48ik1QbL0cH+dfjomiRTUE9zzz+D1N6rOLkwXUvVmXZAsNE0Q==');
    expect(p).toEqual({
      status: 'claim', builder: 'GitHub Actions', repository: 'https://github.com/sigstore/sigstore-js',
      commit: '21dd66d041593ad5d9fc2fe461131d8db868ad6f', workflow: '.github/workflows/release.yml',
    });
    // always labelled unverified
    expect(describeNpmProvenance(p)).toBe('Unverified provenance claim: built by GitHub Actions from '
      + 'https://github.com/sigstore/sigstore-js@21dd66d041593ad5d9fc2fe461131d8db868ad6f (Freeter did not verify its Sigstore signature)');
    expect(describeNpmProvenance(p)).not.toMatch(/\bverified provenance\b/i);
  })

  it('should read a claim about this package and tarball', () => {
    expect(parseNpmProvenance(provenanceBundle('@acme/clock', '1.0.0', integrity), '@acme/clock', '1.0.0', integrity)).toMatchObject({
      status: 'claim', repository: 'https://github.com/acme/freeter-clock', commit: '0123456789abcdef0123456789abcdef01234567',
    });
    expect(npmPurl('@acme/clock', '1.0.0')).toBe('pkg:npm/%40acme/clock@1.0.0');
  })

  it('should report a claim about another package, version or tarball as a mismatch', () => {
    const other = sha512Integrity(Buffer.from('other'));
    expect(parseNpmProvenance(provenanceBundle('@acme/clock', '1.0.0', other), '@acme/clock', '1.0.0', integrity)).toEqual({ status: 'mismatch' });
    expect(parseNpmProvenance(provenanceBundle('@acme/clock', '0.9.0', integrity), '@acme/clock', '1.0.0', integrity)).toEqual({ status: 'mismatch' });
    expect(parseNpmProvenance(provenanceBundle('@acme/evil', '1.0.0', integrity), '@acme/clock', '1.0.0', integrity)).toEqual({ status: 'mismatch' });
    expect(describeNpmProvenance({ status: 'mismatch' })).toMatch(/^⚠/);
  })

  it('should treat malformed or unknown claims as unavailable, never as a claim', () => {
    const p = (b: unknown) => parseNpmProvenance(b, '@acme/clock', '1.0.0', integrity);
    expect(p(null)).toEqual({ status: 'unavailable' });
    expect(p({ attestations: 'x' })).toEqual({ status: 'unavailable' });
    expect(p({ attestations: [] })).toEqual({ status: 'none' });
    expect(p(provenanceBundle('@acme/clock', '1.0.0', integrity, { repository: 'https://evil.example/x' }))).toEqual({ status: 'unavailable' });
    expect(p(provenanceBundle('@acme/clock', '1.0.0', integrity, { repository: 'https://github.com/a/b\u202e' }))).toEqual({ status: 'unavailable' });
    expect(p(provenanceBundle('@acme/clock', '1.0.0', integrity, { commit: 'main' }))).toEqual({ status: 'unavailable' });
    expect(p(provenanceBundle('@acme/clock', '1.0.0', integrity, { builderId: 'https://example.com/builder' }))).toEqual({ status: 'unavailable' });
    const b = provenanceBundle('@acme/clock', '1.0.0', integrity);
    b.attestations[0].bundle.dsseEnvelope.payload = Buffer.from('{not json').toString('base64');
    expect(p(b)).toEqual({ status: 'unavailable' });
  })

  it('should describe absent provenance as "No provenance", not as an error', () => {
    expect(describeNpmProvenance({ status: 'none' })).toBe('No provenance');
    expect(describeNpmProvenance(undefined)).toMatch(/not checked/);
  })

  it('should fetch attestations only from the registry origin, by path', () => {
    expect(npmAttestationsUrl({ url: 'https://registry.npmjs.org/-/npm/v1/attestations/sigstore@4.0.0' }, registry))
      .toBe('https://registry.npmjs.org/-/npm/v1/attestations/sigstore@4.0.0');
    // another host in the metadata: still the registry
    expect(npmAttestationsUrl({ url: 'https://evil.example/-/npm/v1/attestations/x@1.0.0' }, registry))
      .toBe('https://registry.npmjs.org/-/npm/v1/attestations/x@1.0.0');
    expect(npmAttestationsUrl({ url: 'https://registry.npmjs.org/-/npm/v1/keys' }, registry)).toBeUndefined();
    expect(npmAttestationsUrl({ url: 'https://registry.npmjs.org/-/npm/v1/attestations/' }, registry)).toBeUndefined();
    expect(npmAttestationsUrl({ url: 'not a url' }, registry)).toBeUndefined();
    expect(npmAttestationsUrl(undefined, registry)).toBeUndefined();
    expect(npmAttestationsUrl({ url: 'https://x/-/npm/v1/attestations/a@1.0.0' }, 'http://127.0.0.1:4873')).toBe('http://127.0.0.1:4873/-/npm/v1/attestations/a@1.0.0');
  })
})
