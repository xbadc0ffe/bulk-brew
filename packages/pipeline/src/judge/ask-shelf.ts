// The fixed shelf a deck is graded against, and how it was chosen: real decks
// of the design half, winners and losers, are first measured on a plain ladder
// (one deck and its copies with more and more spells swapped for bulk), then
// the weakest, the middle, and the strongest are kept, with two damaged copies
// below them. Written to eval/judge-shelf.json and then left alone, so grades
// stay comparable. Also the decks and candidates of the commander question.

import type { CardIndex, CardRecord } from '@bulk-brew/core';
import { hash32, loadCorpus, noiseSource, rng, type CorpusDeck } from '../corpus.ts';
import { isLand, resolveDeck, type JudgeDeck } from './ask-deck.ts';
import type { Size } from './ask-prompts.ts';
import { half } from './split.ts';

export const SHELF_SHARES = [1, 2 / 3, 1 / 3, 0] as const;

/** The deck with about `share` of its spell copies swapped for bulk cards of the same colors and nearest cost. */
export function swappedCopy(
  deck: JudgeDeck,
  index: CardIndex,
  bulk: readonly CardRecord[],
  share: number,
  seed: string,
): JudgeDeck {
  const { cards } = resolveDeck(deck, index);
  const spells = cards
    .filter((c) => !isLand(c.card))
    .sort((a, b) => hash32(`${seed}:${a.card.id}`) - hash32(`${seed}:${b.card.id}`));
  const goal = Math.round(spells.reduce((n, c) => n + c.count, 0) * share);
  const next = rng(hash32(`shelf:${seed}`));
  const used = new Set([...deck.cards.map((c) => c.id), ...(deck.commander ?? [])]);
  const colors = new Set(spells.flatMap((c) => c.card.colors));
  const swaps = new Map<string, CardRecord>();
  let done = 0;
  for (const { card, count } of spells) {
    if (done >= goal) break;
    const same = bulk.filter(
      (c) =>
        !used.has(c.id) &&
        !isLand(c) &&
        c.colors.length === card.colors.length &&
        c.colors.every((x) => card.colors.includes(x)) &&
        c.identity.every((x) => colors.has(x)),
    );
    if (!same.length) continue;
    const gap = Math.min(...same.map((c) => Math.abs(c.mv - card.mv)));
    const near = same.filter((c) => Math.abs(c.mv - card.mv) === gap);
    const pick = near[Math.floor(next() * near.length)]!;
    used.add(pick.id);
    swaps.set(card.id, pick);
    done += count;
  }
  return {
    ...deck,
    cards: deck.cards.map((c) => {
      const to = swaps.get(c.id);
      return to ? { id: to.id, name: to.name, count: c.count } : c;
    }),
  };
}

export function judgeDeckOf(d: CorpusDeck, index: CardIndex): JudgeDeck {
  return {
    ...(d.commander ? { commander: d.commander } : {}),
    cards: d.cards.map(([id, count]) => ({ id, name: index.get(id)?.name ?? id, count })),
  };
}

const listKey = (cards: readonly { id: string; count: number }[]) =>
  cards
    .map((c) => `${c.id}${c.count}`)
    .sort()
    .join();

/** Where a shelf's real decks come from: one group known or built to win, one that lost or was made for beginners. */
const SCOUTED: Record<
  Size,
  { strong: (d: CorpusDeck) => boolean; weak: (d: CorpusDeck) => boolean }
> = {
  // Nothing outside says which of these are better, so both groups are the same.
  100: { strong: (d) => d.kind === 'Commander Deck', weak: (d) => d.kind === 'Commander Deck' },
  60: {
    strong: (d) =>
      /^(World Championship|Pro Tour|Challenger|Pioneer Challenger) Deck$/.test(d.kind),
    weak: (d) => /^(Theme Deck|Intro Pack|Planeswalker Deck)$/.test(d.kind),
  },
  40: {
    strong: (d) => d.source === 'draft' && d.wins === 7 && d.games === 7,
    weak: (d) => d.source === 'draft' && d.wins === 0 && d.games === 3,
  },
  20: { strong: (d) => d.kind === 'Jumpstart', weak: (d) => d.kind === 'Jumpstart' },
};
export const SCOUTS_EACH: Record<Size, number> = { 100: 4, 60: 8, 40: 8, 20: 6 };

export interface Scout {
  id: string;
  group: 'strong' | 'weak';
  /** False where nothing outside says which group is better: either end may then come from either. */
  known: boolean;
  deck: JudgeDeck;
}

