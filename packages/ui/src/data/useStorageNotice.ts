import { useCallback, useState, useSyncExternalStore } from 'react';
import type { StorageHealth, TrackedStore } from '../storage/kv.ts';

/**
 * What the app should say about storage: `unsaved` while changes are not being kept
 * (it stays as long as that lasts), `backupTip` once when the browser declined to
 * keep the data, until the person exports or dismisses it.
 */
export type StorageNotice = 'unsaved' | 'backupTip';

// In localStorage, like the appearance: a device-local note, not part of a backup.
export const BACKUP_TIP_KEY = 'bulk-brew.backupTipSeen';

/** The notice to show, if any; not being saved outweighs the tip. */
export function storageNotice(health: StorageHealth, tipSeen: boolean): StorageNotice | undefined {
  if (health.unsaved) return 'unsaved';
  if (health.persistRefused && !tipSeen) return 'backupTip';
  return undefined;
}

type TipStorage = Pick<Storage, 'getItem' | 'setItem'>;

const deviceStorage = (): TipStorage | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

/** True once the backup tip was dismissed or acted on, on this device. */
export function readTipSeen(storage = deviceStorage()): boolean {
  try {
    return storage?.getItem(BACKUP_TIP_KEY) === '1';
  } catch {
    return false;
  }
}

/** Never show the backup tip again on this device (for this visit only if storage is blocked). */
export function markTipSeen(storage = deviceStorage()): void {
  try {
    storage?.setItem(BACKUP_TIP_KEY, '1');
  } catch {
    // Storage blocked: the tip stays away for this visit.
  }
}

export interface StorageNoticeState {
  notice: StorageNotice | undefined;
  /** The backup tip was dismissed or acted on; it does not come back. */
  tipDone(): void;
}

/** The storage notice for a tracked store, following its health as it changes. */
export function useStorageNotice(store: TrackedStore): StorageNoticeState {
  const health = useSyncExternalStore(store.subscribe, store.health);
  const [tipSeen, setTipSeen] = useState(() => readTipSeen());
  const tipDone = useCallback(() => {
    markTipSeen();
    setTipSeen(true);
  }, []);
  return { notice: storageNotice(health, tipSeen), tipDone };
}
