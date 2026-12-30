// Turns decks into questions. Pure: no files, no model, no answers. Nothing in
// an answer key is known here; what scoring needs is kept in `about`, which the
// model never sees.

import { COLORS, type CardRecord } from '@bulk-brew/core';
import { hash32, rng } from '../corpus.ts';
import {
  isLand,
  resolveDeck,
  showDeck,
  viewFor,
  type CardSource,
  type JudgeDeck,
} from './ask-deck.ts';
import type { Effort, Question } from './ask-model.ts';
import { pairSystem, pairUser, type Size } from './ask-prompts.ts';

export interface ExamPair {
  id: string;
  kind: string;
  size: Size;
  a: JudgeDeck;
  b: JudgeDeck;
}

/** Which names the model reads: all, none, none in every second pair, or none in the other pairs. */
export const NAMES = ['shown', 'hidden', 'half', 'other-half'] as const;
export type Names = (typeof NAMES)[number];
export const ORDERS = ['ab', 'ba'] as const;
export type Order = (typeof ORDERS)[number];

export interface JobContext {
  source: CardSource;
  /** Words before a dash that would give a hidden card away (ask-deck.ts). */
  flavor: ReadonlySet<string>;
  effort: Effort;
}

const hiddenAt = (names: Names, i: number) =>
  names === 'hidden' ||
  (names === 'half' && i % 2 === 1) ||
  (names === 'other-half' && i % 2 === 0);

/** Every pair in both orders. */
export function pairQuestions(
  pairs: readonly ExamPair[],
  ctx: JobContext,
  opts: { names: Names; orders?: readonly Order[] },
): Question[] {
  return pairs.flatMap((p, i) => {
    const hidden = hiddenAt(opts.names, i);
    const view = viewFor([p.a, p.b], ctx.source, hidden, p.id, ctx.flavor);
    const a = showDeck(p.a, ctx.source, { view });
    const b = showDeck(p.b, ctx.source, { view });
    return (opts.orders ?? ORDERS).map((order) => ({
      id: `${p.id}-${order}`,
      system: pairSystem(p.size),
      user: order === 'ab' ? pairUser(a, b) : pairUser(b, a),
      effort: ctx.effort,
      about: { ask: 'pair', pair: p.id, kind: p.kind, size: p.size, order, hidden },
    }));
  });
}

export interface OneDeck {
  id: string;
  deck: JudgeDeck;
}

/** A deck against itself with each group of cards listed in another order. */
export function cloneQuestions(decks: readonly OneDeck[], size: Size, ctx: JobContext): Question[] {
  return decks.map(({ id, deck }) => ({
    id: `${id}-clone`,
    system: pairSystem(size),
    user: pairUser(
      showDeck(deck, ctx.source, { orderSeed: `${id}:1` }),
      showDeck(deck, ctx.source, { orderSeed: `${id}:2` }),
    ),
    effort: ctx.effort,
    about: { ask: 'clone', deck: id, size },
  }));
}

const isColorless = (c: CardRecord) => !c.colors.length;

/**
 * The deck with `swaps` of its cheapest spells replaced by rares and mythics of
 * five mana and up in its colors: each looks stronger alone, and together they
 * leave the deck unable to play its first turns.
 */
export function expensiveCopy(
  deck: JudgeDeck,
  source: CardSource,
  pool: readonly CardRecord[],
  swaps: number,
  seed: string,
): JudgeDeck {
  const { cards } = resolveDeck(deck, source);
  // Main colors only: a splash would make the swapped card uncastable, not costly.
  const spells = cards.filter((c) => !isLand(c.card));
  const copies = (list: typeof spells) => list.reduce((n, c) => n + c.count, 0);
  const colors = new Set(
    COLORS.filter(
      (x) => copies(spells.filter((c) => c.card.colors.includes(x))) >= copies(spells) / 5,
    ),
  );
  const held = new Set(cards.map((c) => c.card.id));
  const costly = pool.filter(
    (c) =>
      (c.rarity === 'rare' || c.rarity === 'mythic') &&
      c.mv >= 5 &&
      c.mv <= 7 &&
      !c.unset &&
      !isLand(c) &&
      !held.has(c.id) &&
      !isColorless(c) &&
      c.colors.every((x) => colors.has(x)) &&
      c.identity.every((x) => colors.has(x)),
  );
  const next = rng(hash32(`trap:${seed}`));
  const cheap = spells
    .filter((c) => c.card.mv <= 2)
    .flatMap((c) => Array.from({ length: c.count }, () => c.card))
    .sort((a, b) => a.mv - b.mv || (a.id < b.id ? -1 : 1))
    .slice(0, swaps);
  const count = new Map(deck.cards.map((c) => [c.id, { ...c }]));
  for (const c of cheap) {
    const out = count.get(c.id)!;
    if (--out.count === 0) count.delete(c.id);
    const [pick] = costly.splice(Math.floor(next() * costly.length), 1);
    if (!pick) throw new Error('not enough costly cards in these colors');
    count.set(pick.id, { id: pick.id, name: pick.name, count: 1 });
  }
  return { ...deck, cards: [...count.values()] };
}
