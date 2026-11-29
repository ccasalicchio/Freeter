/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { HttpRequestConfig, HttpRequestOptions, HttpResponse } from '@common/base/http';
import { createPluginProvider, PluginProvider } from '@/infra/pluginProvider/pluginProvider';
import { createPluginInstaller, npmInstallLimits, PluginInstaller } from '@/infra/pluginProvider/pluginInstaller';
import { makeTar, makeTgz, packument, pluginTarEntries, sha512Integrity, TarEntry } from '@utils/tarball';

const registry = 'https://registry.npmjs.org';
const name = '@acme/freeter-clock';
const typeId = 'com.acme.clock';

function pluginPkg(version: string, extra: Record<string, unknown> = {}) {
  return {
    name, version, main: 'dist/index.js', freeterPlugin: true,
    scripts: { postinstall: 'node steal.js' },
    dependencies: { 'left-pad': '1.0.0' },
    freeterWidget: { typeId, name: 'Clock', http: { allowedOrigins: ['https://time.example.com'] } },
    ...extra,
  };
}

let root: string;
let pluginsDir: string;
let approvalsFilePath: string;
let installsFilePath: string;
let provider: PluginProvider;
let installer: PluginInstaller;
/** what the fake registry serves, by URL */
let served: Map<string, { status: number; body: Buffer }>;
let requests: { config: HttpRequestConfig; options: HttpRequestOptions }[];
let logs: string[];

function publish(versions: { version: string; entries?: TarEntry[]; tgz?: Buffer; integrity?: string; publisher?: string }[], latest?: string) {
  const vs = versions.map(v => ({ ...v, tgz: v.tgz ?? makeTgz(v.entries ?? pluginTarEntries(pluginPkg(v.version))) }));
  const meta = packument(registry, name, vs, latest);
  served.set(`${registry}/@acme%2ffreeter-clock`, { status: 200, body: Buffer.from(JSON.stringify(meta)) });
  for (const v of vs) {
    served.set(`${registry}/${name}/-/freeter-clock-${v.version}.tgz`, { status: 200, body: v.tgz });
  }
  return meta;
}

async function fakeRequest(config: HttpRequestConfig, options: HttpRequestOptions): Promise<HttpResponse> {
  requests.push({ config, options });
  const r = served.get(config.url);
  if (!r) {
    return { ok: false, status: 404, statusText: 'Not Found', body: '' };
  }
  if (options.maxResponseBytes !== undefined && r.body.length > options.maxResponseBytes) {
    return { ok: false, status: r.status, statusText: '', body: '', error: 'response too large' };
  }
  return config.binary
    ? { ok: true, status: r.status, statusText: 'OK', body: '', bodyBase64: r.body.toString('base64') }
    : { ok: true, status: r.status, statusText: 'OK', body: r.body.toString('utf8') };
}

