import { DataStorage } from '@common/application/interfaces/dataStorage';
import { ObjectManager } from '@common/base/objectManager';
import { randomUUID } from 'node:crypto';
import { convertFreeter1Data, isFreeter1Data } from '@/application/useCases/profile/freeter1Converter';
import { isFreeter1Resync, resyncFreeter1Data, Freeter1ResyncStats } from '@/application/useCases/profile/freeter1Resync';
import { sanitizeAppStateForExport } from '@/base/secretSettings';

interface WidgetDataBackup {
  [key: string]: string;
}

interface WidgetBackup {
  id: string;
  data: WidgetDataBackup;
}

interface ProfileBackup {
  version: number;
  exportedAt: string;
  freeterVersion: string;
  appSettings: unknown;
  projects: unknown[];
  shelf: unknown;
  widgetsData: WidgetBackup[];
}

async function collectWidgetData(widgetIds: string[], widgetDataStorageManager: ObjectManager<DataStorage>): Promise<WidgetBackup[]> {
  const result: WidgetBackup[] = [];
  for (const id of widgetIds) {
    try {
      const storage = await widgetDataStorageManager.getObject(id);
      const keys = await storage.getKeys();
      const data: WidgetDataBackup = {};
      for (const key of keys) {
        const val = await storage.getText(key);
        if (val !== undefined) {
          data[key] = val;
        }
      }
      if (Object.keys(data).length > 0) {
        result.push({ id, data });
      }
    } catch {
      // skip widgets whose storage can't be read
    }
  }
  return result;
}

// The persisted app state is `{ver, obj}` (stateStorage); older exports used
// `{data}`. Widget data is exported as stored: it is the user's own content
// (notes, to-dos, kanban...), already plaintext on disk, and a backup that
// omits it can't restore anything. Vault entries are safeStorage ciphertext
// and therefore only restorable on the same machine/user.
function extractWidgetIds(appSettingsJson: string): string[] {
  try {
    const parsed = JSON.parse(appSettingsJson);
    const root = parsed?.obj ?? parsed?.data;
    if (!root || typeof root !== 'object') {
      return [];
    }
    const entities = root.entities || root;
    const widgets = entities.widgets || {};
    return Object.keys(widgets);
  } catch {
    return [];
  }
}

/**
 * Builds a full profile backup object (app state + widget data), used by the
 * manual export and the daily / on-close auto-backups. Secrets are sanitized
 * (see sanitizeAppStateForExport); returns null if the app state is missing or
 * can't be parsed.
 */
export async function buildProfileBackup(
  appDataStorage: DataStorage,
  widgetDataStorageManager: ObjectManager<DataStorage>
): Promise<ProfileBackup | null> {
  const appSettingsJson = await appDataStorage.getText('app');
  if (!appSettingsJson) {
    return null;
  }

  const widgetIds = extractWidgetIds(appSettingsJson);
  const widgetsData = await collectWidgetData(widgetIds, widgetDataStorageManager);

  let parsedAppSettings: unknown;
  try {
    parsedAppSettings = JSON.parse(appSettingsJson);
  } catch {
    // fail closed: never write unparsed (and so unsanitized) state into a backup
    return null;
  }
  // no plaintext secrets in exports/backups; ciphertext is kept but is bound
  // to this machine's OS keychain (non-portable)
  const appSettings = sanitizeAppStateForExport(parsedAppSettings);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    freeterVersion: '3.0.0',
    appSettings,
    projects: [],
    shelf: null,
    widgetsData,
  };
}

export async function exportProfile(
  appDataStorage: DataStorage,
  widgetDataStorageManager: ObjectManager<DataStorage>,
  writeFile: (path: string, data: string) => Promise<void>,
  showSaveDialog: () => Promise<string | undefined>
): Promise<boolean> {
  const backup = await buildProfileBackup(appDataStorage, widgetDataStorageManager);
  if (!backup) {
    return false;
  }

  const filePath = await showSaveDialog();
  if (!filePath) {
    return false;
  }

  await writeFile(filePath, JSON.stringify(backup, null, 2));
  return true;
}

/** what a Freeter 1 import did, for logging/diagnostics */
export interface Freeter1ImportReport {
  mode: 'first-import' | 'resync';
  /** counts of what was converted (first import) or merged (re-sync) */
  stats: Freeter1ResyncStats | { projects: number; workflows: number; widgets: number };
  warnings: string[];
}

export async function importProfile(
  appDataStorage: DataStorage,
  widgetDataStorageManager: ObjectManager<DataStorage>,
  readFile: (path: string) => Promise<string>,
  showOpenDialog: () => Promise<string | undefined>,
  reportFreeter1Import?: (report: Freeter1ImportReport) => void
): Promise<string | undefined> {
  const filePath = await showOpenDialog();
  if (!filePath) {
    return undefined;
  }

  const content = await readFile(filePath);
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return undefined;
  }

  // Freeter 1 data file (.freeterdata): convert to v3 state, merging into
  // the current profile, then let the renderer reload with the result
  if (isFreeter1Data(parsed)) {
    const existingAppJson = await appDataStorage.getText('app');
    // the existing profile already has projects with the incoming names: the
    // user is re-syncing newer v1 data, so update in place instead of appending
    const resync = existingAppJson !== undefined && isFreeter1Resync(parsed, existingAppJson);
    const converted = resync
      ? resyncFreeter1Data(parsed, existingAppJson, randomUUID)
      : convertFreeter1Data(parsed, existingAppJson, randomUUID);
    reportFreeter1Import?.({
      mode: resync ? 'resync' : 'first-import',
      stats: converted.stats,
      warnings: 'warnings' in converted ? converted.warnings : []
    });
    for (const wd of converted.widgetsData) {
      try {
        const storage = await widgetDataStorageManager.getObject(wd.id);
        for (const [key, val] of Object.entries(wd.data)) {
          await storage.setText(key, val);
        }
      } catch {
        // skip widgets whose storage can't be written
      }
    }
    await appDataStorage.setText('app', converted.appJson);
    return converted.appJson;
  }

  const backup = parsed as ProfileBackup;
  if (!backup || backup.version !== 1) {
    return undefined;
  }

  if (backup.widgetsData) {
    for (const wb of backup.widgetsData) {
      try {
        const storage = await widgetDataStorageManager.getObject(wb.id);
        for (const [key, val] of Object.entries(wb.data)) {
          await storage.setText(key, val);
        }
      } catch {
        // skip widgets that can't be written
      }
    }
  }

  if (backup.appSettings) {
    const appJson = typeof backup.appSettings === 'string'
      ? backup.appSettings
      : JSON.stringify(backup.appSettings);
    await appDataStorage.setText('app', appJson);
  }

  return content;
}
