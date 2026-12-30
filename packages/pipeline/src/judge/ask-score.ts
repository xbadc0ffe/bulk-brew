// Score saved answers. The only part of the asker that opens an answer key,
// and it writes nothing the asker reads: run it after a run's last answer.
// Usage: npm run judge:ask-score -- <run> [<run> ...] [--key design-wide]
//   [--from n --to n] [--exam design-wide], or with --against <run> to set two
//   runs on the same pairs side by side

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { CardIndex } from '@bulk-brew/core';
import { arg } from '../corpus.ts';
import { isLand, resolveDeck, type JudgeDeck } from './ask-deck.ts';
import { loadCards, readExam } from './ask-files.ts';
import { findingsOf, type ExamPair, type Order } from './ask-jobs.ts';
import { ASKS_DIR, JUDGE_DIR, readAnswers, usageOf, type Answer } from './ask-model.ts';

type Side = 'a' | 'b';
export type Key = Record<string, { better: Side }>;

export interface PairVerdict {
  pair: string;
  size: number;
  hidden: boolean;
  /** Side picked in each order, with the confidence given. */
  picks: { order: Order; side: Side; confidence: number }[];
}

/** The side of the exam pair an answer picks: the letters swap with the order. */
export function pickedSide(a: Answer): Side | undefined {
  const raw = a.answer?.pick ?? a.answer?.better;
  if (raw !== 'A' && raw !== 'B') return undefined;
  return (raw === 'A') === (a.about.order === 'ab') ? 'a' : 'b';
}

function confidenceOf(a: Answer): number {
  const c = Number(a.answer?.confidence);
  if (Number.isFinite(c)) return c;
  // The panel's question gives a margin, not a number.
  return a.answer?.margin === 'clear' ? 80 : 60;
}

export function verdicts(answers: readonly Answer[]): PairVerdict[] {
  const out = new Map<string, PairVerdict>();
  for (const a of answers) {
    const side = pickedSide(a);
    if (!side) continue;
    const pair = String(a.about.pair);
    const v = out.get(pair) ?? {
      pair,
      size: Number(a.about.size),
      hidden: a.about.hidden === true,
      picks: [],
    };
    v.picks.push({ order: a.about.order as Order, side, confidence: confidenceOf(a) });
    out.set(pair, v);
  }
  return [...out.values()];
}

/** 1 right, 0 wrong, and a pick that changes with the order counts half. */
export function points(v: PairVerdict, better: Side): number {
  return v.picks.filter((p) => p.side === better).length / v.picks.length;
}

/** Wilson's 95% interval; half points count as half a success. */
export function interval(right: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const z = 1.96;
  const p = right / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z / (1 + (z * z) / n)) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
export function shareText(right: number, n: number): string {
  const [lo, hi] = interval(right, n);
  return `${right} of ${n} (${n ? pct(right / n) : 'none'}, ${pct(lo)} to ${pct(hi)})`;
}

export interface PairScore {
  n: number;
  right: number;
  /** Pairs with both orders asked, and those with the same pick in both. */
  both: number;
  same: number;
  /** Sum of points when the more confident order decides a split. */
  byConfidence: number;
}

export function scorePairs(list: readonly PairVerdict[], key: Key): PairScore {
  const s: PairScore = { n: 0, right: 0, both: 0, same: 0, byConfidence: 0 };
  for (const v of list) {
    const k = key[v.pair];
    if (!k) throw new Error(`no answer for ${v.pair} in the key`);
    s.n++;
    s.right += points(v, k.better);
    if (v.picks.length === 2) {
      s.both++;
      if (v.picks[0]!.side === v.picks[1]!.side) s.same++;
    }
    const lean = v.picks.reduce(
      (n, p) => n + (p.side === k.better ? 1 : -1) * (p.confidence - 50),
      0,
    );
    s.byConfidence += lean > 0 ? 1 : lean === 0 ? 0.5 : 0;
  }
  return s;
}

/** What a deck costs and how rare it is: the looks a judge might fall for. */
function looks(deck: JudgeDeck, index: CardIndex) {
  const cards = resolveDeck(deck, index).cards.filter((c) => !isLand(c.card));
  const n = cards.reduce((t, c) => t + c.count, 0);
  const share = (test: (c: (typeof cards)[number]['card']) => boolean) =>
    cards.reduce((t, c) => t + (test(c.card) ? c.count : 0), 0);
  return {
    'higher average cost': cards.reduce((t, c) => t + c.count * c.card.mv, 0) / n,
    'more rares and mythics': share((c) => c.rarity === 'rare' || c.rarity === 'mythic'),
    'more cards of five mana and up': share((c) => c.mv >= 5),
    'more cards of two mana or less': share((c) => c.mv <= 2),
    'more words of text': cards.reduce((t, c) => t + c.count * c.card.text.split(/\s+/).length, 0),
    'fewer lands': n,
  };
}