const allow = async () => true;
const deny = async () => false;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'freeter-npm-spec-'));
  pluginsDir = join(root, 'freeter-data', 'plugins');
  approvalsFilePath = join(root, 'plugin-approvals.json');
  installsFilePath = join(root, 'plugin-installs.json');
  provider = createPluginProvider({ pluginsDir, approvalsFilePath, installsFilePath });
  served = new Map();
  requests = [];
  logs = [];
  let n = 0;
  installer = createPluginInstaller({
    pluginsDir, installsFilePath, registryUrl: registry, provider, request: fakeRequest,
    log: (_l, m) => logs.push(m), randomId: () => `${++n}`,
  });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('PluginInstaller.install()', () => {
  it('should install a verified package as a disabled plugin with its npm origin, writing only package.json and main', async () => {
    publish([{ version: '1.0.0', entries: [...pluginTarEntries(pluginPkg('1.0.0')), { path: 'package/steal.js', data: 'evil()' }, { path: 'package/README.md', data: '# hi' }] }]);
    const { list, message } = await installer.install(name);
    expect(message).toMatch(/Installed @acme\/freeter-clock 1.0.0/);
    const p = list.find(i => i.manifest?.typeId === typeId)!;
    expect(p.status).toBe('disabled');
    expect(p.dir).toBe('@acme__freeter-clock');
    expect(p.npm).toEqual({ name, version: '1.0.0', publisher: 'alice', integrity: expect.stringMatching(/^sha512-/) });
    expect(p.manifest?.httpAllowedOrigins).toEqual(['https://time.example.com']);
    const dir = join(pluginsDir, '@acme__freeter-clock');
    expect(readdirSync(dir).sort()).toEqual(['dist', 'package.json']);
    expect(readdirSync(join(dir, 'dist'))).toEqual(['index.js']);
    // no staging leftovers, no node_modules, nothing approved
    expect(readdirSync(pluginsDir)).toEqual(['@acme__freeter-clock']);
    expect(existsSync(approvalsFilePath)).toBe(false);
    // registry requests: no redirects followed, size-capped, tarball fetched as binary
    expect(requests.map(r => r.config.url)).toEqual([`${registry}/@acme%2ffreeter-clock`, `${registry}/${name}/-/freeter-clock-1.0.0.tgz`]);
    expect(requests[0].options).toEqual({ redirect: 'manual', maxResponseBytes: npmInstallLimits.maxMetadataBytes });
    expect(requests[1].options).toEqual({ redirect: 'manual', maxResponseBytes: npmInstallLimits.maxTarballBytes });
    expect(requests[1].config.binary).toBe(true);
    expect(logs.join()).toMatch(/plugin npm install @acme\/freeter-clock@1.0.0 \(publisher alice\)/);
    // then the normal consent applies
    expect((await provider.setEnabled(typeId, true, allow)).find(i => i.dir === p.dir)?.status).toBe('enabled');
  })

  it('should install an exact version on request', async () => {
    publish([{ version: '1.0.0' }, { version: '2.0.0' }]);
    const { list } = await installer.install(name, '1.0.0');
    expect(list[0].manifest?.version).toBe('1.0.0');
  })

  it('should refuse a download whose sha512 does not match, before reading it, and write nothing', async () => {
    publish([{ version: '1.0.0', integrity: sha512Integrity(Buffer.from('something else')) }]);
    await expect(installer.install(name)).rejects.toThrow(/integrity check failed/);
    expect(existsSync(pluginsDir) ? readdirSync(pluginsDir) : []).toEqual([]);
    expect(existsSync(installsFilePath)).toBe(false);
    expect(logs.join()).toMatch(/integrity mismatch/);
  })

  it.each([
    ['a traversal entry', [{ path: 'package/../../evil.js', data: 'x' }]],
    ['a symlink', [{ path: 'package/link', type: '2', linkname: '/etc/passwd' }]],
    ['an absolute path', [{ path: '/tmp/evil.js', data: 'x' }]],
    ['a hardlink', [{ path: 'package/hard', type: '1', linkname: 'package/package.json' }]],
  ] as [string, TarEntry[]][])('should refuse a tarball with %s and write nothing', async (_n, evil) => {
    publish([{ version: '1.0.0', entries: [...pluginTarEntries(pluginPkg('1.0.0')), ...evil] }]);
    await expect(installer.install(name)).rejects.toThrow(/unsafe or invalid tarball/);
    expect(existsSync(pluginsDir) ? readdirSync(pluginsDir) : []).toEqual([]);
    expect(existsSync(join(root, 'evil.js'))).toBe(false);
  })

  it('should refuse a gzip bomb (output cap) and an oversized download', async () => {
    const bomb = gzipSync(Buffer.alloc(40 * 1024 * 1024));
    publish([{ version: '1.0.0', tgz: bomb }]);
    await expect(installer.install(name)).rejects.toThrow(/unpacks too large/);
    publish([{ version: '1.0.0', tgz: Buffer.alloc(npmInstallLimits.maxTarballBytes + 1) }]);
    await expect(installer.install(name)).rejects.toThrow(/response too large/);
  })

  it('should refuse packages that are not valid plugins or don\'t match the registry', async () => {
    publish([{ version: '1.0.0', entries: pluginTarEntries({ ...pluginPkg('1.0.0'), freeterPlugin: false }) }]);
    await expect(installer.install(name)).rejects.toThrow(/not a valid Freeter plugin: "freeterPlugin" must be true/);
    publish([{ version: '1.0.0', entries: pluginTarEntries(pluginPkg('9.9.9')) }]);
    await expect(installer.install(name)).rejects.toThrow(/does not match the registry/);
    publish([{ version: '1.0.0', entries: [{ path: 'package/package.json', data: JSON.stringify(pluginPkg('1.0.0')) }] }]);
    await expect(installer.install(name)).rejects.toThrow(/self-contained bundle/);
    publish([{ version: '1.0.0', entries: [{ path: 'package/index.js', data: 'x' }] }]);
    await expect(installer.install(name)).rejects.toThrow(/no package.json/);
    publish([{ version: '1.0.0', tgz: Buffer.from('not gzip') }]);
    await expect(installer.install(name)).rejects.toThrow(/not a valid gzip/);
    publish([{ version: '1.0.0', tgz: gzipSync(Buffer.from('not a tar')) }]);
    await expect(installer.install(name)).rejects.toThrow(/unsafe or invalid tarball/);
    expect(existsSync(pluginsDir) ? readdirSync(pluginsDir) : []).toEqual([]);
  })

  it('should refuse bad names and versions, unknown packages and tarballs off the registry', async () => {
    await expect(installer.install('../evil')).rejects.toThrow(/invalid npm package name/);
    await expect(installer.install(name, '^1.0.0')).rejects.toThrow(/exact version/);
    await expect(installer.install('freeter-nothing')).rejects.toThrow(/not found/);
    const meta = publish([{ version: '1.0.0' }]);
    (meta.versions['1.0.0'] as { dist: { tarball: string } }).dist.tarball = 'https://evil.example/x.tgz';
    served.set(`${registry}/@acme%2ffreeter-clock`, { status: 200, body: Buffer.from(JSON.stringify(meta)) });
    await expect(installer.install(name)).rejects.toThrow(/not on the registry/);
    expect(requests.some(r => r.config.url.startsWith('https://evil.example'))).toBe(false);
  })

  it('should refuse a package whose typeId is already used, or whose folder exists', async () => {
    const other = join(pluginsDir, 'mine');
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'package.json'), JSON.stringify({ name: 'mine', version: '1.0.0', freeterPlugin: true, freeterWidget: { typeId, name: 'Mine' } }));
    writeFileSync(join(other, 'index.js'), 'x');
    publish([{ version: '1.0.0' }]);
    await expect(installer.install(name)).rejects.toThrow(/already used by the plugin in "mine"/);
    rmSync(other, { recursive: true });
    mkdirSync(join(pluginsDir, '@acme__freeter-clock'));
    await expect(installer.install(name)).rejects.toThrow(/already exists/);
  })
})

