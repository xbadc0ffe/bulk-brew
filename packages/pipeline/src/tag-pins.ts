// Keeps our tag names stable when Scryfall changes theirs. Tagger tags have an
// id that survives a rename, so config/tag-ids.json pins each name we rely on
// to its id: a renamed tag keeps reaching the pack under the name we know (the
// new name comes along too), and a deleted one keeps the cards the last pack
// gave it. Without this, one rename at Scryfall stops the weekly refresh, and
// an installed app refuses every pack that lacks a name its config uses.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { CardRecord } from '@bulk-brew/core';
import type { TaggerTag } from './scryfall.ts';
import type { TagMap } from './tags.ts';

export const TAG_IDS_FILE = 'tag-ids.json';

/** Our tag name -> Scryfall's tag id. Two names may share an id after a rename. */
export type TagPins = ReadonlyMap<string, string>;

export const NO_PINS: TagPins = new Map();

/** A tag this small may halve by one or two edits, so it is not reported. */
const SHRINK_FROM = 10;

export function loadTagPins(configDir: string): TagPins {
  const file = JSON.parse(readFileSync(path.join(configDir, TAG_IDS_FILE), 'utf8')) as {
    tags: Record<string, string>;
  };
  return new Map(Object.entries(file.tags));
}

/**
 * The names a tag goes by in the pack: every name pinned to its id, and
 * Scryfall's own unless that name is pinned to another tag.
 */
export function namesFor(pins: TagPins): (tag: Pick<TaggerTag, 'id' | 'slug'>) => string[] {
  const byId = new Map<string, string[]>();
  for (const [name, id] of pins) byId.set(id, [...(byId.get(id) ?? []), name]);
  return (tag) => {
    const pinned = byId.get(tag.id) ?? [];
    const taken = pins.has(tag.slug);
    return taken ? pinned : [tag.slug, ...pinned];
  };
}

/**
 * Give each pinned tag that Scryfall no longer has the cards the previous pack
 * gave it. Returns the names carried over, with their card counts.
 */
export function carryTags(
  map: TagMap,
  tags: readonly TaggerTag[],
  pins: TagPins,
  previous: readonly Pick<CardRecord, 'id' | 'tags'>[] | undefined,
): Map<string, number> {
  const live = new Set(tags.map((t) => t.id));
  const gone = new Set([...pins].filter(([, id]) => !live.has(id)).map(([name]) => name));
  const carried = new Map([...gone].map((name) => [name, 0]));
  if (!gone.size) return carried;
  for (const card of previous ?? [])
    for (const t of card.tags) {
      if (!gone.has(t)) continue;
      let set = map.get(card.id);
      if (!set) map.set(card.id, (set = new Set()));
      set.add(t);
      carried.set(t, carried.get(t)! + 1);
    }
  return carried;
}

function countTags(cards: readonly Pick<CardRecord, 'tags'>[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const c of cards) for (const t of c.tags) n.set(t, (n.get(t) ?? 0) + 1);
  return n;
}

/** Pinned tags that go by another name at Scryfall now. Both names reach the pack, so this is only news. */
export function renamedTags(tags: readonly TaggerTag[], pins: TagPins): string[] {
  const byId = new Map(tags.map((t) => [t.id, t]));
  const out: string[] = [];
  for (const [name, id] of pins) {
    const slug = byId.get(id)?.slug;
    if (slug && !pins.has(slug)) out.push(`"${name}" is "${slug}" now`);
  }
  return out.sort();
}

/**
 * Changes to the tags we rely on that may move decks, one line each: deleted,
 * or holding under half the cards the previous pack gave them.
 */
export function tagWarnings(
  pins: TagPins,
  carried: ReadonlyMap<string, number>,
  cards: readonly Pick<CardRecord, 'tags'>[],
  previous: readonly Pick<CardRecord, 'tags'>[] | undefined,
): string[] {
  const out = [...carried].map(([name, n]) =>
    n
      ? `Scryfall deleted "${name}"; its ${n} cards were kept from the last pack`
      : `Scryfall deleted "${name}", and there was no earlier pack to keep its cards from`,
  );
  if (previous) {
    const now = countTags(cards);
    for (const [name, before] of countTags(previous)) {
      const n = now.get(name) ?? 0;
      if (pins.has(name) && !carried.has(name) && before >= SHRINK_FROM && n * 2 < before)
        out.push(`"${name}" went from ${before} cards to ${n}`);
    }
  }
  return out.sort();
}
