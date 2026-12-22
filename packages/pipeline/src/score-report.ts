// The measures behind npm run score:compare: pairwise agreement of a score
// with the judges and with 17Lands win rates, within each group, by half and
// by round; the sign test between two scores; the weak spots; the largest rank
// changes within a group; the sanity panel's draw; the unread allowance's
// means; and the small search that fits a few numbers on the design halves
// (--fit). score-compare.ts runs them; score-evidence.ts holds the evidence.

import {
  cardLabelsOf,
  cardReadWhole,
  cardScore,
  cardStrength,
  effectStructure,
  isCreature,
  isLand,
  scoreView,
  scoreWith,
  type BulkBrewConfig,
  type CardRecord,
  type CardScore,
  type CardScoreConfig,
  type DataPack,
  type EffectAbilityStructure,
  type ReadLabel,
  type ScoreView,
} from '@bulk-brew/core';
import { hash32, rng } from './corpus.ts';
import { table } from './labels-report.ts';
import {
  GROUPS,
  members,
  MIN_DIFF,
  MIN_GIH,
  samplePairs,
  WEAK_SPOTS,
  winRatePairs,
  type Member,
  type PairsFile,
  type ScorePair,
  type WeakSpot,
  type WinRatePair,
  type WinRatesFile,
} from './score-evidence.ts';

/** One round's judged pairs. */
export interface RoundPairs {
  n: number;
  /** The file, relative to the repository, for the page. */
  name: string;
  file: PairsFile;
}

export interface ReportInput {
  pack: DataPack;
  config: BulkBrewConfig;
  rounds: RoundPairs[];
  winRates: WinRatesFile | undefined;
  designOnly: boolean;
}

/** A score of a card as a member of a group: the new score reads the group's view. */
type Scorer = (c: CardRecord, group: string) => number;

export interface Scorers {
  today: Scorer;
  todayNoPopularity: Scorer;
  next: Scorer;
}

/** A creature slot compares whole cards (the body view); a role compares what fills it (the role view). */
export const viewOf = (group: string): ScoreView =>
  group.startsWith('creature-') ? 'body' : 'role';

