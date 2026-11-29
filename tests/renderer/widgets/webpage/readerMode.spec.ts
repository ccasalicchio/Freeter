/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { extractReaderArticle, maxReaderHtmlLength, sanitizeReaderHtml } from '@/widgets/webpage/readerMode';
import { fixtureArticlePage, fixtureHostilePage, fixtureNoArticlePage, pageUrl } from './readerFixtures';

function toDom(html: string) {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
}

describe('sanitizeReaderHtml()', () => {
  const hostile = [
    '<p>ok</p>',
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(2)>',
    '<a href="javascript:alert(3)">js</a>',
    '<a href="  JaVaScRiPt:alert(3)">js2</a>',
    '<p onclick="alert(4)" style="position:fixed">styled</p>',
    '<iframe src="https://evil.example/"></iframe>',
    '<svg onload=alert(5)><script>alert(6)</script></svg>',
    '<math><mi xlink:href="javascript:alert(7)">x</mi></math>',
    '<form action="https://evil.example/"><input name=p><button>go</button></form>',
    '<img srcset="https://t.example/a.png 1x" src="https://t.example/a.png">',
    '<a href="https://ok.example/" target="_blank">ok</a>'
  ].join('');

  it('should strip scripts, event handlers, javascript: links, frames, forms, svg, styles and srcset', () => {
    const out = sanitizeReaderHtml(hostile);
    const dom = toDom(out);
    expect(dom.querySelector('script, iframe, form, input, button, svg, math, style')).toBeNull();
    dom.querySelectorAll('*').forEach(el => {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name).not.toMatch(/^on/i);
        expect(attr.name).not.toBe('style');
        expect(attr.name).not.toBe('srcset');
        expect(attr.value.toLowerCase()).not.toContain('javascript:');
      }
    });
    expect(out).not.toMatch(/alert\(/);
  })
  it('should keep ordinary content and harden links and images', () => {
    const dom = toDom(sanitizeReaderHtml('<h2>T</h2><p>text <b>bold</b> <a href="https://ok.example/" target="_blank">ok</a></p><img src="https://ok.example/a.png">'));
    expect(dom.querySelector('h2')?.textContent).toBe('T');
    expect(dom.querySelector('b')?.textContent).toBe('bold');
    const a = dom.querySelector('a')!;
    expect(a).toHaveAttribute('href', 'https://ok.example/');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    expect(a).not.toHaveAttribute('target');
    const img = dom.querySelector('img')!;
    expect(img).toHaveAttribute('src', 'https://ok.example/a.png');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  })
  it('should only allow http(s), mailto and fragment link targets', () => {
    const dom = toDom(sanitizeReaderHtml(
      '<a href="https://a.example/">1</a><a href="http://a.example/">2</a><a href="mailto:a@b.example">3</a><a href="#top">4</a>'
      + '<a href="file:///C:/Windows/win.ini">5</a><a href="freeter-file://app/index.html">6</a><a href="ftp://a.example/">7</a>'
    ));
    const hrefs = Array.from(dom.querySelectorAll('a')).map(a => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://a.example/', 'http://a.example/', 'mailto:a@b.example', '#top', null, null, null]);
  })
  it('should not keep file: or app-scheme images', () => {
    const dom = toDom(sanitizeReaderHtml('<img src="file:///C:/secret.png"><img src="freeter-file://app/x.png">'));
    dom.querySelectorAll('img').forEach(img => expect(img).not.toHaveAttribute('src'));
  })
})

describe('extractReaderArticle()', () => {
  it('should extract title, byline and the article text, without the page chrome', () => {
    const article = extractReaderArticle(fixtureArticlePage, pageUrl)!;
    expect(article).not.toBeNull();
    expect(article.title).toBe('The Fox Story');
    expect(article.byline).toContain('Jane Doe');
    expect(article.siteName).toBe('news.example.com');
    expect(article.contentHtml).toContain('Paragraph 3.');
    expect(article.contentHtml).not.toContain('Buy stuff');
    expect(article.contentHtml).not.toContain('Copyright');
  })
  it('should resolve relative links and images against the page URL', () => {
    const dom = toDom(extractReaderArticle(fixtureArticlePage, pageUrl)!.contentHtml);
    expect(dom.querySelector('img')?.getAttribute('src')).toBe('https://news.example.com/img/fox.png');
    const hrefs = Array.from(dom.querySelectorAll('a')).map(a => a.getAttribute('href'));
    expect(hrefs).toContain('https://news.example.com/2024/story/next/page.html');
    expect(hrefs).toContain('https://other.example.org/x');
    expect(hrefs.every(h => /^https?:\/\//.test(h || ''))).toBe(true);
  })
  it('should ignore a <base> declared by the page', () => {
    const dom = toDom(extractReaderArticle(fixtureHostilePage, pageUrl)!.contentHtml);
    expect(dom.querySelector('img[alt="fine"]')?.getAttribute('src')).toBe('https://news.example.com/ok.png');
    expect(dom.innerHTML).not.toContain('evil.example.net');
  })
  describe('hostile page', () => {
    const article = extractReaderArticle(fixtureHostilePage, pageUrl);
    it('should still be recognized as an article (the fixture is not testing the empty path)', () => {
      expect(article).not.toBeNull();
      expect(article!.contentHtml).toContain('Paragraph 2.');
    })
    it('should render no script, handler, javascript: link, frame, form or inline style', () => {
      const html = article!.contentHtml;
      const dom = toDom(html);
      expect(dom.querySelector('script, style, iframe, object, embed, form, input, button, svg')).toBeNull();
      expect(html).not.toMatch(/onerror|onclick|onmouseover|onload|steal\(|alert\(/i);
      expect(html.toLowerCase()).not.toContain('javascript:');
      expect(html).not.toContain('data:text/html');
      expect(html).not.toContain('position:fixed');
      expect(html).not.toContain('srcset');
      dom.querySelectorAll('*').forEach(el => {
        expect(Array.from(el.attributes).some(a => /^on/i.test(a.name))).toBe(false);
      });
    })
    it('should keep the harmless parts of the content', () => {
      const dom = toDom(article!.contentHtml);
      expect(dom.querySelector('a[href="https://good.example.org/"]')).not.toBeNull();
      expect(dom.querySelector('img[alt="fine"]')).not.toBeNull();
    })
  })
  it('should return null for a page without an article', () => {
    expect(extractReaderArticle(fixtureNoArticlePage, pageUrl)).toBeNull();
  })
  it.each([undefined, null, 42, {}, '', '   '])('should return null for unusable html %j', (html) => {
    expect(extractReaderArticle(html, pageUrl)).toBeNull();
  })
  it.each(['', 'not a url', 'file:///C:/page.html', 'javascript:alert(1)', 'about:blank', 'freeter-file://app/index.html'])('should return null for a non-http(s) page URL %j', (url) => {
    expect(extractReaderArticle(fixtureArticlePage, url)).toBeNull();
  })
  it('should refuse a snapshot that is too big', () => {
    expect(extractReaderArticle(fixtureArticlePage + ' '.repeat(maxReaderHtmlLength), pageUrl)).toBeNull();
  })
})
