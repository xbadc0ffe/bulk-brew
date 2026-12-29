// Fit part B of the judge (docs/judge.md): weights over set-free traits
// (packages/core/src/judge/traits.ts) from finished draft events, written to
// config/judge-results.json.
//
// Usage: npm run judge:fit [-- --without <family,...> --out <file>]
//        --without: families of traits to leave out ("none" for a fit on all), instead of the
//        shipped choice; it needs --out
//
// The pilot's win rate and rank and the set are inputs of the fit and are
// then left out of the score, so a deck gets no credit for who played it. An
// event stops at 7 wins or 3 losses; logit.ts says why win and loss counts are
// the right weights for that. Checks: each design set scored by a fit that
// never saw it, then the choosing sets by the fit on all design sets. The
// sealed sets cannot be opened from here (events.ts).
//
// Rarity is left out on purpose. With it the fit is right on 63.2% of the
// choosing sets' matched pairs instead of 60.3, but draft decks only show
// rares that a drafter chose to play. It then takes any rare for a good one:
// swap four cheap spells for random rares of five or more mana and it prefers
// the swapped deck nine times in ten (npm run judge:traps). A bulk box is full
// of such rares.
//
// Shapes tried without rarity on 2026-12-29 in a prototype, on matched pairs of SOS and
// MSH (4,850 pairs, plus or minus 1.4 points): this plain fit 60.5%; with
// Commander popularity added 60.0 (popularity alone 48.1), so it is left out;
// with the deck's best and worst cards 60.3; card scores fitted first and then
// summed 60.1; the same with a forest of trees on top 60.5; with every trait
// also multiplied by cost 61.4, which the design sets did not confirm.

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  deckTraits,
  isSpellSlot,
  FAMILIES,
  inRange,
  scoreOf,
  statedValue,
  type CardIndex,
  type CardRecord,
  type DeckCards,
  type DeckSize,
  type JudgeReference,
  type JudgeResultsConfig,
  type Traits,
} from '@bulk-brew/core';
import { arg, loadCorpus, mean, median, quantile, recordsOf, ROOT } from '../corpus.ts';
import { CHOOSING_SETS, DESIGN_SETS, openEvents, type DraftEvent } from './events.ts';
import { loadIndex } from './exam-files.ts';
import { matchPairs } from './exams.ts';
import { fitLogit } from './logit.ts';
import { half } from './split.ts';
import { wilson } from './stats.ts';

/** Penalty on a weight per standard deviation of its trait; 300 to 30,000 score within half a point. */
const RIDGE = 8000;
/**
 * Not fitted: log-odds lost per land outside 15 to 18 in a draft deck, where
 * there are too few decks to learn from. By arithmetic, each land under 15
 * makes three lands on turn four about 5% less likely; if such games are won
 * 40 points less often, that is 2 points of win chance, 0.1 in log-odds.
 */
const LANDS_FAR = -0.1;
/** Families of traits that get no weight; the top of this file says why. */
const LEFT_OUT = 'rarity';
/** Whole-deck traits are read inside this share of the fitted decks. */
const RANGE = [0.005, 0.995] as const;
const RANKS = ['silver', 'gold', 'platinum', 'diamond', 'mythic'];
const STEPS = Array.from({ length: 21 }, (_, i) => i / 20);

interface Seen {
  event: DraftEvent;
  x: Float64Array;
}

const digits = (n: number, places: number) => Number(n.toFixed(places));

function cardTraitNames(): { card: string[]; deck: string[] } {
  const without = (arg('without') ?? LEFT_OUT).split(',');
  const all = FAMILIES.filter((f) => !without.includes(f.id))
    .flatMap((f) => Object.keys(f.traits))
    .filter((t) => t !== 'landsFar');
  const deck = Object.keys(deckTraits([])).filter((t) => all.includes(t));
  return { card: all.filter((t) => !deck.includes(t)), deck };
}

