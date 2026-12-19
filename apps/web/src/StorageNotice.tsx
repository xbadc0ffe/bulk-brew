import { storedPartNames, ui, useStatus, useStorageNotice } from '@bulk-brew/ui';
import { useAppState } from './app-context.ts';
import { saveBackupJson } from './backupFile.ts';
import { isNative } from './native.ts';
import { useNav } from './nav.ts';
import { NoticeBar } from './NoticeBar.tsx';

const TEXT = {
  unsaved:
    'Your changes are not being saved on this device, so they will be lost when Bulk Brew closes. Export a backup to keep your bulk list and decks.',
  backupTip:
    "This device may clear Bulk Brew's saved data when it runs low on space. Export a backup now and then to keep your bulk list and decks safe.",
};

/** What to say when saved data could not be read. */
function unreadableText(parts: string): string {
  return `Bulk Brew could not read your saved ${parts}, so it leaves what is stored untouched. Try again, or restore a backup.`;
}

/**
 * A bar above every screen while saved data could not be read (it offers to try
 * again, which reloads, and the restore on Settings), while saving does not work (it
 * stays until a save lands again), or once when the browser declined to keep the
 * data. The last two offer the full backup that Settings exports as Both, as JSON.
 * The iOS app leaves out the last: its web view always declines, and the warning
 * about the device clearing a site's data does not apply to an app.
 */
export function StorageNotice() {
  const { kv, pool, decks, settings, index } = useAppState();
  const { notice, unreadable, tipDone } = useStorageNotice(kv, { backupTip: !isNative });
  const nav = useNav();
  const [status, setStatus] = useStatus(4000);
  if (!notice) return null;
  const exportNow = () => {
    const data = { pool: pool.pool, decks: decks.decks, settings: settings.settings };
    saveBackupJson('both', { ...data, dataVersion: index?.version ?? '' }).then(
      (done) => {
        if (!done) return;
        setStatus('Backup exported.');
        if (notice === 'backupTip') tipDone();
      },
      (err: unknown) =>
        setStatus(`Export failed: ${err instanceof Error ? err.message : String(err)}`),
    );
  };
  return (
    <NoticeBar
      text={
        <>
          {notice === 'unreadable' ? unreadableText(storedPartNames(unreadable)) : TEXT[notice]}
          {status && <span className="text-fg-1"> {status}</span>}
        </>
      }
    >
      {notice === 'unreadable' ? (
        <>
          {/* A reload opens storage afresh, which is what a lost connection needs. */}
          <button type="button" className={ui.small} onClick={() => window.location.reload()}>
            Try again
          </button>
          {nav.screen !== 'settings' && (
            <button type="button" className={ui.small} onClick={() => nav.go('settings')}>
              Restore from backup
            </button>
          )}
        </>
      ) : (
        <button
          type="button"
          className={ui.small}
          disabled={!pool.loaded || !decks.loaded}
          onClick={exportNow}
        >
          Export backup
        </button>
      )}
      {notice === 'backupTip' && (
        <button type="button" className={ui.small} onClick={tipDone}>
          Dismiss
        </button>
      )}
    </NoticeBar>
  );
}
