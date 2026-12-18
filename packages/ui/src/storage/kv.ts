// Tiny promise-based key-value store on IndexedDB, with an in-memory fallback
// for environments that have no IndexedDB (tests, private windows that block it).
// openKv wraps it so a failed save is never silent (trackSaves).

import { STORAGE_KEYS } from './keys.ts';

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  /** Write several keys so that either all or none land. */
  setMany(entries: [key: string, value: unknown][]): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Whether what the app shows is kept on this device. */
export interface StorageHealth {
  /**
   * True while changes may be lost when the app closes: the store only lives in
   * memory, or a save failed and that key has not been saved since.
   */
  unsaved: boolean;
  /** True when the browser declined to keep the data safe from cleanup (`navigator.storage.persist()`). */
  persistRefused: boolean;
}

/** A store that reports its health, for a notice that stays while saving fails. */
export interface TrackedStore extends KeyValueStore {
  /** The same object until the health changes, as useSyncExternalStore needs. */
  health(): StorageHealth;
  subscribe(listener: () => void): () => void;
}

const DB_NAME = 'bulk-brew';
const STORE = 'kv';

/** Saving these is when to ask the browser to keep the data. */
const PERSIST_KEYS = new Set<string>([STORAGE_KEYS.pool, STORAGE_KEYS.decks]);

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB request failed'));
  });
}

function complete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('indexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('indexedDB transaction aborted'));
  });
}

class IndexedDbStore implements KeyValueStore {
  private db: Promise<IDBDatabase> | undefined;

  private tx(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    this.db ??= openDb();
    return this.db.then((db) => db.transaction(STORE, mode).objectStore(STORE));
  }

  async get<T>(key: string): Promise<T | undefined> {
    const store = await this.tx('readonly');
    return (await request(store.get(key))) as T | undefined;
  }

  // Writes wait for the transaction, not the request: a full disk aborts the transaction
  // when it commits, after the put itself has succeeded.
  async set<T>(key: string, value: T): Promise<void> {
    const store = await this.tx('readwrite');
    store.put(value, key);
    await complete(store.transaction);
  }

  async setMany(entries: [string, unknown][]): Promise<void> {
    const store = await this.tx('readwrite');
    for (const [key, value] of entries) store.put(value, key);
    await complete(store.transaction);
  }

  async delete(key: string): Promise<void> {
    const store = await this.tx('readwrite');
    store.delete(key);
    await complete(store.transaction);
  }
}

class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> {
    return this.map.get(key) as T | undefined;
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.map.set(key, value);
  }
  async setMany(entries: [string, unknown][]): Promise<void> {
    for (const [key, value] of entries) this.map.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

export interface TrackOptions {
  /** The store lives only in memory, so nothing outlasts the page. */
  memoryOnly?: boolean;
  /** Asks the browser to keep the data through cleanup; resolves false when it declines. */
  persist?: (() => Promise<boolean>) | undefined;
}

/**
 * Wraps a store so saving cannot fail silently. A key whose save failed stays
 * unsaved until a later save of it lands (each save writes the whole value), and
 * the health says so. A failed setMany is its caller's to report, since a restore
 * changes nothing on screen until it has landed. Once the bulk list or the decks are
 * saved, the browser is asked once to keep the data (Safari can clear a site's
 * storage after seven days without a visit), and a refusal is recorded.
 */
export function trackSaves(inner: KeyValueStore, options: TrackOptions = {}): TrackedStore {
  const memoryOnly = options.memoryOnly === true;
  const failing = new Set<string>();
  const listeners = new Set<() => void>();
  let persistRefused = false;
  let asked = false;
  let health: StorageHealth = { unsaved: memoryOnly, persistRefused };

  const update = () => {
    const unsaved = memoryOnly || failing.size > 0;
    if (unsaved === health.unsaved && persistRefused === health.persistRefused) return;
    health = { unsaved, persistRefused };
    for (const listener of listeners) listener();
  };

  const askToPersist = (keys: string[]) => {
    if (asked || memoryOnly || !options.persist || !keys.some((k) => PERSIST_KEYS.has(k))) return;
    asked = true;
    let answer: Promise<boolean>;
    try {
      answer = options.persist();
    } catch {
      return; // Saving works without it.
    }
    answer.then(
      (granted) => {
        persistRefused = !granted;
        update();
      },
      () => undefined,
    );
  };

  return {
    get: (key) => inner.get(key),
    async set(key, value) {
      try {
        await inner.set(key, value);
      } catch (err) {
        failing.add(key);
        update();
        throw err;
      }
      failing.delete(key);
      update();
      askToPersist([key]);
    },
    async setMany(entries) {
      await inner.setMany(entries);
      for (const [key] of entries) failing.delete(key);
      update();
      askToPersist(entries.map(([key]) => key));
    },
    delete: (key) => inner.delete(key),
    health: () => health,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The browser's persist request, where there is one (not in workers, tests, or older browsers). */
function browserPersist(): (() => Promise<boolean>) | undefined {
  try {
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
    return typeof storage?.persist === 'function' ? () => storage.persist() : undefined;
  } catch {
    return undefined;
  }
}

export function openKv(): TrackedStore {
  try {
    if (typeof indexedDB !== 'undefined')
      return trackSaves(new IndexedDbStore(), { persist: browserPersist() });
  } catch {
    // fall through
  }
  return trackSaves(new MemoryStore(), { memoryOnly: true });
}
