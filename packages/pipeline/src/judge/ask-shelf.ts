// The fixed shelf a deck is graded against: per size, one real deck from the
// design half and copies of it with a third, two thirds, and all of its spells
// swapped for bulk cards of the same colors and nearest cost. The order is
// known because each step only does more harm. Written once to
// eval/judge-shelf.json and then left alone, so grades stay comparable.
// Also the Commander decks and candidates of the commander question.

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

/** Product kinds that stand for an ordinary good deck of each size. */
const SHELF_KINDS: Record<Size, readonly string[]> = {
  100: ['Commander Deck'],
  60: ['Challenger Deck', 'Pioneer Challenger Deck', 'Event Deck'],
  40: ['Draft'],
  20: ['Jumpstart'],
};

/** Every size's shelf, weakest first. `taken` are decks of the exams, which no shelf may hold. */
export function makeShelf(
  index: CardIndex,
  taken: readonly JudgeDeck[],
): Record<string, JudgeDeck[]> {
  const bulk = [...noiseSource(index).entries()]
    .filter(([rarity]) => rarity === 'common' || rarity === 'uncommon')
    .flatMap(([, cards]) => cards);
  const seen = new Set(taken.map((d) => listKey(d.cards)));
  const corpus = loadCorpus().decks;
  const out: Record<string, JudgeDeck[]> = {};
  for (const size of [100, 60, 40, 20] as const) {
    const real = corpus
      .filter(
        (d) =>
          d.size === size &&
          SHELF_KINDS[size].includes(d.kind) &&
          half(d.id) === 'design' &&
          (d.source !== 'draft' || d.wins === 7) &&
          d.cards.every(([id]) => index.get(id)) &&
          !seen.has(listKey(judgeDeckOf(d, index).cards)),
      )
      .sort((a, b) => hash32(`shelf:${a.id}`) - hash32(`shelf:${b.id}`))[0];
    if (!real) throw new Error(`no design deck left for the ${size}-card shelf`);
    const deck = judgeDeckOf(real, index);
    // One seed for every share, so a deck lower on the shelf keeps the harm of the one above.
    out[size] = SHELF_SHARES.map((share) => swappedCopy(deck, index, bulk, share, real.id));
  }
  return out;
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
