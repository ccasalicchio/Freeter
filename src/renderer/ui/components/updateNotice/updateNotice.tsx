/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { memo } from 'react';
import { UpdateNoticeViewModelHook } from '@/ui/components/updateNotice/updateNoticeViewModel';
import styles from './updateNotice.module.scss';

type Deps = {
  useUpdateNoticeViewModel: UpdateNoticeViewModelHook;
}

/**
 * Non-intrusive "update available" notice (bottom-right). Notify-only: the
 * Download button opens the GitHub release page in the browser; the user
 * installs the new version themselves. Release notes are shown as plain text.
 */
export function createUpdateNoticeComponent({
  useUpdateNoticeViewModel,
}: Deps) {
  function UpdateNotice() {
    const {
      isVisible,
      update,
      currentVersion,
      notesOpen,
      onDownloadClick,
      onDismissClick,
      onToggleNotesClick,
    } = useUpdateNoticeViewModel();

    if (!isVisible || !update) {
      return null;
    }

    return (
      <div className={styles['update-notice']} role='status' aria-label='Update available'>
        <div className={styles['update-notice-text']}>
          {`Freeter ${update.version}${update.prerelease ? ' (pre-release)' : ''} is available`}
          {currentVersion && <span className={styles['update-notice-current']}>{` — you have ${currentVersion}`}</span>}
        </div>
        <div className={styles['update-notice-buttons']}>
          <button onClick={onToggleNotesClick} aria-expanded={notesOpen}>{'What\'s new'}</button>
          <button onClick={onDownloadClick} title='Open the release page in your browser'>Download</button>
          <button onClick={onDismissClick} aria-label='Dismiss update notice' title='Dismiss'>{'×'}</button>
        </div>
        {notesOpen && (
          <div className={styles['update-notice-notes']} data-testid='update-notice-notes'>
            {update.name && <div className={styles['update-notice-title']}>{update.name}</div>}
            {update.notes || 'No release notes.'}
          </div>
        )}
      </div>
    );
  }

  return memo(UpdateNotice);
}

export type UpdateNoticeComponent = ReturnType<typeof createUpdateNoticeComponent>;
