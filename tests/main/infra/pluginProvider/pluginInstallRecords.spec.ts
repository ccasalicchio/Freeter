/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readInstallRecords, writeInstallRecords } from '@/infra/pluginProvider/pluginInstallRecords';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'freeter-recs-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('plugin install records', () => {
  const base = { name: 'x', version: '1.0.0', publisher: 'alice', integrity: 'sha512-x' };

  it('should round-trip the verified signature and the provenance claim', async () => {
    const f = join(dir, 'installs.json');
    const rec = { ...base, signature: { keyids: ['SHA256:k'] }, provenance: { status: 'claim' as const, builder: 'GitHub Actions', repository: 'https://github.com/a/b', commit: 'f'.repeat(40), workflow: 'w.yml' } };
    await writeInstallRecords(f, { version: 1, installs: { x: rec } });
    expect((await readInstallRecords(f)).installs.x).toEqual(rec);
  })

  it('should read records written before signatures and provenance existed', async () => {
    const f = join(dir, 'installs.json');
    writeFileSync(f, JSON.stringify({ version: 1, installs: { x: base } }));
    expect((await readInstallRecords(f)).installs.x).toEqual(base);
  })

  it('should drop malformed signature and provenance fields', async () => {
    const f = join(dir, 'installs.json');
    writeFileSync(f, JSON.stringify({ version: 1, installs: {
      a: { ...base, signature: { keyids: [] }, provenance: { status: 'claim', builder: 'x', repository: 'r', commit: 'main' } },
      b: { ...base, signature: 'yes', provenance: { status: 'verified' } },
      c: { ...base, provenance: { status: 'none' } },
    } }));
    const { installs } = await readInstallRecords(f);
    expect(installs.a).toEqual(base);
    expect(installs.b).toEqual(base);
    expect(installs.c).toEqual({ ...base, provenance: { status: 'none' } });
  })
})
