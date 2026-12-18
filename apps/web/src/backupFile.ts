import { exportBackup, type Deck, type Pool, type Settings } from '@bulk-brew/core';
import { exportFilename } from '@bulk-brew/ui';
import { saveText } from './native.ts';

/** What an export or restore covers. */
export type BackupPart = 'list' | 'decks' | 'both';

/**
 * Save a JSON backup of the chosen parts (Both adds the settings) as a download, or
 * through the share sheet in the iOS app. Resolves false when the sheet was closed
 * without a choice.
 */
export function saveBackupJson(
  what: BackupPart,
  data: { pool: Pool; decks: Deck[]; settings: Settings; dataVersion: string },
  now = new Date(),
): Promise<boolean> {
  const json = exportBackup(
    {
      ...(what !== 'decks' ? { pool: data.pool } : {}),
      ...(what !== 'list' ? { decks: data.decks } : {}),
      ...(what === 'both' ? { settings: data.settings } : {}),
      dataVersion: data.dataVersion,
    },
    now.toISOString(),
  );
  return saveText(exportFilename(now, what, 'json'), json);
}
