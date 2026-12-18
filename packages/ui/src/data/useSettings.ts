import { useCallback, useEffect, useRef, useState } from 'react';
import type { Settings } from '@bulk-brew/core';
import type { KeyValueStore } from '../storage/kv.ts';
import { DEFAULT_SETTINGS } from './config.ts';

const SETTINGS_KEY = 'settings';

export interface SettingsState {
  settings: Settings;
  /** False until the stored settings were read, and while they could not be; controls should wait for it. */
  loaded: boolean;
  /** The stored settings could not be read: nothing saves over them. */
  readFailed: boolean;
  update(partial: Partial<Settings>): void;
  reset(): void;
  /**
   * Take settings just written to storage, as a restore does, over the current ones.
   * They count as read, so this also ends a read that failed.
   */
  replaceAll(partial: Partial<Settings>): void;
}

function merge(saved: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(saved ?? {}),
    maxCopies: { ...DEFAULT_SETTINGS.maxCopies, ...(saved?.maxCopies ?? {}) },
  };
}

/** User settings over the shipped defaults, persisted in the key-value store. */
export function useSettings(kv: KeyValueStore): SettingsState {
  const [settings, setSettings] = useState<Settings>(() => merge(undefined));
  const [loaded, setLoaded] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const dirty = useRef(false);
  /** Keys edited before the stored value arrived; those edits win over the load. */
  const edited = useRef(new Set<keyof Settings>());
  /** A restore before the load wins outright. */
  const replaced = useRef(false);

  useEffect(() => {
    let cancelled = false;
    kv.get<Partial<Settings>>(SETTINGS_KEY)
      .then((saved) => {
        if (cancelled) return;
        if (saved && !replaced.current) {
          setSettings((current) => {
            const fromStore = merge(saved);
            for (const key of edited.current) {
              (fromStore as unknown as Record<string, unknown>)[key] = current[key];
            }
            return fromStore;
          });
          if (edited.current.size > 0) dirty.current = true;
        }
        setLoaded(true);
      })
      .catch(() => {
        // Not read is not the defaults: stay unloaded, so controls wait and nothing saves.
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
    kv.set(SETTINGS_KEY, settings).catch(() => undefined);
  }, [kv, settings, loaded]);

  const update = useCallback((partial: Partial<Settings>) => {
    dirty.current = true;
    for (const key of Object.keys(partial) as (keyof Settings)[]) edited.current.add(key);
    setSettings((s) => merge({ ...s, ...partial }));
  }, []);

  const reset = useCallback(() => {
    dirty.current = true;
    edited.current = new Set(Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]);
    setSettings(merge(undefined));
  }, []);

  const replaceAll = useCallback(
    (partial: Partial<Settings>) => {
      replaced.current = true;
      update(partial);
      setReadFailed(false);
      setLoaded(true);
    },
    [update],
  );

  return { settings, loaded, readFailed, update, reset, replaceAll };
}
