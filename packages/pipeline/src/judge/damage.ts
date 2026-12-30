// A real deck's damaged copy: a third of its nonland spells swapped for random
// cards of the same colors and the nearest mana value (docs/judge.md), from a
// bulk box or, for a rebuilt draft deck, from the packs of its own set.

import {
  factsFor,
  fitsColors,
  hasColorlessPip,
  type BulkBrewConfig,
  type CardIndex,
  type CardRecord,
  type Color,
  type DeckSize,
  type Rarity,
} from '@bulk-brew/core';
import { deckColors, RARITY_SHARE, recordsOf } from '../corpus.ts';

/** What the exams swap; docs/judge.md. */
export const SHARE = 1 / 3;

export type RarityOdds = readonly (readonly [Rarity, number])[];

/** A pack's seven commons, three uncommons, and one rare, a mythic one time in eight. */
export const BOOSTER_ODDS: RarityOdds = [
  ['common', 7 / 11],
  ['uncommon', 3 / 11],
  ['rare', 7 / 88],
  ['mythic', 1 / 88],
];

function pickRarity(odds: RarityOdds, next: () => number): Rarity {
  let roll = next();
  for (const [rarity, share] of odds) {
    if (roll < share) return rarity;
    roll -= share;
  }
  return 'common';
}

export function shuffle<T>(xs: readonly T[], next: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** One of the ten cards nearest in popularity within one mana; undefined when none is near. */
function likePopular(
  card: CardRecord,
  pool: readonly CardRecord[],
  next: () => number,
): CardRecord | undefined {
  if (card.rank === undefined) return undefined;
  const far = (c: CardRecord) => Math.abs(Math.log(c.rank! / card.rank!));
  const close = pool
    .filter((c) => c.rank !== undefined && Math.abs(c.mv - card.mv) <= 1 && far(c) < Math.log(1.5))
    .sort((a, b) => far(a) - far(b))
    .slice(0, 10);
  return close[Math.floor(next() * close.length)];
}

/** The damaged main deck, or undefined when too few of its cards have a stand-in. */
export function damage(
  deck: { size: DeckSize; commander?: string[]; cards: [string, number][] },
  source: Map<Rarity, CardRecord[]>,
  index: CardIndex,
  config: BulkBrewConfig,
  next: () => number,
  odds: RarityOdds = RARITY_SHARE,
  share = SHARE,
  /** Swap in cards about as popular in Commander as the ones they replace, so only the deck's plan is lost. */
  samePopularity = false,
): [string, number][] | undefined {
  const isSpell = (card: CardRecord) => {
    const f = factsFor(index, config, card);
    return f.spell && !f.mdfcLand;
  };
  const records = recordsOf(index, deck.cards);
  const colors: Color[] = deck.commander
    ? deck.commander.flatMap((id) => index.get(id)!.identity)
    : deckColors(records, index, config);
  const spells = records.filter(([card]) => isSpell(card));
  const goal = Math.round(spells.reduce((n, [, q]) => n + q, 0) * share);
  const used = new Set([...deck.cards.map(([id]) => id), ...(deck.commander ?? [])]);
  const swaps = new Map<string, string>();
  let done = 0;
  for (const [card, copies] of shuffle(spells, next)) {
    if (done >= goal) break;
    if (Math.abs(done + copies - goal) > goal - done) continue;
    const same = (c: CardRecord) =>
      isSpell(c) &&
      !used.has(c.id) &&
      c.colors.length === card.colors.length &&
      c.colors.every((x) => card.colors.includes(x)) &&
      fitsColors(c, colors, deck.size) &&
      !hasColorlessPip(c) &&
      !(deck.size === 100 && c.commanderLegality);
    const first = pickRarity(odds, next);
    const order = [first, ...odds.map(([r]) => r).filter((r) => r !== first)];
    const pool = order.map((r) => source.get(r)!.filter(same)).find((list) => list.length > 0);
    if (!pool) continue;
    const gap = Math.min(...pool.map((c) => Math.abs(c.mv - card.mv)));
    const near = pool.filter((c) => Math.abs(c.mv - card.mv) === gap);
    const pick = samePopularity
      ? likePopular(
          card,
          order.flatMap((r) => source.get(r)!.filter(same)),
          next,
        )
      : near[Math.floor(next() * near.length)]!;
    if (!pick) continue;
    used.add(pick.id);
    swaps.set(card.id, pick.id);
    done += copies;
  }
  if (done < goal * 0.9) return undefined;
  return deck.cards.map(([id, n]) => [swaps.get(id) ?? id, n]);
}
