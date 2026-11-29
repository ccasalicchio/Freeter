/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { HttpRequestConfig, HttpRequestOptions, HttpResponse } from '@common/base/http';
import { PluginInfo, PluginManifest } from '@common/base/plugin';
import { PluginProvider, maxPluginMainBytes } from '@/infra/pluginProvider/pluginProvider';
import { parsePluginManifest } from '@/infra/pluginProvider/pluginManifest';
import { PluginOriginPolicy } from '@/infra/pluginProvider/pluginHttp';
import { readTar, tarLimits } from '@/infra/pluginProvider/tarReader';
import {
  compareSemver, isExactSemver, isValidNpmPackageName, npmMetadataUrl, npmPluginDirName, resolveNpmPackage, ResolvedNpmPackage, verifyIntegrity,
} from '@/infra/pluginProvider/npmRegistry';
import { readInstallRecords, writeInstallRecords } from '@/infra/pluginProvider/pluginInstallRecords';

/*
 * "Install from npm" (Settings > Plugins). The flow, in this order:
 * 1. registry metadata from <registry>/<name> (https; a loopback stub only in
 *    e2e mode), validated; the version is the exact one asked for or latest;
 * 2. the tarball, from the registry's own origin, size-capped, no redirects;
 * 3. its sha512 checked against dist.integrity BEFORE it is decompressed;
 * 4. gunzip with an output cap (gzip bombs), then the ustar read in memory
 *    (tarReader refuses links, devices, traversal, odd names, oversize);
 * 5. package.json validated like any plugin; it must match the registry's
 *    name and version; `main` must be in the archive;
 * 6. ONLY package.json and the main bundle are written, into a dot-staging
 *    dir under the plugins dir (the scan skips dot dirs), then renamed into
 *    <plugins>/<safe-name>.
 * No npm lifecycle script ever runs and no dependency is installed: a plugin
 * is one self-contained bundle. The result is a disabled plugin (an update
 * changes the hash, so it needs re-approval); the normal consent applies.
 */

export const npmInstallLimits = {
  maxMetadataBytes: 10 * 1024 * 1024,
  maxTarballBytes: 10 * 1024 * 1024,
  timeoutMs: 60_000,
} as const;

export interface NpmInstallResult {
  list: PluginInfo[];
  message: string;
}

export interface PluginInstaller {
  install: (name: string, version?: string) => Promise<NpmInstallResult>;
  /**
   * Re-downloads an npm-installed plugin: the latest version, or the exact
   * `version` asked for. Never a lower version than the installed one.
   */
  update: (typeId: string, version?: string) => Promise<NpmInstallResult>;
  /** deletes an npm-installed plugin's folder, its approval and its install record (after `confirm`) */
  uninstall: (typeId: string, confirm: (info: PluginInfo & { manifest: PluginManifest }) => Promise<boolean>) => Promise<NpmInstallResult>;
  /** removes staging/backup dot-dirs an interrupted install or update left behind */
  cleanup: () => Promise<void>;
}

export interface PluginInstallerDeps {
  pluginsDir: string;
  installsFilePath: string;
  /** https://registry.npmjs.org, or a loopback stub in e2e mode (see pluginE2eMode) */
  registryUrl: string;
  originPolicy?: PluginOriginPolicy;
  provider: PluginProvider;
  /** the main-process http helper (performHttpRequest) */
  request: (config: HttpRequestConfig, options: HttpRequestOptions) => Promise<HttpResponse>;
  log: (level: 'info' | 'warn', message: string) => void;
  randomId?: () => string;
}

interface Fetched {
  pkg: ResolvedNpmPackage;
  manifest: PluginManifest;
  pkgJson: Buffer;
  main: Buffer;
}

