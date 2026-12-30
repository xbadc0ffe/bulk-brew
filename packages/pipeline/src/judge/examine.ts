// Mark one part of the judge on an exam of judge:exams (docs/judge.md).
//
// Usage: npm run judge:examine -- --exam <name>                      part B (the results model)
//        npm run judge:examine -- --exam <name> --answers <file> --part <A|B|C|D>
//        --yardsticks   the same pairs by simple counts: lands, rarity, popularity, builder strength
//        --reasons <n>  part B's reasons for the first n pairs (never on a sealed exam)
//        --final        needed for final-*, precons, and precon-pairs; each part sits those once, noted in looks.json
//
// An answers file holds { "<pair id>": "a" | "b" | "tie" }, or for precons
// { "<deck id>": <number, higher is better> }. A tie and a pair left out count
// as half right. "skip:a" is a pick on a pair the part does not judge
// (docs/judge.md says which): it counts only in the row over all pairs.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  factsFor,
  isSpellSlot,
  judgeByResults,
  type CardIndex,
  type CardRecord,
  type DeckSize,
  type JudgeResultsConfig,
} from '@bulk-brew/core';
import { loadConfigDir } from '../check-config.ts';
import { arg, flag, ROOT } from '../corpus.ts';
import {
  JUDGE_DIR,
  landCount,
  loadIndex,
  readJudgeFile,
  type Answers,
  type Deck,
  type Exam,
  type Pair,
  type PreconAnswers,
  type PreconExam,
} from './exam-files.ts';
import { spearman, wilson } from './stats.ts';

export type Pick = 'a' | 'b' | 'tie';
type Scorer = (deck: Deck, size: number) => number;

export function cardsOf(index: CardIndex, deck: Deck): [CardRecord, number][] {
  const all = [
    ...(deck.commander ?? []).map((id) => [id, 1] as const),
    ...deck.cards.map((c) => [c.id, c.count] as const),
  ];
  return all.map(([id, n]) => {
    const card = index.get(id);
    if (!card) throw new Error(`card ${id} is not in the pack`);
    return [card, n];
  });
}

export function resultsConfig(): JudgeResultsConfig {
  return JSON.parse(
    readFileSync(path.join(ROOT, 'config', 'judge-results.json'), 'utf8'),
  ) as JudgeResultsConfig;
}

/** Points for a pick: 1 right, half for a tie or no answer. */
export const mark = (pick: Pick | undefined, better: 'a' | 'b') =>
  pick === undefined || pick === 'tie' ? 0.5 : pick === better ? 1 : 0;

export const pickBy = (pairs: readonly Pair[], score: Scorer): Record<string, Pick> =>
  Object.fromEntries(
    pairs.map((p) => {
      const gap = score(p.a, p.size) - score(p.b, p.size);
      return [p.id, gap > 0 ? 'a' : gap < 0 ? 'b' : 'tie'];
    }),
  );

function row(name: string, marks: number[]): string {
  const right = marks.reduce((a, b) => a + b, 0);
  const [lo, hi] = wilson(right, marks.length);
  const pct = (x: number) => (100 * x).toFixed(1);
  return `  ${name.padEnd(28)} ${pct(right / marks.length).padStart(5)}%  (${pct(lo)} to ${pct(hi)})  of ${marks.length}`;
}

/** Counts a judge has to beat, on the same decks. */
function yardsticks(index: CardIndex): [string, Scorer][] {
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const perSpell = (f: (card: CardRecord) => number) => (deck: Deck) => {
    let sum = 0;
    let n = 0;
    for (const [card, q] of cardsOf(index, deck))
      if (isSpellSlot(card)) {
        sum += f(card) * q;
        n += q;
      }
    return sum / Math.max(1, n);
  };
  return [
    ['fewer lands', (deck) => -landCount(index, deck)],
    ['builder strength', perSpell((c) => factsFor(index, config, c).strength)],
    [
      'more rares and mythics',
      perSpell((c) => (c.rarity === 'rare' || c.rarity === 'mythic' ? 1 : 0)),
    ],
    ['popularity in Commander', perSpell((c) => -Math.log(c.rank ?? 40000))],
  ];
}

/** Note a look at a sealed exam; a part that has had its one look is refused. */
function look(exam: string, part: string): void {
  if (!flag('final')) throw new Error(`${exam} is a final exam: pass --final to sit it`);
  const file = path.join(JUDGE_DIR, 'looks.json');
  const looks = (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []) as {
    exam: string;
    part: string;
    at: string;
  }[];
  if (looks.some((l) => l.exam === exam && l.part === part))
    throw new Error(`part ${part} has already sat ${exam}; a second try needs new data`);
  looks.push({ exam, part, at: new Date().toISOString() });
  writeFileSync(file, JSON.stringify(looks, null, 2) + '\n');
}

