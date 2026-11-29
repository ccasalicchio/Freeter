/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { EventEmitter } from 'node:events';
import { join, resolve } from 'node:path';
import { createDownloadManager, DownloadGuestLike, DownloadItemLike, DownloadManagerDeps } from '@/application/downloads/downloadManager';
import { DownloadInfo, DownloadSavePolicy } from '@common/base/download';

class MockItem extends EventEmitter {
  savePath = '';
  received = 0;
  constructor(public filename: string, public total = 1000) { super(); }
  getFilename() { return this.filename; }
  getTotalBytes() { return this.total; }
  getReceivedBytes() { return this.received; }
  getSavePath() { return this.savePath; }
  setSavePath = jest.fn((p: string) => { this.savePath = p; });
  setSaveDialogOptions = jest.fn();
  cancel = jest.fn(() => { this.emit('done', {}, 'cancelled'); });
  progress(received: number, state: 'progressing' | 'interrupted' = 'progressing') {
    this.received = received;
    this.emit('updated', {}, state);
  }
  finish(state: 'completed' | 'cancelled' | 'interrupted') {
    if (state === 'completed') { this.received = this.total; }
    this.emit('done', {}, state);
  }
}

const downloadsDir = resolve('user', 'Downloads');

function setup(opts: { existing?: string[] } = {}) {
  const emitted: DownloadInfo[] = [];
  let clock = 0;
  let idCounter = 0;
  let willDownload: (item: DownloadItemLike, guestId: number) => void = () => { throw new Error('not attached'); };
  const sessionAttach = jest.fn((l: typeof willDownload) => { willDownload = l; });
  const sessionKey = {};
  const destroyListeners: Array<() => void> = [];
  const shell = {
    openPath: jest.fn(async () => ''),
    showItemInFolder: jest.fn()
  };
  const deps: DownloadManagerDeps = {
    getDownloadsDir: () => downloadsDir,
    pathExists: p => (opts.existing || []).includes(p),
    shell,
    emit: info => emitted.push(info),
    newId: () => `id${++idCounter}`,
    now: () => clock
  };
  const manager = createDownloadManager(deps);
  const guest = (id: number): DownloadGuestLike => ({
    id,
    sessionKey,
    session: { onWillDownload: sessionAttach },
    onDestroyed: l => { destroyListeners.push(l); }
  });
  const start = (item: MockItem, guestId: number) => willDownload(item as unknown as DownloadItemLike, guestId);
  return {
    manager, emitted, shell, guest, start, sessionAttach, destroyListeners,
    advance: (ms: number) => { clock += ms; },
    register: (id: number, widgetId: string, policy: DownloadSavePolicy = 'ask') => manager.registerGuest(guest(id), widgetId, policy)
  };
}

