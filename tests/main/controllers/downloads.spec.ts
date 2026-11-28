/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import {
  ipcDownloadsCancelChannel, ipcDownloadsClearFinishedChannel, ipcDownloadsListChannel,
  ipcDownloadsOpenChannel, ipcDownloadsRegisterWebviewChannel, ipcDownloadsShowInFolderChannel,
  ipcDownloadChangedChannel
} from '@common/ipc/channels';
import { createDownloadsControllers } from '@/controllers/downloads';
import { DownloadGuestLike, DownloadManager } from '@/application/downloads/downloadManager';
import { fixtureIpcMainEvent } from '@tests/infra/mocks/ipcMain';

function setup() {
  const downloadManager = {
    registerGuest: jest.fn(),
    list: jest.fn(() => [{ id: 'd1', widgetId: 'w1', filename: 'a', totalBytes: 1, receivedBytes: 1, state: 'completed' as const }]),
    cancel: jest.fn(),
    open: jest.fn(async () => ''),
    showInFolder: jest.fn(() => true),
    clearFinished: jest.fn()
  };
  const guest = { id: 5 } as unknown as DownloadGuestLike;
  const resolveGuest = jest.fn((_e: unknown, id: number) => id === 5 ? guest : null);
  const controllers = createDownloadsControllers({
    downloadManager: downloadManager as unknown as DownloadManager,
    resolveGuest
  });
  const byChannel = (channel: string) => controllers.find(c => c.channel === channel)! as unknown as { handle: (...a: unknown[]) => Promise<unknown> };
  return { downloadManager, guest, resolveGuest, byChannel };
}

describe('DownloadsControllers', () => {
  it('should use distinct, right channel names', () => {
    const { byChannel } = setup();
    for (const ch of [
      ipcDownloadsRegisterWebviewChannel, ipcDownloadsListChannel, ipcDownloadsCancelChannel,
      ipcDownloadsOpenChannel, ipcDownloadsShowInFolderChannel, ipcDownloadsClearFinishedChannel
    ]) {
      expect(byChannel(ch)).toBeDefined();
    }
    expect(new Set([
      ipcDownloadsRegisterWebviewChannel, ipcDownloadsListChannel, ipcDownloadsCancelChannel,
      ipcDownloadsOpenChannel, ipcDownloadsShowInFolderChannel, ipcDownloadsClearFinishedChannel,
      ipcDownloadChangedChannel
    ]).size).toBe(7);
    expect(ipcDownloadChangedChannel).toMatch(/^freeter:/);
  })
  describe('register', () => {
    it('should register a resolved webview guest with the widget and policy', async () => {
      const { byChannel, downloadManager, guest, resolveGuest } = setup();
      const event = fixtureIpcMainEvent();
      await byChannel(ipcDownloadsRegisterWebviewChannel).handle(event, 'w1', 5, 'downloads');
      expect(resolveGuest).toHaveBeenCalledWith(event, 5);
      expect(downloadManager.registerGuest).toHaveBeenCalledWith(guest, 'w1', 'downloads');
    })
    it('should refuse a webContents that is not a webview of the sender', async () => {
      const { byChannel, downloadManager } = setup();
      await byChannel(ipcDownloadsRegisterWebviewChannel).handle(fixtureIpcMainEvent(), 'w1', 6, 'ask');
      expect(downloadManager.registerGuest).not.toHaveBeenCalled();
    })
    it.each([
      [undefined, 5], ['', 5], [42, 5], ['w'.repeat(500), 5], ['w1', '5'], ['w1', 5.5], ['w1', null]
    ])('should ignore malformed arguments %j %j', async (widgetId, wcId) => {
      const { byChannel, downloadManager } = setup();
      await byChannel(ipcDownloadsRegisterWebviewChannel).handle(fixtureIpcMainEvent(), widgetId, wcId, 'ask');
      expect(downloadManager.registerGuest).not.toHaveBeenCalled();
    })
    it('should fall back to the "ask" policy for an unknown policy value', async () => {
      const { byChannel, downloadManager, guest } = setup();
      await byChannel(ipcDownloadsRegisterWebviewChannel).handle(fixtureIpcMainEvent(), 'w1', 5, '/tmp/anywhere');
      expect(downloadManager.registerGuest).toHaveBeenCalledWith(guest, 'w1', 'ask');
    })
  })
  describe('list / cancel / open / show / clear', () => {
    it('should list a widget downloads', async () => {
      const { byChannel, downloadManager } = setup();
      expect(await byChannel(ipcDownloadsListChannel).handle(fixtureIpcMainEvent(), 'w1')).toEqual(downloadManager.list());
      expect(downloadManager.list).toHaveBeenCalledWith('w1');
      expect(await byChannel(ipcDownloadsListChannel).handle(fixtureIpcMainEvent(), 123)).toEqual([]);
    })
    it('should cancel by id', async () => {
      const { byChannel, downloadManager } = setup();
      await byChannel(ipcDownloadsCancelChannel).handle(fixtureIpcMainEvent(), 'd1');
      await byChannel(ipcDownloadsCancelChannel).handle(fixtureIpcMainEvent(), { id: 'd1' });
      expect(downloadManager.cancel).toHaveBeenCalledTimes(1);
      expect(downloadManager.cancel).toHaveBeenCalledWith('d1');
    })
    it('should open and show by id only', async () => {
      const { byChannel, downloadManager } = setup();
      expect(await byChannel(ipcDownloadsOpenChannel).handle(fixtureIpcMainEvent(), 'd1')).toBe('');
      expect(await byChannel(ipcDownloadsShowInFolderChannel).handle(fixtureIpcMainEvent(), 'd1')).toBe(true);
      expect(downloadManager.open).toHaveBeenCalledWith('d1');
      expect(downloadManager.showInFolder).toHaveBeenCalledWith('d1');
      expect(await byChannel(ipcDownloadsOpenChannel).handle(fixtureIpcMainEvent(), undefined)).not.toBe('');
      expect(await byChannel(ipcDownloadsShowInFolderChannel).handle(fixtureIpcMainEvent(), 7)).toBe(false);
      expect(downloadManager.open).toHaveBeenCalledTimes(1);
      expect(downloadManager.showInFolder).toHaveBeenCalledTimes(1);
    })
    it('should clear finished downloads of a widget', async () => {
      const { byChannel, downloadManager } = setup();
      await byChannel(ipcDownloadsClearFinishedChannel).handle(fixtureIpcMainEvent(), 'w1');
      await byChannel(ipcDownloadsClearFinishedChannel).handle(fixtureIpcMainEvent(), null);
      expect(downloadManager.clearFinished).toHaveBeenCalledTimes(1);
      expect(downloadManager.clearFinished).toHaveBeenCalledWith('w1');
    })
  })
})
