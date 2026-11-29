/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DownloadsPanel, DownloadsPanelProps, formatBytes } from '@/widgets/webpage/downloadsPanel';
import { DownloadInfo } from '@/widgets/appModules';
import { createActionBarItems } from '@/widgets/webpage/actionBar';

function dl(p: Partial<DownloadInfo>): DownloadInfo {
  return { id: 'd1', widgetId: 'w1', filename: 'file.zip', totalBytes: 2048, receivedBytes: 1024, state: 'progressing', ...p };
}

function setup(downloads: DownloadInfo[], over: Partial<DownloadsPanelProps> = {}) {
  const props: DownloadsPanelProps = {
    downloads,
    onCancel: jest.fn(),
    onOpen: jest.fn(async () => ''),
    onShowInFolder: jest.fn(),
    onClearFinished: jest.fn(),
    onClose: jest.fn(),
    ...over
  };
  render(<DownloadsPanel {...props} />);
  return props;
}

const baseProps: DownloadsPanelProps = {
  downloads: [],
  onCancel: jest.fn(),
  onOpen: jest.fn(),
  onShowInFolder: jest.fn(),
  onClearFinished: jest.fn(),
  onClose: jest.fn()
};

describe('formatBytes()', () => {
  it.each([[0, '0 B'], [-5, '0 B'], [NaN, '0 B'], [512, '512 B'], [1536, '1.5 KB'], [10 * 1024 * 1024, '10 MB'], [5 * 1024 ** 3, '5 GB']])('%j -> %s', (n, s) => {
    expect(formatBytes(n)).toBe(s);
  })
})

describe('DownloadsPanel', () => {
  it('should show a note when there are no downloads', () => {
    setup([]);
    expect(screen.getByText('No downloads yet.')).toBeInTheDocument();
  })
  it('should show name, size, progress and Cancel for a progressing download', async () => {
    const props = setup([dl({})]);
    expect(screen.getByText('file.zip')).toBeInTheDocument();
    expect(screen.getByText('Downloading')).toBeInTheDocument();
    expect(screen.getByText('1 KB of 2 KB')).toBeInTheDocument();
    const progress = screen.getByRole('progressbar');
    expect(progress).toHaveAttribute('max', '2048');
    expect(progress).toHaveValue(1024);
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show in folder' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onCancel).toHaveBeenCalledWith('d1');
  })
  it('should not draw a progress bar when the total size is unknown', () => {
    setup([dl({ totalBytes: 0 })]);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('1 KB')).toBeInTheDocument();
  })
  it('should offer Open and Show in folder for a completed download', async () => {
    const props = setup([dl({ state: 'completed', receivedBytes: 2048 })]);
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(props.onOpen).toHaveBeenCalledWith('d1');
    await userEvent.click(screen.getByRole('button', { name: 'Show in folder' }));
    expect(props.onShowInFolder).toHaveBeenCalledWith('d1');
  })
  it('should show the error text when Open fails', async () => {
    setup([dl({ state: 'completed' })], { onOpen: jest.fn(async () => 'Failed to open path') });
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to open path');
  })
  it.each([['cancelled', 'Cancelled'], ['interrupted', 'Interrupted']] as const)('should show the %s state without actions', (state, label) => {
    setup([dl({ state })]);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show in folder' })).not.toBeInTheDocument();
  })
  it('should list the newest download first', () => {
    setup([dl({ id: 'a', filename: 'old.txt' }), dl({ id: 'b', filename: 'new.txt' })]);
    const names = screen.getAllByText(/\.txt$/).map(e => e.textContent);
    expect(names).toEqual(['new.txt', 'old.txt']);
  })
  it('should render a hostile file name as plain text', () => {
    setup([dl({ filename: '<img src=x onerror=alert(1)>.txt' })]);
    expect(screen.getByText('<img src=x onerror=alert(1)>.txt')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  })
  it('should show Clear only when something is finished, and call back', async () => {
    const { rerender } = render(<DownloadsPanel {...baseProps} downloads={[dl({})]} />);
    expect(screen.queryByRole('button', { name: /remove finished/i })).not.toBeInTheDocument();
    const onClear = jest.fn();
    rerender(<DownloadsPanel {...baseProps} downloads={[dl({ state: 'completed' })]} onClearFinished={onClear} />);
    await userEvent.click(screen.getByRole('button', { name: /remove finished/i }));
    expect(onClear).toHaveBeenCalled();
  })
  it('should close', async () => {
    const props = setup([]);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalled();
  })
})

describe('webpage action bar downloads item', () => {
  const webview = {
    canGoBack: () => false, canGoForward: () => false, getURL: () => 'https://a.b/'
  } as unknown as Electron.WebviewTag;
  const noop = jest.fn();
  const build = (count: number, open: boolean, toggle = jest.fn()) => {
    const items = createActionBarItems(webview, {} as never, 'https://a.b/', 0, false, noop, 1, false, noop, noop, noop, count, open, toggle);
    return items.find(i => i.id === 'DOWNLOADS')!;
  };

  it('should carry the count as a badge and in the title', () => {
    const item = build(3, false);
    expect(item.badge).toBe(3);
    expect(item.title).toBe('Downloads (3)');
  })
  it('should be pressed while the panel is open and toggle it', async () => {
    const toggle = jest.fn();
    const item = build(0, true, toggle);
    expect(item.pressed).toBe(true);
    expect(item.title).toBe('Downloads');
    await item.doAction();
    expect(toggle).toHaveBeenCalled();
  })
})
