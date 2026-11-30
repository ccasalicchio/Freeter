/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  compareSemver, isExactSemver, isValidNpmPackageName, npmMetadataUrl, npmPluginDirName, pickSha512Integrity, resolveNpmPackage,
  sanitizeDisplayText, verifyIntegrity,
} from '@/infra/pluginProvider/npmRegistry';
import { packument, sha512Integrity, testRegistryKeyId } from '@utils/tarball';

const registry = 'https://registry.npmjs.org';
const tgz = Buffer.from('fake tarball');

describe('npm names and versions', () => {
  it.each(['freeter-plugin-clock', '@acme/freeter-clock', 'a', 'a.b_c-d~e'])('should accept %s', n => {
    expect(isValidNpmPackageName(n)).toBe(true);
  })

  it.each(['', 'Upper', '../evil', '@acme/../x', '.hidden', '_under', 'a b', 'a/b', '@/x', '@acme/', 'x'.repeat(215), 'node_modules', 42])('should refuse %s', n => {
    expect(isValidNpmPackageName(n)).toBe(false);
  })

  it('should accept exact versions only', () => {
    expect(isExactSemver('1.2.3')).toBe(true);
    expect(isExactSemver('1.2.3-beta.1')).toBe(true);
    for (const v of ['^1.2.3', '1.x', 'latest', '>=1', '1.2', '']) {
      expect(isExactSemver(v)).toBe(false);
    }
  })

  it('should build the metadata URL, encoding the scope separator', () => {
    expect(npmMetadataUrl(registry, 'freeter-plugin-clock')).toBe('https://registry.npmjs.org/freeter-plugin-clock');
    expect(npmMetadataUrl(`${registry}/`, '@acme/clock')).toBe('https://registry.npmjs.org/@acme%2fclock');
  })

  it('should map a package to a safe plugin directory name', () => {
    expect(npmPluginDirName('freeter-plugin-clock')).toBe('freeter-plugin-clock');
    expect(npmPluginDirName('@acme/clock')).toBe('@acme__clock');
    expect(npmPluginDirName('weird~name')).toBeUndefined();
    expect(npmPluginDirName('x'.repeat(120))).toBeUndefined();
  })
})

describe('resolveNpmPackage()', () => {
  const meta = () => packument(registry, '@acme/clock', [{ version: '1.0.0', tgz }, { version: '1.1.0', tgz, publisher: 'bob' }]);

  it('should resolve latest by default and an exact version on request', () => {
    expect(resolveNpmPackage(meta(), '@acme/clock', registry)).toEqual({
      name: '@acme/clock', version: '1.1.0', tarballUrl: 'https://registry.npmjs.org/@acme/clock/-/clock-1.1.0.tgz',
      integrity: sha512Integrity(tgz), publisher: 'bob',
      signedIntegrity: sha512Integrity(tgz),
      signatures: [{ keyid: testRegistryKeyId, sig: expect.any(String) }],
      publishedAt: '2026-01-01T00:00:00.000Z',
      attestations: undefined,
    });
    expect(resolveNpmPackage(meta(), '@acme/clock', registry, '1.0.0').version).toBe('1.0.0');
  })

  it('should refuse ranges, unknown versions and metadata of another package', () => {
    expect(() => resolveNpmPackage(meta(), '@acme/clock', registry, '^1.0.0')).toThrow(/exact version/);
    expect(() => resolveNpmPackage(meta(), '@acme/clock', registry, '2.0.0')).toThrow(/not found/);
    expect(() => resolveNpmPackage(meta(), '@acme/other', registry)).toThrow(/another package/);
    expect(() => resolveNpmPackage(null, '@acme/clock', registry)).toThrow(/invalid/);
    expect(() => resolveNpmPackage({ ...meta(), versions: [] }, '@acme/clock', registry)).toThrow(/no versions/);
    expect(() => resolveNpmPackage({ ...meta(), 'dist-tags': { latest: 'x' } }, '@acme/clock', registry)).toThrow(/latest/);
  })

  it('should refuse a version entry that names another package or version', () => {
    const m = meta();
    (m.versions['1.1.0'] as { name: string }).name = 'evil';
    expect(() => resolveNpmPackage(m, '@acme/clock', registry)).toThrow(/inconsistent/);
  })

  it('should refuse a tarball that is not on the registry origin', () => {
    for (const tarball of ['https://evil.example/clock.tgz', 'http://registry.npmjs.org/x.tgz', 'https://registry.npmjs.org:8443/x.tgz', 'https://u:p@registry.npmjs.org/x.tgz', 'not a url']) {
      const m = meta();
      (m.versions['1.1.0'] as { dist: { tarball: string } }).dist.tarball = tarball;
      expect(() => resolveNpmPackage(m, '@acme/clock', registry)).toThrow(/tarball/);
    }
  })

  it('should require a sha512 integrity (sha1 shasum only is refused)', () => {
    const m = meta();
    (m.versions['1.1.0'] as { dist: Record<string, unknown> }).dist.integrity = undefined;
    expect(() => resolveNpmPackage(m, '@acme/clock', registry)).toThrow(/sha512/);
    (m.versions['1.1.0'] as { dist: Record<string, unknown> }).dist.integrity = 'sha1-abc=';
    expect(() => resolveNpmPackage(m, '@acme/clock', registry)).toThrow(/sha512/);
  })

  it('should sanitise the publisher for the consent dialog', () => {
    const m = meta();
    (m.versions['1.1.0'] as { _npmUser: { name: string } })._npmUser.name = 'mallory\n\u202eevil\u0007' + 'x'.repeat(200);
    const p = resolveNpmPackage(m, '@acme/clock', registry).publisher;
    expect(p).not.toContain('\n');
    expect(p).not.toContain('\u202e');
    expect(p).not.toContain('\u0007');
    expect(p.length).toBe(100);
    expect(sanitizeDisplayText(42)).toBe('');
  })
})

describe('compareSemver()', () => {
  it('should order versions by semver precedence, prereleases included', () => {
    const ordered = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.0.1', '1.2.0', '1.10.0', '2.0.0-0', '2.0.0'];
    for (let i = 0; i < ordered.length; i++) {
      for (let j = 0; j < ordered.length; j++) {
        expect(Math.sign(compareSemver(ordered[i], ordered[j]))).toBe(Math.sign(i - j));
      }
    }
  })

  it('should ignore build metadata', () => {
    expect(compareSemver('1.0.0+build.1', '1.0.0+build.2')).toBe(0);
    expect(compareSemver('1.0.0-beta+x', '1.0.0')).toBeLessThan(0);
  })
})

describe('integrity', () => {
  it('should pick the sha512 entry of a multi-hash SRI string', () => {
    const i = sha512Integrity(tgz);
    expect(pickSha512Integrity(`sha1-abc ${i}`)).toBe(i);
    expect(pickSha512Integrity('sha512-short')).toBeUndefined();
  })

  it('should verify a matching download and refuse a mismatch', () => {
    expect(verifyIntegrity(tgz, sha512Integrity(tgz))).toBe(true);
    expect(verifyIntegrity(Buffer.from('tampered'), sha512Integrity(tgz))).toBe(false);
    expect(verifyIntegrity(tgz, 'sha256-abc')).toBe(false);
  })
})
