// The measures behind npm run score:compare: pairwise agreement of a score
// with the judges and with 17Lands win rates, within each group, by half; the
// sign test between two scores; the largest rank changes within a group; the
// sanity panel's draw; and the small search that fits a few numbers on the
// design half (--fit). score-compare.ts runs them; score-evidence.ts holds the
// evidence.

import {
  cardScore,
  cardStrength,
  type BulkBrewConfig,
  type CardRecord,
  type CardScoreConfig,
  type DataPack,
} from '@bulk-brew/core';
import { hash32, rng } from './corpus.ts';
import { table } from './labels-report.ts';
import {
  GROUPS,
  members,
  MIN_DIFF,
  MIN_GIH,
  samplePairs,
  winRatePairs,
  type Half,
  type Member,
  type PairsFile,
  type ScorePair,
  type WinRatePair,
  type WinRatesFile,
} from './score-evidence.ts';

export interface ReportInput {
  pack: DataPack;
  config: BulkBrewConfig;
  pairs: PairsFile;
  winRates: WinRatesFile | undefined;
  designOnly: boolean;
}

type Scorer = (c: CardRecord) => number;

export interface Scorers {
  today: Scorer;
  todayNoPopularity: Scorer;
  next: Scorer;
}

export function scorers(
  config: BulkBrewConfig,
  score: CardScoreConfig = config.cardScore!,
): Scorers {
  const memo = (f: Scorer): Scorer => {
    const m = new Map<string, number>();
    return (c) => {
      let v = m.get(c.id);
      if (v === undefined) m.set(c.id, (v = f(c)));
      return v;
    };
  };
  const noPop = { ...config.cardStrength, rank: { ...config.cardStrength.rank, weight: 0 } };
  return {
    today: memo((c) => cardStrength(c, config.cardStrength).score),
    todayNoPopularity: memo((c) => cardStrength(c, noPop).score),
    next: memo((c) => cardScore(c, score, config).score),
  };
}

/** The judge's pick for a pair: the first judge's, as the test set's label. */
export function judgePick(p: ScorePair): ScorePair['answers'][number] | undefined {
  return p.answers.find((a) => !a.judge.startsWith('second'));
}

export interface Tally {
  n: number;
  /** Pairs the score orders as the evidence does; a tie counts half. */
  agree: number;
}
const rate = (t: Tally) => (t.n ? t.agree / t.n : NaN);
const pct = (t: Tally) => (t.n ? `${((100 * t.agree) / t.n).toFixed(1)}%` : '-');

/** Credit for one pair: 1 when the score puts the evidence's better card higher, half on a tie. */
function credit(s: Scorer, better: CardRecord, worse: CardRecord): number {
  const d = s(better) - s(worse);
  return d > 1e-9 ? 1 : d < -1e-9 ? 0 : 0.5;
}

export interface JudgedPair {
  pair: ScorePair;
  a: CardRecord;
  b: CardRecord;
  better: CardRecord;
  worse: CardRecord;
  margin: 'clear' | 'slight' | undefined;
}

/** The main set's pairs the first judge did not call equal. */
export function judged(file: PairsFile, byId: Map<string, CardRecord>, set = 'main'): JudgedPair[] {
  const out: JudgedPair[] = [];
  for (const pair of file.pairs) {
    if (pair.set !== set) continue;
    const j = judgePick(pair);
    if (!j || j.pick === 'equal') continue;
    const a = byId.get(pair.a);
    const b = byId.get(pair.b);
    if (!a || !b) continue;
    out.push({
      pair,
      a,
      b,
      better: j.pick === 'a' ? a : b,
      worse: j.pick === 'a' ? b : a,
      margin: j.margin,
    });
  }
  return out;
}

export function tally<T>(items: T[], s: Scorer, better: (x: T) => [CardRecord, CardRecord]): Tally {
  let agree = 0;
  for (const x of items) agree += credit(s, ...better(x));
  return { n: items.length, agree };
}

/** Two-sided exact sign test: the chance of a split at least this uneven from a fair coin. */
export function signTest(wins: number, losses: number): number {
  const n = wins + losses;
  if (!n) return 1;
  const k = Math.min(wins, losses);
  let p = 0;
  let c = Math.pow(0.5, n);
  for (let i = 0; i <= k; i++) {
    p += c;
    c *= (n - i) / (i + 1);
  }
  return Math.min(1, 2 * p);
}