describe('PluginInstaller.update() / uninstall()', () => {
  it('should update to the latest version, which needs re-approval', async () => {
    publish([{ version: '1.0.0' }]);
    await installer.install(name);
    await provider.setEnabled(typeId, true, allow);
    expect((await installer.update(typeId)).message).toMatch(/up to date/);

    publish([{ version: '1.0.0' }, { version: '1.1.0', publisher: 'bob' }]);
    const { list, message } = await installer.update(typeId);
    expect(message).toMatch(/Updated @acme\/freeter-clock to 1.1.0/);
    const p = list.find(i => i.manifest?.typeId === typeId)!;
    expect(p.manifest?.version).toBe('1.1.0');
    expect(p.status).toBe('changed');
    expect(p.npm).toMatchObject({ version: '1.1.0', publisher: 'bob' });
    expect(readdirSync(pluginsDir)).toEqual(['@acme__freeter-clock']);
  })

  it('should never downgrade: an older registry latest is refused, naming both versions', async () => {
    publish([{ version: '2.0.0' }]);
    await installer.install(name);
    publish([{ version: '1.5.0' }, { version: '2.0.0' }], '1.5.0');
    await expect(installer.update(typeId)).rejects.toThrow('refusing to downgrade @acme/freeter-clock: the registry\'s latest is 1.5.0, older than the installed 2.0.0');
    expect((await provider.list())[0].manifest?.version).toBe('2.0.0');
  })

  it('should treat a prerelease as older than its release', async () => {
    publish([{ version: '1.0.0' }]);
    await installer.install(name);
    publish([{ version: '1.0.0' }, { version: '1.0.0-beta.3' }], '1.0.0-beta.3');
    await expect(installer.update(typeId)).rejects.toThrow(/latest is 1.0.0-beta.3, older than the installed 1.0.0/);
  })

  it('should update to an explicit newer version (also above latest), and refuse an explicit older one before downloading', async () => {
    publish([{ version: '1.0.0' }]);
    await installer.install(name);
    publish([{ version: '1.0.0' }, { version: '2.0.0-beta.1' }], '1.0.0');
    const { list } = await installer.update(typeId, '2.0.0-beta.1');
    expect(list[0].manifest?.version).toBe('2.0.0-beta.1');
    // latest (1.0.0) is now below the installed beta: Update without a version refuses
    await expect(installer.update(typeId)).rejects.toThrow(/latest is 1.0.0, older than the installed 2.0.0-beta.1/);
    const before = requests.length;
    await expect(installer.update(typeId, '1.0.0')).rejects.toThrow('refusing to downgrade @acme/freeter-clock: 1.0.0 is older than the installed 2.0.0-beta.1');
    expect(requests.length).toBe(before);
    await expect(installer.update(typeId, '^3')).rejects.toThrow(/exact version/);
  })

  it('should refuse different contents for the installed version', async () => {
    publish([{ version: '1.0.0' }]);
    await installer.install(name);
    publish([{ version: '1.0.0', entries: pluginTarEntries(pluginPkg('1.0.0'), 'other code') }]);
    await expect(installer.update(typeId)).rejects.toThrow(/different contents for @acme\/freeter-clock 1.0.0/);
  })

  it('should flag a publisher change until the user approves the new code', async () => {
    publish([{ version: '1.0.0', publisher: 'alice' }]);
    await installer.install(name);
    await provider.setEnabled(typeId, true, allow);
    publish([{ version: '1.0.0' }, { version: '1.1.0', publisher: 'mallory' }]);
    const res = await installer.update(typeId);
    expect(res.message).toMatch(/Publisher changed from alice to mallory: this can mean the package was taken over/);
    expect(res.list[0].npm).toMatchObject({ publisher: 'mallory', previousPublisher: 'alice' });
    expect(logs.join()).toMatch(/publisher mallory, was alice/);
    // a further update before approval keeps comparing with alice (the approved publisher)
    publish([{ version: '1.0.0' }, { version: '1.1.0', publisher: 'mallory' }, { version: '1.2.0', publisher: 'mallory' }]);
    expect((await installer.update(typeId)).list[0].npm).toMatchObject({ publisher: 'mallory', previousPublisher: 'alice' });
    // declining keeps the flag; approving clears it
    await provider.setEnabled(typeId, true, deny);
    expect((await provider.list())[0].npm?.previousPublisher).toBe('alice');
    await provider.setEnabled(typeId, true, allow);
    expect((await provider.list())[0].npm?.previousPublisher).toBeUndefined();
    // same publisher afterwards: no flag
    publish([{ version: '1.2.0', publisher: 'mallory' }, { version: '1.3.0', publisher: 'mallory' }]);
    const r2 = await installer.update(typeId);
    expect(r2.message).not.toMatch(/Publisher changed/);
    expect(r2.list[0].npm?.previousPublisher).toBeUndefined();
  })

  it('should clear the flag when an update returns to the approved publisher', async () => {
    publish([{ version: '1.0.0', publisher: 'alice' }]);
    await installer.install(name);
    publish([{ version: '1.0.0' }, { version: '1.1.0', publisher: 'mallory' }]);
    await installer.update(typeId);
    publish([{ version: '1.1.0', publisher: 'mallory' }, { version: '1.2.0', publisher: 'alice' }]);
    expect((await installer.update(typeId)).list[0].npm?.previousPublisher).toBeUndefined();
  })

  it('should refuse an update that changes the typeId, keeping the installed version', async () => {
    publish([{ version: '1.0.0' }]);
    await installer.install(name);
    const v2 = pluginPkg('2.0.0');
    v2.freeterWidget = { ...v2.freeterWidget, typeId: 'com.acme.other' };
    publish([{ version: '1.0.0' }, { version: '2.0.0', entries: pluginTarEntries(v2) }]);
    await expect(installer.update(typeId)).rejects.toThrow(/changes the widget type id/);
    expect((await provider.list())[0].manifest?.version).toBe('1.0.0');
  })

  it('should uninstall after confirmation: folder, approval and install record go', async () => {
    publish([{ version: '1.0.0' }]);
    await installer.install(name);
    await provider.setEnabled(typeId, true, allow);
    expect((await installer.uninstall(typeId, deny)).list).toHaveLength(1);
    const { list, message } = await installer.uninstall(typeId, allow);
    expect(message).toMatch(/Uninstalled/);
    expect(list).toEqual([]);
    expect(readdirSync(pluginsDir)).toEqual([]);
    expect(JSON.parse(readFileSync(approvalsFilePath, 'utf8')).approved).toEqual({});
    expect(JSON.parse(readFileSync(installsFilePath, 'utf8')).installs).toEqual({});
  })

  it('should only update or uninstall plugins installed from npm', async () => {
    const d = join(pluginsDir, 'hand-made');
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'hand-made', version: '1.0.0', freeterPlugin: true, freeterWidget: { typeId: 'com.me.hand', name: 'H' } }));
    writeFileSync(join(d, 'index.js'), 'x');
    await expect(installer.update('com.me.hand')).rejects.toThrow(/only plugins installed from npm/);
    await expect(installer.uninstall('com.me.hand', allow)).rejects.toThrow(/only plugins installed from npm/);
    expect(existsSync(d)).toBe(true);
    await expect(installer.uninstall('com.nothing.here', allow)).rejects.toThrow(/not found/);
  })

  it('should drop the npm label when the folder no longer holds that package', async () => {
    publish([{ version: '1.0.0' }]);
    await installer.install(name);
    const pkgPath = join(pluginsDir, '@acme__freeter-clock', 'package.json');
    writeFileSync(pkgPath, JSON.stringify({ ...JSON.parse(readFileSync(pkgPath, 'utf8')), name: 'swapped' }));
    expect((await provider.list())[0].npm).toBeUndefined();
  })

  it('should clean up staging and backup dirs left by an interrupted install', async () => {
    mkdirSync(join(pluginsDir, '.staging-abc'), { recursive: true });
    mkdirSync(join(pluginsDir, '.old-12'), { recursive: true });
    mkdirSync(join(pluginsDir, '.keep'), { recursive: true });
    await installer.cleanup();
    expect(readdirSync(pluginsDir)).toEqual(['.keep']);
  })
})

describe('tarball helper sanity', () => {
  it('should produce archives the system tar layout expects (512-byte blocks)', () => {
    expect(makeTar([{ path: 'package/a', data: 'x' }]).length % 512).toBe(0);
  })
})