export function scorers(
  config: BulkBrewConfig,
  score: CardScoreConfig = config.cardScore!,
): Scorers {
  const memo = <T>(f: (c: CardRecord) => T): ((c: CardRecord) => T) => {
    const m = new Map<string, T>();
    return (c) => {
      let v = m.get(c.id);
      if (v === undefined) m.set(c.id, (v = f(c)));
      return v;
    };
  };
  const noPop = { ...config.cardStrength, rank: { ...config.cardStrength.rank, weight: 0 } };
  const today = memo((c) => cardStrength(c, config.cardStrength).score);
  const todayNoPop = memo((c) => cardStrength(c, noPop).score);
  const next = memo((c): CardScore => cardScore(c, score, config));
  return {
    today: (c) => today(c),
    todayNoPopularity: (c) => todayNoPop(c),
    next: (c, g) => scoreView(next(c), viewOf(g)),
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

/** The better card, the worse, and the group they were compared in. */
type Ordered = [CardRecord, CardRecord, string];

/** Credit for one pair: 1 when the score puts the evidence's better card higher, half on a tie. */
function credit(s: Scorer, [better, worse, group]: Ordered): number {
  const d = s(better, group) - s(worse, group);
  return d > 1e-9 ? 1 : d < -1e-9 ? 0 : 0.5;
}

export interface JudgedPair {
  round: number;
  pair: ScorePair;
  a: CardRecord;
  b: CardRecord;
  better: CardRecord;
  worse: CardRecord;
  margin: 'clear' | 'slight' | undefined;
}

/** A set's pairs the first judge did not call equal, from every round given. */
export function judged(
  rounds: RoundPairs[],
  byId: Map<string, CardRecord>,
  set: ScorePair['set'] = 'main',
): JudgedPair[] {
  const out: JudgedPair[] = [];
  for (const r of rounds)
    for (const pair of r.file.pairs) {
      if (pair.set !== set) continue;
      const j = judgePick(pair);
      if (!j || j.pick === 'equal') continue;
      const a = byId.get(pair.a);
      const b = byId.get(pair.b);
      if (!a || !b) continue;
      out.push({
        round: r.n,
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

export function tally<T>(items: T[], s: Scorer, order: (x: T) => Ordered): Tally {
  let agree = 0;
  for (const x of items) agree += credit(s, order(x));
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
  order: (x: T) => Ordered,
): [number, number] {
  let w = 0;
  let l = 0;
  for (const x of items) {
    const a = credit(first, order(x));
    const b = credit(second, order(x));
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
  /** The main set's judged pairs, every round. */
  judgePairs: JudgedPair[];
  /** The weak spots' judged pairs, every round. */
  weakPairs: JudgedPair[];
  wrPairs: WinRatePair[];
}

export function evidence(
  input: Pick<ReportInput, 'rounds' | 'winRates'>,
  byId: Map<string, CardRecord>,
  pool: Member[],
): Evidence {
  return {
    judgePairs: judged(input.rounds, byId),
    weakPairs: judged(input.rounds, byId, 'weak'),
    wrPairs: input.winRates ? winRatePairs(input.winRates, pool, 'score-winrates-1') : [],
  };
}

const jb = (x: JudgedPair): Ordered => [x.better, x.worse, x.pair.group];
const wb = (x: WinRatePair): Ordered => (x.diff > 0 ? [x.a, x.b, x.group] : [x.b, x.a, x.group]);

/** The fit's objective on the design halves: judges (main and weak spots, every round) and win rates weigh alike. */
export function designObjective(ev: Evidence, s: Scorer): number {
  const j = tally(
    [...ev.judgePairs, ...ev.weakPairs].filter((x) => x.pair.half === 'design'),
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

/** Agreement by group: the judged pairs given, and the win-rate pairs given (none for a column of dashes). */
function byGroupTable(js: JudgedPair[], ws: WinRatePair[], ss: [string, Scorer][]): string {
  const rows: (string | number)[][] = [];
  const add = (name: string, j: JudgedPair[], w: WinRatePair[]) =>
    rows.push([
      name,
      j.length,
      ...ss.map(([, s]) => pct(tally(j, s, jb))),
      ...(ws.length ? [w.length, ...ss.map(([, s]) => pct(tally(w, s, wb)))] : []),
    ]);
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
      ...(ws.length ? ['17Lands pairs', ...ss.map(([n]) => `${n} (17Lands)`)] : []),
    ],
    rows,
  );
}

function byMvTable(js: JudgedPair[], ws: WinRatePair[], ss: [string, Scorer][]): string {
  const rows: (string | number)[][] = [];
  for (const b of ['0-1', '2', '3', '4', '5+']) {
    const j = js.filter((x) => mvBucket(x.a, x.b) === b);
    const w = ws.filter((x) => mvBucket(x.a, x.b) === b);
    rows.push([
      b,
      j.length,
      ...ss.map(([, s]) => pct(tally(j, s, jb))),
      w.length,
      ...ss.map(([, s]) => pct(tally(w, s, wb))),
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

/** The new score against each other score, group by group: agreement, the pairs only one gets right, and the sign test. */
function headToHeadTable(
  js: JudgedPair[],
  ws: WinRatePair[],
  next: Scorer,
  others: [string, Scorer][],
): string {
  const rows: (string | number)[][] = [];
  for (const g of [...GROUPS.map((x) => x.id), 'all']) {
    const j = js.filter((x) => g === 'all' || x.pair.group === g);
    const w = ws.filter((x) => g === 'all' || x.group === g);
    const row: (string | number)[] = [g, j.length, pct(tally(j, next, jb))];
    for (const [, s] of others) {
      const [a, b] = headToHead(j, next, s, jb);
      row.push(pct(tally(j, s, jb)), `${a} to ${b}`, fmtP(signTest(a, b)));
    }
    if (ws.length) {
      const [a, b] = headToHead(w, next, others[0]![1], wb);
      row.push(
        w.length,
        `${pct(tally(w, others[0]![1], wb))} to ${pct(tally(w, next, wb))}`,
        `${a} to ${b}`,
        fmtP(signTest(a, b)),
      );
    }
    rows.push(row);
  }
  return table(
    [
      'group',
      'judged pairs',
      'new',
      ...others.flatMap(([n]) => [n, `new right, ${n} right`, 'p']),
      ...(ws.length
        ? [
            '17Lands pairs',
            `17Lands: ${others[0]![0]} to new`,
            `new right, ${others[0]![0]} right`,
            'p',
          ]
        : []),
    ],
    rows,
  );
}

const SPOT_TEXT: Record<WeakSpot, string> = {
  'creature-spell': 'a creature against a noncreature spell of the same role',
  'x-spell': 'an X spell against a fixed-cost spell of its role, two to six mana dearer at X = 1',
  'removal-terms':
    'two removal cards of one mana value, both creatures or both not, that differ in speed, condition, limits, or what they need',
};

/** The weak spots' pairs by spot: agreement and the new score against today's, with the sign test. */
function weakTable(xs: JudgedPair[], ss: [string, Scorer][], next: Scorer): string {
  const rows: (string | number)[][] = [];
  const spots = [...new Set(xs.map((x) => x.pair.spot!))];
  for (const spot of [...spots, 'all']) {
    const j = xs.filter((x) => spot === 'all' || x.pair.spot === spot);
    const row: (string | number)[] = [spot, j.length, ...ss.map(([, s]) => pct(tally(j, s, jb)))];
    for (const [, s] of ss.slice(0, 2)) {
      const [a, b] = headToHead(j, next, s, jb);
      row.push(`${a} to ${b}`, fmtP(signTest(a, b)));
    }
    rows.push(row);
  }
  return table(
    [
      'weak spot',
      'judged pairs',
      ...ss.map(([n]) => `${n} (judges)`),
      ...ss.slice(0, 2).flatMap(([n]) => [`new right, ${n} right`, 'p']),
    ],
    rows,
  );
}

/** Within a role, how often the creature is preferred, by the judges and by each score, on pairs of one creature and one spell. */
function creatureShare(xs: JudgedPair[], ss: [string, Scorer][]): string {
  const mixed = xs.filter(
    (x) => viewOf(x.pair.group) === 'role' && isCreature(x.a) !== isCreature(x.b),
  );
  const creatureOf = (x: JudgedPair) => (isCreature(x.a) ? x.a : x.b);
  const spellOf = (x: JudgedPair) => (isCreature(x.a) ? x.b : x.a);
  const judges = mixed.filter((x) => x.better === creatureOf(x)).length;
  const parts = ss.map(([n, s]) => {
    const k = mixed.filter(
      (x) => s(creatureOf(x), x.pair.group) > s(spellOf(x), x.pair.group),
    ).length;
    return `${n} ${k}`;
  });
  return `Of the ${mixed.length} pairs of a creature and a spell within a role, the judges preferred the creature ${judges} times; the scores rank the creature higher: ${parts.join(', ')}.`;
}

const partsText = (parts: { name?: string; label?: string; value: number }[], n = 4) =>
  [...parts]
    .sort((x, y) => Math.abs(y.value) - Math.abs(x.value))
    .slice(0, n)
    // A body of */* would read as emphasis in Markdown.
    .map((p) => `${(p.name ?? p.label)!.replace(/\*/g, '\\*')} ${p.value > 0 ? '+' : ''}${p.value}`)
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

const scoreParts = (c: CardRecord, config: BulkBrewConfig, n = 4) =>
  partsText(cardScore(c, config.cardScore!, config).parts, n);

/** The design halves only, on the console: what the score may be designed and fitted on. */
function designReport(
  input: ReportInput,
  ev: Evidence,
  s: Scorers,
  ss: [string, Scorer][],
): string {
  const { config } = input;
  const lines: string[] = ['DESIGN HALVES ONLY', ''];
  const design = (xs: JudgedPair[]) => xs.filter((x) => x.pair.half === 'design');
  const wsd = ev.wrPairs.filter((x) => x.half === 'design');
  for (const r of input.rounds)
    lines.push(
      `round ${r.n} main`,
      byGroupTable(design(ev.judgePairs.filter((x) => x.round === r.n)), r.n === 1 ? wsd : [], ss),
      '',
    );
  const weak = design(ev.weakPairs);
  if (weak.length) lines.push('weak spots', weakTable(weak, ss, s.next), '');
  lines.push(creatureShare(design([...ev.judgePairs, ...ev.weakPairs]), ss), '');
  lines.push(
    `objective today ${designObjective(ev, s.today).toFixed(4)} new ${designObjective(ev, s.next).toFixed(4)}`,
  );
  const wrong = design([...ev.judgePairs, ...ev.weakPairs]).filter(
    (x) => credit(s.next, jb(x)) < 1,
  );
  lines.push('', `new score wrong on ${wrong.length} judged design pairs:`);
  for (const x of wrong)
    lines.push(
      `- ${x.pair.id} [${x.margin}] ${viewOf(x.pair.group)} view, judge: ${x.better.name} (${s.next(x.better, x.pair.group)}: ${scoreParts(x.better, config)}) over ${x.worse.name} (${s.next(x.worse, x.pair.group)}: ${scoreParts(x.worse, config)}) | ${judgePick(x.pair)!.why}`,
    );
  return lines.join('\n');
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
  if (input.designOnly) return designReport(input, ev, s, ss);

  const lines: string[] = [];
  const last = input.rounds[input.rounds.length - 1]!;
  const held = (xs: JudgedPair[], round: number) =>
    xs.filter((x) => x.pair.half === 'held-out' && x.round === round);
  const wsh = ev.wrPairs.filter((x) => x.half === 'held-out');
  const fresh = held(ev.judgePairs, last.n);
  const freshWeak = held(ev.weakPairs, last.n);

  lines.push(
    "# Card score against today's card strength",
    '',
    "Written by `npm run score:compare` (`packages/pipeline/src/score-compare.ts`). The new score is `cardScore` in `packages/core/src/card-score.ts` with `config/card-score.json`; today's is `cardStrength` (`strength.ts`, `config/card-strength.json`). No builder reads the new score unless its switch is on (`docs/guides/card-strength.md`).",
    '',
    'The score only has to rank similar cards, so every measure compares two cards of one group: a builder role (removal, sweeper, card advantage, card flow, ramp, cheap interaction that is not removal) or a creature slot by mana value, with mana values at most one apart. Nothing compares cards across groups, and the builder must not need it to. The new score is read in the view its group asks for: a role compares cards in the role view (the effect whole, a body a tapering bonus), a creature slot in the body view (the whole card). Cards fall in two halves by a hash of their oracle id: the new score was designed and fitted on the design halves only.',
    '',
    '## Evidence',
    '',
  );
  for (const r of input.rounds) {
    const main = r.file.pairs.filter((p) => p.set === 'main');
    const weak = r.file.pairs.filter((p) => p.set === 'weak');
    const equal = [...main, ...weak].filter((p) => judgePick(p)?.pick === 'equal').length;
    const js = [...ev.judgePairs, ...ev.weakPairs].filter((x) => x.round === r.n);
    lines.push(
      `- **Round ${r.n}** (\`${r.name}\`): ${main.length} seeded pairs of commons and uncommons (${GROUPS.map((g) => `${g.id} ${main.filter((p) => p.group === g.id).length}`).join(', ')}), half in each half, a partner of the same group with close mana value sharing a color where one could${r.n > 1 ? ', and no card an earlier round judged' : ''}.${weak.length ? ` Also ${weak.length} weak-spot pairs: ${WEAK_SPOTS.map((w) => `${weak.filter((p) => p.spot === w.spot).length} of ${SPOT_TEXT[w.spot]}`).join('; ')}.` : ''} Fresh agents judged them blind, 20 to a packet, from the cards' text with names hidden, never a score: "${r.file.question}" They called ${equal} pairs about equal; the other ${js.length} are the test set (${js.filter((x) => x.margin === 'clear').length} clear, the rest slight). ${judgeAgreement(r.file)}`,
    );
  }
  lines.push(
    `- **17Lands win rates** (\`eval/score-winrates.json\`, from \`npm run score:compare -- --winrates\` over the Premier Draft game data that \`npm run corpus:fetch\` downloads): each card's win rate in games where it was in the opening hand or drawn, in each of ${input.winRates ? Object.keys(input.winRates.sets).length : 0} sets, less the mean of its color's one-color cards in that set, so a card is not rated up for its color. Only cards with ${MIN_GIH} such games or more count. Within each set, group, and half the cards are paired off at random once each (independent pairs, mana values at most one apart), and a pair counts when the two differ by ${(MIN_DIFF * 100).toFixed(1)} points or more: ${ev.wrPairs.length} pairs. Draft play is a limited format and win rates carry the deck around the card, so this is a second, noisier yardstick. Their held-out half was never fitted on, but its totals were seen after round 1.`,
    "- Agreement is the share of pairs the score orders as the evidence does, a tie counting half. Rarity, popularity, and the hand-written label gold sets are no evidence here: popularity is part of today's score, so the tables also show today's score without it.",
    '',
    `## Round ${last.n}, held-out half: the clean test`,
    '',
    `Nobody looked at these pairs until the score was final. Each pair where one score orders the cards as the evidence does and the other does not is a win for that score (a tie on one side counts as a half step and is left out); the sign test asks whether the split could come from a fair coin.`,
    '',
    headToHeadTable(fresh, wsh, s.next, ss.slice(0, 2)),
    '',
  );
  if (freshWeak.length)
    lines.push(
      '### Weak spots, held-out half',
      '',
      weakTable(freshWeak, ss, s.next),
      '',
      creatureShare([...fresh, ...freshWeak], ss),
      '',
    );
  lines.push('### By mana value', '', byMvTable(fresh, wsh, ss), '');
  for (const r of input.rounds.filter((x) => x !== last))
    lines.push(
      `## Round ${r.n}, held-out half (seen)`,
      '',
      `These pairs were looked at after round ${r.n}'s measurement, and their misses guided the changes since, so they are no clean test.`,
      '',
      headToHeadTable(held(ev.judgePairs, r.n), [], s.next, ss.slice(0, 2)),
      '',
    );
  lines.push(
    '## Design halves',
    '',
    'What the score was designed and fitted on, every round together.',
    '',
    byGroupTable(
      ev.judgePairs.filter((x) => x.pair.half === 'design'),
      ev.wrPairs.filter((x) => x.half === 'design'),
      ss,
    ),
    '',
  );
  const designWeak = ev.weakPairs.filter((x) => x.pair.half === 'design');
  if (designWeak.length) lines.push(weakTable(designWeak, ss, s.next), '');

  // The sanity panel.
  const sanityRounds = input.rounds.filter((r) => r.file.pairs.some((p) => p.set === 'sanity'));
  for (const r of sanityRounds) {
    const sanity = judged([r], byId, 'sanity');
    const all = r.file.pairs.filter((p) => p.set === 'sanity' && p.answers.length);
    const [nw, nl] = headToHead(sanity, s.next, s.today, jb);
    lines.push(
      `## Sanity panel of round ${r.n}`,
      '',
      `${all.length} held-out pairs drawn where the first version of the new score and today's ordered the cards differently, judged blind by fresh agents. They called ${all.length - sanity.length} about equal. Of the other ${sanity.length}, the judge sides with the new score as it is now ${nw} times and with today's ${nl} (sign test p ${fmtP(signTest(nw, nl))}). They were seen after round 1.`,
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

  lines.push(...rankChanges(pool, config, s), '');
  lines.push(...stillWrong([...fresh, ...freshWeak], config, s));
  return `${lines.join('\n')}\n`;
}

/** Within each group, a card's rank as a share of the group, under each score. */
function rankChanges(pool: Member[], config: BulkBrewConfig, s: Scorers): string[] {
  const moves: { card: CardRecord; group: string; from: number; to: number }[] = [];
  for (const g of GROUPS) {
    const cards = pool.filter((m) => m.groups.includes(g.id)).map((m) => m.card);
    const share = (sc: Scorer) => {
      const v = (c: CardRecord) => sc(c, g.id);
      const sorted = [...cards].sort((x, y) => v(x) - v(y) || (x.id < y.id ? -1 : 1));
      const at = new Map<string, number>();
      // Ties take their mean place, so an equal score is an equal rank.
      for (let i = 0; i < sorted.length;) {
        let j = i;
        while (j + 1 < sorted.length && v(sorted[j + 1]!) === v(sorted[i]!)) j++;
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
    "Among the commons and uncommons of each group, each card's place under today's score and under the new one in its group's view, as the share of the group below it (0% the weakest, 100% the strongest); each card once, in the group where it moved most. The parts columns are each score's largest parts, which explain the move.",
    '',
    table(
      ['card', 'group', 'today', 'new', "today's largest parts", "new score's largest parts"],
      top.map((m) => [
        m.card.name,
        m.group,
        `${Math.round(m.from * 100)}% (${s.today(m.card, m.group)})`,
        `${Math.round(m.to * 100)}% (${s.next(m.card, m.group)})`,
        partsText(cardStrength(m.card, config.cardStrength).parts),
        scoreParts(m.card, config),
      ]),
    ),
  ];
}

/** Clean held-out judged pairs the new score orders against a clear judge pick, with both cards' parts. */
function stillWrong(xs: JudgedPair[], config: BulkBrewConfig, s: Scorers): string[] {
  const wrong = xs.filter((x) => x.margin === 'clear' && credit(s.next, jb(x)) < 1);
  return [
    '## Where the new score is still wrong',
    '',
    `The ${wrong.length} clean held-out pairs (main and weak spots) a judge called clear that the new score orders the other way or ties, with the judge's reason and each card's largest parts.`,
    '',
    table(
      ['group', 'judge prefers', 'parts', 'over', 'parts', "judge's reason"],
      wrong.map((x) => [
        x.pair.spot ? `${x.pair.group} (${x.pair.spot})` : x.pair.group,
        `${x.better.name} (${s.next(x.better, x.pair.group)})`,
        scoreParts(x.better, config, 3),
        `${x.worse.name} (${s.next(x.worse, x.pair.group)})`,
        scoreParts(x.worse, config, 3),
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
  const total = GROUPS.reduce((n, g) => n + g.pairs, 0);
  const out: ScorePair[] = [];
  for (const g of GROUPS) {
    const disagree = (a: CardRecord, b: CardRecord) =>
      Math.sign(s.today(a, g.id) - s.today(b, g.id)) *
        Math.sign(s.next(a, g.id) - s.next(b, g.id)) <
      0;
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

/**
 * What `unread.values` holds: the mean worth of one read ability (the effect
 * parts its labels add) on the cards the labeller read whole, by creature or
 * not and by rarity (rare with mythic), over every card a deck could play.
 */
export function unreadMeans(pack: DataPack, config: BulkBrewConfig): string[] {
  const cfg = config.cardScore!;
  const sums = new Map<string, { n: number; total: number }>();
  const effects = (c: CardRecord, ls: ReadLabel[], abs: EffectAbilityStructure[]) =>
    scoreWith(c, ls, cfg, abs)
      .parts.filter((p) => p.kind === 'effect')
      .reduce((s, p) => s + p.value, 0);
  for (const c of pack.cards) {
    if (isLand(c) || c.unset || !cardReadWhole(c).effects) continue;
    const labels = cardLabelsOf(c);
    if (!labels.length) continue;
    const abs = effectStructure(c, config).abilities;
    const base = effects(c, [], abs);
    const kind = isCreature(c) ? 'creature' : 'noncreature';
    const rarity = c.rarity === 'common' || c.rarity === 'uncommon' ? c.rarity : 'rare';
    const s = sums.get(`${kind}.${rarity}`) ?? { n: 0, total: 0 };
    for (const a of new Set(labels.map((l) => l.ability))) {
      if (abs[a]?.shape === 'additionalCost') continue;
      s.n++;
      s.total +=
        effects(
          c,
          labels.filter((l) => l.ability === a),
          abs,
        ) - base;
    }
    sums.set(`${kind}.${rarity}`, s);
  }
  return [...sums]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([k, s]) => `${k}: ${(s.total / s.n).toFixed(2)} over ${s.n} abilities`);
}

/** A parameter the fit may move: where it sits in the config, as a path of keys. */
export const FIT_PARAMS: string[][] = [
  ['body', 'power'],
  ['body', 'toughness'],
  ['manaValue', 'creature'],
  ['manaValue', 'noncreature'],
  ['views', 'bodyCap'],
  ['views', 'creatureMana'],
  ['modifiers', 'repeatActivated', 'value'],
  ['modifiers', 'repeatTriggered', 'value'],
  ['modifiers', 'condition', 'value'],
  ['modifiers', 'temporary', 'value'],
  ['modifiers', 'spentCard', 'value'],
  ['labels', 'removal', 'value'],
  ['labels', 'card-advantage', 'value'],
  ['unread', 'share'],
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
