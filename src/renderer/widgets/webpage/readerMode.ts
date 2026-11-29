/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Reader mode: turns a snapshot of a page into a clean article.
 *
 * Trust model: the page HTML comes from the guest page (which can lie), so it
 * is only ever *parsed* here, in the renderer, with DOMParser (scripts do not
 * run, nothing is fetched while parsing) and the result is sanitized with
 * DOMPurify before it can be rendered. Nothing from the page runs in the
 * guest again.
 */

import { Readability } from '@mozilla/readability';
import DOMPurify from 'dompurify';

export interface ReaderArticle {
  title: string;
  byline: string;
  siteName: string;
  /** sanitized HTML, safe to render */
  contentHtml: string;
}

/** page snapshots bigger than this are not processed (keeps the UI responsive) */
export const maxReaderHtmlLength = 5_000_000;
const maxElemsToParse = 100_000;
/** Readability returns its best guess even for a page with no article; shorter than this is not one */
const minArticleTextLength = 140;

function parseHttpUrl(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

/**
 * Sanitizes article HTML. Allows plain content markup only: no scripts, event
 * handlers, styles, forms, frames, plugins, SVG/MathML. Links and images may
 * only use http(s) (plus mailto/#fragment for links, data: for inline images).
 */
export function sanitizeReaderHtml(html: string): string {
  const frag = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script', 'noscript', 'style', 'link', 'meta', 'base', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet',
      'form', 'input', 'button', 'textarea', 'select', 'option', 'dialog', 'canvas', 'audio', 'video', 'source', 'track', 'picture'
    ],
    FORBID_ATTR: ['style', 'srcset', 'sizes', 'class', 'id', 'name', 'ping', 'formaction', 'background', 'autofocus', 'contenteditable'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#)/i,
    RETURN_DOM_FRAGMENT: true
  });
  frag.querySelectorAll('a').forEach(a => {
    a.setAttribute('rel', 'noopener noreferrer');
    a.removeAttribute('target');
  });
  frag.querySelectorAll('img').forEach(img => {
    // images load from the app, not from the page's session: send no referrer
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    img.setAttribute('alt', img.getAttribute('alt') || '');
  });
  const holder = document.createElement('div');
  holder.appendChild(frag);
  return holder.innerHTML;
}

/**
 * Extracts the main article of a page snapshot.
 * @param html the page's `document.documentElement.outerHTML`
 * @param pageUrl the page's URL; relative links/images are resolved against it
 * @returns null when there is nothing readable (or the input is unusable)
 */
export function extractReaderArticle(html: unknown, pageUrl: string): ReaderArticle | null {
  const base = parseHttpUrl(pageUrl);
  if (typeof html !== 'string' || !html.trim() || html.length > maxReaderHtmlLength || !base) {
    return null;
  }
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    // The parsed document has no URL of its own: resolve relative URLs against the
    // page, ignoring any <base> the page declares (it could point anywhere).
    doc.querySelectorAll('base').forEach(b => b.remove());
    const baseEl = doc.createElement('base');
    baseEl.setAttribute('href', base.href);
    doc.head.prepend(baseEl);

    const article = new Readability(doc, { maxElemsToParse }).parse();
    if (!article || !article.content || (article.textContent?.trim().length ?? 0) < minArticleTextLength) {
      return null;
    }
    const contentHtml = sanitizeReaderHtml(article.content);
    const holder = document.createElement('div');
    holder.innerHTML = contentHtml;
    if (!holder.textContent?.trim()) {
      return null;
    }
    return {
      title: (article.title || doc.title || base.hostname).trim(),
      byline: (article.byline || '').trim(),
      siteName: (article.siteName || base.hostname).trim(),
      contentHtml
    };
  } catch {
    return null;
  }
}
