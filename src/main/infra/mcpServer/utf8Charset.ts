/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { OutgoingHttpHeader, OutgoingHttpHeaders, ServerResponse } from 'node:http';

const textualTypeRe = /^\s*(application\/json|text\/event-stream|text\/[a-z0-9.+-]+)\s*(;|$)/i;

/**
 * Adds `charset=utf-8` to a JSON, SSE or text/* Content-Type that has no
 * charset. Without it, Windows PowerShell's Invoke-WebRequest decodes a bare
 * `application/json` as Latin-1 ("Varejão" became "VarejÃ£o").
 */
export function withUtf8Charset(contentType: string): string {
  if (!textualTypeRe.test(contentType) || /;\s*charset=/i.test(contentType)) {
    return contentType;
  }
  return `${contentType.trimEnd()}; charset=utf-8`;
}

function fixHeaderValue<T extends OutgoingHttpHeader | undefined>(value: T): T {
  return (typeof value === 'string' ? withUtf8Charset(value) : value) as T;
}

function isContentType(name: unknown): boolean {
  return typeof name === 'string' && name.toLowerCase() === 'content-type';
}

/**
 * Makes every Content-Type the response sends carry charset=utf-8, however it
 * is set: setHeader(), or writeHead() with a header object or a raw
 * [name, value, ...] array (the MCP SDK's transport uses writeHead).
 */
export function forceUtf8Charset(res: ServerResponse): void {
  const setHeader = res.setHeader.bind(res);
  res.setHeader = ((name: string, value: number | string | readonly string[]) =>
    setHeader(name, isContentType(name) ? fixHeaderValue(value as OutgoingHttpHeader) : value)) as typeof res.setHeader;

  const writeHead = res.writeHead.bind(res) as (...args: unknown[]) => ServerResponse;
  const fixHeaders = (headers: unknown): unknown => {
    if (Array.isArray(headers)) {
      return headers.map((v, i) => i % 2 === 1 && isContentType(headers[i - 1]) ? fixHeaderValue(v) : v);
    }
    if (headers && typeof headers === 'object') {
      return Object.fromEntries(Object.entries(headers as OutgoingHttpHeaders)
        .map(([k, v]) => [k, isContentType(k) ? fixHeaderValue(v) : v]));
    }
    return headers;
  };
  // writeHead(status, headers?) or writeHead(status, statusMessage, headers?)
  res.writeHead = ((statusCode: number, a?: unknown, b?: unknown) => typeof a === 'string'
    ? writeHead(statusCode, a, fixHeaders(b))
    : writeHead(statusCode, fixHeaders(a))) as typeof res.writeHead;
}
