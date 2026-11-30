/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createNpmSearchThrottle, npmSearchLimits, npmSearchUrl, parseNpmSearch } from '@/infra/pluginProvider/npmSearch';

const pkg = (over: Record<string, unknown> = {}) => ({
  package: {
    name: 'freeter-plugin-clock', version: '1.2.0', description: 'A clock', keywords: ['freeter-plugin', 'clock'],
    date: '2026-03-01T10:00:00.000Z', publisher: { username: 'alice', email: 'a@example.com' },
    links: { npm: 'https://evil.example/phish', repository: 'git+https://github.com/acme/clock.git', homepage: 'javascript:alert(1)' },
    ...over,
  },
});

describe('npm search (Browse plugins)', () => {
  it('should search the freeter-plugin keyword with the user\'s words, a page size and an offset', () => {
    const u = new URL(npmSearchUrl('https://registry.npmjs.org', 'clock keywords:other', 20));
    expect(u.origin + u.pathname).toBe('https://registry.npmjs.org/-/v1/search');
    expect(u.searchParams.get('text')).toBe('keywords:freeter-plugin clock');
    expect(u.searchParams.get('size')).toBe('20');
    expect(u.searchParams.get('from')).toBe('20');
    expect(new URL(npmSearchUrl('https://registry.npmjs.org', '', 0)).searchParams.get('text')).toBe('keywords:freeter-plugin');
  })

  it('should parse results, rebuilding links and never taking them from the response', () => {
    const page = parseNpmSearch({ objects: [pkg()], total: 1 }, 0);
    expect(page).toEqual({
      from: 0, total: 1,
      entries: [{
        name: 'freeter-plugin-clock', version: '1.2.0', description: 'A clock', publisher: 'alice', date: '2026-03-01T10:00:00.000Z',
        npmUrl: 'https://www.npmjs.com/package/freeter-plugin-clock', repositoryUrl: 'https://github.com/acme/clock',
      }],
    });
  })

  it('should drop invalid names and versions, packages without the keyword, and duplicates', () => {
    const page = parseNpmSearch({
      objects: [
        pkg({ name: '../evil' }), pkg({ name: 'Bad Name' }), pkg({ version: '^1.0.0' }), pkg({ keywords: ['clock'] }), pkg({ keywords: 'freeter-plugin' }),
        pkg(), pkg(), null, { package: 'x' },
      ],
      total: 9,
    }, 0);
    expect(page.entries.map(e => e.name)).toEqual(['freeter-plugin-clock']);
  })

  it('should treat text as untrusted: strip control and bidi characters, cap lengths, keep markup as plain text', () => {
    const page = parseNpmSearch({
      objects: [pkg({
        description: '<img src=x onerror="alert(1)">\u202e' + 'd'.repeat(1000),
        publisher: { username: 'eve\u0007\u200f' + 'p'.repeat(500) },
        date: 'not a date',
        links: { repository: 'javascript:alert(1)' },
      })],
    }, 0);
    const e = page.entries[0];
    expect(e.description.startsWith('<img src=x onerror="alert(1)">')).toBe(true);
    expect(e.description).toHaveLength(300);
    expect(e.description).not.toMatch(/[\u202e]/);
    expect(e.publisher).toHaveLength(100);
    expect(e.publisher.startsWith('eve')).toBe(true);
    expect(e.date).toBe('');
    expect(e.repositoryUrl).toBeUndefined();
  })

  it('should cap the page and refuse malformed responses', () => {
    expect(parseNpmSearch({ objects: Array.from({ length: 50 }, (_, i) => pkg({ name: `freeter-plugin-${i}` })) }, 0).entries).toHaveLength(20);
    expect(() => parseNpmSearch({ objects: 'x' }, 0)).toThrow(/invalid/);
    expect(() => parseNpmSearch(null, 0)).toThrow(/invalid/);
    expect(parseNpmSearch({ objects: [], total: -5 }, 0).total).toBe(0);
  })

  it('should rate-limit requests in a sliding window and cache pages briefly', () => {
    let t = 0;
    const th = createNpmSearchThrottle({ now: () => t });
    for (let i = 0; i < npmSearchLimits.maxRequests; i++) {
      expect(th.take()).toBe(true);
    }
    expect(th.take()).toBe(false);
    t += npmSearchLimits.windowMs;
    expect(th.take()).toBe(true);
    const page = { entries: [], total: 0, from: 0 };
    th.store('q', page);
    expect(th.cached('q')).toBe(page);
    t += npmSearchLimits.cacheMs;
    expect(th.cached('q')).toBeUndefined();
    for (let i = 0; i < 30; i++) {
      th.store(`k${i}`, page);
    }
    expect(th.cached('k0')).toBeUndefined();
    expect(th.cached('k29')).toBe(page);
  })
})
