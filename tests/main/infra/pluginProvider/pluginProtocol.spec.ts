/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { createPluginProtocolHandler } from '@/infra/pluginProvider/pluginProtocol';

const frame = { html: '<!doctype html><p>hi</p>', csp: "default-src 'none'; script-src 'sha256-x'" };

describe('freeter-plugin:// protocol handler', () => {
  it('should serve the frame of an enabled plugin with its CSP and no caching', async () => {
    const getFrame = vi.fn(async () => frame);
    const res = await createPluginProtocolHandler(getFrame)(new Request('freeter-plugin://com.example.widget/frame.html?v=abc'));
    expect(getFrame).toHaveBeenCalledWith('com.example.widget');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(frame.html);
    expect(res.headers.get('content-security-policy')).toBe(frame.csp);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  })

  it('should answer 403 for a disabled, changed or unknown plugin', async () => {
    const res = await createPluginProtocolHandler(async () => undefined)(new Request('freeter-plugin://com.example.widget/frame.html'));
    expect(res.status).toBe(403);
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'");
  })

  it('should answer 403 when reading the plugin fails', async () => {
    const res = await createPluginProtocolHandler(async () => { throw new Error('io'); })(new Request('freeter-plugin://com.example.widget/frame.html'));
    expect(res.status).toBe(403);
  })

  it('should serve nothing but frame.html (no plugin files, no other methods)', async () => {
    const getFrame = vi.fn(async () => frame);
    const handler = createPluginProtocolHandler(getFrame);
    for (const url of ['freeter-plugin://com.example.widget/index.js', 'freeter-plugin://com.example.widget/package.json', 'freeter-plugin://widget/frame.html']) {
      expect((await handler(new Request(url))).status).toBe(404);
    }
    expect((await handler(new Request('freeter-plugin://com.example.widget/frame.html', { method: 'POST', body: 'x' }))).status).toBe(404);
    expect(getFrame).not.toHaveBeenCalled();
  })
})