/** Pairs one score orders as the evidence does and the other does not: [first right, second right]. */
export function headToHead<T>(
  items: T[],
  first: Scorer,
  second: Scorer,
  better: (x: T) => [CardRecord, CardRecord],
): [number, number] {
  let w = 0;
  let l = 0;
  for (const x of items) {
    const a = credit(first, ...better(x));
    const b = credit(second, ...better(x));
    if (a > b) w++;
    else if (b > a) l++;
  }
  return [w, l];
}

const mvBucket = (a: CardRecord, b: CardRecord) => {
  const mv = Math.min(a.mv, b.mv);
  return mv <= 1 ? '0-1' : mv >= 5 ? '5+' : String(mv);
};

const fmtP = (p: number) => (p < 0.001 ? '<0.001' : p.toFixed(3));

export interface Evidence {
  judgePairs: JudgedPair[];
  wrPairs: WinRatePair[];
}

export function evidence(
  input: ReportInput,
  byId: Map<string, CardRecord>,
  pool: Member[],
): Evidence {
  return {
    judgePairs: judged(input.pairs, byId),
    wrPairs: input.winRates ? winRatePairs(input.winRates, pool, 'score-winrates-1') : [],
  };
}

const jb = (x: JudgedPair): [CardRecord, CardRecord] => [x.better, x.worse];
const wb = (x: WinRatePair): [CardRecord, CardRecord] => (x.diff > 0 ? [x.a, x.b] : [x.b, x.a]);

/** The fit's objective on the design half: judges and win rates weigh alike. */
export function designObjective(ev: Evidence, s: Scorer): number {
  const j = tally(
    ev.judgePairs.filter((x) => x.pair.half === 'design'),
    s,
    jb,
  );
  const w = tally(
    ev.wrPairs.filter((x) => x.half === 'design'),
    s,
    wb,
  );
  return (rate(j) + (w.n ? rate(w) : rate(j))) / 2;
}

function byGroupTable(ev: Evidence, half: Half, ss: [string, Scorer][]): string {
  const rows: (string | number)[][] = [];
  const add = (name: string, js: JudgedPair[], ws: WinRatePair[]) => {
    rows.push([
      name,
      js.length,
      ...ss.map(([, s]) => pct(tally(js, s, jb))),
      ws.length,
      ...ss.map(([, s]) => pct(tally(ws, s, wb))),
    ]);
  };
  const js = ev.judgePairs.filter((x) => x.pair.half === half);
  const ws = ev.wrPairs.filter((x) => x.half === half);
  for (const g of GROUPS)
    add(
      g.id,
      js.filter((x) => x.pair.group === g.id),
      ws.filter((x) => x.group === g.id),
    );
  add('all', js, ws);
  return table(
    [
      'group',
      'judged pairs',
      ...ss.map(([n]) => `${n} (judges)`),
      '17Lands pairs',
      ...ss.map(([n]) => `${n} (17Lands)`),
    ],
    rows,
  );
}

function byMvTable(ev: Evidence, half: Half, ss: [string, Scorer][]): string {
  const rows: (string | number)[][] = [];
  for (const b of ['0-1', '2', '3', '4', '5+']) {
    const js = ev.judgePairs.filter((x) => x.pair.half === half && mvBucket(x.a, x.b) === b);
    const ws = ev.wrPairs.filter((x) => x.half === half && mvBucket(x.a, x.b) === b);
    rows.push([
      b,
      js.length,
      ...ss.map(([, s]) => pct(tally(js, s, jb))),
      ws.length,
      ...ss.map(([, s]) => pct(tally(ws, s, wb))),
    ]);
  }
  return table(
    [
      'lower mana value',
      'judged pairs',
      ...ss.map(([n]) => `${n} (judges)`),
      '17Lands pairs',
      ...ss.map(([n]) => `${n} (17Lands)`),
    ],
    rows,
  );
}

const partsText = (parts: { name?: string; label?: string; value: number }[], n = 4) =>
  [...parts]
    .sort((x, y) => Math.abs(y.value) - Math.abs(x.value))
    .slice(0, n)
    .map((p) => `${p.name ?? p.label} ${p.value > 0 ? '+' : ''}${p.value}`)
    .join(', ');