/** Per look: how often the judge and how often the results side with the deck that has more of it. */
export function leanings(
  list: readonly PairVerdict[],
  key: Key,
  pairs: ReadonlyMap<string, ExamPair>,
  index: CardIndex,
): { look: string; n: number; judge: number; results: number }[] {
  const out = new Map<string, { look: string; n: number; judge: number; results: number }>();
  for (const v of list) {
    const p = pairs.get(v.pair);
    if (!p) continue;
    const a = looks(p.a, index);
    const b = looks(p.b, index);
    for (const look of Object.keys(a) as (keyof typeof a)[]) {
      const r = out.get(look) ?? { look, n: 0, judge: 0, results: 0 };
      out.set(look, r);
      if (a[look] === b[look]) continue;
      const more: Side = a[look] > b[look] ? 'a' : 'b';
      r.n++;
      r.judge += points(v, more);
      r.results += key[v.pair]!.better === more ? 1 : 0;
    }
  }
  return [...out.values()];
}

function readKey(name: string): Key {
  return JSON.parse(readFileSync(path.join(JUDGE_DIR, 'keys', `${name}.json`), 'utf8')) as Key;
}

/** The key's own pairs, plus traps, whose untouched deck is always side a. */
function keyFor(list: readonly PairVerdict[], name: string | undefined): Key {
  const key = name ? readKey(name) : {};
  for (const v of list) if (v.pair.endsWith('-trap')) key[v.pair] = { better: 'a' };
  return key;
}

function pairReport(run: string, answers: Answer[], keyName: string | undefined): void {
  const list = verdicts(answers);
  const key = keyFor(list, keyName);
  const line = (name: string, some: PairVerdict[]) => {
    if (!some.length) return;
    const s = scorePairs(some, key);
    console.log(
      `  ${name}: right ${shareText(s.right, s.n)}; same pick both ways ${shareText(s.same, s.both)}; by confidence ${s.byConfidence}`,
    );
  };
  console.log(
    `${run}: ${answers.length} answers, ${answers.length - list.reduce((n, v) => n + v.picks.length, 0)} unread`,
  );
  line('all', list);
  if (new Set(list.map((v) => v.hidden)).size > 1)
    for (const h of [false, true])
      line(
        h ? 'names hidden' : 'names shown',
        list.filter((v) => v.hidden === h),
      );
  const sizes = [...new Set(list.map((v) => v.size))].sort((a, b) => b - a);
  if (sizes.length > 1)
    for (const z of sizes)
      line(
        `${z} cards`,
        list.filter((v) => v.size === z),
      );
  const picks = list.flatMap((v) =>
    v.picks.map((p) => ({ ...p, right: p.side === key[v.pair]!.better })),
  );
  const firsts = picks.filter((p) => (p.side === 'a') === (p.order === 'ab')).length;
  console.log(`  picked the first deck shown: ${shareText(firsts, picks.length)}`);
  for (const [lo, hi] of [
    [50, 59],
    [60, 69],
    [70, 79],
    [80, 100],
  ] as const) {
    const some = picks.filter((p) => p.confidence >= lo && p.confidence < hi + 1);
    if (some.length)
      console.log(
        `  said ${lo} to ${hi}: right ${shareText(some.filter((p) => p.right).length, some.length)}`,
      );
  }
  const examName = arg('exam') ?? keyName;
  if (!examName || list.some((v) => v.pair.endsWith('-trap'))) return;
  const pairs = new Map(readExam(examName, true).map((p) => [p.id, p]));
  for (const l of leanings(list, key, pairs, loadCards()).filter((x) => x.n))
    console.log(
      `  ${l.look}: judge sides with it ${pct(l.judge / l.n)}, results ${pct(l.results / l.n)} (${l.n} pairs)`,
    );
}

