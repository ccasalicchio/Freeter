/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { PluginInfo, PluginManifest } from '@common/base/plugin';
import { parsePluginManifest } from '@/infra/pluginProvider/pluginManifest';
import { buildPluginFrame, PluginFrame } from '@/infra/pluginProvider/pluginFrame';
import { PluginOriginPolicy } from '@/infra/pluginProvider/pluginHttp';
import { readInstallRecords, writeInstallRecords } from '@/infra/pluginProvider/pluginInstallRecords';

/** max size of a plugin's main bundle */
export const maxPluginMainBytes = 2 * 1024 * 1024;
/** max number of plugin directories scanned */
export const maxPluginDirs = 100;

/** a plugin directory name: no dot-dirs, separators or odd characters */
const rePluginDirName = /^[A-Za-z0-9_@][A-Za-z0-9_.@-]{0,99}$/;

interface Approval {
  hash: string;
  dir: string;
  version: string;
}

interface ApprovalsFile {
  version: 1;
  approved: Record<string, Approval>;
}

export interface PluginProvider {
  /** <freeter data>/plugins */
  readonly pluginsDir: string;
  /** Scans the plugins directory and returns every plugin directory found, with its status. */
  list: () => Promise<PluginInfo[]>;
  /**
   * Enables (after `confirm` resolves true) or disables a plugin. Enabling
   * records the hash of the code as it is on disk now. Returns the new list.
   */
  setEnabled: (typeId: string, enabled: boolean, confirm: (info: PluginInfo & { manifest: PluginManifest }) => Promise<boolean>) => Promise<PluginInfo[]>;
  /**
   * The frame document of an enabled plugin. Re-reads and re-hashes the code
   * on every call: undefined unless it is enabled and unchanged since approval.
   */
  getFrame: (typeId: string) => Promise<PluginFrame | undefined>;
  /**
   * The http allowed origins of an enabled plugin, re-read from its manifest as
   * approved (hash unchanged). undefined unless it is enabled.
   */
  getApprovedHttpOrigins: (typeId: string) => Promise<string[] | undefined>;
}

interface ScannedPlugin {
  info: PluginInfo;
  mainCode?: string;
}

function hashPlugin(pkgText: string, mainCode: string): string {
  return createHash('sha256')
    .update('package.json\0').update(pkgText, 'utf8').update('\0main\0').update(mainCode, 'utf8')
    .digest('hex');
}

