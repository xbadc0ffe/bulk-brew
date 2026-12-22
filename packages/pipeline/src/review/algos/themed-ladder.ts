// The themed calibration's own rungs: the builder's themed deck with one side
// of its theme taken away, so judges can be checked on the second way a themed
// deck fails, off theme rather than weak (docs/evaluation.md, "Themed
// calibration"). "hollow" swaps out the payoffs (setup with nothing to pay
// it off), "unsupported" the setup (payoffs with nothing to feed them). Each
// swapped card goes for an unused on-color card of the same mana value that the
// theme rules give nothing for the style, as close in strength as the pool
// has, so the deck loses its theme but not its card quality.

import {
  BuildError,
  factsFor,
  matchCard,
  themeStyleOf,
  type Candidate,
  type CardFacts,
  type CompiledStyle,
  type ThemeSize,
} from '@bulk-brew/core';
import type { BuildContext, BuiltDeck } from '../version.ts';
import { ANSWER_ROLES, headDeck, spellCandidates, spellCopies, swapped } from './ladder.ts';

export type ThemeSide = 'setup' | 'payoff';

/** What the themed rungs read about a card. */
export type ThemeFacts = Pick<CardFacts, 'spell' | 'strength' | 'bucket' | 'creature' | 'roles'>;

export interface ThemeLook {
  facts(id: string): ThemeFacts | undefined;
  /** The card's job for the requested style: a setup or payoff job of weight above 0. */
  sideOf(id: string): ThemeSide | undefined;
  /** The rules give the card nothing for the style: no job, no rider, no exclusion. */
  offTheme(id: string): boolean;
}

/** Share of the deck's spell copies a themed rung must swap, or the request is no theme-sized test. */
export const THEME_SWAP_MIN = 1 / 8;

/** The rung's deck name in the swap's `why`, and its version id. */
export const THEME_RUNG: Record<ThemeSide, 'hollow' | 'unsupported'> = {
  payoff: 'hollow',
  setup: 'unsupported',
};

function holdsAnswer(f: Pick<ThemeFacts, 'roles'> | undefined): boolean {
  return (f?.roles ?? []).some((r) => ANSWER_ROLES.includes(r));
}

/**
 * The deck with every copy of its `side` cards for the style swapped, card by
 * card (lowest mana value first, then id), for unused on-color candidates the
 * rules give nothing for the style: the same mana value first, then the same
 * kind (creature or not), then the same answer status, then the nearest
 * strength, then id. A card with no answer role never takes one that holds
 * one, so the swap brings in no removal. Copies with no replacement left stay.
 */
export function themeSwapDeck(
  deck: BuiltDeck,
  candidates: readonly Candidate[],
  side: ThemeSide,
  look: ThemeLook,
): BuiltDeck {
  const mine = spellCopies(deck, look.facts);
  const out = [...mine.keys()]
    .filter((id) => look.sideOf(id) === side)
    .sort((a, b) => look.facts(a)!.bucket - look.facts(b)!.bucket || (a < b ? -1 : 1));
  const left = new Map<string, number>();
  const pool: Candidate[] = [];
  for (const c of candidates) {
    const id = c.facts.card.id;
    if (mine.has(id) || c.available <= 0 || !look.offTheme(id)) continue;
    left.set(id, c.available);
    pool.push(c);
  }
  const removed = new Map<string, number>();
  const added = new Map<string, number>();
  for (const id of out) {
    const f = look.facts(id)!;
    const answer = holdsAnswer(f);
    let need = mine.get(id)!;
    const keyOf = (c: Candidate) => [
      Math.abs(c.facts.bucket - f.bucket),
      c.facts.creature === f.creature ? 0 : 1,
      holdsAnswer(c.facts) === answer ? 0 : 1,
      Math.abs(c.facts.strength - f.strength),
    ];
    while (need > 0) {
      let best: Candidate | undefined;
      let bestKey: number[] = [];
      for (const c of pool) {
        if ((left.get(c.facts.card.id) ?? 0) <= 0) continue;
        if (holdsAnswer(c.facts) && !answer) continue;
        const key = keyOf(c);
        const i = key.findIndex((k, j) => k !== bestKey[j]);
        // The lowest key wins; a full tie goes to the lower id, and the pool is walked in any order.
        if (
          !best ||
          (i >= 0 && key[i]! < bestKey[i]!) ||
          (i < 0 && c.facts.card.id < best.facts.card.id)
        ) {
          best = c;
          bestKey = key;
        }
      }
      if (!best) break;
      const bid = best.facts.card.id;
      const qty = Math.min(need, left.get(bid)!);
      left.set(bid, left.get(bid)! - qty);
      added.set(bid, (added.get(bid) ?? 0) + qty);
      removed.set(id, (removed.get(id) ?? 0) + qty);
      need -= qty;
    }
  }
  return swapped(deck, removed, added, `ladder: ${THEME_RUNG[side]}`);
}

/** Copies a rung's swap moved, from the explanation `swapped` writes. */
export function movedCopies(deck: Pick<BuiltDeck, 'explanation'>): number {
  const ex = deck.explanation as { removed?: { qty: number }[] } | undefined;
  return (ex?.removed ?? []).reduce((n, x) => n + x.qty, 0);
}

/** The rules' view of the request's style at its size, from the context's pack and config. */
export function themeLook(
  ctx: Pick<BuildContext, 'index' | 'config'>,
  style: CompiledStyle,
  size: ThemeSize,
): ThemeLook {
  const facts = (id: string) => {
    const card = ctx.index.get(id);
    return card ? factsFor(ctx.index, ctx.config, card) : undefined;
  };
  return {
    facts,
    sideOf(id) {
      const card = ctx.index.get(id);
      const m = card && matchCard(card, style, size);
      return m && m.as !== 'excluded' && m.weight > 0 ? m.as : undefined;
    },
    offTheme(id) {
      const card = ctx.index.get(id);
      return !!card && matchCard(card, style, size) === undefined;
    },
  };
}

/** Build one themed rung: the head deck for the themed request, one side swapped out. */
export function themedRung(ctx: BuildContext, side: ThemeSide): BuiltDeck {
  const id = ctx.request.style;
  const style = id ? themeStyleOf(ctx.config, id) : undefined;
  if (!id || !style)
    throw new BuildError(`The ${THEME_RUNG[side]} rung needs a theme or tribe request.`);
  const deck = headDeck(ctx);
  // A nearest deck of another style has no theme of the request's to take apart.
  if (deck.archetype !== id)
    throw new BuildError(`The builder built ${deck.archetype}, not ${id}; no themed rung.`);
  const size = ctx.request.size as ThemeSize;
  return themeSwapDeck(
    deck,
    spellCandidates(ctx, deck, ctx.request.size),
    side,
    themeLook(ctx, style, size),
  );
}
