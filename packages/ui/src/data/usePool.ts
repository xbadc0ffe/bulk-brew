import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addToPool,
  emptyPool,
  removeFromPool,
  setPoolQty,
  type Pool,
  type PoolEntry,
} from '@bulk-brew/core';
import type { KeyValueStore } from '../storage/kv.ts';

const POOL_KEY = 'pool';

export interface PoolActions {
  add(entries: PoolEntry[]): void;
  remove(cardId: string, qty?: number): void;
  setQty(cardId: string, qty: number): void;
  clear(): void;
  /** Apply any pure pool function, for deck commits and returns. */
  transform(fn: (pool: Pool) => Pool): void;
  /**
   * Replace the whole pool with one just written to storage, as a restore does. It
   * counts as read, so it also ends a read that failed.
   */
  replaceAll(pool: Pool): void;
}

export interface PoolState {
  pool: Pool;
  /** False until the saved pool has been read from storage, and while it could not be. */
  loaded: boolean;
  /** The saved pool could not be read: it is not shown as empty and nothing saves over it. */
  readFailed: boolean;
  actions: PoolActions;
}

/** The active pool, loaded from and saved to the key-value store. */
export function usePool(kv: KeyValueStore): PoolState {
  const [pool, setPool] = useState<Pool>(() => emptyPool());
  const [loaded, setLoaded] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const dirty = useRef(false);
  /** A restore before the load wins outright. */
  const replaced = useRef(false);

  useEffect(() => {
    let cancelled = false;
    kv.get<Pool>(POOL_KEY)
      .then((saved) => {
        if (cancelled) return;
        // Never clobber edits made while the saved pool was still loading.
        if (saved && saved.entries && !dirty.current && !replaced.current) setPool(saved);
        setLoaded(true);
      })
      .catch(() => {
        // Not read is not empty: stay unloaded, so nothing shows it as empty or saves it.
        if (!cancelled && !replaced.current) setReadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [kv]);

  useEffect(() => {
    if (!loaded || !dirty.current) return;
    dirty.current = false;
    // A failed save is not lost: the store marks the key unsaved and the app says so.
    kv.set(POOL_KEY, pool).catch(() => undefined);
  }, [kv, pool, loaded]);

  const update = useCallback((fn: (p: Pool) => Pool) => {
    dirty.current = true;
    setPool(fn);
  }, []);

  const actions: PoolActions = {
    add: useCallback((entries) => update((p) => addToPool(p, entries)), [update]),
    remove: useCallback((cardId, qty) => update((p) => removeFromPool(p, cardId, qty)), [update]),
    setQty: useCallback((cardId, qty) => update((p) => setPoolQty(p, cardId, qty)), [update]),
    clear: useCallback(() => update(() => emptyPool()), [update]),
    transform: useCallback((fn) => update(fn), [update]),
    replaceAll: useCallback(
      (next) => {
        replaced.current = true;
        update(() => next);
        setReadFailed(false);
        setLoaded(true);
      },
      [update],
    ),
  };

  return { pool, loaded, readFailed, actions };
}