/** Judges' agreement with each other on the pairs two judges answered. */
function judgeAgreement(file: PairsFile): string {
  const two = file.pairs.filter((p) => p.second && p.answers.length >= 2);
  let same = 0;
  let decisive = 0;
  let decisiveSame = 0;
  let opposite = 0;
  for (const p of two) {
    const a = judgePick(p)!.pick;
    const b = p.answers.find((x) => x.judge.startsWith('second'))!.pick;
    if (a === b) same++;
    if (a !== 'equal' && b !== 'equal') {
      decisive++;
      if (a === b) decisiveSame++;
      else opposite++;
    }
  }
  return `Two judges answered ${two.length} pairs (a fifth of each half; the second judge saw each pair the other way round). They gave the same answer on ${same} (${((100 * same) / Math.max(1, two.length)).toFixed(0)}%); where both picked a card (${decisive} pairs) they picked the same one ${decisiveSame} times and opposite cards ${opposite} times (${((100 * decisiveSame) / Math.max(1, decisive)).toFixed(0)}% agreement).`;
}

export function report(input: ReportInput): string {
  const { pack, config } = input;
  const byId = new Map(pack.cards.map((c) => [c.id, c]));
  const pool = members(pack.cards, config);
  const ev = evidence(input, byId, pool);
  const s = scorers(config);
  const ss: [string, Scorer][] = [
    ['today', s.today],
    ['today without popularity', s.todayNoPopularity],
    ['new', s.next],
  ];
  const lines: string[] = [];
  const main = input.pairs.pairs.filter((p) => p.set === 'main');
  const equal = main.filter((p) => judgePick(p)?.pick === 'equal').length;

  if (input.designOnly) {
    lines.push(
      'DESIGN HALF ONLY',
      '',
      byGroupTable(ev, 'design', ss),
      '',
      byMvTable(ev, 'design', ss),
    );
    lines.push(
      '',
      `objective today ${designObjective(ev, s.today).toFixed(4)} new ${designObjective(ev, s.next).toFixed(4)}`,
    );
    const wrong = ev.judgePairs.filter(
      (x) => x.pair.half === 'design' && credit(s.next, x.better, x.worse) < 1,
    );
    lines.push('', `new score wrong on ${wrong.length} judged design pairs:`);
    for (const x of wrong)
      lines.push(
        `- ${x.pair.id} [${x.margin}] judge: ${x.better.name} (${s.next(x.better)}: ${partsText(cardScore(x.better, config.cardScore!, config).parts)}) over ${x.worse.name} (${s.next(x.worse)}: ${partsText(cardScore(x.worse, config.cardScore!, config).parts)}) | ${judgePick(x.pair)!.why}`,
      );
    return lines.join('\n');
  }

  lines.push(
    "# Card score against today's card strength",
    '',
    "Written by `npm run score:compare` (`packages/pipeline/src/score-compare.ts`). The new score is `cardScore` in `packages/core/src/card-score.ts` with `config/card-score.json`; today's is `cardStrength` (`strength.ts`, `config/card-strength.json`). No builder reads the new score (`docs/guides/card-strength.md`).",
    '',
    'The score only has to rank similar cards, so every measure compares two cards of one group: a builder role (removal, sweeper, card advantage, card flow, ramp, cheap interaction that is not removal) or a creature slot by mana value, with mana values at most one apart. Nothing compares cards across groups, and the builder must not need it to. Cards fall in two halves by a hash of their oracle id: the new score was designed and fitted on the design half; the held-out half was not looked at until the score was final.',
    '',
    '## Evidence',
    '',
    `- **Judged pairs** (\`eval/score-pairs.json\`): ${main.length} seeded pairs of commons and uncommons (${GROUPS.map((g) => `${g.id} ${main.filter((p) => p.group === g.id).length}`).join(', ')}), half in each half, a partner of the same group with close mana value sharing a color where one could. Fresh agents judged them blind, 20 to a packet, from the cards' text with names hidden, never a score: "${input.pairs.question}" They called ${equal} pairs about equal; the other ${ev.judgePairs.length} are the test set (${ev.judgePairs.filter((x) => x.margin === 'clear').length} clear, the rest slight).`,
    `- ${judgeAgreement(input.pairs)}`,
    `- **17Lands win rates** (\`eval/score-winrates.json\`, from \`npm run score:compare -- --winrates\` over the Premier Draft game data that \`npm run corpus:fetch\` downloads): each card's win rate in games where it was in the opening hand or drawn, in each of ${input.winRates ? Object.keys(input.winRates.sets).length : 0} sets, less the mean of its color's one-color cards in that set, so a card is not rated up for its color. Only cards with ${MIN_GIH} such games or more count. Within each set, group, and half the cards are paired off at random once each (independent pairs, mana values at most one apart), and a pair counts when the two differ by ${(MIN_DIFF * 100).toFixed(1)} points or more: ${ev.wrPairs.length} pairs. Draft play is a limited format and win rates carry the deck around the card, so this is a second, noisier yardstick.`,
    "- Agreement is the share of pairs the score orders as the evidence does, a tie counting half. Rarity, popularity, and the hand-written label gold sets are no evidence here: popularity is part of today's score, so the table also shows today's score without it.",
    '',
  );

  for (const half of ['design', 'held-out'] as Half[]) {
    lines.push(
      `## ${half === 'design' ? 'Design half' : 'Held-out half'}`,
      '',
      byGroupTable(ev, half, ss),
      '',
      byMvTable(ev, half, ss),
      '',
    );
  }

  // The held-out comparison and its sign tests.
  lines.push('## New against today on the held-out half', '');
  const rows: (string | number)[][] = [];
  const hj = ev.judgePairs.filter((x) => x.pair.half === 'held-out');
  const hw = ev.wrPairs.filter((x) => x.half === 'held-out');
  for (const g of [...GROUPS.map((x) => x.id), 'all']) {
    const js = hj.filter((x) => g === 'all' || x.pair.group === g);
    const ws = hw.filter((x) => g === 'all' || x.group === g);
    const [jw, jl] = headToHead(js, s.next, s.today, jb);
    const [ww, wl] = headToHead(ws, s.next, s.today, wb);
    rows.push([
      g,
      `${pct(tally(js, s.today, jb))} to ${pct(tally(js, s.next, jb))}`,
      `${jw} to ${jl}`,
      fmtP(signTest(jw, jl)),
      `${pct(tally(ws, s.today, wb))} to ${pct(tally(ws, s.next, wb))}`,
      `${ww} to ${wl}`,
      fmtP(signTest(ww, wl)),
    ]);
  }
  lines.push(
    'Each pair where one score orders the cards as the evidence does and the other does not is a win for that score (a tie on one side counts as a half step and is left out); the sign test asks whether the split could come from a fair coin.',
    '',
    table(
      [
        'group',
        'judges: today to new',
        'new right, today right',
        'p',
        '17Lands: today to new',
        'new right, today right',
        'p',
      ],
      rows,
    ),
    '',
  );

  // The sanity panel.
  const sanity = judged(input.pairs, byId, 'sanity');
  const sanityAll = input.pairs.pairs.filter((p) => p.set === 'sanity' && p.answers.length);
  if (sanityAll.length) {
    const [nw, nl] = headToHead(sanity, s.next, s.today, jb);
    lines.push(
      '## Sanity panel',
      '',
      `${sanityAll.length} new held-out pairs, drawn from the same groups where the two scores order the cards differently, judged blind by fresh agents. They called ${sanityAll.length - sanity.length} about equal. Of the other ${sanity.length}, the judge sided with the new score ${nw} times and with today's ${nl} (sign test p ${fmtP(signTest(nw, nl))}).`,
      '',
      table(
        ['group', 'pairs', 'judge with new', 'judge with today'],
        GROUPS.map((g) => {
          const xs = sanity.filter((x) => x.pair.group === g.id);
          const [a, b] = headToHead(xs, s.next, s.today, jb);
          return [g.id, xs.length, a, b];
        }).filter((r) => r[1] !== 0),
      ),
      '',
    );
  }

  // The largest rank changes within a group.
  lines.push(...rankChanges(pool, config, s), '');
  lines.push(...stillWrong(ev, config, s), '');
  return `${lines.join('\n')}\n`;
}

