// The calibration ladder's middle rungs: the current builder's deck made worse
// by a known amount, so a judging instrument can be checked on an order it must
// find (docs/evaluation.md, "Calibration"). Both keep the lands and the
// commander and swap spells only, so mana and colors stay the builder's; the
// diluted rung is built on the weakened one, so their order is built in.

import {
  buildDeck,
  factsFor,
  identityWithin,
  listCandidates,
  normalizeColors,
  type Candidate,
  type CardFacts,
  type Color,
} from '@bulk-brew/core';
import { hash32, rng } from '../../corpus.ts';
import type { BuildContext, BuiltDeck, ReviewSize } from '../version.ts';
import { toBuildRequest, toBuiltDeck } from './head.ts';

/** Copies the weakened rung swaps: three or four of the deck's best spells. */
export const WEAKEN_COPIES: Record<ReviewSize, number> = { 100: 4, 60: 4, 40: 3, 20: 3 };
/** Share of the builder's spell copies left in the weakened deck that the diluted rung swaps out. */
export const DILUTE_SHARE = 1 / 3;
/** Roles that answer the opponent: a card holding one never dilutes a deck. */
export const ANSWER_ROLES: readonly string[] = ['removal', 'sweeper', 'cheapInteraction'];

/** What the rungs read about a card: whether it takes a spell slot, and its strength. */
export type FactsOf = (id: string) => Pick<CardFacts, 'spell' | 'strength'> | undefined;

/** Unused candidates, weakest first by the builder's own strength, then id. */
function weakestFirst(candidates: readonly Candidate[], used: ReadonlySet<string>): Candidate[] {
  return candidates
    .filter((c) => !used.has(c.facts.card.id))
    .sort(
      (a, b) => a.facts.strength - b.facts.strength || (a.facts.card.id < b.facts.card.id ? -1 : 1),
    );
}

type Card = BuiltDeck['cards'][number];

/** Spells the deck could add: the builder's own legal candidates, on the deck's color identity. */
export function spellCandidates(
  ctx: Pick<BuildContext, 'pool' | 'index' | 'config' | 'settings'>,
  deck: BuiltDeck,
  size: ReviewSize,
): Candidate[] {
  const colors: Color[] = normalizeColors(deck.colors ?? []);
  return listCandidates(ctx.pool, ctx.index, ctx.config, ctx.settings, colors, size).filter(
    (c) =>
      c.facts.spell && identityWithin(c.facts.card, colors) && c.facts.card.id !== deck.commander,
  );
}

/** The deck's swappable copies: spells other than the commander, by id. */
export function spellCopies(deck: BuiltDeck, factsOf: FactsOf): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of deck.cards)
    if (c.id !== deck.commander && factsOf(c.id)?.spell)
      out.set(c.id, (out.get(c.id) ?? 0) + c.qty);
  return out;
}

function shuffleInPlace<T>(items: T[], next: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
}

/** The deck with `removed` copies taken out and `added` put in; the swap is in the explanation. */
export function swapped(
  deck: BuiltDeck,
  removed: ReadonlyMap<string, number>,
  added: ReadonlyMap<string, number>,
  why: string,
): BuiltDeck {
  const left = new Map(removed);
  const cards: Card[] = [];
  for (const c of deck.cards) {
    const take = Math.min(c.qty, left.get(c.id) ?? 0);
    left.set(c.id, (left.get(c.id) ?? 0) - take);
    if (c.qty - take > 0) cards.push({ ...c, qty: c.qty - take });
  }
  for (const [id, qty] of added) if (qty > 0) cards.push({ id, qty, why });
  const list = (m: ReadonlyMap<string, number>) =>
    [...m].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
  return {
    name: deck.name,
    archetype: deck.archetype,
    ...(deck.colors ? { colors: deck.colors } : {}),
    ...(deck.commander ? { commander: deck.commander } : {}),
    cards,
    basics: deck.basics,
    explanation: { removed: list(removed), added: list(added) },
  };
}

