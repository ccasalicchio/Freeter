/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button, DownloadInfo, DownloadState } from '@/widgets/appModules';
import { useCallback, useState } from 'react';
import styles from './widget.module.scss';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${i === 0 || val >= 10 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, '')} ${units[i]}`;
}

const stateLabels: Record<DownloadState, string> = {
  progressing: 'Downloading',
  completed: 'Completed',
  cancelled: 'Cancelled',
  interrupted: 'Interrupted'
};

export function describeSize(d: DownloadInfo): string {
  if (d.state === 'progressing' || d.state === 'interrupted') {
    return d.totalBytes > 0
      ? `${formatBytes(d.receivedBytes)} of ${formatBytes(d.totalBytes)}`
      : formatBytes(d.receivedBytes);
  }
  return d.state === 'completed' ? formatBytes(d.totalBytes || d.receivedBytes) : formatBytes(d.receivedBytes);
}

export interface DownloadsPanelProps {
  downloads: DownloadInfo[];
  onCancel: (downloadId: string) => void;
  /** resolves to '' or an error text */
  onOpen: (downloadId: string) => Promise<string>;
  onShowInFolder: (downloadId: string) => void;
  onClearFinished: () => void;
  onClose: () => void;
}

export function DownloadsPanel({ downloads, onCancel, onOpen, onShowInFolder, onClearFinished, onClose }: DownloadsPanelProps) {
  const [error, setError] = useState('');
  const handleOpen = useCallback(async (id: string) => {
    setError(await onOpen(id));
  }, [onOpen]);
  const hasFinished = downloads.some(d => d.state !== 'progressing');
  // newest first
  const rows = [...downloads].reverse();

  return (
    <div className={styles['downloads-panel']} role="region" aria-label="Downloads">
      <div className={styles['downloads-header']}>
        <span className={styles['downloads-title']}>Downloads</span>
        {hasFinished && <Button size="S" caption="Clear" title="Remove finished downloads from the list" onClick={onClearFinished} />}
        <Button size="S" caption="×" title="Close" onClick={onClose} />
      </div>
      {error && <div className={styles['downloads-error']} role="alert">{error}</div>}
      {rows.length === 0
        ? <div className={styles['downloads-empty']}>No downloads yet.</div>
        : <ul className={styles['downloads-list']}>
          {rows.map(d => (
            <li key={d.id} className={styles['downloads-item']} data-state={d.state}>
              <div className={styles['downloads-name']} title={d.filename}>{d.filename}</div>
              {d.state === 'progressing' && d.totalBytes > 0 && (
                <progress
                  className={styles['downloads-progress']}
                  max={d.totalBytes}
                  value={Math.min(d.receivedBytes, d.totalBytes)}
                  aria-label={`Progress of ${d.filename}`}
                />
              )}
              <div className={styles['downloads-meta']}>
                <span>{stateLabels[d.state]}</span>
                <span>{describeSize(d)}</span>
              </div>
              <div className={styles['downloads-actions']}>
                {d.state === 'progressing' && <Button size="S" caption="Cancel" onClick={() => onCancel(d.id)} />}
                {d.state === 'completed' && <Button size="S" caption="Open" onClick={() => handleOpen(d.id)} />}
                {d.state === 'completed' && <Button size="S" caption="Show in folder" onClick={() => onShowInFolder(d.id)} />}
              </div>
            </li>
          ))}
        </ul>}
    </div>
  );
}