/** Design-half decks to choose a shelf from, none of them in the exams `taken` holds. */
export function shelfScouts(index: CardIndex, taken: readonly JudgeDeck[], size: Size): Scout[] {
  const seen = new Set(taken.map((d) => listKey(d.cards)));
  const all = loadCorpus()
    .decks.filter(
      (d) =>
        d.size === size &&
        half(d.id) === 'design' &&
        [...(d.commander ?? []), ...d.cards.map(([id]) => id)].every((id) => index.get(id)) &&
        !seen.has(listKey(judgeDeckOf(d, index).cards)),
    )
    .sort((a, b) => hash32(`shelf:${a.id}`) - hash32(`shelf:${b.id}`));
  const used = new Set<string>();
  return (['strong', 'weak'] as const).flatMap((group) => {
    const picks = all
      .filter((d) => SCOUTED[size][group](d) && !used.has(d.id))
      .slice(0, SCOUTS_EACH[size]);
    for (const d of picks) used.add(d.id);
    return picks.map((d) => ({
      id: d.id,
      group,
      known: size === 60 || size === 40,
      deck: judgeDeckOf(d, index),
    }));
  });
}

const bulkCards = (index: CardIndex) =>
  [...noiseSource(index).entries()]
    .filter(([rarity]) => rarity === 'common' || rarity === 'uncommon')
    .flatMap(([, cards]) => cards);

/** A plain ladder to measure the scouts on: one of them, and copies with more and more of it swapped. */
export function ladder(scouts: readonly Scout[], index: CardIndex): JudgeDeck[] {
  const bulk = bulkCards(index);
  const { deck, id } = scouts[0]!;
  return SHELF_SHARES.map((share) => swappedCopy(deck, index, bulk, share, id));
}

export interface ShelfDeck extends JudgeDeck {
  /** Where it comes from. Never shown to the model. */
  from: string;
}

/**
 * The shelf, weakest first: the weakest scout with every spell swapped, the
 * same with two thirds swapped, that scout itself, the one nearest halfway,
 * and the strongest of the strong group. `wins` is each scout's mean on the
 * ladder, so the two ends are decks that both their record and the judge put
 * there.
 */
export function shelfFrom(
  scouts: readonly Scout[],
  wins: ReadonlyMap<string, number>,
  index: CardIndex,
): ShelfDeck[] {
  const bulk = bulkCards(index);
  const by = (list: readonly Scout[]) =>
    [...list].sort((a, b) => wins.get(a.id)! - wins.get(b.id)! || (a.id < b.id ? -1 : 1));
  const all = by(scouts);
  const weak = by(scouts.filter((s) => !s.known || s.group === 'weak'))[0]!;
  const top = by(scouts.filter((s) => !s.known || s.group === 'strong')).at(-1)!;
  const between = (wins.get(weak.id)! + wins.get(top.id)!) / 2;
  const off = (s: Scout) => Math.abs(wins.get(s.id)! - between);
  const middle = all.filter((s) => s !== weak && s !== top).sort((a, b) => off(a) - off(b))[0]!;
  return [
    { from: `${weak.id}, every spell swapped`, ...swappedCopy(weak.deck, index, bulk, 1, weak.id) },
    {
      from: `${weak.id}, two thirds swapped`,
      ...swappedCopy(weak.deck, index, bulk, 2 / 3, weak.id),
    },
    { from: weak.id, ...weak.deck },
    { from: middle.id, ...middle.deck },
    { from: top.id, ...top.deck },
  ];
}

/** Official Commander decks of the design half with one commander, in a fixed mixed order. */
export function commanderDecks(index: CardIndex, count: number): { id: string; deck: JudgeDeck }[] {
  return loadCorpus()
    .decks.filter(
      (d) =>
        d.size === 100 &&
        d.source === 'precon' &&
        d.commander?.length === 1 &&
        half(d.id) === 'design' &&
        [...d.commander, ...d.cards.map(([id]) => id)].every((id) => index.get(id)),
    )
    .sort((a, b) => hash32(`cmd:${a.id}`) - hash32(`cmd:${b.id}`))
    .slice(0, count)
    .map((d, i) => ({ id: `commander-${i + 1}`, deck: judgeDeckOf(d, index) }));
}

/** Legendary creatures people do lead decks with: the more played half. */
export function commanderPool(index: CardIndex): CardRecord[] {
  const all = index.pack.cards.filter(
    (c) =>
      /\bLegendary\b.*\bCreature\b/.test(c.typeLine.split(' // ')[0]!) &&
      c.rank !== undefined &&
      !c.unset &&
      !c.commanderLegality,
  );
  all.sort((a, b) => a.rank! - b.rank!);
  return all.slice(0, Math.ceil(all.length / 2));
}
