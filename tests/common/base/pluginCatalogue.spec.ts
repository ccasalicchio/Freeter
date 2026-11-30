/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  isAllowedCatalogueLink, normalizeRepositoryUrl, npmPackagePageUrl, sanitizeCatalogueQuery, sanitizeUntrustedText,
} from '@common/base/pluginCatalogue';

describe('pluginCatalogue', () => {
  describe('normalizeRepositoryUrl()', () => {
    it.each([
      ['git+https://github.com/acme/clock.git', 'https://github.com/acme/clock'],
      ['https://github.com/acme/clock', 'https://github.com/acme/clock'],
      ['https://gitlab.com/group/sub/proj/', 'https://gitlab.com/group/sub/proj'],
      ['  https://codeberg.org/a/b.git  ', 'https://codeberg.org/a/b'],
    ])('should normalise %s', (raw, url) => {
      expect(normalizeRepositoryUrl(raw)).toBe(url);
    })

    it.each([
      'http://github.com/acme/clock',
      'git+ssh://git@github.com/acme/clock.git',
      'git://github.com/acme/clock.git',
      'github:acme/clock',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'https://user:pass@github.com/a/b',
      'https://github.com:8443/a/b',
      'https://127.0.0.1/a/b',
      'https://[::1]/a/b',
      'https://localhost/a/b',
      'https://github.com/a/b?x=1',
      'https://github.com/a/b#readme',
      'https://github.com/a/%3Cscript%3E',
      'https://github.com/a b',
      'https://xn--80ak6aa92e.com/a/b"onmouseover=x',
      `https://github.com/${'a'.repeat(400)}`,
      '',
      42,
      undefined,
    ])('should refuse %s', raw => {
      expect(normalizeRepositoryUrl(raw)).toBeUndefined();
    })
  })

  it('should build the npm page from a valid name only', () => {
    expect(npmPackagePageUrl('@acme/clock')).toBe('https://www.npmjs.com/package/@acme/clock');
    expect(npmPackagePageUrl('../../evil')).toBeUndefined();
    expect(npmPackagePageUrl('Evil Name')).toBeUndefined();
  })

  it('should allow exactly the npm page and the normalised declared repository', () => {
    const entry = { name: 'freeter-plugin-clock', repositoryUrl: 'https://github.com/acme/clock' };
    expect(isAllowedCatalogueLink(entry, 'https://www.npmjs.com/package/freeter-plugin-clock')).toBe(true);
    expect(isAllowedCatalogueLink(entry, 'https://github.com/acme/clock')).toBe(true);
    expect(isAllowedCatalogueLink(entry, 'https://www.npmjs.com/package/other')).toBe(false);
    expect(isAllowedCatalogueLink(entry, 'https://github.com/acme/clock/evil')).toBe(false);
    expect(isAllowedCatalogueLink(entry, 'http://www.npmjs.com/package/freeter-plugin-clock')).toBe(false);
    expect(isAllowedCatalogueLink({ name: 'x', repositoryUrl: 'javascript:alert(1)' }, 'javascript:alert(1)')).toBe(false);
    expect(isAllowedCatalogueLink({ name: 'x' }, 'https://evil.example/')).toBe(false);
  })

  it('should strip control and bidi characters from untrusted text and cap it', () => {
    expect(sanitizeUntrustedText('a\u0000b\u202ec\nd', 100)).toBe('a b c d');
    expect(sanitizeUntrustedText('x'.repeat(50), 10)).toBe('x'.repeat(10));
    expect(sanitizeUntrustedText({}, 10)).toBe('');
  })

  it('should drop search qualifiers from the query', () => {
    expect(sanitizeCatalogueQuery('clock keywords:evil not:freeter-plugin  timer')).toBe('clock timer');
    expect(sanitizeCatalogueQuery('x'.repeat(500))).toHaveLength(100);
  })
})