function main(): void {
  const name = arg('exam');
  if (!name) throw new Error('--exam <name> is needed');
  const answersFile = arg('answers');
  const part = answersFile ? arg('part') : 'B';
  if (!part) throw new Error('--part <A|C|D> is needed with --answers');
  const sealed = name.startsWith('final-') || name.startsWith('precon');
  if (sealed && arg('reasons')) throw new Error('no deck of a final exam may be shown');
  const index = loadIndex();
  const model = resultsConfig();
  const partB: Scorer = (deck, size) =>
    judgeByResults(cardsOf(index, deck), size as DeckSize, model).score;
  const given = answersFile
    ? (JSON.parse(readFileSync(answersFile, 'utf8')) as Record<string, unknown>)
    : undefined;
  if (sealed) look(name, part);

  if (name === 'precons') {
    const { decks } = readJudgeFile<PreconExam>('exams', name);
    const key = readJudgeFile<PreconAnswers>('keys', name);
    const wins = decks.map((d) => key[d.id]!.winRate);
    const report = (who: string, scores: number[]) =>
      console.log(`  ${who.padEnd(28)} ${spearman(scores, wins).toFixed(2)}`);
    console.log(`precons: rank correlation with the win rates of ${decks.length} decks`);
    report(
      `part ${part}`,
      decks.map((d) => (given ? Number(given[d.id]) : partB(d.deck, d.size))),
    );
    if (flag('yardsticks'))
      for (const [who, f] of yardsticks(index))
        report(
          who,
          decks.map((d) => f(d.deck, d.size)),
        );
    return;
  }

  const { pairs: all } = readJudgeFile<Exam>('exams', name);
  const key = readJudgeFile<Answers>('keys', name);
  const answers =
    (given as Record<string, Pick | `skip:${Pick}`> | undefined) ?? pickBy(all, partB);
  const pairs = all.filter((p) => !answers[p.id]?.startsWith('skip:'));
  const picks = Object.fromEntries(
    Object.entries(answers).map(([id, pick]) => [id, pick.replace('skip:', '') as Pick]),
  );
  const marks = (list: readonly Pair[], by: Record<string, Pick>) =>
    list.map((p) => mark(by[p.id], key[p.id]!.better));
  const missing = pairs.filter((p) => !(p.id in picks)).length;
  const ties = pairs.filter((p) => picks[p.id] === 'tie').length;
  console.log(
    `${name}: right, with its 95% interval${missing ? `; ${missing} pairs not answered` : ''}${ties ? `; ${ties} ties` : ''}`,
  );
  console.log(row(`part ${part}`, marks(pairs, picks)));
  if (pairs.length < all.length)
    for (const size of new Set(all.map((p) => p.size))) {
      const list = all.filter((p) => p.size === size);
      const judged = pairs.filter((p) => p.size === size).length;
      console.log(row(`  size ${size}, all pairs`, marks(list, picks)) + `, ${judged} judged`);
    }
  const split = (label: (p: Pair) => string | undefined) => {
    const names = [...new Set(pairs.map(label))].filter((x) => x !== undefined).sort();
    if (names.length > 1)
      for (const n of names)
        console.log(
          row(
            `  ${n}`,
            marks(
              pairs.filter((p) => label(p) === n),
              picks,
            ),
          ),
        );
  };
  split((p) => key[p.id]!.set);
  split((p) => `size ${p.size}`);
  // Old starter decks and draft decks are different company at 40 cards.
  split((p) =>
    p.kind === 'damaged' && p.size === 40
      ? key[p.id]!.source.better.startsWith('precon:')
        ? '40: official decks'
        : '40: draft decks'
      : undefined,
  );
  if (flag('yardsticks'))
    for (const [who, f] of yardsticks(index)) {
      const by = pickBy(pairs, f);
      console.log(row(who, marks(pairs, by)));
      for (const size of new Set(pairs.map((p) => p.size)))
        if (pairs.some((p) => p.size !== size))
          console.log(
            row(
              `  size ${size}`,
              marks(
                pairs.filter((p) => p.size === size),
                by,
              ),
            ),
          );
    }
  for (const p of pairs.slice(0, Number(arg('reasons') ?? 0)))
    for (const side of ['a', 'b'] as const) {
      const r = judgeByResults(cardsOf(index, p[side]), p.size as DeckSize, model);
      console.log(
        `${p.id} ${side}${key[p.id]!.better === side ? ' (better)' : ''}: ${r.score.toFixed(3)}, above ${r.place} of 100 real decks`,
      );
      for (const x of r.reasons) console.log(`    ${x.points.toFixed(3)} ${x.text}`);
    }
}

if (import.meta.main) main();
