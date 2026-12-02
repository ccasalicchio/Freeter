/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { ObjectManager } from '@common/base/objectManager';
import { buildProfileBackup } from '@/application/useCases/profile/profile';
import { logToFile } from '@/infra/logger/fileLog';

interface AutoBackupConfig {
  enabled: boolean;
  folder: string;
  onClose: boolean;
}

const checkIntervalMsec = 60 * 60 * 1000; // hourly check
const backupDueMsec = 24 * 60 * 60 * 1000; // daily backups
const markerFile = '.freeter-last-backup';

export interface AutoBackup {
  start: () => void;
  stop: () => void;
  /** returns true if an on-close backup was written */
  runOnCloseIfEnabled: () => Promise<boolean>;
  /**
   * writes a backup now into the configured backup folder, whether or not
   * scheduled backups are enabled (used by the MCP freeter_backup_now tool).
   * With `distinctName`, the file gets a timestamped `-mcp` name that never
   * overwrites an existing file (not the day's backup either) and the daily
   * schedule is left alone.
   */
  runNow: (opts?: { distinctName?: boolean }) => Promise<RunNowResult>;
}

export type RunNowResult =
  | { written: true; fileName: string }
  | { written: false; reason: 'no-folder' | 'no-state' | 'failed' };

export function createAutoBackup(
  appDataStorage: DataStorage,
  widgetDataStorageManager: ObjectManager<DataStorage>
): AutoBackup {
  let timer: NodeJS.Timeout | null = null;

  async function readConfig(): Promise<AutoBackupConfig | null> {
    try {
      const appJson = await appDataStorage.getText('app');
      if (!appJson) {
        return null;
      }
      const cfg = JSON.parse(appJson)?.obj?.ui?.appConfig?.autoBackup;
      if (cfg && typeof cfg === 'object' && typeof cfg.folder === 'string') {
        return { enabled: !!cfg.enabled, folder: cfg.folder, onClose: !!cfg.onClose };
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * returns the written file name, or null when there is no state to back up.
   * The day's file is overwritten; a `distinct` backup gets its own new file
   * (and doesn't count as the day's backup for the schedule).
   */
  async function writeBackup(folder: string, distinct = false): Promise<string | null> {
    const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);
    if (!backup) {
      return null;
    }
    await fs.mkdir(folder, { recursive: true });
    const text = JSON.stringify(backup, null, 2);
    const iso = new Date().toISOString();
    if (distinct) {
      // e.g. freeter-backup-2026-12-02-183012-mcp.json; never overwrites
      const base = `freeter-backup-${iso.slice(0, 10)}-${iso.slice(11, 19).replace(/:/g, '')}-mcp`;
      for (let n = 1; ; n++) {
        const name = n === 1 ? `${base}.json` : `${base}-${n}.json`;
        try {
          await fs.writeFile(join(folder, name), text, { encoding: 'utf-8', flag: 'wx' });
          logToFile('info', `backup written: ${name}`);
          return name;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'EEXIST' || n >= 100) {
            throw err;
          }
        }
      }
    }
    const name = `freeter-backup-${iso.slice(0, 10)}.json`;
    await fs.writeFile(join(folder, name), text, 'utf-8');
    await fs.writeFile(join(folder, markerFile), iso, 'utf-8');
    logToFile('info', `auto-backup written: ${name}`);
    return name;
  }

  async function isDue(folder: string): Promise<boolean> {
    try {
      const stat = await fs.stat(join(folder, markerFile));
      return Date.now() - stat.mtimeMs > backupDueMsec;
    } catch {
      return true; // no marker yet
    }
  }

  async function checkAndRun(): Promise<void> {
    try {
      const cfg = await readConfig();
      if (cfg?.enabled && cfg.folder && await isDue(cfg.folder)) {
        await writeBackup(cfg.folder);
      }
    } catch (err) {
      logToFile('warn', `auto-backup failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    start: () => {
      if (!timer) {
        // first check shortly after startup, then hourly
        setTimeout(checkAndRun, 30_000);
        timer = setInterval(checkAndRun, checkIntervalMsec);
      }
    },
    stop: () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
    runOnCloseIfEnabled: async () => {
      try {
        const cfg = await readConfig();
        if (cfg?.enabled && cfg.onClose && cfg.folder) {
          await writeBackup(cfg.folder);
          return true;
        }
      } catch (err) {
        logToFile('warn', `on-close backup failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return false;
    },
    runNow: async (opts = {}) => {
      try {
        const cfg = await readConfig();
        if (!cfg?.folder) {
          return { written: false, reason: 'no-folder' };
        }
        const fileName = await writeBackup(cfg.folder, opts.distinctName === true);
        return fileName ? { written: true, fileName } : { written: false, reason: 'no-state' };
      } catch (err) {
        logToFile('warn', `on-demand backup failed: ${err instanceof Error ? err.message : String(err)}`);
        return { written: false, reason: 'failed' };
      }
    }
  }
}
