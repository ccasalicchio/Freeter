/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { performHttpRequest } from '@/infra/httpRequest/httpRequest';

function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i < chunks.length) {
        controller.enqueue(chunks[i++]);
      } else {
        controller.close();
      }
    }
  });
}

describe('performHttpRequest()', () => {
  it('should keep the defaults (follow redirects, no headers) for existing callers', async () => {
    const fetchMock = jest.fn(async () => new Response('hello', { status: 200 }));
    const res = await performHttpRequest({ url: 'https://a.example/' }, { fetch: fetchMock as unknown as typeof fetch });
    expect(res).toEqual({ ok: true, status: 200, statusText: '', body: 'hello' });
    expect((fetchMock.mock.calls[0] as unknown[])[1]).toMatchObject({ method: 'GET', redirect: 'follow' });
  })

  it('should return a 3xx as is with redirect manual and headers when asked', async () => {
    const fetchMock = jest.fn(async () => new Response(null, { status: 302, headers: { location: 'https://b.example/' } }));
    const res = await performHttpRequest({ url: 'https://a.example/' }, { fetch: fetchMock as unknown as typeof fetch, redirect: 'manual', includeHeaders: true, maxResponseBytes: 10 });
    expect(res.status).toBe(302);
    expect(res.headers).toEqual({ location: 'https://b.example/' });
    expect((fetchMock.mock.calls[0] as unknown[])[1]).toMatchObject({ redirect: 'manual' });
  })

  it('should fail fast when content-length is over the cap', async () => {
    const fetchMock = jest.fn(async () => new Response('x'.repeat(100), { status: 200, headers: { 'content-length': '100' } }));
    const res = await performHttpRequest({ url: 'https://a.example/' }, { fetch: fetchMock as unknown as typeof fetch, maxResponseBytes: 50 });
    expect(res).toMatchObject({ ok: false, status: 200, error: 'response too large', body: '' });
  })

  it('should stop reading a streamed body once it passes the cap', async () => {
    let pulled = 0;
    const chunk = new Uint8Array(40);
    const body = new ReadableStream<Uint8Array>({ pull(c) { pulled++; c.enqueue(chunk); } }); // endless
    const fetchMock = jest.fn(async () => new Response(body, { status: 200 }));
    const res = await performHttpRequest({ url: 'https://a.example/' }, { fetch: fetchMock as unknown as typeof fetch, maxResponseBytes: 100 });
    expect(res.error).toBe('response too large');
    expect(pulled).toBeLessThan(10);
  })

  it('should return capped text and base64 bodies under the cap', async () => {
    const bytes = new TextEncoder().encode('héllo');
    const f1 = jest.fn(async () => new Response(streamOf([bytes.slice(0, 2), bytes.slice(2)]), { status: 200 }));
    expect((await performHttpRequest({ url: 'https://a.example/' }, { fetch: f1 as unknown as typeof fetch, maxResponseBytes: 100 })).body).toBe('héllo');
    const f2 = jest.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    expect((await performHttpRequest({ url: 'https://a.example/', binary: true }, { fetch: f2 as unknown as typeof fetch, maxResponseBytes: 100 })).bodyBase64).toBe('AQID');
  })

  it('should resolve network errors to status 0', async () => {
    const fetchMock = jest.fn(async () => { throw new Error('boom'); });
    expect(await performHttpRequest({ url: 'https://a.example/' }, { fetch: fetchMock as unknown as typeof fetch }))
      .toEqual({ ok: false, status: 0, statusText: '', body: '', error: 'boom' });
  })
})
