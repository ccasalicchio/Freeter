/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { vi } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createPluginProvider, PluginProvider } from '@/infra/pluginProvider/pluginProvider';

const counterExample = resolve(__dirname, '../../../../packages/create-freeter-plugin/examples/counter');
const counterId = 'io.freeter.example.counter';

let root: string;
let pluginsDir: string;
let approvalsFilePath: string;
let provider: PluginProvider;
const allow = async (_info: unknown) => true;
const deny = async (_info: unknown) => false;

function writePlugin(dir: string, pkg: Record<string, unknown>, code = 'document.body.textContent = "hi";') {
  const d = join(pluginsDir, dir);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'package.json'), JSON.stringify(pkg));
  writeFileSync(join(d, 'index.js'), code);
  return d;
}

function validPkg(typeId: string) {
  return { name: typeId, version: '1.0.0', freeterPlugin: true, freeterWidget: { typeId, name: 'W' } };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'freeter-plugins-spec-'));
  pluginsDir = join(root, 'freeter-data', 'plugins');
  approvalsFilePath = join(root, 'plugin-approvals.json');
  provider = createPluginProvider({ pluginsDir, approvalsFilePath });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('PluginProvider', () => {
  it('should return an empty list when the plugins directory does not exist', async () => {
    expect(await provider.list()).toEqual([]);
    expect(provider.pluginsDir).toBe(pluginsDir);
  })

  it('should list a valid plugin as disabled by default, with its manifest, path and code hash', async () => {
    cpSync(counterExample, join(pluginsDir, 'counter'), { recursive: true });
    const [p] = await provider.list();
    expect(p.status).toBe('disabled');
    expect(p.dir).toBe('counter');
    expect(p.path).toBe(join(pluginsDir, 'counter'));
    expect(p.manifest?.typeId).toBe(counterId);
    expect(p.manifest?.version).toBe('1.0.0');
    expect(p.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await provider.getFrame(counterId)).toBeUndefined();
  })

  it('should list invalid plugin directories with the reason, and skip files and dot-dirs', async () => {
    mkdirSync(join(pluginsDir, 'no-manifest'), { recursive: true });
    mkdirSync(join(pluginsDir, 'bad-json'), { recursive: true });
    writeFileSync(join(pluginsDir, 'bad-json', 'package.json'), '{ nope');
    writePlugin('not-a-plugin', { name: 'x', version: '1.0.0' });
    writePlugin('missing-main', { ...validPkg('com.example.missing'), main: 'dist/none.js' });
    mkdirSync(join(pluginsDir, '.hidden'), { recursive: true });
    writeFileSync(join(pluginsDir, 'stray-file.js'), '');
    const list = await provider.list();
    expect(list.map(p => [p.dir, p.status])).toEqual([
      ['bad-json', 'invalid'], ['missing-main', 'invalid'], ['no-manifest', 'invalid'], ['not-a-plugin', 'invalid'],
    ]);
    expect(list.find(p => p.dir === 'bad-json')?.error).toMatch(/not valid JSON/);
    expect(list.find(p => p.dir === 'missing-main')?.error).toMatch(/missing/);
    expect(list.find(p => p.dir === 'no-manifest')?.error).toMatch(/no package.json/);
    expect(list.find(p => p.dir === 'not-a-plugin')?.error).toMatch(/freeterPlugin/);
  })

  it('should refuse a typeId claimed by two plugins (neither can be enabled)', async () => {
    writePlugin('a', validPkg('com.example.same'));
    writePlugin('b', validPkg('com.example.same'));
    const list = await provider.list();
    expect(list.map(p => p.status)).toEqual(['invalid', 'invalid']);
    expect(list[0].error).toMatch(/more than one plugin/);
    const after = await provider.setEnabled('com.example.same', true, allow);
    expect(after.map(p => p.status)).toEqual(['invalid', 'invalid']);
    expect(existsSync(approvalsFilePath)).toBe(false);
  })

  it('should refuse a main bundle that resolves outside the plugin directory through a symlink', async () => {
    const outside = join(root, 'outside.js');
    writeFileSync(outside, 'alert(1)');
    const d = writePlugin('linked', { ...validPkg('com.example.linked'), main: 'lib/main.js' });
    mkdirSync(join(d, 'lib'));
    try {
      symlinkSync(outside, join(d, 'lib', 'main.js'), 'file');
    } catch {
      return; // creating symlinks needs extra privileges on Windows
    }
    const [p] = await provider.list();
    expect(p.status).toBe('invalid');
    expect(p.error).toMatch(/outside the plugin directory/);
  })

  it('should keep a plugin disabled when the user declines the consent prompt', async () => {
    cpSync(counterExample, join(pluginsDir, 'counter'), { recursive: true });
    const confirm = vi.fn(deny);
    const list = await provider.setEnabled(counterId, true, confirm);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toMatchObject({ dir: 'counter', manifest: { typeId: counterId } });
    expect(list[0].status).toBe('disabled');
    expect(await provider.getFrame(counterId)).toBeUndefined();
  })

  it('should enable a plugin after consent, store its code hash outside the plugins dir, and serve its frame', async () => {
    cpSync(counterExample, join(pluginsDir, 'counter'), { recursive: true });
    const [before] = await provider.list();
    const list = await provider.setEnabled(counterId, true, allow);
    expect(list[0].status).toBe('enabled');
    const approvals = JSON.parse(readFileSync(approvalsFilePath, 'utf8'));
    expect(approvals).toEqual({ version: 1, approved: { [counterId]: { hash: before.hash, dir: 'counter', version: '1.0.0' } } });
    const frame = await provider.getFrame(counterId);
    expect(frame?.html).toContain(readFileSync(join(counterExample, 'index.js'), 'utf8').slice(0, 40));
    // a new provider (app restart) sees the same consent
    expect((await createPluginProvider({ pluginsDir, approvalsFilePath }).list())[0].status).toBe('enabled');
  })

  it('should disable a plugin again when its code changes, until it is re-approved', async () => {
    const d = join(pluginsDir, 'counter');
    cpSync(counterExample, d, { recursive: true });
    await provider.setEnabled(counterId, true, allow);
    writeFileSync(join(d, 'index.js'), readFileSync(join(d, 'index.js'), 'utf8') + '\n// changed');
    const [changed] = await provider.list();
    expect(changed.status).toBe('changed');
    expect(await provider.getFrame(counterId)).toBeUndefined();

    const confirm = vi.fn(allow);
    const [reapproved] = await provider.setEnabled(counterId, true, confirm);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(reapproved.status).toBe('enabled');
    expect(reapproved.hash).toBe(changed.hash);
    expect(JSON.parse(readFileSync(approvalsFilePath, 'utf8')).approved[counterId].hash).toBe(changed.hash);
    expect(await provider.getFrame(counterId)).toBeDefined();
  })

  it('should also treat a manifest change (package.json) as a code change', async () => {
    const d = join(pluginsDir, 'counter');
    cpSync(counterExample, d, { recursive: true });
    await provider.setEnabled(counterId, true, allow);
    const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
    writeFileSync(join(d, 'package.json'), JSON.stringify({ ...pkg, version: '1.0.1' }));
    expect((await provider.list())[0].status).toBe('changed');
  })

  it('should cover the http allowed origins by the approval hash: changing them needs re-approval', async () => {
    const id = 'com.example.net';
    const d = writePlugin('net', { ...validPkg(id), freeterWidget: { typeId: id, name: 'W', http: { allowedOrigins: ['https://api.example.com'] } } });
    expect(await provider.getApprovedHttpOrigins(id)).toBeUndefined();
    await provider.setEnabled(id, true, allow);
    expect(await provider.getApprovedHttpOrigins(id)).toEqual(['https://api.example.com']);
    const before = (await provider.list())[0].hash;
    const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
    pkg.freeterWidget.http.allowedOrigins.push('https://evil.example.com');
    writeFileSync(join(d, 'package.json'), JSON.stringify(pkg));
    const [p] = await provider.list();
    expect(p.hash).not.toBe(before);
    expect(p.status).toBe('changed');
    // the broker gets nothing until the user approves the new origins
    expect(await provider.getApprovedHttpOrigins(id)).toBeUndefined();
    await provider.setEnabled(id, true, allow);
    expect(await provider.getApprovedHttpOrigins(id)).toEqual(['https://api.example.com', 'https://evil.example.com']);
  })

  it('should refuse loopback http origins unless created with the e2e origin policy', async () => {
    const id = 'com.example.lo';
    writePlugin('lo', { ...validPkg(id), freeterWidget: { typeId: id, name: 'W', http: { allowedOrigins: ['http://127.0.0.1:4000'] } } });
    expect((await provider.list())[0].status).toBe('invalid');
    const e2eProvider = createPluginProvider({ pluginsDir, approvalsFilePath, originPolicy: { allowLoopbackHttp: true } });
    expect((await e2eProvider.list())[0].status).toBe('disabled');
  })

  it('should treat a plugin moved to another directory as changed', async () => {
    cpSync(counterExample, join(pluginsDir, 'counter'), { recursive: true });
    await provider.setEnabled(counterId, true, allow);
    rmSync(join(pluginsDir, 'counter'), { recursive: true });
    cpSync(counterExample, join(pluginsDir, 'counter-copy'), { recursive: true });
    expect((await provider.list())[0].status).toBe('changed');
  })

  it('should disable a plugin without asking and forget its approval', async () => {
    cpSync(counterExample, join(pluginsDir, 'counter'), { recursive: true });
    await provider.setEnabled(counterId, true, allow);
    const confirm = vi.fn(allow);
    const [p] = await provider.setEnabled(counterId, false, confirm);
    expect(confirm).not.toHaveBeenCalled();
    expect(p.status).toBe('disabled');
    expect(JSON.parse(readFileSync(approvalsFilePath, 'utf8')).approved).toEqual({});
    expect(await provider.getFrame(counterId)).toBeUndefined();
  })

  it('should ignore a malformed approvals file (nothing enabled)', async () => {
    cpSync(counterExample, join(pluginsDir, 'counter'), { recursive: true });
    writeFileSync(approvalsFilePath, '{"version":1,"approved":{"io.freeter.example.counter":{"hash":5}}}');
    expect((await provider.list())[0].status).toBe('disabled');
    writeFileSync(approvalsFilePath, 'garbage');
    expect((await provider.list())[0].status).toBe('disabled');
  })

  it('should not enable an unknown plugin', async () => {
    const confirm = vi.fn(allow);
    expect(await provider.setEnabled('com.example.nothing', true, confirm)).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
    expect(await provider.getFrame('com.example.nothing')).toBeUndefined();
  })
})