/** Two runs on the same pairs in the same order: where only one of them is right is all that tells them apart. */
export function compareRuns(
  x: readonly PairVerdict[],
  y: readonly PairVerdict[],
  key: Key,
): { both: number; first: number; second: number; neither: number; samePick: number } {
  const out = { both: 0, first: 0, second: 0, neither: 0, samePick: 0 };
  const others = new Map(y.flatMap((v) => v.picks.map((p) => [`${v.pair}:${p.order}`, p.side])));
  for (const v of x)
    for (const p of v.picks) {
      const other = others.get(`${v.pair}:${p.order}`);
      if (!other) continue;
      const better = key[v.pair]!.better;
      if (p.side === other) out.samePick++;
      if (p.side === better) out[other === better ? 'both' : 'first']++;
      else out[other === better ? 'second' : 'neither']++;
    }
  return out;
}

function winsOf(a: Answer): number[] | undefined {
  const wins = a.answer?.wins;
  const ok = Array.isArray(wins) && wins.length && wins.every((w) => typeof w === 'number');
  return ok ? (wins as number[]) : undefined;
}

/** How many shelf decks a deck is given more than half the games against. */
const gradeFrom = (wins: readonly number[]) => wins.filter((w) => w > 50).length;
const meanWins = (...lists: number[][]) =>
  lists[0]!.map((_, i) => lists.reduce((n, l) => n + l[i]!, 0) / lists.length);

/** The wins given to each graded deck, by version of the question. */
function answersBy(answers: readonly Answer[]): Map<string, Record<string, number[]>> {
  const out = new Map<string, Record<string, number[]>>();
  for (const a of answers) {
    const wins = winsOf(a);
    const id = String(a.about.deck);
    if (wins) out.set(id, { ...out.get(id), [String(a.about.version)]: wins });
  }
  return out;
}

export function gradeOf(a: Answer): { grade: number; mean: number } | undefined {
  const list = winsOf(a);
  if (!list) return undefined;
  return {
    grade: gradeFrom(list),
    mean: list.reduce((n, w) => n + w, 0) / list.length,
  };
}

function gradeReport(run: string, answers: Answer[], keyName: string | undefined): void {
  const by = new Map<string, Record<string, { grade: number; mean: number }>>();
  for (const a of answers) {
    const g = gradeOf(a);
    if (!g) continue;
    const id = String(a.about.deck);
    by.set(id, { ...by.get(id), [String(a.about.version)]: g });
  }
  console.log(`${run}: ${answers.length} answers for ${by.size} decks`);
  const compare = (x: string, y: string, what: string) => {
    const both = [...by.values()].filter((v) => v[x] && v[y]);
    if (!both.length) return;
    const same = both.filter((v) => v[x]!.grade === v[y]!.grade).length;
    const shift = both.reduce((n, v) => n + v[y]!.mean - v[x]!.mean, 0) / both.length;
    const size = both.reduce((n, v) => n + Math.abs(v[y]!.mean - v[x]!.mean), 0) / both.length;
    console.log(
      `  ${what}: same grade ${shareText(same, both.length)}; mean wins move ${shift.toFixed(1)}, ${size.toFixed(1)} either way`,
    );
  };
  compare('r1', 'r2', 'asked twice');
  compare('weak', 'strong', 'beside a weak and a strong deck');
  compare('r1', 'weak', 'alone and beside a weak deck');
  compare('r1', 'strong', 'alone and beside a strong deck');
  // A grade read from the mean of two asks, with the four asks split evenly.
  const halves = [...answersBy(answers).values()].flatMap((v) => {
    const { r1, r2, weak, strong } = v;
    if (!r1 || !r2 || !weak || !strong) return [];
    return [gradeFrom(meanWins(r1, weak)) === gradeFrom(meanWins(r2, strong))];
  });
  if (halves.length)
    console.log(
      `  grades from two asks each, half of them beside a neighbor: same ${shareText(halves.filter(Boolean).length, halves.length)}`,
    );
  if (keyName) {
    const key = readKey(keyName);
    const all = answersBy(answers);
    let n = 0;
    let right = 0;
    let gradesDiffer = 0;
    let gradesRight = 0;
    for (const [pair, k] of Object.entries(key)) {
      const [w, l] = [k.better, k.better === 'a' ? 'b' : 'a'].map((side) => {
        const asks = Object.values(all.get(`${pair}${side}`) ?? {});
        return asks.length ? meanWins(...asks) : undefined;
      });
      if (!w || !l) continue;
      const mean = (x: number[]) => x.reduce((t, y) => t + y, 0);
      n++;
      right += mean(w) > mean(l) ? 1 : mean(w) === mean(l) ? 0.5 : 0;
      if (gradeFrom(w) !== gradeFrom(l)) {
        gradesDiffer++;
        if (gradeFrom(w) > gradeFrom(l)) gradesRight++;
      }
    }
    console.log(
      `  better deck of a pair has the higher mean ${shareText(right, n)}; where the grades differ, the higher one ${shareText(gradesRight, gradesDiffer)}`,
    );
  }
  const spread = new Map<number, number>();
  for (const v of by.values()) {
    const g = (v.r1 ?? Object.values(v)[0]!).grade;
    spread.set(g, (spread.get(g) ?? 0) + 1);
  }
  console.log(
    `  grades given: ${[...spread]
      .sort(([a], [b]) => a - b)
      .map(([g, n]) => `${g}: ${n}`)
      .join(', ')}`,
  );
}