/** Within each group, a card's rank as a share of the group, under each score. */
function rankChanges(pool: Member[], config: BulkBrewConfig, s: Scorers): string[] {
  const moves: { card: CardRecord; group: string; from: number; to: number }[] = [];
  for (const g of GROUPS) {
    const cards = pool.filter((m) => m.groups.includes(g.id)).map((m) => m.card);
    const share = (sc: Scorer) => {
      const sorted = [...cards].sort((x, y) => sc(x) - sc(y) || (x.id < y.id ? -1 : 1));
      const at = new Map<string, number>();
      // Ties take their mean place, so an equal score is an equal rank.
      for (let i = 0; i < sorted.length;) {
        let j = i;
        while (j + 1 < sorted.length && sc(sorted[j + 1]!) === sc(sorted[i]!)) j++;
        for (let k = i; k <= j; k++) at.set(sorted[k]!.id, ((i + j) / 2 + 0.5) / sorted.length);
        i = j + 1;
      }
      return at;
    };
    const a = share(s.today);
    const b = share(s.next);
    for (const c of cards)
      moves.push({ card: c, group: g.id, from: a.get(c.id)!, to: b.get(c.id)! });
  }
  moves.sort(
    (x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from) || (x.card.id < y.card.id ? -1 : 1),
  );
  const seen = new Set<string>();
  const top = moves.filter((m) => !seen.has(m.card.id) && seen.add(m.card.id)).slice(0, 40);
  return [
    '## The 40 largest rank changes within a group',
    '',
    "Among the commons and uncommons of each group, each card's place under today's score and under the new one, as the share of the group below it (0% the weakest, 100% the strongest); each card once, in the group where it moved most. The parts columns are each score's largest parts, which explain the move.",
    '',
    table(
      ['card', 'group', 'today', 'new', "today's largest parts", "new score's largest parts"],
      top.map((m) => [
        m.card.name,
        m.group,
        `${Math.round(m.from * 100)}% (${s.today(m.card)})`,
        `${Math.round(m.to * 100)}% (${s.next(m.card)})`,
        partsText(cardStrength(m.card, config.cardStrength).parts),
        partsText(cardScore(m.card, config.cardScore!, config).parts),
      ]),
    ),
  ];
}

