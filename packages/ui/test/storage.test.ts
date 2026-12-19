import { describe, expect, it } from 'vitest';
import { addToPool, emptyPool } from '@bulk-brew/core';
import { DEFAULT_SETTINGS } from '../src/data/config.ts';
import { readableValue, STORAGE_KEYS } from '../src/storage/keys.ts';
import { trackSaves, UnreadableKeyError, type KeyValueStore } from '../src/storage/kv.ts';
import {
  BACKUP_TIP_KEY,
  markTipSeen,
  readTipSeen,
  storageNotice,
  storedPartNames,
} from '../src/data/useStorageNotice.ts';

/**
 * A store whose writes fail while `broken` is set, as a full or blocked disk does, and
 * whose reads fail while `readBroken` is set, as a lost IndexedDB connection does.
 */
function flakyStore(saved: Record<string, unknown> = {}) {
  const map = new Map<string, unknown>(Object.entries(saved));
  const store = {
    map,
    broken: false,
    readBroken: false,
    async get<T>(key: string) {
      if (store.readBroken) throw new Error('UnknownError');
      return map.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      if (store.broken) throw new Error('QuotaExceededError');
      map.set(key, value);
    },
    async setMany(entries: [string, unknown][]) {
      if (store.broken) throw new Error('QuotaExceededError');
      for (const [k, v] of entries) map.set(k, v);
    },
    async delete(key: string) {
      map.delete(key);
    },
  };
  return store satisfies KeyValueStore & { broken: boolean; readBroken: boolean };
}

/** Saved data as the app writes it today. */
const POOL = addToPool(emptyPool('2026-12-01T00:00:00.000Z'), [{ cardId: 'a', qty: 3 }]);
const DECKS = [{ id: 'd1', name: 'White 60', size: 60, cards: [{ cardId: 'a', qty: 3 }] }];

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('trackSaves', () => {
  it('reports a failed save, rejects it, and clears once the key is saved again', async () => {
    const inner = flakyStore();
    const kv = trackSaves(inner);
    let told = 0;
    kv.subscribe(() => told++);
    expect(kv.health().unsaved).toBe(false);
    inner.broken = true;
    await expect(kv.set(STORAGE_KEYS.pool, { entries: {} })).rejects.toThrow('QuotaExceeded');
    expect(kv.health().unsaved).toBe(true);
    expect(told).toBe(1);
    inner.broken = false;
    await kv.set(STORAGE_KEYS.pool, { entries: {} });
    expect(kv.health().unsaved).toBe(false);
    expect(told).toBe(2);
  });

  it('stays unsaved until every key that failed has been saved', async () => {
    const inner = flakyStore();
    const kv = trackSaves(inner);
    inner.broken = true;
    await kv.set(STORAGE_KEYS.pool, 1).catch(() => undefined);
    await kv.set(STORAGE_KEYS.decks, 2).catch(() => undefined);
    inner.broken = false;
    // A save of another key says nothing about the pool and decks.
    await kv.set(STORAGE_KEYS.settings, 3);
    expect(kv.health().unsaved).toBe(true);
    await kv.set(STORAGE_KEYS.pool, 1);
    expect(kv.health().unsaved).toBe(true);
    await kv.set(STORAGE_KEYS.decks, 2);
    expect(kv.health().unsaved).toBe(false);
  });

  it('lets a restore that lands clear the keys it wrote, and leaves a failed one to its caller', async () => {
    const inner = flakyStore();
    const kv = trackSaves(inner);
    inner.broken = true;
    await kv.set(STORAGE_KEYS.pool, 1).catch(() => undefined);
    await expect(kv.setMany([[STORAGE_KEYS.decks, []]])).rejects.toThrow();
    expect(kv.health().unsaved).toBe(true);
    inner.broken = false;
    await kv.setMany([
      [STORAGE_KEYS.pool, 1],
      [STORAGE_KEYS.decks, []],
    ]);
    expect(kv.health().unsaved).toBe(false);
  });

  it('is unsaved from the start when the store lives only in memory', async () => {
    const kv = trackSaves(flakyStore(), { memoryOnly: true });
    expect(kv.health().unsaved).toBe(true);
    await kv.set(STORAGE_KEYS.pool, 1);
    expect(kv.health().unsaved).toBe(true);
  });

  it('keeps one health object until something changes', async () => {
    const kv = trackSaves(flakyStore());
    const first = kv.health();
    await kv.set(STORAGE_KEYS.settings, 1);
    expect(kv.health()).toBe(first);
  });

  it('asks once to keep the data after the bulk list or decks save, and records a refusal', async () => {
    let asks = 0;
    const kv = trackSaves(flakyStore(), {
      persist: async () => {
        asks++;
        return false;
      },
    });
    await kv.set(STORAGE_KEYS.settings, 1);
    expect(asks).toBe(0);
    await kv.set(STORAGE_KEYS.pool, 1);
    await kv.set(STORAGE_KEYS.decks, 1);
    await flush();
    expect(asks).toBe(1);
    expect(kv.health()).toEqual({ unsaved: false, persistRefused: true, unreadable: [] });
  });

  it('records nothing when the browser keeps the data, or the request fails', async () => {
    const granted = trackSaves(flakyStore(), { persist: async () => true });
    await granted.set(STORAGE_KEYS.pool, 1);
    await flush();
    expect(granted.health().persistRefused).toBe(false);
    const broken = trackSaves(flakyStore(), { persist: () => Promise.reject(new Error('no')) });
    await broken.set(STORAGE_KEYS.pool, 1);
    await flush();
    expect(broken.health().persistRefused).toBe(false);
    const throws = trackSaves(flakyStore(), {
      persist: () => {
        throw new Error('no');
      },
    });
    await expect(throws.set(STORAGE_KEYS.pool, 1)).resolves.toBeUndefined();
  });

  it('does not ask after a failed save', async () => {
    let asks = 0;
    const inner = flakyStore();
    inner.broken = true;
    const kv = trackSaves(inner, { persist: async () => (asks++, true) });
    await kv.set(STORAGE_KEYS.pool, 1).catch(() => undefined);
    await flush();
    expect(asks).toBe(0);
  });
});