function criticReport(run: string, answers: Answer[]): void {
  let findings = 0;
  let named = 0;
  let unknown = 0;
  for (const a of answers)
    for (const f of findingsOf(a)) {
      findings++;
      for (const c of f.cards) {
        named++;
        if (!inDeck(a, c)) unknown++;
      }
    }
  console.log(
    `${run}: ${answers.length} answers, ${findings} findings, ${named} card names, ${unknown} not in the deck`,
  );
}
let decksSeen: Map<string, Set<string>> | undefined;
function inDeck(a: Answer, name: string): boolean {
  if (!decksSeen) {
    const exam = readExam(arg('exam') ?? 'design-wide', true);
    decksSeen = new Map(
      exam.flatMap((p) =>
        (['a', 'b'] as const).map(
          (s) =>
            [
              `${p.id}:${s}`,
              new Set(p[s].cards.flatMap((c) => [c.name, ...c.name.split(' // ')])),
            ] as const,
        ),
      ),
    );
  }
  return decksSeen.get(`${String(a.about.pair)}:${String(a.about.side)}`)?.has(name) ?? false;
}

function cloneReport(run: string, answers: Answer[]): void {
  const first = answers.filter((a) => a.answer?.pick === 'A').length;
  const sure = answers.reduce((n, a) => n + confidenceOf(a), 0) / answers.length;
  console.log(
    `${run}: picked the first of two equal decks ${shareText(first, answers.length)}, mean confidence ${sure.toFixed(0)}`,
  );
}

function commanderReport(run: string, answers: Answer[]): void {
  const right = answers.filter((a) => a.answer?.pick === a.about.right).length;
  console.log(`${run}: named the right commander ${shareText(right, answers.length)}`);
}

function main(): number {
  const args = process.argv.slice(2);
  const cut = args.findIndex((a) => a.startsWith('--'));
  const runs = cut < 0 ? args : args.slice(0, cut);
  if (!runs.length) {
    console.error('usage: npm run judge:ask-score -- <run> [<run> ...] [--key <exam>]');
    return 2;
  }
  const only =
    arg('from') === undefined && arg('to') === undefined
      ? undefined
      : new Set(
          readExam(arg('exam') ?? arg('key')!, true)
            .slice(
              Number(arg('from') ?? 0),
              arg('to') === undefined ? undefined : Number(arg('to')),
            )
            .map((p) => p.id),
        );
  const against = arg('against');
  if (against) {
    const [x, y] = [runs[0]!, against].map((r) => verdicts(readAnswers(path.join(ASKS_DIR, r))));
    const c = compareRuns(x!, y!, keyFor(x!, arg('key')));
    console.log(
      `${runs[0]} against ${against}: both right ${c.both}, only the first ${c.first}, only the second ${c.second}, both wrong ${c.neither}; same pick ${c.samePick}`,
    );
    return 0;
  }
  for (const run of runs) {
    const dir = path.join(ASKS_DIR, run);
    if (!existsSync(dir)) throw new Error(`no run ${run}`);
    const answers = readAnswers(dir).filter((a) => !only || only.has(String(a.about.pair)));
    const ask = String(answers[0]?.about.ask);
    if (ask === 'pair' || ask === 'rubric') pairReport(run, answers, arg('key'));
    else if (ask === 'grade') gradeReport(run, answers, arg('key'));
    else if (ask === 'critic') criticReport(run, answers);
    else if (ask === 'clone') cloneReport(run, answers);
    else if (ask === 'commander') commanderReport(run, answers);
    const u = usageOf(answers.map((a) => a.usage));
    console.log(
      `  ${u.calls} calls, ${u.tokensPerCall} tokens each (${u.outPerCall} out), ${u.secondsPerCall} s`,
    );
  }
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 2;
  }
}