export function createPluginInstaller({
  pluginsDir, installsFilePath, registryUrl, originPolicy = {}, provider, request, log,
  randomId = () => randomBytes(8).toString('hex'),
}: PluginInstallerDeps): PluginInstaller {
  let queue: Promise<unknown> = Promise.resolve();
  /** one install/update/uninstall at a time */
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  }

  async function get(url: string, accept: string, maxBytes: number, binary: boolean): Promise<HttpResponse> {
    const res = await request(
      { url, method: 'GET', headers: { accept }, timeoutMs: npmInstallLimits.timeoutMs, binary },
      { redirect: 'manual', maxResponseBytes: maxBytes }
    );
    if (res.status === 0) {
      throw new Error(`could not reach the registry: ${(res.error ?? 'network error').slice(0, 120)}`);
    }
    if (res.error) {
      throw new Error(res.error);
    }
    return res;
  }

  async function fetchPlugin(name: string, version?: string): Promise<Fetched> {
    const metaRes = await get(npmMetadataUrl(registryUrl, name), 'application/json', npmInstallLimits.maxMetadataBytes, false);
    if (metaRes.status === 404) {
      throw new Error(`package "${name}" not found`);
    }
    if (metaRes.status !== 200) {
      throw new Error(`the registry answered ${metaRes.status}`);
    }
    let meta: unknown;
    try {
      meta = JSON.parse(metaRes.body);
    } catch {
      throw new Error('invalid registry metadata');
    }
    const pkg = resolveNpmPackage(meta, name, registryUrl, version);

    const tgzRes = await get(pkg.tarballUrl, 'application/octet-stream', npmInstallLimits.maxTarballBytes, true);
    if (tgzRes.status !== 200) {
      throw new Error(`the tarball download answered ${tgzRes.status}`);
    }
    const tgz = Buffer.from(tgzRes.bodyBase64 ?? '', 'base64');
    // verified before anything reads the archive
    if (!verifyIntegrity(tgz, pkg.integrity)) {
      log('warn', `plugin npm install ${name}@${pkg.version}: integrity mismatch, refused`);
      throw new Error('integrity check failed: the download does not match the registry\'s sha512');
    }
    let tar: Buffer;
    try {
      tar = gunzipSync(tgz, { maxOutputLength: tarLimits.maxTotalBytes + 1024 * 1024 });
    } catch {
      throw new Error('the tarball is not a valid gzip archive or unpacks too large');
    }
    let files: Map<string, Buffer>;
    try {
      files = readTar(tar);
    } catch (e) {
      throw new Error(`unsafe or invalid tarball: ${(e as Error).message}`);
    }
    const pkgJson = files.get('package.json');
    if (!pkgJson) {
      throw new Error('the package has no package.json');
    }
    const parsed = parsePluginManifest(pkgJson.toString('utf8'), originPolicy);
    if (!parsed.ok) {
      throw new Error(`not a valid Freeter plugin: ${parsed.error}`);
    }
    const { manifest } = parsed;
    if (manifest.name !== pkg.name || manifest.version !== pkg.version) {
      throw new Error('package.json does not match the registry metadata');
    }
    const main = files.get(manifest.main);
    if (!main) {
      throw new Error(`"main" (${manifest.main}) is not in the package: a plugin must ship one self-contained bundle`);
    }
    if (main.length > maxPluginMainBytes) {
      throw new Error(`"main" is larger than ${maxPluginMainBytes / 1024 / 1024} MB`);
    }
    return { pkg, manifest, pkgJson, main };
  }

  /** writes package.json and main only, into a fresh dot-dir under the plugins dir */
  async function stage(f: Fetched): Promise<string> {
    await fs.mkdir(pluginsDir, { recursive: true });
    const staging = path.join(pluginsDir, `.staging-${randomId()}`);
    await fs.mkdir(staging);
    try {
      await fs.writeFile(path.join(staging, 'package.json'), f.pkgJson, { flag: 'wx' });
      const mainPath = path.join(staging, ...f.manifest.main.split('/'));
      await fs.mkdir(path.dirname(mainPath), { recursive: true });
      await fs.writeFile(mainPath, f.main, { flag: 'wx' });
    } catch (e) {
      await fs.rm(staging, { recursive: true, force: true });
      throw e;
    }
    return staging;
  }

  async function exists(p: string): Promise<boolean> {
    try {
      await fs.lstat(p);
      return true;
    } catch {
      return false;
    }
  }

  async function record(dir: string, f: Fetched | undefined, previousPublisher?: string) {
    const recs = await readInstallRecords(installsFilePath);
    if (f) {
      recs.installs[dir] = {
        name: f.pkg.name, version: f.pkg.version, publisher: f.pkg.publisher, integrity: f.pkg.integrity,
        ...(previousPublisher !== undefined ? { previousPublisher } : {}),
      };
    } else {
      delete recs.installs[dir];
    }
    await writeInstallRecords(installsFilePath, recs);
  }

  function checkTypeIdFree(list: PluginInfo[], typeId: string, exceptDir?: string) {
    const other = list.find(p => p.manifest?.typeId === typeId && p.dir !== exceptDir);
    if (other) {
      throw new Error(`the widget type id "${typeId}" is already used by the plugin in "${other.dir}"`);
    }
  }

  function findNpmPlugin(list: PluginInfo[], typeId: string): PluginInfo & { manifest: PluginManifest } {
    const p = list.find(i => i.manifest?.typeId === typeId);
    if (!p || !p.manifest) {
      throw new Error('plugin not found');
    }
    if (!p.npm) {
      throw new Error('only plugins installed from npm can be updated or uninstalled here');
    }
    return p as PluginInfo & { manifest: PluginManifest };
  }

  /** a plugin directory to replace or delete: a real directory (no symlink) directly in the plugins dir */
  async function checkPluginDir(dir: string): Promise<string> {
    const p = path.join(pluginsDir, dir);
    if (path.dirname(p) !== path.resolve(pluginsDir) && path.dirname(p) !== pluginsDir) {
      throw new Error('invalid plugin directory');
    }
    const st = await fs.lstat(p);
    if (!st.isDirectory() || st.isSymbolicLink()) {
      throw new Error('the plugin folder is not a plain directory');
    }
    return p;
  }

  return {
    install: (name, version) => serial(async () => {
      const ver = version?.trim() || undefined;
      if (!isValidNpmPackageName(name)) {
        throw new Error('invalid npm package name');
      }
      if (ver !== undefined && !isExactSemver(ver)) {
        throw new Error('version must be an exact version such as 1.2.3 (or empty for the latest)');
      }
      const dir = npmPluginDirName(name);
      if (!dir) {
        throw new Error('this package name can\'t be used as a plugin folder name');
      }
      const target = path.join(pluginsDir, dir);
      if (await exists(target)) {
        throw new Error(`a plugin folder "${dir}" already exists (use Update for npm-installed plugins)`);
      }
      const f = await fetchPlugin(name, ver);
      checkTypeIdFree(await provider.list(), f.manifest.typeId);
      const staging = await stage(f);
      try {
        await fs.rename(staging, target);
      } catch (e) {
        await fs.rm(staging, { recursive: true, force: true });
        throw e;
      }
      await record(dir, f);
      log('info', `plugin npm install ${name}@${f.pkg.version} (publisher ${f.pkg.publisher || 'unknown'}) -> plugins/${dir}, disabled`);
      return { list: await provider.list(), message: `Installed ${name} ${f.pkg.version}. Enable it to use it.` };
    }),

    update: (typeId, version) => serial(async () => {
      const ver = version?.trim() || undefined;
      if (ver !== undefined && !isExactSemver(ver)) {
        throw new Error('version must be an exact version such as 1.2.3 (or empty for the latest)');
      }
      const current = findNpmPlugin(await provider.list(), typeId);
      const npm = current.npm!;
      if (ver !== undefined && compareSemver(ver, npm.version) < 0) {
        throw new Error(`refusing to downgrade ${npm.name}: ${ver} is older than the installed ${npm.version}`);
      }
      const f = await fetchPlugin(npm.name, ver);
      const cmp = compareSemver(f.pkg.version, npm.version);
      if (cmp < 0) {
        throw new Error(`refusing to downgrade ${npm.name}: the registry's latest is ${f.pkg.version}, older than the installed ${npm.version}`);
      }
      if (cmp === 0) {
        if (f.pkg.integrity === npm.integrity) {
          return { list: await provider.list(), message: `${npm.name} is up to date (${npm.version}).` };
        }
        // npm never lets a version be republished: different bytes for the same version are suspicious
        throw new Error(`the registry lists different contents for ${npm.name} ${npm.version} than were installed: refused`);
      }
      // compared with the publisher of the version the user last approved (sticky until they approve again)
      const approvedPublisher = npm.previousPublisher ?? npm.publisher;
      const publisherChanged = f.pkg.publisher !== approvedPublisher;
      if (f.manifest.typeId !== typeId) {
        throw new Error(`the new version changes the widget type id (to "${f.manifest.typeId}"): uninstall and install it instead`);
      }
      checkTypeIdFree(await provider.list(), typeId, current.dir);
      const target = await checkPluginDir(current.dir);
      const staging = await stage(f);
      const old = path.join(pluginsDir, `.old-${randomId()}`);
      await fs.rename(target, old);
      try {
        await fs.rename(staging, target);
      } catch (e) {
        await fs.rename(old, target).catch(() => undefined);
        await fs.rm(staging, { recursive: true, force: true });
        throw e;
      }
      await fs.rm(old, { recursive: true, force: true });
      await record(current.dir, f, publisherChanged ? approvedPublisher : undefined);
      const changeNote = publisherChanged
        ? ` Publisher changed from ${approvedPublisher || 'unknown'} to ${f.pkg.publisher || 'unknown'}: this can mean the package was taken over.`
        : '';
      log(publisherChanged ? 'warn' : 'info', `plugin npm update ${npm.name} ${npm.version} -> ${f.pkg.version} (publisher ${f.pkg.publisher || 'unknown'}`
        + `${publisherChanged ? `, was ${approvedPublisher || 'unknown'}` : ''}); needs re-approval`);
      return { list: await provider.list(), message: `Updated ${npm.name} to ${f.pkg.version}. Review it and enable it again.${changeNote}` };
    }),

    uninstall: (typeId, confirm) => serial(async () => {
      const current = findNpmPlugin(await provider.list(), typeId);
      if (!await confirm(current)) {
        return { list: await provider.list(), message: '' };
      }
      const target = await checkPluginDir(current.dir);
      // forget the approval first: the code must never run again, even if the delete fails half-way
      await provider.setEnabled(typeId, false, async () => false);
      await fs.rm(target, { recursive: true, force: true });
      await record(current.dir, undefined);
      log('info', `plugin npm uninstall ${current.npm!.name} (plugins/${current.dir})`);
      return { list: await provider.list(), message: `Uninstalled ${current.npm!.name}.` };
    }),

    cleanup: () => serial(async () => {
      let names: string[];
      try {
        names = await fs.readdir(pluginsDir);
      } catch {
        return;
      }
      await Promise.all(names.filter(n => /^\.(staging|old)-[0-9a-f]{1,32}$/.test(n))
        .map(n => fs.rm(path.join(pluginsDir, n), { recursive: true, force: true }).catch(() => undefined)));
    }),
  };
}
