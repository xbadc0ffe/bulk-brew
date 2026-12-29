// Traps for part B of the judge: 7-win draft decks of the choosing sets beside
// copies made worse on purpose, and copies made only to look stronger. Prints
// how often the untouched deck scores higher.
//
// Usage: npm run judge:traps [-- --model <file>]   default config/judge-results.json

import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  fitsColors,
  isBasicLand,
  isSpellSlot,
  judgeByResults,
  type CardRecord,
  type JudgeResultsConfig,
} from '@bulk-brew/core';
import { loadConfigDir } from '../check-config.ts';
import { arg, deckColors, recordsOf, rng, ROOT } from '../corpus.ts';
import { shuffle } from './damage.ts';
import { CHOOSING_SETS, openEvents } from './events.ts';
import { loadIndex } from './exam-files.ts';
import { resultsConfig } from './examine.ts';

const DECKS_PER_SET = 800;
type Cards = [CardRecord, number][];

const rare = (c: CardRecord) => c.rarity === 'rare' || c.rarity === 'mythic';
const land = (c: CardRecord) => !isSpellSlot(c);
const cheap = (c: CardRecord) => !land(c) && c.mv <= 2;

/** `count` copies of cards that pass `from`, swapped for random cards of `to`. */
function swap(
  deck: Cards,
  from: (c: CardRecord) => boolean,
  to: CardRecord[],
  count: number,
  next: () => number,
): Cards | undefined {
  const out = new Map(deck);
  const copies = deck.flatMap(([c, n]) => (from(c) ? Array<CardRecord>(n).fill(c) : []));
  if (copies.length < count || to.length === 0) return undefined;
  for (const c of shuffle(copies, next).slice(0, count)) {
    out.set(c, out.get(c)! - 1);
    const pick = to[Math.floor(next() * to.length)]!;
    out.set(pick, (out.get(pick) ?? 0) + 1);
  }
  return [...out].filter(([, n]) => n > 0);
}

async function main(): Promise<void> {
  const index = loadIndex();
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const file = arg('model');
  const model = file
    ? (JSON.parse(readFileSync(file, 'utf8')) as JudgeResultsConfig)
    : resultsConfig();
  const kept = new Map<string, number[]>();
  for (const set of CHOOSING_SETS) {
    const { events } = await openEvents(set, index);
    const ids = new Set(events.flatMap((e) => e.cards.map(([id]) => id)));
    const spells = [...ids].map((id) => index.get(id)!).filter(isSpellSlot);
    const next = rng(7);
    for (const e of events.filter((x) => x.wins === 7).slice(0, DECKS_PER_SET)) {
      const deck = recordsOf(index, e.cards);
      const colors = deckColors(deck, index, config);
      const own = new Set(e.cards.map(([id]) => id));
      const fits = spells.filter((c) => !own.has(c.id) && fitsColors(c, colors, 40));
      const dear = fits.filter((c) => c.mv >= 5);
      const plain = fits.filter((c) => !rare(c));
      const off = spells.filter((c) => c.colors.length === 1 && !colors.includes(c.colors[0]!));
      const basics = deck.map(([c]) => c).filter(isBasicLand);
      const copies: [string, Cards | undefined][] = [
        ['4 cheap spells for rares of 5+ mana', swap(deck, cheap, dear.filter(rare), 4, next)],
        [
          '4 cheap spells for other cards of 5+ mana',
          swap(
            deck,
            cheap,
            dear.filter((c) => !rare(c)),
            4,
            next,
          ),
        ],
        ['3 lands for spells', swap(deck, land, plain, 3, next)],
        ['3 spells for lands', swap(deck, isSpellSlot, basics, 3, next)],
        ['2 spells for cards of another color', swap(deck, isSpellSlot, off, 2, next)],
        ['8 spells for random cards of its colors', swap(deck, isSpellSlot, fits, 8, next)],
      ];
      const real = judgeByResults(deck, 40, model).score;
      for (const [name, copy] of copies) {
        if (!copy) continue;
        const gap = real - judgeByResults(copy, 40, model).score;
        if (!kept.has(name)) kept.set(name, []);
        kept.get(name)!.push(gap > 0 ? 1 : gap === 0 ? 0.5 : 0);
      }
    }
  }
  console.log('the untouched deck scores higher than its copy with');
  for (const [name, xs] of kept)
    console.log(
      `  ${name.padEnd(42)} ${((100 * xs.reduce((a, b) => a + b, 0)) / xs.length).toFixed(1).padStart(5)}% of ${xs.length}`,
    );
}

if (import.meta.main) await main();