/** Weights per unit of each trait, from the events of `sets`. */
function fit(seen: Map<string, Seen[]>, sets: readonly string[], sd: Float64Array): Float64Array {
  const rows = sets.flatMap((s) => seen.get(s)!);
  const width = sd.length;
  const extra = 1 + RANKS.length + sets.length;
  const cols = Array.from({ length: width + extra }, (_, i) => i);
  const vals = new Float64Array(width + extra);
  const w = fitLogit(
    rows.length,
    (i) => {
      const { event: e, x } = rows[i]!;
      for (let j = 0; j < width; j++) vals[j] = x[j]! / sd[j]!;
      vals.fill(0, width);
      vals[width] = (e.skill - 0.55) * 10;
      const rank = RANKS.indexOf(e.rank);
      if (rank >= 0) vals[width + 1 + rank] = 1;
      vals[width + 1 + RANKS.length + sets.indexOf(e.set)] = 1;
      return { cols, vals, wins: e.wins, losses: e.losses };
    },
    width + extra,
    (c) => (c < width ? RIDGE : 0.01),
    5,
  );
  return sd.map((s, j) => w[j]! / s);
}

function check(name: string, set: string, seen: Map<string, Seen[]>, w: Float64Array) {
  const score = new Map(
    seen.get(set)!.map(({ event, x }) => [event, x.reduce((z, v, j) => z + v * w[j]!, 0)]),
  );
  const pairs = matchPairs(
    set,
    seen.get(set)!.map((s) => s.event),
  );
  let right = 0;
  for (const p of pairs) {
    const gap = score.get(p.better)! - score.get(p.worse)!;
    right += gap > 0 ? 1 : gap === 0 ? 0.5 : 0;
  }
  console.log(`  ${name.padEnd(8)} ${line(right, pairs.length)}`);
  return { right, n: pairs.length };
}

const line = (right: number, n: number) => {
  const [lo, hi] = wilson(right, n);
  return `${((100 * right) / n).toFixed(1)}% of ${n} pairs (${(100 * lo).toFixed(1)} to ${(100 * hi).toFixed(1)})`;
};

const total = (rs: { right: number; n: number }[]) =>
  line(
    rs.reduce((a, r) => a + r.right, 0),
    rs.reduce((a, r) => a + r.n, 0),
  );

function reference(
  source: string,
  decks: DeckCards[],
  model: Pick<JudgeResultsConfig, 'weights' | 'ranges'>,
): JudgeReference {
  const landShare = digits(
    median(
      decks.map((cards) => {
        const lands = cards.reduce((n, [c, q]) => n + (isSpellSlot(c) ? 0 : q), 0);
        return lands / cards.reduce((n, [, q]) => n + q, 0);
      }),
    ),
    4,
  );
  const read = decks.map((cards) => ({ cards, traits: deckTraits(cards, landShare) }));
  const scores = read.map((r) => scoreOf(r.traits, model));
  return {
    decks: decks.length,
    source,
    landShare,
    scores: STEPS.map((q) => digits(quantile(scores, q), 4)),
    traits: Object.fromEntries(
      FAMILIES.flatMap((f) =>
        Object.entries(f.traits).map(([t, phrase]) => [
          t,
          [
            digits(mean(read.map((r) => inRange(t, r.traits[t] ?? 0, model.ranges))), 4),
            digits(mean(read.map((r) => statedValue(t, phrase, r.cards, r.traits))), 2),
          ],
        ]),
      ),
    ),
  };
}

/** Real decks of the design half at a size without draft results. */
function preconsOf(size: DeckSize, index: CardIndex): DeckCards[] {
  const seen = new Set<string>();
  const out: DeckCards[] = [];
  for (const d of loadCorpus().decks) {
    if (d.source !== 'precon' || d.size !== size || half(d.id) !== 'design') continue;
    const key = JSON.stringify(d.cards);
    if (seen.has(key)) continue;
    seen.add(key);
    const commander = (d.commander ?? []).map((id): [string, number] => [id, 1]);
    out.push(recordsOf(index, [...commander, ...d.cards]));
  }
  return out;
}

