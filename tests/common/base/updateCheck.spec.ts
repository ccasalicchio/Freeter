/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  buildReleaseUrl, compareSemver, isAllowedReleaseUrl, isNewerVersion, isPrereleaseVersion, parseSemver,
  resolveIncludePrereleases, sanitizeUpdateCheckConfig, selectAvailableUpdate, Semver, updateNotesMaxLength,
  updateReleasesApiUrl
} from '@common/base/updateCheck';

function cmp(a: string, b: string): number {
  return compareSemver(parseSemver(a) as Semver, parseSemver(b) as Semver);
}

function rel(tag: string, extra: Record<string, unknown> = {}) {
  return { tag_name: tag, draft: false, prerelease: /-/.test(tag), name: `Freeter ${tag}`, body: `notes ${tag}`, published_at: '2026-11-01T00:00:00Z', ...extra };
}

describe('updateCheck (common)', () => {
  it('queries the fork repository releases list', () => {
    expect(updateReleasesApiUrl).toBe('https://api.github.com/repos/ccasalicchio/Freeter/releases?per_page=20');
  })

  describe('parseSemver()', () => {
    it('parses release and prerelease versions, with or without a leading v', () => {
      expect(parseSemver('3.0.0')).toEqual({ major: 3, minor: 0, patch: 0, prerelease: [] });
      expect(parseSemver('v3.0.0-alpha.1')).toEqual({ major: 3, minor: 0, patch: 0, prerelease: ['alpha', 1] });
      expect(parseSemver('1.2.3-rc.1+build.5')).toEqual({ major: 1, minor: 2, patch: 3, prerelease: ['rc', 1] });
    })

    it.each([
      '', 'latest', '3', '3.0', '3.0.0.0', 'v', 'vv3.0.0', '03.0.0', '3.00.0', '3.0.0-', '3.0.0-01', '3.0.0-alpha..1',
      '3.0.0 beta', ' 3.0.0-<script>', '99999999999999999999.0.0', 'x'.repeat(200),
    ])('returns null for malformed %j', (v) => {
      expect(parseSemver(v)).toBeNull();
    })

    it('returns null for non-strings', () => {
      expect(parseSemver(undefined)).toBeNull();
      expect(parseSemver(3)).toBeNull();
      expect(parseSemver({})).toBeNull();
    })
  })

  describe('compareSemver()', () => {
    it('orders major/minor/patch numerically', () => {
      expect(cmp('3.0.0', '2.9.9')).toBeGreaterThan(0);
      expect(cmp('3.10.0', '3.9.0')).toBeGreaterThan(0);
      expect(cmp('3.0.10', '3.0.9')).toBeGreaterThan(0);
      expect(cmp('3.0.0', '3.0.0')).toBe(0);
    })

    it('follows the SemVer 2.0.0 prerelease precedence example', () => {
      const ordered = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0'];
      for (let i = 0; i < ordered.length - 1; i++) {
        expect(cmp(ordered[i], ordered[i + 1])).toBeLessThan(0);
        expect(cmp(ordered[i + 1], ordered[i])).toBeGreaterThan(0);
      }
    })

    it('ranks a release above its prereleases and compares numeric identifiers as numbers', () => {
      expect(cmp('3.0.0', '3.0.0-alpha.1')).toBeGreaterThan(0);
      expect(cmp('3.0.0-alpha.10', '3.0.0-alpha.2')).toBeGreaterThan(0);
      expect(cmp('3.0.0-alpha.1', '3.0.0-alpha.1+abc')).toBe(0);
    })
  })

  describe('isNewerVersion()', () => {
    it('is true only for a strictly newer version', () => {
      expect(isNewerVersion('v3.0.0-alpha.2', '3.0.0-alpha.1')).toBe(true);
      expect(isNewerVersion('v3.0.0', '3.0.0-alpha.1')).toBe(true);
      expect(isNewerVersion('v3.0.0-alpha.1', '3.0.0-alpha.1')).toBe(false);
      expect(isNewerVersion('v2.9.0', '3.0.0-alpha.1')).toBe(false);
    })

    it('treats malformed versions as not newer', () => {
      expect(isNewerVersion('nightly', '3.0.0')).toBe(false);
      expect(isNewerVersion('4.0.0', 'garbage')).toBe(false);
    })
  })

  describe('resolveIncludePrereleases()', () => {
    it('defaults to pre-releases while the app is a pre-release, stable otherwise', () => {
      expect(isPrereleaseVersion('3.0.0-alpha.1')).toBe(true);
      expect(resolveIncludePrereleases(null, '3.0.0-alpha.1')).toBe(true);
      expect(resolveIncludePrereleases(undefined, '3.0.0-alpha.1')).toBe(true);
      expect(resolveIncludePrereleases(null, '3.0.0')).toBe(false);
      expect(resolveIncludePrereleases(null, 'garbage')).toBe(false);
    })

    it('uses an explicit choice as is', () => {
      expect(resolveIncludePrereleases(false, '3.0.0-alpha.1')).toBe(false);
      expect(resolveIncludePrereleases(true, '3.0.0')).toBe(true);
    })
  })

  describe('isAllowedReleaseUrl()', () => {
    it.each([
      'https://github.com/ccasalicchio/Freeter/releases',
      'https://github.com/ccasalicchio/Freeter/releases/',
      'https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0',
      'https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2',
    ])('allows %s', (url) => {
      expect(isAllowedReleaseUrl(url)).toBe(true);
    })

    it.each([
      ['http (not https)', 'http://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0'],
      ['other host', 'https://evil.example/ccasalicchio/Freeter/releases/tag/v3.0.0'],
      ['look-alike host', 'https://github.com.evil.example/ccasalicchio/Freeter/releases'],
      ['subdomain', 'https://objects.github.com/ccasalicchio/Freeter/releases'],
      ['credentials', 'https://user:pw@github.com/ccasalicchio/Freeter/releases'],
      ['port', 'https://github.com:8443/ccasalicchio/Freeter/releases'],
      ['upstream repo', 'https://github.com/FreeterApp/Freeter/releases/tag/v3.0.0'],
      ['other repo of the owner', 'https://github.com/ccasalicchio/Other/releases/tag/v3.0.0'],
      ['release asset download', 'https://github.com/ccasalicchio/Freeter/releases/download/v3.0.0/Freeter3.msi'],
      ['dot-segment escape', 'https://github.com/ccasalicchio/Freeter/releases/../../../evil/repo'],
      ['encoded escape', 'https://github.com/ccasalicchio/Freeter/releases/tag/%2e%2e/%2e%2e'],
      ['query string', 'https://github.com/ccasalicchio/Freeter/releases?redirect=https://evil.example'],
      ['fragment', 'https://github.com/ccasalicchio/Freeter/releases#x'],
      ['javascript:', 'javascript:alert(1)'],
      ['file:', 'file:///C:/Windows/System32/calc.exe'],
      ['not a URL', 'github.com/ccasalicchio/Freeter/releases'],
    ])('refuses %s', (_name, url) => {
      expect(isAllowedReleaseUrl(url)).toBe(false);
    })

    it('refuses non-strings', () => {
      expect(isAllowedReleaseUrl(undefined)).toBe(false);
      expect(isAllowedReleaseUrl(null)).toBe(false);
    })
  })

  describe('buildReleaseUrl()', () => {
    it('builds the tag page from a valid semver tag', () => {
      expect(buildReleaseUrl('v3.0.0-alpha.2')).toBe('https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2');
    })

    it('returns null for a malformed tag', () => {
      expect(buildReleaseUrl('../../evil')).toBeNull();
      expect(buildReleaseUrl('nightly')).toBeNull();
    })
  })

  describe('selectAvailableUpdate()', () => {
    const releases = [rel('v3.0.0-alpha.1'), rel('v3.0.0-alpha.3'), rel('v2.9.0'), rel('v3.0.0-alpha.2')];

    it('on the pre-release channel picks the highest version regardless of list order', () => {
      const upd = selectAvailableUpdate(releases, true, '3.0.0-alpha.1');
      expect(upd).toEqual({
        version: '3.0.0-alpha.3',
        tag: 'v3.0.0-alpha.3',
        name: 'Freeter v3.0.0-alpha.3',
        notes: 'notes v3.0.0-alpha.3',
        releaseUrl: 'https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.3',
        prerelease: true,
        publishedAt: '2026-11-01T00:00:00Z',
      });
    })

    it('on the stable channel skips pre-releases (flagged, or by semver tag)', () => {
      expect(selectAvailableUpdate(releases, false, '3.0.0-alpha.1')).toBeNull();
      const withStable = [...releases, rel('v3.0.0'), rel('v3.0.1-beta.1', { prerelease: false })];
      expect(selectAvailableUpdate(withStable, false, '3.0.0-alpha.1')?.version).toBe('3.0.0');
      expect(selectAvailableUpdate([rel('v3.1.0', { prerelease: true })], false, '3.0.0')).toBeNull();
    })

    it('skips drafts', () => {
      expect(selectAvailableUpdate([rel('v9.0.0', { draft: true })], true, '3.0.0')).toBeNull();
      expect(selectAvailableUpdate([rel('v9.0.0', { draft: 'yes' })], true, '3.0.0')).toBeNull();
    })

    it('skips malformed tags and junk entries', () => {
      const junk = [null, 5, 'v9.0.0', { tag_name: 42 }, rel('nightly'), rel('v9.0'), rel('v3.0.0-alpha.2')];
      expect(selectAvailableUpdate(junk, true, '3.0.0-alpha.1')?.version).toBe('3.0.0-alpha.2');
    })

    it('returns null when nothing is newer, or the input is not a list', () => {
      expect(selectAvailableUpdate([rel('v3.0.0-alpha.1')], true, '3.0.0-alpha.1')).toBeNull();
      expect(selectAvailableUpdate([], true, '3.0.0-alpha.1')).toBeNull();
      expect(selectAvailableUpdate({ message: 'Not Found' }, true, '3.0.0-alpha.1')).toBeNull();
      expect(selectAvailableUpdate([rel('v4.0.0')], true, 'garbage')).toBeNull();
    })

    it('never uses html_url from the response', () => {
      const upd = selectAvailableUpdate([rel('v4.0.0', { html_url: 'https://evil.example/download.exe' })], false, '3.0.0');
      expect(upd?.releaseUrl).toBe('https://github.com/ccasalicchio/Freeter/releases/tag/v4.0.0');
    })

    it('keeps notes as truncated plain text without control characters', () => {
      const body = 'line1\r\nline2\u0007\u001b[31m' + 'x'.repeat(updateNotesMaxLength + 50);
      const upd = selectAvailableUpdate([rel('v4.0.0', { body, name: 42 })], false, '3.0.0');
      expect(upd?.name).toBe('');
      expect(upd?.notes.startsWith('line1\nline2[31m')).toBe(true);
      expect(upd?.notes.length).toBe(updateNotesMaxLength + 1);
      expect(upd?.notes.endsWith('…')).toBe(true);
    })
  })

  describe('sanitizeUpdateCheckConfig()', () => {
    it('keeps a boolean checkPlugins (plugin update checks) and drops anything else', () => {
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: true, checkPlugins: false }))
        .toEqual({ checkAutomatically: true, includePrereleases: null, checkPlugins: false });
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: false, checkPlugins: true }))
        .toEqual({ checkAutomatically: false, includePrereleases: null, checkPlugins: true });
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: true, checkPlugins: 'no' })).toEqual({ checkAutomatically: true, includePrereleases: null });
    })

    it('accepts valid configs and normalizes a missing channel to automatic', () => {
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: true, includePrereleases: null })).toEqual({ checkAutomatically: true, includePrereleases: null });
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: false })).toEqual({ checkAutomatically: false, includePrereleases: null });
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: true, includePrereleases: false, dismissedVersion: '1' })).toEqual({ checkAutomatically: true, includePrereleases: false });
    })

    it('rejects malformed configs', () => {
      expect(sanitizeUpdateCheckConfig(undefined)).toBeNull();
      expect(sanitizeUpdateCheckConfig('on')).toBeNull();
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: 'yes' })).toBeNull();
      expect(sanitizeUpdateCheckConfig({ checkAutomatically: true, includePrereleases: 'beta' })).toBeNull();
    })
  })
})
