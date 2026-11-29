/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button } from '@/widgets/appModules';
import { MouseEvent, useCallback } from 'react';
import { ReaderArticle } from '@/widgets/webpage/readerMode';
import styles from './widget.module.scss';

export type ReaderState =
  | { status: 'loading' }
  | { status: 'ready'; article: ReaderArticle }
  | { status: 'empty' }
  | { status: 'error' };

export const readerEmptyMessage = 'Reader mode could not find an article on this page.';
export const readerErrorMessage = 'Reader mode could not read this page.';

export interface ReaderViewProps {
  state: ReaderState;
  /** an http(s) link of the article was clicked */
  onNavigate: (url: string) => void;
  onClose: () => void;
}

export function ReaderView({ state, onNavigate, onClose }: ReaderViewProps) {
  // The article is rendered inside the app window: a link must never navigate it.
  const handleClick = useCallback((e: MouseEvent<HTMLElement>) => {
    const a = (e.target as Element).closest?.('a');
    if (!a) {
      return;
    }
    e.preventDefault();
    const href = a.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href)) {
      onNavigate(href);
    }
  }, [onNavigate]);

  return (
    <div className={styles['reader']} role="region" aria-label="Reader view">
      <div className={styles['reader-toolbar']}>
        <Button size="S" caption="Back to page" title="Leave reader mode" onClick={onClose} />
      </div>
      <div className={styles['reader-scroll']}>
        {state.status === 'loading' && <p className={styles['reader-message']}>Preparing reader view…</p>}
        {state.status === 'empty' && <p className={styles['reader-message']} role="status">{readerEmptyMessage}</p>}
        {state.status === 'error' && <p className={styles['reader-message']} role="alert">{readerErrorMessage}</p>}
        {state.status === 'ready' && (
          <article className={styles['reader-article']} onClick={handleClick} onAuxClick={handleClick}>
            <h1 className={styles['reader-title']}>{state.article.title}</h1>
            {(state.article.byline || state.article.siteName) && (
              <p className={styles['reader-byline']}>
                {[state.article.byline, state.article.siteName].filter(Boolean).join(' · ')}
              </p>
            )}
            {/* sanitized by extractReaderArticle() (DOMPurify) */}
            <div className={styles['reader-content']} dangerouslySetInnerHTML={{ __html: state.article.contentHtml }} />
          </article>
        )}
      </div>
    </div>
  );
}
