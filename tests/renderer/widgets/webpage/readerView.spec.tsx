/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReaderView, ReaderViewProps, readerEmptyMessage, readerErrorMessage } from '@/widgets/webpage/readerView';
import { extractReaderArticle } from '@/widgets/webpage/readerMode';
import { createActionBarItems } from '@/widgets/webpage/actionBar';
import { fixtureArticlePage, fixtureHostilePage, pageUrl } from './readerFixtures';

function setup(state: ReaderViewProps['state']) {
  const props = { state, onNavigate: jest.fn(), onClose: jest.fn() };
  const { container } = render(<ReaderView {...props} />);
  return { ...props, container };
}

function readyState(html: string) {
  const article = extractReaderArticle(html, pageUrl);
  if (!article) {
    throw new Error('fixture is not an article');
  }
  return { status: 'ready' as const, article };
}

describe('ReaderView', () => {
  it('should show title, byline and content', () => {
    setup(readyState(fixtureArticlePage));
    expect(screen.getByRole('heading', { level: 1, name: 'The Fox Story' })).toBeInTheDocument();
    expect(screen.getByText(/Jane Doe/)).toBeInTheDocument();
    expect(screen.getByText(/Paragraph 2\./)).toBeInTheDocument();
  })
  it('should render a hostile page without scripts, handlers or javascript: links', () => {
    const { container } = setup(readyState(fixtureHostilePage));
    expect(screen.getByText(/Paragraph 4\./)).toBeInTheDocument();
    expect(container.querySelector('script, iframe, object, embed, form, input, svg, style')).toBeNull();
    expect(container.innerHTML).not.toMatch(/\son[a-z]+\s*=/i);
    container.querySelectorAll('[href]').forEach(el => {
      expect(el).toHaveAttribute('href', expect.stringMatching(/^(https?:|mailto:|#)/i));
    });
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
  })
  it('should show a hostile title as text, not markup', () => {
    const { container } = setup({
      status: 'ready',
      article: { title: '<img src=x onerror=alert(1)>', byline: '<b>by</b>', siteName: '', contentHtml: '<p>text</p>' }
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  })
  it('should show a message when no article was found', () => {
    setup({ status: 'empty' });
    expect(screen.getByText(readerEmptyMessage)).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  })
  it('should show a message on error', () => {
    setup({ status: 'error' });
    expect(screen.getByRole('alert')).toHaveTextContent(readerErrorMessage);
  })
  it('should show a loading note', () => {
    setup({ status: 'loading' });
    expect(screen.getByText(/preparing reader view/i)).toBeInTheDocument();
  })
  it('should leave reader mode with the Back to page button', async () => {
    const { onClose } = setup({ status: 'empty' });
    await userEvent.click(screen.getByRole('button', { name: 'Leave reader mode' }));
    expect(onClose).toHaveBeenCalled();
  })
  it('should navigate the page, not the app window, when an http(s) link is clicked', async () => {
    const { onNavigate } = setup(readyState(fixtureArticlePage));
    const link = screen.getByRole('link', { name: 'External' });
    const notPrevented = link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(notPrevented).toBe(false);
    expect(onNavigate).toHaveBeenCalledWith('https://other.example.org/x');
  })
  it('should never navigate on non-http(s) links, but still swallow the click', () => {
    const { onNavigate } = setup({
      status: 'ready',
      article: { title: 't', byline: '', siteName: '', contentHtml: '<p><a href="mailto:a@b.example">mail</a> <a href="#x">anchor</a></p>' }
    });
    for (const name of ['mail', 'anchor']) {
      const notPrevented = screen.getByRole('link', { name }).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(notPrevented).toBe(false);
    }
    expect(onNavigate).not.toHaveBeenCalled();
  })
})

describe('webpage action bar reader item', () => {
  const webview = { canGoBack: () => false, canGoForward: () => false, getURL: () => 'https://a.b/' } as unknown as Electron.WebviewTag;
  const noop = jest.fn();
  const build = (active: boolean, toggle = jest.fn()) => {
    const items = createActionBarItems(webview, {} as never, 'https://a.b/', 0, false, noop, 1, false, noop, noop, noop, 0, false, noop, active, toggle);
    return items.find(i => i.id === 'READER')!;
  };

  it('should offer a toggle that reflects the state', async () => {
    const toggle = jest.fn();
    const off = build(false, toggle);
    expect(off.title).toBe('Reader mode');
    expect(off.pressed).toBe(false);
    await off.doAction();
    expect(toggle).toHaveBeenCalledTimes(1);
    const on = build(true);
    expect(on.title).toBe('Leave reader mode');
    expect(on.pressed).toBe(true);
  })
})
