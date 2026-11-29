/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildPluginFrame, escapeInlineScript } from '@/infra/pluginProvider/pluginFrame';
import { pluginClientSource } from '@common/base/pluginClient';

const sha = (s: string) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

function directives(csp: string): Record<string, string> {
  return Object.fromEntries(csp.split(';').map(d => d.trim()).filter(Boolean).map(d => {
    const [name, ...rest] = d.split(/\s+/);
    return [name, rest.join(' ')];
  }));
}

describe('buildPluginFrame()', () => {
  const pluginJs = 'document.getElementById("root").textContent = "hi";';
  const { html, csp } = buildPluginFrame(pluginJs, 'My <Widget>');
  const d = directives(csp);

  it('should deny everything by default and allow no network, eval, frames, workers, forms or base changes', () => {
    expect(d['default-src']).toBe("'none'");
    expect(d['connect-src']).toBe("'none'");
    expect(d['frame-src']).toBe("'none'");
    expect(d['worker-src']).toBe("'none'");
    expect(d['object-src']).toBe("'none'");
    expect(d['form-action']).toBe("'none'");
    expect(d['base-uri']).toBe("'none'");
    expect(d['img-src']).toBe('data: blob:');
    expect(d['font-src']).toBe('data:');
    expect(csp).not.toMatch(/unsafe-eval|https?:|\*|'self'/);
  })

  it('should allow exactly two scripts, the SDK client and the plugin bundle, by hash (no unsafe-inline scripts)', () => {
    expect(d['script-src']).toBe(`${sha(escapeInlineScript(pluginClientSource))} ${sha(pluginJs)}`);
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    expect(scripts).toEqual([escapeInlineScript(pluginClientSource), pluginJs]);
    expect(html).not.toMatch(/<script[^>]+src=/);
  })

  it('should run the SDK client before the plugin and give the plugin a #root element', () => {
    expect(html.indexOf(pluginClientSource.slice(0, 30))).toBeLessThan(html.indexOf(pluginJs));
    expect(html).toContain('<div id="root"></div>');
  })

  it('should repeat the CSP in a meta tag and escape the title', () => {
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${csp}">`);
    expect(html).toContain('<title>My &#60;Widget&#62;</title>');
  })

  it('should keep plugin code from closing its script element early', () => {
    const evil = 'var s = "</script><script>alert(1)</script>"; var t = "</SCRIPT"; // <!-- x';
    const frame = buildPluginFrame(evil, 't');
    const scripts = [...frame.html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
    expect(scripts).toHaveLength(2);
    expect(scripts[1][1]).toBe('var s = "<\\/script><script>alert(1)<\\/script>"; var t = "<\\/SCRIPT"; // <\\!-- x');
    expect(directives(frame.csp)['script-src']).toContain(sha(scripts[1][1]));
  })
})

describe('plugin SDK client', () => {
  it('should be published unchanged in packages/create-freeter-plugin/sdk', () => {
    const published = readFileSync(resolve(__dirname, '../../../../packages/create-freeter-plugin/sdk/freeter-plugin-client.js'), 'utf8');
    expect(published.replace(/\r\n/g, '\n')).toBe(pluginClientSource);
  })
})
