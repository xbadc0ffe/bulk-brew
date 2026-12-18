/** Keys in the key-value store. Restore and "clear all data" touch all of them. */
export const STORAGE_KEYS = {
  pool: 'pool',
  decks: 'decks',
  settings: 'settings',
} as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Whether a stored value has the shape the app reads: a bulk list with its entries,
 * a list of decks, a settings object. Only the outer shape is checked, as loosely as
 * the loaders read it, so every value saved so far still reads. Nothing saved
 * (`undefined`) reads as none; any other shape is unreadable, never empty.
 */
export function readableValue(key: string, value: unknown): boolean {
  if (value === undefined) return true;
  switch (key) {
    case STORAGE_KEYS.pool:
      return isRecord(value) && isRecord(value.entries);
    case STORAGE_KEYS.decks:
      return Array.isArray(value);
    case STORAGE_KEYS.settings:
      return isRecord(value);
    default:
      return true;
  }
}