describe('downloadManager', () => {
  describe('registerGuest()', () => {
    it('should attach to a session only once, however many guests share it', () => {
      const { register, sessionAttach } = setup();
      register(1, 'w1');
      register(2, 'w2');
      register(1, 'w1', 'downloads');
      expect(sessionAttach).toHaveBeenCalledTimes(1);
    })
    it('should forget a guest when it is destroyed and leave its downloads to the default handler', () => {
      const { register, start, destroyListeners, emitted } = setup();
      register(1, 'w1');
      destroyListeners.forEach(l => l());
      const item = new MockItem('a.txt');
      start(item, 1);
      expect(emitted).toEqual([]);
      expect(item.setSaveDialogOptions).not.toHaveBeenCalled();
      expect(item.setSavePath).not.toHaveBeenCalled();
    })
  })

  describe('will-download of an unregistered webContents', () => {
    it('should be ignored (Electron default dialog)', () => {
      const { register, start, emitted, manager } = setup();
      register(1, 'w1');
      const item = new MockItem('a.txt');
      start(item, 99);
      expect(emitted).toEqual([]);
      expect(item.setSavePath).not.toHaveBeenCalled();
      expect(manager.list('w1')).toEqual([]);
    })
  })

  describe('"ask" policy', () => {
    it('should leave the path to the save dialog, suggesting a sanitized name in the Downloads folder', () => {
      const { register, start } = setup();
      register(1, 'w1', 'ask');
      const item = new MockItem('../../evil.exe');
      start(item, 1);
      expect(item.setSavePath).not.toHaveBeenCalled();
      expect(item.setSaveDialogOptions).toHaveBeenCalledWith({ defaultPath: join(downloadsDir, 'evil.exe') });
    })
    it('should show the name of the file the user picked', () => {
      const { register, start, manager } = setup();
      register(1, 'w1', 'ask');
      const item = new MockItem('suggested.txt');
      start(item, 1);
      item.savePath = join('picked', 'dir', 'chosen name.txt');
      item.progress(10);
      expect(manager.list('w1')[0].filename).toBe('chosen name.txt');
    })
    it('should report a cancelled save dialog as cancelled', () => {
      const { register, start, manager } = setup();
      register(1, 'w1', 'ask');
      const item = new MockItem('a.txt');
      start(item, 1);
      item.finish('cancelled');
      expect(manager.list('w1')[0].state).toBe('cancelled');
    })
  })

  describe('"downloads" policy', () => {
    it('should save into the Downloads folder under the sanitized name', () => {
      const { register, start } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('..\\..\\Startup\\run.bat');
      start(item, 1);
      expect(item.setSavePath).toHaveBeenCalledWith(join(downloadsDir, 'run.bat'));
      expect(item.setSaveDialogOptions).not.toHaveBeenCalled();
    })
    it('should never overwrite an existing file', () => {
      const { register, start } = setup({ existing: [join(downloadsDir, 'a.txt'), join(downloadsDir, 'a (1).txt')] });
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      expect(item.setSavePath).toHaveBeenCalledWith(join(downloadsDir, 'a (2).txt'));
    })
    it.each(['CON', 'nul.txt', '..', '/', 'a\u0000b'])('should only ever write a safe direct child of Downloads for hostile name %j', (hostile) => {
      const { register, start } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem(hostile);
      start(item, 1);
      expect(item.setSavePath).toHaveBeenCalledTimes(1);
      const path = (item.setSavePath.mock.calls[0] as unknown as [string])[0];
      expect(resolve(path, '..')).toBe(downloadsDir);
    })
  })

  describe('state transitions', () => {
    it('should go progressing -> completed, pushing each change', () => {
      const { register, start, emitted, advance } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt', 1000);
      start(item, 1);
      expect(emitted.at(-1)).toEqual({ id: 'id1', widgetId: 'w1', filename: 'a.txt', totalBytes: 1000, receivedBytes: 0, state: 'progressing' });
      advance(300);
      item.progress(400);
      expect(emitted.at(-1)).toMatchObject({ receivedBytes: 400, state: 'progressing' });
      item.finish('completed');
      expect(emitted.at(-1)).toMatchObject({ receivedBytes: 1000, state: 'completed' });
    })
    it('should go progressing -> cancelled when the user cancels', () => {
      const { register, start, emitted, manager } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      manager.cancel('id1');
      expect(item.cancel).toHaveBeenCalledTimes(1);
      expect(emitted.at(-1)).toMatchObject({ state: 'cancelled' });
    })
    it('should go progressing -> interrupted', () => {
      const { register, start, emitted, advance } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      advance(300);
      item.progress(100, 'interrupted');
      expect(emitted.at(-1)).toMatchObject({ state: 'interrupted' });
      item.finish('interrupted');
      expect(emitted.at(-1)).toMatchObject({ state: 'interrupted' });
    })
    it('should throttle progress pushes but never swallow a state change', () => {
      const { register, start, emitted, advance } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      const before = emitted.length;
      advance(10);
      item.progress(100);
      item.progress(200);
      expect(emitted.length).toBe(before);
      item.finish('completed');
      expect(emitted.length).toBe(before + 1);
    })
    it('should not cancel a finished download', () => {
      const { register, start, manager } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      item.finish('completed');
      item.cancel.mockClear();
      manager.cancel('id1');
      expect(item.cancel).not.toHaveBeenCalled();
    })
    it('should keep the size as 0 when it is unknown', () => {
      const { register, start, emitted } = setup();
      register(1, 'w1', 'downloads');
      start(new MockItem('a.txt', -1), 1);
      expect(emitted.at(-1)?.totalBytes).toBe(0);
    })
  })

  describe('payloads', () => {
    it('should not leak the file path to the renderer', () => {
      const { register, start, emitted, manager } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      item.finish('completed');
      for (const info of [...emitted, ...manager.list('w1')]) {
        expect(Object.keys(info).sort()).toEqual(['filename', 'id', 'receivedBytes', 'state', 'totalBytes', 'widgetId']);
        expect(JSON.stringify(info)).not.toContain(downloadsDir);
      }
    })
    it('should list downloads per widget, even when widgets share a session', () => {
      const { register, start, manager } = setup();
      register(1, 'w1', 'downloads');
      register(2, 'w2', 'downloads');
      start(new MockItem('one.txt'), 1);
      start(new MockItem('two.txt'), 2);
      expect(manager.list('w1').map(d => d.filename)).toEqual(['one.txt']);
      expect(manager.list('w2').map(d => d.filename)).toEqual(['two.txt']);
    })
  })

  describe('open() / showInFolder()', () => {
    it('should open only the path main recorded, once the download completed', async () => {
      const { register, start, manager, shell } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      item.finish('completed');
      expect(await manager.open('id1')).toBe('');
      expect(shell.openPath).toHaveBeenCalledWith(join(downloadsDir, 'a.txt'));
      expect(manager.showInFolder('id1')).toBe(true);
      expect(shell.showItemInFolder).toHaveBeenCalledWith(join(downloadsDir, 'a.txt'));
    })
    it('should never open a download that is not completed', async () => {
      const { register, start, manager, shell } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      expect(await manager.open('id1')).not.toBe('');
      expect(manager.showInFolder('id1')).toBe(false);
      item.finish('cancelled');
      expect(await manager.open('id1')).not.toBe('');
      expect(shell.openPath).not.toHaveBeenCalled();
      expect(shell.showItemInFolder).not.toHaveBeenCalled();
    })
    it('should refuse unknown ids, so a renderer cannot pass a path', async () => {
      const { manager, shell } = setup();
      expect(await manager.open('C:\\Windows\\System32\\calc.exe')).not.toBe('');
      expect(manager.showInFolder('../../x')).toBe(false);
      expect(shell.openPath).not.toHaveBeenCalled();
      expect(shell.showItemInFolder).not.toHaveBeenCalled();
    })
    it('should pass on the error text of a failed open', async () => {
      const { register, start, manager, shell } = setup();
      shell.openPath.mockResolvedValueOnce('Failed to open path');
      register(1, 'w1', 'downloads');
      const item = new MockItem('a.txt');
      start(item, 1);
      item.finish('completed');
      expect(await manager.open('id1')).toBe('Failed to open path');
    })
    it('should not auto-open anything on completion', () => {
      const { register, start, shell } = setup();
      register(1, 'w1', 'downloads');
      const item = new MockItem('setup.exe');
      start(item, 1);
      item.finish('completed');
      expect(shell.openPath).not.toHaveBeenCalled();
      expect(shell.showItemInFolder).not.toHaveBeenCalled();
    })
  })

  describe('clearFinished()', () => {
    it('should remove finished downloads of the widget only', () => {
      const { register, start, manager } = setup();
      register(1, 'w1', 'downloads');
      register(2, 'w2', 'downloads');
      const done = new MockItem('done.txt');
      start(done, 1);
      done.finish('completed');
      start(new MockItem('running.txt'), 1);
      start(new MockItem('other.txt'), 2);
      manager.clearFinished('w1');
      expect(manager.list('w1').map(d => d.filename)).toEqual(['running.txt']);
      expect(manager.list('w2').map(d => d.filename)).toEqual(['other.txt']);
    })
  })
})
