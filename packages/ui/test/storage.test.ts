import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '../src/storage/keys.ts';
import { trackSaves, type KeyValueStore } from '../src/storage/kv.ts';
import {
  BACKUP_TIP_KEY,
  markTipSeen,
  readTipSeen,
  storageNotice,
} from '../src/data/useStorageNotice.ts';

/** A store whose writes fail while `broken` is set, as a full or blocked disk does. */
function flakyStore() {
  const map = new Map<string, unknown>();
  const store = {
    broken: false,
    async get<T>(key: string) {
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
  return store satisfies KeyValueStore & { broken: boolean };
}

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
    expect(kv.health()).toEqual({ unsaved: false, persistRefused: true });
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

describe('storageNotice', () => {
  it('says not saved while that lasts, over the backup tip', () => {
    expect(storageNotice({ unsaved: true, persistRefused: true }, false)).toBe('unsaved');
    expect(storageNotice({ unsaved: true, persistRefused: false }, true)).toBe('unsaved');
  });

  it('gives the backup tip once the browser refused, until it was seen', () => {
    expect(storageNotice({ unsaved: false, persistRefused: true }, false)).toBe('backupTip');
    expect(storageNotice({ unsaved: false, persistRefused: true }, true)).toBeUndefined();
    expect(storageNotice({ unsaved: false, persistRefused: false }, false)).toBeUndefined();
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
