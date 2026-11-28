/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { widgetComp } from '@/widgets/webpage/widget';
import { ActionBarItem } from '@/base/actionBar';
import { DownloadInfo } from '@/widgets/appModules';
import { readerEmptyMessage, readerErrorMessage } from '@/widgets/webpage/readerView';
import { setupWidgetSut } from '@tests/widgets/setupSut';
import { fixtureSettings } from './fixtures';
import { fixtureArticlePage, fixtureNoArticlePage, pageUrl } from './readerFixtures';

type FakeWebview = HTMLElement & {
  getURL: () => string;
  getWebContentsId: () => number;
  executeJavaScript: jest.Mock;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  loadURL: jest.Mock;
};

function setup(settingsPart: Parameters<typeof fixtureSettings>[0] = {}, html: unknown = fixtureArticlePage) {
  const updateActionBar = jest.fn();
  let pushDownload: (d: DownloadInfo) => void = () => undefined;
  const downloads = {
    registerWebview: jest.fn(async () => undefined),
    list: jest.fn(async () => []),
    cancel: jest.fn(async () => undefined),
    open: jest.fn(async () => ''),
    showInFolder: jest.fn(async () => true),
    clearFinished: jest.fn(async () => undefined),
    onChanged: jest.fn((listener: (d: DownloadInfo) => void) => {
      pushDownload = listener;
      return () => undefined;
    })
  };
  const sut = setupWidgetSut(widgetComp, fixtureSettings(settingsPart), { mockWidgetApi: { updateActionBar, downloads } });
  const webview = sut.comp.container.getElementsByTagName('webview')[0] as unknown as FakeWebview;
  webview.getURL = () => pageUrl;
  webview.getWebContentsId = () => 77;
  webview.canGoBack = () => false;
  webview.canGoForward = () => false;
  webview.loadURL = jest.fn();
  webview.executeJavaScript = jest.fn(async () => html);
  act(() => { webview.dispatchEvent(new Event('dom-ready')); });
  const item = (id: string) => (updateActionBar.mock.calls.at(-1)![0] as ActionBarItem[]).find(i => i.id === id)!;
  const press = async (id: string) => { await act(async () => { await item(id).doAction(); }); };
  const push = (d: Partial<DownloadInfo>) => act(() => pushDownload({
    id: 'd1', widgetId: 'WIDGET-ID', filename: 'big.iso', totalBytes: 100, receivedBytes: 10, state: 'progressing', ...d
  }));
  return { ...sut, webview, downloads, item, press, push };
}

describe('Webpage widget downloads', () => {
  it('should hand its webview and save policy over to main when the webview is ready', () => {
    const { downloads } = setup({ downloadSave: 'downloads' });
    expect(downloads.registerWebview).toHaveBeenCalledWith(77, 'downloads');
  })
  it('should default to asking where to save', () => {
    const { downloads } = setup();
    expect(downloads.registerWebview).toHaveBeenCalledWith(77, 'ask');
  })
  it('should show a count badge on the action bar button and open the panel on a new download', async () => {
    const { push, item } = setup();
    expect(item('DOWNLOADS').badge).toBe(0);
    expect(screen.queryByRole('region', { name: 'Downloads' })).not.toBeInTheDocument();

    push({});

    expect(item('DOWNLOADS').badge).toBe(1);
    expect(screen.getByRole('region', { name: 'Downloads' })).toBeInTheDocument();
    expect(screen.getByText('big.iso')).toBeInTheDocument();
  })
  it('should update a download in place and keep the count', () => {
    const { push, item } = setup();
    push({});
    push({ receivedBytes: 100, state: 'completed' });
    expect(item('DOWNLOADS').badge).toBe(1);
    expect(screen.getByText('Completed')).toBeInTheDocument();
  })
  it('should cancel, open and show a download by id', async () => {
    const { push, downloads } = setup();
    push({});
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(downloads.cancel).toHaveBeenCalledWith('d1');

    push({ state: 'completed', receivedBytes: 100 });
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(downloads.open).toHaveBeenCalledWith('d1');
    await userEvent.click(screen.getByRole('button', { name: 'Show in folder' }));
    expect(downloads.showInFolder).toHaveBeenCalledWith('d1');
  })
  it('should toggle the panel with the action bar button', async () => {
    const { press } = setup();
    await press('DOWNLOADS');
    expect(screen.getByRole('region', { name: 'Downloads' })).toBeInTheDocument();
    await press('DOWNLOADS');
    expect(screen.queryByRole('region', { name: 'Downloads' })).not.toBeInTheDocument();
  })
})

describe('Webpage widget reader mode', () => {
  it('should read the page snapshot from the webview, show the article and leave back to the live page', async () => {
    const { press, webview, item } = setup();
    expect(item('READER').pressed).toBe(false);

    await press('READER');

    expect(webview.executeJavaScript).toHaveBeenCalledWith('document.documentElement.outerHTML');
    expect(await screen.findByRole('heading', { level: 1, name: 'The Fox Story' })).toBeInTheDocument();
    expect(item('READER').pressed).toBe(true);
    expect(webview).toBeInTheDocument();

    await press('READER');

    expect(screen.queryByRole('region', { name: 'Reader view' })).not.toBeInTheDocument();
    expect(item('READER').pressed).toBe(false);
  })
  it('should show a message when there is no article', async () => {
    const { press } = setup({}, fixtureNoArticlePage);
    await press('READER');
    expect(await screen.findByText(readerEmptyMessage)).toBeInTheDocument();
  })
  it('should show a message when the snapshot fails', async () => {
    const { press, webview } = setup();
    webview.executeJavaScript.mockRejectedValueOnce(new Error('navigating'));
    await press('READER');
    expect(await screen.findByText(readerErrorMessage)).toBeInTheDocument();
  })
  it('should leave reader mode when the page navigates', async () => {
    const { press, webview } = setup();
    await press('READER');
    await screen.findByRole('heading', { level: 1 });
    act(() => { webview.dispatchEvent(new Event('did-navigate')); });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Reader view' })).not.toBeInTheDocument());
  })
  it('should load a clicked article link in the webview and leave reader mode', async () => {
    const { press, webview } = setup();
    await press('READER');
    await userEvent.click(await screen.findByRole('link', { name: 'External' }));
    expect(webview.loadURL).toHaveBeenCalledWith('https://other.example.org/x');
    expect(screen.queryByRole('region', { name: 'Reader view' })).not.toBeInTheDocument();
  })
  it('should ignore a snapshot that arrives after reader mode was left', async () => {
    const { press, webview } = setup();
    let resolve: (html: unknown) => void = () => undefined;
    webview.executeJavaScript.mockReturnValueOnce(new Promise(r => { resolve = r; }));
    await press('READER');
    await press('READER');
    await act(async () => { resolve(fixtureArticlePage); });
    expect(screen.queryByRole('region', { name: 'Reader view' })).not.toBeInTheDocument();
  })
})
