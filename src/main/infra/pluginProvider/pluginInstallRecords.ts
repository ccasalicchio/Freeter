/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { PluginNpmInfo, PluginNpmProvenance } from '@common/base/plugin';

/*
 * Where npm-installed plugins came from, by plugin directory name. Kept in
 * userData next to plugin-approvals.json (main-owned, outside the data dir),
 * so profile imports, backups and MCP writes can't forge an origin. Display
 * only: what runs is still decided by the approval hash.
 */

export interface PluginInstallRecords {
  version: 1;
  installs: Record<string, PluginNpmInfo>;
}

function readSignature(v: unknown): PluginNpmInfo['signature'] | undefined {
  const keyids = (v as { keyids?: unknown } | null)?.keyids;
  return Array.isArray(keyids) && keyids.length > 0 && keyids.length <= 8 && keyids.every(k => typeof k === 'string' && k.length <= 200)
    ? { keyids: keyids as string[] }
    : undefined;
}

const str = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;

function readProvenance(v: unknown): PluginNpmProvenance | undefined {
  const p = v as Record<string, unknown> | null;
  if (!p || typeof p !== 'object') {
    return undefined;
  }
  if (p.status === 'none' || p.status === 'unavailable' || p.status === 'mismatch') {
    return { status: p.status };
  }
  if (p.status === 'claim' && str(p.builder, 100) && str(p.repository, 300) && typeof p.commit === 'string' && /^[0-9a-f]{40}$/.test(p.commit)) {
    return {
      status: 'claim', builder: p.builder as string, repository: p.repository as string, commit: p.commit,
      ...(str(p.workflow, 200) ? { workflow: p.workflow as string } : {}),
    };
  }
  return undefined;
}

export async function readInstallRecords(filePath: string): Promise<PluginInstallRecords> {
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, 'utf-8'));
    if (parsed && parsed.version === 1 && typeof parsed.installs === 'object' && parsed.installs !== null) {
      const installs: Record<string, PluginNpmInfo> = {};
      for (const [dir, r] of Object.entries(parsed.installs as Record<string, Partial<PluginNpmInfo>>)) {
        if (r && typeof r.name === 'string' && typeof r.version === 'string' && typeof r.integrity === 'string') {
          installs[dir] = {
            name: r.name, version: r.version, integrity: r.integrity, publisher: typeof r.publisher === 'string' ? r.publisher : '',
            ...(typeof r.previousPublisher === 'string' ? { previousPublisher: r.previousPublisher } : {}),
            ...(readSignature(r.signature) ? { signature: readSignature(r.signature)! } : {}),
            ...(readProvenance(r.provenance) ? { provenance: readProvenance(r.provenance)! } : {}),
          };
        }
      }
      return { version: 1, installs };
    }
  } catch {
    // missing or malformed: no npm installs recorded
  }
  return { version: 1, installs: {} };
}

export async function writeInstallRecords(filePath: string, data: PluginInstallRecords): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmp, filePath);
}
