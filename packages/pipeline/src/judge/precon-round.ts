// The precon exam for parts that compare two decks at a time (docs/judge.md):
// every one of the precons with a known win rate meets six others, and the
// picks become one strength a deck, which judge:examine ranks against the win
// rates. Making the round and ranking it never open the win rates.
//
// Usage: npm run judge:precon-round -- make
//        npm run judge:precon-round -- rank --run <asks run> --out <file>
//        npm run judge:precon-round -- rank --picks <file of { pair: share of a, or 'a' | 'b' | 'tie' }> --out <file>
//        npm run judge:examine -- --exam precons --part D --answers <file> --final

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { arg, hash32 } from '../corpus.ts';
import { ASKS_DIR, readAnswers } from './ask-model.ts';
import { verdicts } from './ask-score.ts';
import { readJudgeFile, writeJudgeFile, type Exam, type PreconExam } from './exam-files.ts';

/** Each deck meets the next three in a seeded circle, so it plays six others. */
export function roundPairs(ids: readonly string[]): [string, string][] {
  const circle = [...ids].sort((x, y) => hash32(`round:${x}`) - hash32(`round:${y}`));
  return circle.flatMap((id, i) =>
    [1, 2, 3].map((step): [string, string] => {
      const other = circle[(i + step) % circle.length]!;
      return hash32(`seat:${id}:${other}`) % 2 ? [id, other] : [other, id];
    }),
  );
}

/**
 * Bradley-Terry strengths: how good each deck must be for these shares of wins,
 * given whom it met. One drawn game against an average deck keeps a deck that
 * won or lost everything finite.
 */
export function strengths(
  games: readonly { a: string; b: string; share: number }[],
): Map<string, number> {
  const ids = [...new Set(games.flatMap((g) => [g.a, g.b]))].sort();
  let s = new Map(ids.map((id) => [id, 1]));
  for (let round = 0; round < 2000; round++) {
    const wins = new Map(ids.map((id) => [id, 0.5]));
    const load = new Map(ids.map((id) => [id, 1 / (s.get(id)! + 1)]));
    for (const { a, b, share } of games) {
      const per = 1 / (s.get(a)! + s.get(b)!);
      wins.set(a, wins.get(a)! + share);
      wins.set(b, wins.get(b)! + 1 - share);
      load.set(a, load.get(a)! + per);
      load.set(b, load.get(b)! + per);
    }
    s = new Map(ids.map((id) => [id, wins.get(id)! / load.get(id)!]));
  }
  return new Map(ids.map((id) => [id, Math.log(s.get(id)!)]));
}

const shareOf = (v: unknown): number => {
  const share = v === 'a' ? 1 : v === 'b' ? 0 : v === 'tie' ? 0.5 : v;
  if (typeof share !== 'number' || !(share >= 0 && share <= 1)) throw new Error(`bad pick ${v}`);
  return share;
};

function main(): void {
  const { decks } = readJudgeFile<PreconExam>('exams', 'precons');
  const pairs = roundPairs(decks.map((d) => d.id));
  const id = ([a, b]: readonly [string, string]) => `round-${a}-${b}`;
  if (process.argv[2] === 'make') {
    const deck = new Map(decks.map((d) => [d.id, d.deck]));
    const exam: Exam = {
      name: 'precon-round',
      pairs: pairs.map((p) => ({
        id: id(p),
        kind: 'precon',
        size: 100,
        a: deck.get(p[0])!,
        b: deck.get(p[1])!,
      })),
    };
    writeJudgeFile('exams', 'precon-round', exam);
    console.log(`precon-round: ${pairs.length} pairs of ${decks.length} decks`);
    return;
  }
  const run = arg('run');
  const picks = arg('picks');
  const out = arg('out');
  if (process.argv[2] !== 'rank' || !out || !(run ?? picks))
    throw new Error('make, or rank with --run or --picks, and --out');
  const shares = run
    ? new Map(
        verdicts(readAnswers(path.join(ASKS_DIR, run))).map((v) => [
          v.pair,
          v.picks.filter((p) => p.side === 'a').length / v.picks.length,
        ]),
      )
    : new Map(
        Object.entries(JSON.parse(readFileSync(picks!, 'utf8')) as object).map(([k, v]) => [
          k,
          shareOf(v),
        ]),
      );
  const missing = pairs.filter((p) => !shares.has(id(p)));
  if (missing.length) throw new Error(`${missing.length} pairs are not answered`);
  const found = strengths(pairs.map((p) => ({ a: p[0], b: p[1], share: shares.get(id(p))! })));
  writeFileSync(out, JSON.stringify(Object.fromEntries(found)) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