/**
 * Rung 1: the weakened rung's deck diluted. Its swap of the best spells for
 * the weakest unused cards stands, and then a third of the builder's spell
 * copies left in it, drawn at random by the seed, go copy for copy for random
 * unused on-color candidates that hold no answer role, each 1 to its allowed
 * copies. Built on the weakened deck with no answers coming in, it sits below
 * that rung (random candidates had often brought in real removal and beaten
 * it); random cards rather than the pool's weakest keep it above a random
 * pile (the weakest made it lose to one).
 */
export function diluteDeck(
  deck: BuiltDeck,
  candidates: readonly Candidate[],
  factsOf: FactsOf,
  copies: number,
  seed: number,
): BuiltDeck {
  const weak = weakenDeck(deck, candidates, factsOf, copies);
  const ex = weak.explanation as { removed: Swap[]; added: Swap[] };
  const removed = new Map(ex.removed.map((x) => [x.id, x.qty]));
  const added = new Map(ex.added.map((x) => [x.id, x.qty]));
  const mine = spellCopies(deck, factsOf);
  const kept = [...mine.keys()]
    .sort()
    .flatMap((id) => Array<string>(mine.get(id)! - (removed.get(id) ?? 0)).fill(id));
  const next = rng(hash32(`review:ladder:dilute:${seed}`));
  shuffleInPlace(kept, next);
  const used = new Set([...mine.keys(), ...added.keys()]);
  const fresh = candidates
    .filter(
      (c) =>
        !used.has(c.facts.card.id) &&
        c.available > 0 &&
        !(c.facts.roles ?? []).some((r) => ANSWER_ROLES.includes(r)),
    )
    .sort((a, b) => (a.facts.card.id < b.facts.card.id ? -1 : 1));
  shuffleInPlace(fresh, next);
  let left = Math.round(kept.length * DILUTE_SHARE);
  let moved = 0;
  for (const c of fresh) {
    if (left <= 0) break;
    const qty = Math.min(left, 1 + Math.floor(next() * c.available));
    added.set(c.facts.card.id, qty);
    left -= qty;
    moved += qty;
  }
  // As many copies leave as came in, so a pool too thin to refill keeps the rest.
  for (const id of kept.slice(0, moved)) removed.set(id, (removed.get(id) ?? 0) + 1);
  return swapped(deck, removed, added, 'ladder: diluted');
}

type Swap = { id: string; qty: number };

/**
 * Rung 2: the deck's strongest spells by the builder's own strength, best
 * first, swapped copy for copy for the weakest on-color candidates it does not
 * run, until `copies` copies have moved.
 */
export function weakenDeck(
  deck: BuiltDeck,
  candidates: readonly Candidate[],
  factsOf: FactsOf,
  copies: number,
): BuiltDeck {
  const mine = spellCopies(deck, factsOf);
  const strength = (id: string) => factsOf(id)?.strength ?? 0;
  const best = [...mine.keys()].sort((a, b) => strength(b) - strength(a) || (a < b ? -1 : 1));
  const worst = weakestFirst(candidates, new Set(mine.keys()));
  let want = Math.min(
    copies,
    worst.reduce((n, c) => n + c.available, 0),
  );
  const removed = new Map<string, number>();
  for (const id of best) {
    if (want <= 0) break;
    const qty = Math.min(want, mine.get(id)!);
    removed.set(id, qty);
    want -= qty;
  }
  const added = new Map<string, number>();
  let left = [...removed.values()].reduce((n, q) => n + q, 0);
  for (const c of worst) {
    if (left <= 0) break;
    const qty = Math.min(left, c.available);
    added.set(c.facts.card.id, qty);
    left -= qty;
  }
  return swapped(deck, removed, added, 'ladder: weakest');
}

/** The current builder's deck for the request, as `head` builds it. */
export function headDeck(ctx: BuildContext): BuiltDeck {
  return toBuiltDeck(
    buildDeck(toBuildRequest(ctx.request, ctx.settings), ctx.pool, ctx.index, ctx.config),
  );
}

/** Card facts by id from the context's pack and config. */
export function factsLookup(ctx: Pick<BuildContext, 'index' | 'config'>): FactsOf {
  return (id) => {
    const card = ctx.index.get(id);
    return card ? factsFor(ctx.index, ctx.config, card) : undefined;
  };
}
