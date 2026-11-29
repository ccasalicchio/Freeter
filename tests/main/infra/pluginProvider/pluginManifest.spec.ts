/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isSafeMainPath, maxPackageJsonBytes, parsePluginManifest } from '@/infra/pluginProvider/pluginManifest';
import { isPluginTypeId } from '@common/base/plugin';

const repoRoot = resolve(__dirname, '../../../..');

function pkg(overrides: Record<string, unknown> = {}, widget: Record<string, unknown> = {}) {
  return JSON.stringify({
    name: 'my-plugin',
    version: '1.0.0',
    description: 'desc',
    freeterPlugin: true,
    freeterWidget: { typeId: 'com.example.widget', name: 'My Widget', ...widget },
    ...overrides,
  });
}

function errorOf(text: string): string {
  const res = parsePluginManifest(text);
  if (res.ok) {
    throw new Error('expected the manifest to be refused');
  }
  return res.error;
}

/** The built-in widget type ids, read from the renderer sources (see mcpWidgetTypes.spec.ts). */
function builtinWidgetTypeIds(): string[] {
  const widgetsDir = resolve(repoRoot, 'src/renderer/widgets');
  const indexSrc = readFileSync(resolve(widgetsDir, 'index.ts'), 'utf8');
  return [...indexSrc.matchAll(/^import\s+\w+\s+from\s+'\.\/([\w-]+)';/gm)].map(m => {
    const src = readFileSync(resolve(widgetsDir, m[1], 'index.ts'), 'utf8');
    return /^\s*id:\s*'([^']+)'/m.exec(src)?.[1] as string;
  });
}

