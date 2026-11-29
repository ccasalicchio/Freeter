/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Tracks downloads started by Webpage widget webviews.
 *
 * Downloads are attributed to a widget by the guest webContents id the widget
 * registered (several widgets can share one session partition). Nothing here
 * is persisted: the list lives for the app session only.
 *
 * Electron types are not imported on purpose: the manager works on the
 * minimal structural interfaces below so that it can be unit-tested.
 */

import { basename } from 'node:path';
import { DownloadInfo, DownloadSavePolicy, DownloadState } from '@common/base/download';
import { resolveInsideDir, sanitizeDownloadFilename, uniqueDownloadName } from '@/base/downloadFilename';

export interface DownloadItemLike {
  on(event: 'updated', listener: (event: unknown, state: 'progressing' | 'interrupted') => void): unknown;
  on(event: 'done', listener: (event: unknown, state: 'completed' | 'cancelled' | 'interrupted') => void): unknown;
  getFilename(): string;
  getTotalBytes(): number;
  getReceivedBytes(): number;
  getSavePath(): string;
  setSavePath(path: string): void;
  setSaveDialogOptions(options: { defaultPath: string }): void;
  cancel(): void;
}

export interface DownloadSessionLike {
  onWillDownload(listener: (item: DownloadItemLike, guestId: number) => void): void;
}

export interface DownloadGuestLike {
  readonly id: number;
  readonly session: DownloadSessionLike;
  /** the identity of the underlying session, to attach to it only once */
  readonly sessionKey: object;
  onDestroyed(listener: () => void): void;
}

export interface DownloadShellLike {
  openPath(path: string): Promise<string>;
  showItemInFolder(path: string): void;
}

export interface DownloadManagerDeps {
  getDownloadsDir: () => string;
  pathExists: (path: string) => boolean;
  shell: DownloadShellLike;
  /** pushes a changed download to the renderer */
  emit: (info: DownloadInfo) => void;
  newId: () => string;
  now: () => number;
}

interface Entry {
  info: DownloadInfo;
  /** known to main only; never sent to the renderer */
  savePath: string;
  item: DownloadItemLike | null;
  lastEmit: number;
}

const maxRecords = 100;
const progressEmitIntervalMs = 250;

export function createDownloadManager({ getDownloadsDir, pathExists, shell, emit, newId, now }: DownloadManagerDeps) {
  const guests = new Map<number, { widgetId: string; policy: DownloadSavePolicy }>();
  const attachedSessions = new WeakSet<object>();
  const records = new Map<string, Entry>();

  function publish(rec: Entry, force: boolean) {
    const t = now();
    if (!force && t - rec.lastEmit < progressEmitIntervalMs) {
      return;
    }
    rec.lastEmit = t;
    emit(rec.info);
  }

  function update(rec: Entry, patch: Partial<Pick<DownloadInfo, 'filename' | 'totalBytes' | 'receivedBytes' | 'state'>>, force: boolean) {
    const prev = rec.info;
    rec.info = { ...prev, ...patch };
    publish(rec, force || (patch.state !== undefined && patch.state !== prev.state));
  }

  function prune() {
    for (const [id, rec] of records) {
      if (records.size <= maxRecords) {
        return;
      }
      if (rec.info.state !== 'progressing') {
        records.delete(id);
      }
    }
  }

  function handleWillDownload(item: DownloadItemLike, guestId: number) {
    const guest = guests.get(guestId);
    if (!guest) {
      // not one of our widgets: leave Electron's default (a save dialog)
      return;
    }
    const downloadsDir = getDownloadsDir();
    const suggested = sanitizeDownloadFilename(item.getFilename());

    const rec: Entry = {
      info: {
        id: newId(),
        widgetId: guest.widgetId,
        filename: suggested,
        totalBytes: Math.max(0, item.getTotalBytes()),
        receivedBytes: 0,
        state: 'progressing'
      },
      savePath: '',
      item,
      lastEmit: 0
    };
    records.set(rec.info.id, rec);
    prune();

    let rejected = false;
    if (guest.policy === 'downloads') {
      // handlers must set the path synchronously, otherwise Electron shows its dialog
      const name = uniqueDownloadName(suggested, n => {
        const p = resolveInsideDir(downloadsDir, n);
        return p === null || pathExists(p);
      });
      const target = resolveInsideDir(downloadsDir, name);
      if (target) {
        item.setSavePath(target);
        rec.savePath = target;
      } else {
        rejected = true;
        item.cancel();
      }
    } else {
      // Electron shows its own save dialog; the user picks the final path.
      // Only the *suggestion* is controlled by the page, and it is sanitized.
      const suggestedPath = resolveInsideDir(downloadsDir, suggested);
      if (suggestedPath) {
        item.setSaveDialogOptions({ defaultPath: suggestedPath });
      }
    }

    const syncPath = () => {
      const p = item.getSavePath();
      if (p) {
        rec.savePath = p;
        const name = basename(p);
        if (name && name !== rec.info.filename) {
          rec.info = { ...rec.info, filename: name };
        }
      }
    };

    item.on('updated', (_e, state) => {
      syncPath();
      const newState: DownloadState = state === 'interrupted' ? 'interrupted' : 'progressing';
      update(rec, {
        totalBytes: Math.max(0, item.getTotalBytes()),
        receivedBytes: item.getReceivedBytes(),
        state: newState
      }, false);
    });
    item.on('done', (_e, state) => {
      syncPath();
      rec.item = null;
      update(rec, {
        totalBytes: Math.max(0, item.getTotalBytes()),
        receivedBytes: item.getReceivedBytes(),
        state
      }, true);
    });

    if (rejected) {
      rec.item = null;
      update(rec, { state: 'cancelled' }, true);
    } else {
      publish(rec, true);
    }
  }

  return {
    /** Starts handling downloads of a widget's webview (idempotent; re-registering updates the policy). */
    registerGuest(guest: DownloadGuestLike, widgetId: string, policy: DownloadSavePolicy) {
      const isNew = !guests.has(guest.id);
      guests.set(guest.id, { widgetId, policy });
      if (isNew) {
        guest.onDestroyed(() => guests.delete(guest.id));
      }
      if (!attachedSessions.has(guest.sessionKey)) {
        attachedSessions.add(guest.sessionKey);
        guest.session.onWillDownload(handleWillDownload);
      }
    },

    list(widgetId: string): DownloadInfo[] {
      return [...records.values()].filter(r => r.info.widgetId === widgetId).map(r => r.info);
    },

    cancel(id: string) {
      const rec = records.get(id);
      if (rec?.item) {
        rec.item.cancel();
      }
    },

    /** Opens a completed download with the OS default app. Only ever the path main recorded. Returns '' or an error text. */
    async open(id: string): Promise<string> {
      const rec = records.get(id);
      if (!rec || rec.info.state !== 'completed' || !rec.savePath) {
        return 'The file is not available.';
      }
      return shell.openPath(rec.savePath);
    },

    showInFolder(id: string): boolean {
      const rec = records.get(id);
      if (!rec || rec.info.state !== 'completed' || !rec.savePath) {
        return false;
      }
      shell.showItemInFolder(rec.savePath);
      return true;
    },

    /** Removes finished downloads of the widget from the list. */
    clearFinished(widgetId: string) {
      for (const [id, rec] of records) {
        if (rec.info.widgetId === widgetId && rec.info.state !== 'progressing') {
          records.delete(id);
        }
      }
    }
  };
}

export type DownloadManager = ReturnType<typeof createDownloadManager>;
