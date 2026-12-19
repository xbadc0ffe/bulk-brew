import { useCallback, useState, useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from '../storage/keys.ts';
import type { StorageHealth, TrackedStore } from '../storage/kv.ts';

/**
 * What the app should say about storage: `unreadable` while saved data could not be
 * read (nothing is saved over it until it can be, or a restore replaces it),
 * `unsaved` while changes are not being kept (it stays as long as that lasts),
 * `backupTip` once when the browser declined to keep the data, until the person
 * exports or dismisses it (where the tip is offered at all).
 */
export type StorageNotice = 'unreadable' | 'unsaved' | 'backupTip';

// In localStorage, like the appearance: a device-local note, not part of a backup.
export const BACKUP_TIP_KEY = 'bulk-brew.backupTipSeen';

export interface StorageNoticeOptions {
  /**
   * Offer the backup tip when the browser declines to keep the data. False in the iOS
   * app, whose web view always declines though the warning does not apply there.
   */
  backupTip?: boolean;
}

/** The notice to show, if any: data that could not be read comes first, then not being saved, then the tip. */
export function storageNotice(
  health: StorageHealth,
  tipSeen: boolean,
  { backupTip = true }: StorageNoticeOptions = {},
): StorageNotice | undefined {
  if (health.unreadable.length > 0) return 'unreadable';
  if (health.unsaved) return 'unsaved';
  if (backupTip && health.persistRefused && !tipSeen) return 'backupTip';
  return undefined;
}

const PART_NAMES: Record<string, string> = {
  [STORAGE_KEYS.pool]: 'bulk list',
  [STORAGE_KEYS.decks]: 'decks',
  [STORAGE_KEYS.settings]: 'settings',
};

/** "bulk list", "bulk list and decks", "bulk list, decks, and settings": the parts named in a sentence. */
export function storedPartNames(keys: readonly string[]): string {
  const names = keys.map((k) => PART_NAMES[k] ?? k);
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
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
  /** Keys whose saved value could not be read, for the `unreadable` notice. */
  unreadable: readonly string[];
  /** The backup tip was dismissed or acted on; it does not come back. */
  tipDone(): void;
}

/** The storage notice for a tracked store, following its health as it changes. */
export function useStorageNotice(
  store: TrackedStore,
  options: StorageNoticeOptions = {},
): StorageNoticeState {
  const health = useSyncExternalStore(store.subscribe, store.health);
  const [tipSeen, setTipSeen] = useState(() => readTipSeen());
  const tipDone = useCallback(() => {
    markTipSeen();
    setTipSeen(true);
  }, []);
  return {
    notice: storageNotice(health, tipSeen, options),
    unreadable: health.unreadable,
    tipDone,
  };
}