describe('parsePluginManifest()', () => {
  it('should accept a valid manifest and fill in the defaults', () => {
    const res = parsePluginManifest(pkg());
    expect(res).toEqual({
      ok: true,
      manifest: {
        name: 'my-plugin', version: '1.0.0', description: 'desc', typeId: 'com.example.widget',
        widgetName: 'My Widget', widgetDescription: '', minW: 2, minH: 2, main: 'index.js', settings: [], httpAllowedOrigins: [],
      }
    });
  })

  it('should accept the sample counter plugin and the scaffold template', () => {
    for (const dir of ['examples/counter', 'examples/http-status', 'template']) {
      const text = readFileSync(resolve(repoRoot, 'packages/create-freeter-plugin', dir, 'package.json'), 'utf8');
      expect(parsePluginManifest(text).ok).toBe(true);
    }
  })

  it('should refuse bad JSON, non-objects and oversized files', () => {
    expect(errorOf('{ "freeterPlugin": true, ')).toMatch(/not valid JSON/);
    expect(errorOf('[1, 2]')).toMatch(/JSON object/);
    expect(errorOf('null')).toMatch(/JSON object/);
    expect(errorOf(' '.repeat(maxPackageJsonBytes + 1))).toMatch(/too large/);
  })

  it('should refuse a package that is not a Freeter plugin (freeterPlugin must be exactly true)', () => {
    expect(errorOf(pkg({ freeterPlugin: undefined }))).toMatch(/freeterPlugin/);
    expect(errorOf(pkg({ freeterPlugin: 'true' }))).toMatch(/freeterPlugin/);
    expect(errorOf(pkg({ freeterPlugin: 1 }))).toMatch(/freeterPlugin/);
  })

  it('should refuse missing or malformed required fields', () => {
    expect(errorOf(pkg({ name: undefined }))).toMatch(/"name"/);
    expect(errorOf(pkg({ name: '' }))).toMatch(/"name"/);
    expect(errorOf(pkg({ version: undefined }))).toMatch(/"version"/);
    expect(errorOf(pkg({ version: '1.0' }))).toMatch(/"version"/);
    expect(errorOf(pkg({ version: 'latest' }))).toMatch(/"version"/);
    expect(errorOf(pkg({ freeterWidget: undefined }))).toMatch(/"freeterWidget"/);
    expect(errorOf(pkg({ freeterWidget: [] }))).toMatch(/"freeterWidget"/);
    expect(errorOf(pkg({}, { typeId: undefined }))).toMatch(/typeId/);
    expect(errorOf(pkg({}, { name: undefined }))).toMatch(/freeterWidget\.name/);
    expect(errorOf(pkg({}, { minW: 0 }))).toMatch(/minW/);
    expect(errorOf(pkg({}, { minH: 2.5 }))).toMatch(/minH/);
    expect(errorOf(pkg({ description: 42 }))).toMatch(/description/);
  })

  it('should accept pre-release versions', () => {
    expect(parsePluginManifest(pkg({ version: '2.1.0-beta.3' })).ok).toBe(true);
  })

  it('should require a lowercase reverse-domain typeId with at least three labels', () => {
    for (const bad of ['widget', 'example.widget', 'Com.Example.Widget', 'com..example', '.com.example.x', 'com.example.x.', 'com/example/x', '../com.example.x', 'com.example.x?y', 'com.example.x:80', 'com.exa mple.x', 'a'.repeat(60) + '.' + 'b'.repeat(60) + '.c']) {
      expect(errorOf(pkg({}, { typeId: bad }))).toMatch(/typeId/);
    }
    for (const good of ['com.example.widget', 'io.github.some-user.clock-2']) {
      expect(parsePluginManifest(pkg({}, { typeId: good })).ok).toBe(true);
    }
  })

  it('should make a collision with any built-in widget type id impossible', () => {
    const builtins = builtinWidgetTypeIds();
    expect(builtins.length).toBeGreaterThan(25);
    expect(builtins).toContain('note');
    for (const id of builtins) {
      expect(isPluginTypeId(id)).toBe(false);
      expect(errorOf(pkg({}, { typeId: id }))).toMatch(/typeId/);
    }
  })

  it('should refuse a main path that could leave the plugin directory', () => {
    for (const bad of ['../index.js', '../../etc/passwd.js', 'lib/../../x.js', './index.js', '/abs/index.js', 'C:\\x\\index.js', 'C:/x/index.js', 'lib\\index.js', 'index.mjs', 'index.js/', '.hidden/index.js', 'lib/.x.js', '']) {
      expect(errorOf(pkg({ main: bad }))).toMatch(/"main"/);
    }
    expect(errorOf(pkg({ main: 42 }))).toMatch(/"main"/);
    expect(isSafeMainPath('dist/bundle.min.js')).toBe(true);
    expect(parsePluginManifest(pkg({ main: 'dist/plugin.js' })).ok).toBe(true);
  })

  it('should validate the declared settings', () => {
    const res = parsePluginManifest(pkg({}, {
      settings: [
        { key: 'label', label: 'Label', type: 'string', default: 'x' },
        { key: 'step', label: 'Step', type: 'number' },
        { key: 'on', label: 'On', type: 'boolean', default: true },
      ]
    }));
    expect(res.ok && res.manifest.settings).toEqual([
      { key: 'label', label: 'Label', type: 'string', default: 'x' },
      { key: 'step', label: 'Step', type: 'number', default: 0 },
      { key: 'on', label: 'On', type: 'boolean', default: true },
    ]);
    expect(errorOf(pkg({}, { settings: {} }))).toMatch(/settings/);
    expect(errorOf(pkg({}, { settings: [{ key: '__proto__', label: 'x', type: 'string' }] }))).toMatch(/key/);
    expect(errorOf(pkg({}, { settings: [{ key: 'a', label: 'x', type: 'secret' }] }))).toMatch(/type/);
    expect(errorOf(pkg({}, { settings: [{ key: 'a', label: 'x', type: 'number', default: 'one' }] }))).toMatch(/default/);
    expect(errorOf(pkg({}, { settings: [{ key: 'a', label: 'A', type: 'string' }, { key: 'a', label: 'B', type: 'string' }] }))).toMatch(/twice/);
    expect(errorOf(pkg({}, { settings: Array.from({ length: 21 }, (_, i) => ({ key: `k${i}`, label: 'x', type: 'string' })) }))).toMatch(/at most 20/);
  })

  it('should read freeterWidget.http.allowedOrigins', () => {
    const res = parsePluginManifest(pkg({}, { http: { allowedOrigins: ['https://api.example.com', 'https://cdn.example.org:8443'] } }));
    expect(res.ok && res.manifest.httpAllowedOrigins).toEqual(['https://api.example.com', 'https://cdn.example.org:8443']);
  })

  it('should refuse wildcard, non-https and non-canonical allowed origins', () => {
    for (const o of ['https://*.example.com', '*', 'http://api.example.com', 'https://api.example.com/', 'https://API.example.com', 'https://api.example.com:443']) {
      expect(errorOf(pkg({}, { http: { allowedOrigins: [o] } }))).toMatch(/allowedOrigins\[0\]/);
    }
    expect(errorOf(pkg({}, { http: { allowAll: true } }))).toMatch(/not supported/);
  })

  it('should accept loopback http origins only when the caller passes the e2e policy', () => {
    const text = pkg({}, { http: { allowedOrigins: ['http://127.0.0.1:4000'] } });
    expect(parsePluginManifest(text).ok).toBe(false);
    const res = parsePluginManifest(text, { allowLoopbackHttp: true });
    expect(res.ok && res.manifest.httpAllowedOrigins).toEqual(['http://127.0.0.1:4000']);
  })
})

describe('plugin sample files', () => {
  it('should ship the counter example with its main bundle', () => {
    const dir = resolve(repoRoot, 'packages/create-freeter-plugin/examples/counter');
    expect(readdirSync(dir).sort()).toEqual(['index.js', 'package.json']);
    expect(existsSync(resolve(dir, 'index.js'))).toBe(true);
  })
})