/** Held-out judged pairs the new score orders against a clear judge pick, with both cards' parts. */
function stillWrong(ev: Evidence, config: BulkBrewConfig, s: Scorers): string[] {
  const wrong = ev.judgePairs.filter(
    (x) =>
      x.pair.half === 'held-out' && x.margin === 'clear' && credit(s.next, x.better, x.worse) < 1,
  );
  return [
    '## Where the new score is still wrong',
    '',
    `The ${wrong.length} held-out pairs a judge called clear that the new score orders the other way or ties, with the judge's reason and each card's largest parts.`,
    '',
    table(
      ['group', 'judge prefers', 'parts', 'over', 'parts', "judge's reason"],
      wrong.map((x) => [
        x.pair.group,
        `${x.better.name} (${s.next(x.better)})`,
        partsText(cardScore(x.better, config.cardScore!, config).parts, 3),
        `${x.worse.name} (${s.next(x.worse)})`,
        partsText(cardScore(x.worse, config.cardScore!, config).parts, 3),
        judgePick(x.pair)!.why,
      ]),
    ),
  ];
}

/**
 * The sanity panel: new held-out pairs, from the groups in proportion to the
 * main set, that the two scores order differently, none already judged.
 */
export function sanityPairs(
  pack: DataPack,
  config: BulkBrewConfig,
  file: PairsFile,
  seed: string,
  count = 60,
): ScorePair[] {
  const pool = members(pack.cards, config);
  const s = scorers(config);
  const taken = new Set(file.pairs.map((p) => (p.a < p.b ? `${p.a}|${p.b}` : `${p.b}|${p.a}`)));
  const disagree = (a: CardRecord, b: CardRecord) =>
    Math.sign(s.today(a) - s.today(b)) * Math.sign(s.next(a) - s.next(b)) < 0;
  const total = GROUPS.reduce((n, g) => n + g.pairs, 0);
  const out: ScorePair[] = [];
  for (const g of GROUPS) {
    const want = Math.max(1, Math.round((g.pairs / total) * count));
    const drawn = samplePairs(pool, g, 'held-out', want, seed, taken, disagree);
    drawn.forEach(([a, b], i) =>
      out.push({
        id: `sanity-${g.id}-${String(i + 1).padStart(2, '0')}`,
        group: g.id,
        half: 'held-out',
        set: 'sanity',
        a: a.id,
        b: b.id,
        names: [a.name, b.name],
        answers: [],
      }),
    );
  }
  // Rounding per group can overshoot: keep the count, in a seeded order.
  const rand = rng(hash32(`${seed}:trim`));
  return out
    .map((p) => ({ p, r: rand() }))
    .sort((x, y) => x.r - y.r)
    .slice(0, count)
    .map((x) => x.p)
    .sort((x, y) => (x.id < y.id ? -1 : 1));
}