describe('trackSaves when saved data cannot be read', () => {
  it('rejects a read that fails, marks the key, and refuses to save over it', async () => {
    const inner = flakyStore({ [STORAGE_KEYS.pool]: POOL });
    const kv = trackSaves(inner);
    let told = 0;
    kv.subscribe(() => told++);
    inner.readBroken = true;
    await expect(kv.get(STORAGE_KEYS.pool)).rejects.toThrow('UnknownError');
    expect(kv.health().unreadable).toEqual([STORAGE_KEYS.pool]);
    expect(told).toBe(1);
    inner.readBroken = false;
    // The empty list a screen might hold is never written over the real one.
    await expect(kv.set(STORAGE_KEYS.pool, emptyPool())).rejects.toThrow(UnreadableKeyError);
    expect(inner.map.get(STORAGE_KEYS.pool)).toBe(POOL);
    // A refused save is not a failed one: the notice says the data could not be read.
    expect(kv.health().unsaved).toBe(false);
    // Other keys still save.
    await kv.set(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
    expect(inner.map.get(STORAGE_KEYS.settings)).toBe(DEFAULT_SETTINGS);
  });

  it('reads a value of the wrong shape as unreadable, not as nothing saved', async () => {
    const inner = flakyStore({
      [STORAGE_KEYS.pool]: { cards: [] },
      [STORAGE_KEYS.decks]: { d1: {} },
      [STORAGE_KEYS.settings]: 'dark',
    });
    const kv = trackSaves(inner);
    for (const key of Object.values(STORAGE_KEYS))
      await expect(kv.get(key)).rejects.toThrow('not in a shape');
    expect(kv.health().unreadable).toEqual(['pool', 'decks', 'settings']);
    await expect(kv.set(STORAGE_KEYS.decks, [])).rejects.toThrow(UnreadableKeyError);
    expect(inner.map.get(STORAGE_KEYS.decks)).toEqual({ d1: {} });
  });

  it('reads saved data in the current format, and nothing saved, as before', async () => {
    const kv = trackSaves(
      flakyStore({
        [STORAGE_KEYS.pool]: POOL,
        [STORAGE_KEYS.decks]: DECKS,
        [STORAGE_KEYS.settings]: DEFAULT_SETTINGS,
      }),
    );
    expect(await kv.get(STORAGE_KEYS.pool)).toBe(POOL);
    expect(await kv.get(STORAGE_KEYS.decks)).toBe(DECKS);
    expect(await kv.get(STORAGE_KEYS.settings)).toBe(DEFAULT_SETTINGS);
    expect(await trackSaves(flakyStore()).get(STORAGE_KEYS.pool)).toBeUndefined();
    expect(kv.health().unreadable).toEqual([]);
  });

  it('clears the mark once a read works again, and saving resumes', async () => {
    const inner = flakyStore({ [STORAGE_KEYS.decks]: DECKS });
    const kv = trackSaves(inner);
    inner.readBroken = true;
    await kv.get(STORAGE_KEYS.decks).catch(() => undefined);
    inner.readBroken = false;
    expect(await kv.get(STORAGE_KEYS.decks)).toBe(DECKS);
    expect(kv.health().unreadable).toEqual([]);
    await kv.set(STORAGE_KEYS.decks, []);
    expect(inner.map.get(STORAGE_KEYS.decks)).toEqual([]);
  });

  it('lets a restore or a delete replace what could not be read', async () => {
    const inner = flakyStore({ [STORAGE_KEYS.pool]: POOL, [STORAGE_KEYS.decks]: DECKS });
    const kv = trackSaves(inner);
    inner.readBroken = true;
    await kv.get(STORAGE_KEYS.pool).catch(() => undefined);
    await kv.get(STORAGE_KEYS.decks).catch(() => undefined);
    inner.readBroken = false;
    const restored = emptyPool();
    await kv.setMany([[STORAGE_KEYS.pool, restored]]);
    expect(inner.map.get(STORAGE_KEYS.pool)).toBe(restored);
    expect(kv.health().unreadable).toEqual([STORAGE_KEYS.decks]);
    await kv.delete(STORAGE_KEYS.decks);
    expect(kv.health().unreadable).toEqual([]);
  });

  it('checks only the outer shape, and leaves keys it does not know alone', () => {
    expect(readableValue(STORAGE_KEYS.pool, { entries: {}, updatedAt: '' })).toBe(true);
    expect(readableValue(STORAGE_KEYS.pool, { entries: [] })).toBe(false);
    expect(readableValue(STORAGE_KEYS.pool, null)).toBe(false);
    expect(readableValue(STORAGE_KEYS.decks, [])).toBe(true);
    expect(readableValue(STORAGE_KEYS.settings, {})).toBe(true);
    expect(readableValue(STORAGE_KEYS.settings, [])).toBe(false);
    expect(readableValue('other', 7)).toBe(true);
  });
});

describe('storageNotice', () => {
  const health = (over: Partial<Parameters<typeof storageNotice>[0]>) => ({
    unsaved: false,
    persistRefused: false,
    unreadable: [],
    ...over,
  });

  it('says saved data could not be read first, over not saved and the tip', () => {
    const unread = health({ unreadable: ['pool'], unsaved: true, persistRefused: true });
    expect(storageNotice(unread, false)).toBe('unreadable');
  });

  it('says not saved while that lasts, over the backup tip', () => {
    expect(storageNotice(health({ unsaved: true, persistRefused: true }), false)).toBe('unsaved');
    expect(storageNotice(health({ unsaved: true }), true)).toBe('unsaved');
  });

  it('gives the backup tip once the browser refused, until it was seen', () => {
    expect(storageNotice(health({ persistRefused: true }), false)).toBe('backupTip');
    expect(storageNotice(health({ persistRefused: true }), true)).toBeUndefined();
    expect(storageNotice(health({}), false)).toBeUndefined();
  });

  it('leaves the backup tip out where it is not offered, and keeps the other notices', () => {
    const off = { backupTip: false };
    expect(storageNotice(health({ persistRefused: true }), false, off)).toBeUndefined();
    expect(storageNotice(health({ unsaved: true, persistRefused: true }), false, off)).toBe(
      'unsaved',
    );
    expect(storageNotice(health({ unreadable: ['decks'] }), false, off)).toBe('unreadable');
    expect(storageNotice(health({ persistRefused: true }), false, { backupTip: true })).toBe(
      'backupTip',
    );
  });

  it('names the parts that could not be read in a sentence', () => {
    expect(storedPartNames(['pool'])).toBe('bulk list');
    expect(storedPartNames(['pool', 'decks'])).toBe('bulk list and decks');
    expect(storedPartNames(['pool', 'decks', 'settings'])).toBe('bulk list, decks, and settings');
  });

  it('remembers the tip on the device, and survives blocked storage', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
    expect(readTipSeen(storage)).toBe(false);
    markTipSeen(storage);
    expect(map.get(BACKUP_TIP_KEY)).toBe('1');
    expect(readTipSeen(storage)).toBe(true);
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(readTipSeen(blocked)).toBe(false);
    expect(() => markTipSeen(blocked)).not.toThrow();
    expect(readTipSeen(undefined)).toBe(false);
  });
});