async function main(): Promise<void> {
  if (arg('without') && !arg('out')) throw new Error('--without needs --out');
  const index = loadIndex();
  if (!index.read) throw new Error('the pack in data/packs carries no reading of its cards');
  const names = cardTraitNames();
  const traits = [...names.card, ...names.deck];
  const known = new Set(FAMILIES.flatMap((f) => Object.keys(f.traits)));
  const seen = new Map<string, Seen[]>();
  const records = (e: DraftEvent): [CardRecord, number][] => recordsOf(index, e.cards);
  for (const set of [...DESIGN_SETS, ...CHOOSING_SETS]) {
    const { events } = await openEvents(set, index);
    seen.set(
      set,
      events.map((event) => {
        const t: Traits = deckTraits(records(event));
        for (const k in t) if (!known.has(k)) throw new Error(`trait ${k} has no family`);
        return { event, x: Float64Array.from(traits, (k) => t[k] ?? 0) };
      }),
    );
  }
  const design = DESIGN_SETS.flatMap((s) => seen.get(s)!);

  const ranges: JudgeResultsConfig['ranges'] = {};
  traits.forEach((k, j) => {
    if (j < names.card.length) return;
    const xs = Float64Array.from(design, (d) => d.x[j]!).sort();
    const at = (q: number) => digits(xs[Math.round(q * (xs.length - 1))]!, 4);
    // Color trouble keeps hurting past what draft players accept.
    ranges[k] = [at(RANGE[0]), k === 'colorShort' ? 1 : at(RANGE[1])];
    for (const list of seen.values())
      for (const { x } of list) x[j] = Math.min(ranges[k]![1], Math.max(ranges[k]![0], x[j]!));
  });
  const sd = Float64Array.from(traits, (_, j) => {
    const m = design.reduce((a, d) => a + d.x[j]!, 0) / design.length;
    return Math.sqrt(design.reduce((a, d) => a + (d.x[j]! - m) ** 2, 0) / design.length) || 1;
  });

  console.log('each design set, by a fit on the other seven:');
  const left = DESIGN_SETS.map((set) => {
    const others = DESIGN_SETS.filter((s) => s !== set);
    return check(set, set, seen, fit(seen, others, sd));
  });
  console.log(`  together ${total(left)}`);
  const w = fit(seen, DESIGN_SETS, sd);
  console.log('the choosing sets, by the fit on all design sets:');
  const chosen = CHOOSING_SETS.map((set) => check(set, set, seen, w));
  console.log(`  together ${total(chosen)}`);

  const order = traits.map((k, j) => ({ k, move: w[j]! * sd[j]! }));
  order.sort((a, b) => Math.abs(b.move) - Math.abs(a.move));
  console.log('what moves the score most, in log-odds per standard deviation:');
  console.log(
    `  ${order
      .slice(0, 25)
      .map((o) => `${o.k} ${o.move > 0 ? '+' : ''}${o.move.toFixed(3)}`)
      .join(', ')}`,
  );

  const model = {
    weights: {
      ...Object.fromEntries(traits.map((k, j) => [k, digits(w[j]!, 5)])),
      landsFar: LANDS_FAR,
    },
    ranges,
  };
  const spread = design.map((d) =>
    scoreOf(Object.fromEntries(traits.map((k, j) => [k, d.x[j]!])), model),
  );
  console.log(
    `scores of the fitted decks: middle ${quantile(spread, 0.5).toFixed(3)}, 5% ${quantile(spread, 0.05).toFixed(3)}, 95% ${quantile(spread, 0.95).toFixed(3)}`,
  );
  const config: JudgeResultsConfig = {
    version: '1',
    provenance: {
      about:
        'Written by npm run judge:fit, never by hand. Log-odds of winning a draft game per unit of each trait in packages/core/src/judge/traits.ts. No card or set is named.',
      source:
        '17Lands public game data, Premier Draft (https://www.17lands.com/public_datasets), CC BY 4.0',
      sets: DESIGN_SETS,
      date: new Date().toISOString().slice(0, 10),
      events: design.length,
      games: design.reduce((n, d) => n + d.event.wins + d.event.losses, 0),
      cardData: index.dataVersion,
      ridge: RIDGE,
      leftOut: (arg('without') ?? LEFT_OUT).split(','),
      notFitted: { landsFar: LANDS_FAR },
    },
    ...model,
    reference: {
      100: reference('official Commander decks', preconsOf(100, index), model),
      60: reference('official 60-card decks', preconsOf(60, index), model),
      // Every tenth event is plenty for the table.
      40: reference(
        'draft decks',
        design.filter((_, i) => i % 10 === 0).map((d) => records(d.event)),
        model,
      ),
      20: reference('official Jumpstart packets', preconsOf(20, index), model),
    },
  };
  const file = path.resolve(arg('out') ?? path.join(ROOT, 'config', 'judge-results.json'));
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
  console.log(`wrote ${path.relative(ROOT, file)}`);
}

if (import.meta.main) await main();