/** A parameter the fit may move: where it sits in the config, as a path of keys. */
export const FIT_PARAMS: string[][] = [
  ['body', 'power'],
  ['body', 'toughness'],
  ['manaValue', 'creature'],
  ['manaValue', 'noncreature'],
  ['manaValue', 'exponent'],
  ['modifiers', 'repeatActivated', 'value'],
  ['modifiers', 'repeatTriggered', 'value'],
  ['modifiers', 'condition', 'value'],
  ['modifiers', 'temporary', 'value'],
  ['labels', 'removal', 'value'],
  ['labels', 'card-advantage', 'value'],
  ['unread', 'value'],
];

const getAt = (o: unknown, path: string[]) =>
  path.reduce<unknown>((x, k) => (x as Record<string, unknown>)[k], o) as number;
function setAt(o: unknown, path: string[], v: number) {
  const last = path[path.length - 1]!;
  const parent = path.slice(0, -1).reduce<unknown>((x, k) => (x as Record<string, unknown>)[k], o);
  (parent as Record<string, number>)[last] = v;
}

/** The two mana rates trade against each other, so the fit first tries them together on this grid. */
const RATE_GRID = [0.3, 0.45, 0.6, 0.75, 0.9, 1.05];

/**
 * The fit, on the design half only: first the two mana rates together on a
 * grid, then a coordinate search where each parameter in turn tries a few
 * multiples of its value and keeps one only when it gains half a point of
 * agreement or more, so noise does not move it. Two passes. No number moves
 * below half or above twice its hand-set value (the config as the fit finds
 * it), so the fit tunes the reasoned values and cannot make mana free.
 */
export function fit(input: ReportInput): string[] {
  const byId = new Map(input.pack.cards.map((c) => [c.id, c]));
  const pool = members(input.pack.cards, input.config);
  const ev = evidence(input, byId, pool);
  const cfg = structuredClone(input.config.cardScore!);
  const objective = () => designObjective(ev, scorers(input.config, cfg).next);
  let best = objective();
  const log = [`start ${best.toFixed(4)}`];
  const start = new Map(FIT_PARAMS.map((p) => [p.join('.'), getAt(cfg, p)]));
  const inBounds = (key: string, v: number) => v >= start.get(key)! / 2 && v <= start.get(key)! * 2;
  const rates = [cfg.manaValue.creature, cfg.manaValue.noncreature];
  for (const c of RATE_GRID.filter((v) => inBounds('manaValue.creature', v)))
    for (const n of RATE_GRID.filter((v) => inBounds('manaValue.noncreature', v))) {
      cfg.manaValue.creature = c;
      cfg.manaValue.noncreature = n;
      const o = objective();
      if (o >= best + 0.005) {
        best = o;
        rates.splice(0, 2, c, n);
      }
    }
  [cfg.manaValue.creature, cfg.manaValue.noncreature] = rates as [number, number];
  log.push(`mana rates: creature ${rates[0]}, noncreature ${rates[1]} (${best.toFixed(4)})`);
  for (let pass = 0; pass < 2; pass++)
    for (const path of FIT_PARAMS) {
      const base = getAt(cfg, path);
      let pick = base;
      for (const f of [0.6, 0.8, 1.25, 1.6]) {
        const v = Math.round(base * f * 100) / 100;
        if (!inBounds(path.join('.'), v)) continue;
        setAt(cfg, path, v);
        const o = objective();
        if (o >= best + 0.005) {
          best = o;
          pick = getAt(cfg, path);
        }
      }
      setAt(cfg, path, pick);
      if (pick !== base) log.push(`${path.join('.')}: ${base} -> ${pick} (${best.toFixed(4)})`);
    }
  log.push(`end ${best.toFixed(4)}`);
  return log;
}