/** true when `child` is `parent` or inside it */
function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function createPluginProvider({ pluginsDir, approvalsFilePath, installsFilePath, originPolicy = {} }: {
  pluginsDir: string;
  /** npm install records (see pluginInstallRecords); none when omitted */
  installsFilePath?: string;
  /** e2e mode only: see PluginOriginPolicy */
  originPolicy?: PluginOriginPolicy;
  /** main-owned consent store; kept outside the data dir so profile imports, backups and MCP state writes never carry approvals */
  approvalsFilePath: string;
}): PluginProvider {

  async function readApprovals(): Promise<ApprovalsFile> {
    try {
      const parsed = JSON.parse(await fs.readFile(approvalsFilePath, 'utf-8'));
      if (parsed && parsed.version === 1 && typeof parsed.approved === 'object' && parsed.approved !== null) {
        const approved: Record<string, Approval> = {};
        for (const [id, a] of Object.entries(parsed.approved as Record<string, Partial<Approval>>)) {
          if (a && typeof a.hash === 'string' && typeof a.dir === 'string') {
            approved[id] = { hash: a.hash, dir: a.dir, version: String(a.version ?? '') };
          }
        }
        return { version: 1, approved };
      }
    } catch {
      // missing or malformed: nothing approved
    }
    return { version: 1, approved: {} };
  }

  async function writeApprovals(data: ApprovalsFile): Promise<void> {
    await fs.mkdir(path.dirname(approvalsFilePath), { recursive: true });
    const tmp = `${approvalsFilePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tmp, approvalsFilePath);
  }

  async function scanDir(dir: string): Promise<ScannedPlugin> {
    const dirPath = path.join(pluginsDir, dir);
    const invalid = (error: string, manifest?: PluginManifest): ScannedPlugin => ({ info: { dir, path: dirPath, status: 'invalid', error, manifest } });
    if (!rePluginDirName.test(dir)) {
      return invalid('the directory name has unsupported characters');
    }
    const pkgPath = path.join(dirPath, 'package.json');
    let pkgText: string;
    try {
      const st = await fs.lstat(pkgPath);
      if (!st.isFile()) {
        return invalid('package.json is not a regular file');
      }
      pkgText = await fs.readFile(pkgPath, 'utf-8');
    } catch {
      return invalid('no package.json');
    }
    const res = parsePluginManifest(pkgText, originPolicy);
    if (!res.ok) {
      return invalid(res.error);
    }
    const { manifest } = res;
    // resolve symlinks: the bundle must really live inside the plugin directory
    let mainCode: string;
    try {
      const realDir = await fs.realpath(dirPath);
      const realMain = await fs.realpath(path.join(dirPath, ...manifest.main.split('/')));
      if (!isInside(realDir, realMain)) {
        return invalid('"main" resolves outside the plugin directory', manifest);
      }
      const st = await fs.stat(realMain);
      if (!st.isFile()) {
        return invalid(`"main" (${manifest.main}) is not a file`, manifest);
      }
      if (st.size > maxPluginMainBytes) {
        return invalid(`"main" (${manifest.main}) is larger than ${maxPluginMainBytes / 1024 / 1024} MB`, manifest);
      }
      mainCode = await fs.readFile(realMain, 'utf-8');
    } catch {
      return invalid(`"main" (${manifest.main}) is missing`, manifest);
    }
    return {
      info: { dir, path: dirPath, status: 'disabled', manifest, hash: hashPlugin(pkgText, mainCode) },
      mainCode,
    };
  }

  async function scan(): Promise<ScannedPlugin[]> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(pluginsDir, { withFileTypes: true });
    } catch {
      return []; // the plugins directory doesn't exist yet
    }
    // real directories only (a symlinked plugin dir is skipped), no dot-dirs
    const dirs = entries
      .filter(e => e.isDirectory() && !e.name.startsWith('.'))
      .map(e => e.name)
      .sort()
      .slice(0, maxPluginDirs);
    const scanned = await Promise.all(dirs.map(scanDir));

    // a typeId claimed by two plugins: neither may load
    const byId = new Map<string, number>();
    for (const s of scanned) {
      const id = s.info.manifest?.typeId;
      if (id) {
        byId.set(id, (byId.get(id) ?? 0) + 1);
      }
    }
    const approvals = await readApprovals();
    const installs = installsFilePath ? (await readInstallRecords(installsFilePath)).installs : {};
    const withNpm = scanned.map(s => {
      const rec = Object.prototype.hasOwnProperty.call(installs, s.info.dir) ? installs[s.info.dir] : undefined;
      // only while the folder still holds that package (a hand-replaced folder loses its npm label)
      return rec && s.info.manifest?.name === rec.name ? { ...s, info: { ...s.info, npm: rec } } : s;
    });
    return withNpm.map(s => {
      const { info } = s;
      const id = info.manifest?.typeId;
      if (id && (byId.get(id) ?? 0) > 1) {
        return { info: { ...info, status: 'invalid', error: `typeId "${id}" is used by more than one plugin` } };
      }
      if (info.status === 'invalid' || !id) {
        return s;
      }
      const approval = approvals.approved[id];
      if (approval) {
        const same = approval.hash === info.hash && approval.dir === info.dir;
        return { ...s, info: { ...info, status: same ? 'enabled' : 'changed' } };
      }
      return s;
    });
  }

  return {
    pluginsDir,
    list: async () => (await scan()).map(s => s.info),
    setEnabled: async (typeId, enabled, confirm) => {
      const scanned = await scan();
      const target = scanned.find(s => s.info.manifest?.typeId === typeId && s.info.status !== 'invalid');
      const approvals = await readApprovals();
      if (!enabled) {
        if (approvals.approved[typeId]) {
          delete approvals.approved[typeId];
          await writeApprovals(approvals);
        }
      } else if (target && target.info.manifest && target.info.hash) {
        const { info } = target;
        const manifest = target.info.manifest;
        if (await confirm({ ...info, manifest })) {
          approvals.approved[typeId] = { hash: info.hash as string, dir: info.dir, version: manifest.version };
          await writeApprovals(approvals);
          // the user approved the code of the new publisher: the change is acknowledged
          if (installsFilePath && info.npm?.previousPublisher !== undefined) {
            const recs = await readInstallRecords(installsFilePath);
            if (recs.installs[info.dir]) {
              delete recs.installs[info.dir].previousPublisher;
              await writeInstallRecords(installsFilePath, recs);
            }
          }
        }
      }
      return (await scan()).map(s => s.info);
    },
    getFrame: async (typeId) => {
      const s = (await scan()).find(p => p.info.manifest?.typeId === typeId);
      if (!s || s.info.status !== 'enabled' || s.mainCode === undefined || !s.info.manifest) {
        return undefined;
      }
      return buildPluginFrame(s.mainCode, s.info.manifest.widgetName);
    },
    getApprovedHttpOrigins: async (typeId) => {
      const s = (await scan()).find(p => p.info.manifest?.typeId === typeId);
      if (!s || s.info.status !== 'enabled' || !s.info.manifest) {
        return undefined;
      }
      return [...s.info.manifest.httpAllowedOrigins];
    },
  };
}
