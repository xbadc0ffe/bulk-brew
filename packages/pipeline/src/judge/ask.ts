// Ask the judge's language models (part D of docs/judge.md) and save the
// answers. It never opens an answer key; ask-score.ts does, afterwards.
// Usage: npm run judge:ask -- <command> --run <name> --cap <calls> [options]

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CardIndex } from '@bulk-brew/core';
import { arg, flag, hash32 } from '../corpus.ts';
import { readRubric } from '../review/packets.ts';
import { jobContext, loadCards, readExam, readShelf, SHELF_FILE } from './ask-files.ts';
import {
  cloneQuestions,
  commanderQuestions,
  criticQuestions,
  expensiveCopy,
  gradeQuestions,
  NAMES,
  notesOf,
  ORDERS,
  pairQuestions,
  type ExamPair,
  type GradedDeck,
  type JobContext,
  type Names,
  type Order,
} from './ask-jobs.ts';
import {
  askClaude,
  ASKS_DIR,
  readAnswers,
  runQuestions,
  usageOf,
  type CallUsage,
  type Question,
} from './ask-model.ts';
import { PAIR_SHAPES, type PairShape, type Size } from './ask-prompts.ts';
import { rubricQuestions } from './ask-rubric.ts';
import {
  commanderDecks,
  commanderPool,
  ladder,
  shelfFrom,
  shelfScouts,
  type Scout,
} from './ask-shelf.ts';
import { gradeOf } from './ask-score.ts';

const USAGE = `usage: npm run judge:ask -- <command> --run <name> --cap <most calls> [options]
  pair        which of two decks wins more, both orders (--critics <run> adds that run's findings)
  critics     prosecutor, pilot, and opponent on each deck of each pair
  grade       one deck alone against the fixed shelf (--repeat 2 asks twice; --neighbors adds the neighbor test;
              --both-sides grades both decks of each pair)
  clones      a deck against itself, listed in another order
  trap        a deck against its copy with cheap spells swapped for costly rares (--swaps 6)
  commander   whose deck is it? five commanders to choose from
  rubric      today's panel question, for comparison
  scout       measure the decks a shelf is chosen from (--size), in run scout-<size>
  shelf       write the fixed shelf from the four scout runs (a new shelf makes old grades useless)
  usage       calls, tokens, and seconds of every run so far
options
  --exam <name>     exam file in data/review/judge/exams (design-wide, ...)
  --from, --to <n>  pairs of the exam, in its fixed mixed order (default: all)
  --size <n>        only pairs of this size
  --shape <s>       ${PAIR_SHAPES.join(', ')} (default ${PAIR_SHAPES[0]})
  --names <n>       ${NAMES.join(', ')} (default shown); half hides them in every second pair
  --one-order       ask each pair once, in the file's order (cheaper, when the order is known not to matter)
  --effort <e>      low, medium, high, xhigh, max (default low)
  --at-once <n>     calls at once, at most 4 (default 4)
  --dry             print the first question and the count, ask nothing
  --choosing        allow a choose exam, for a choice between prompts written down before
  --sealed-exam     allow an exam that is not a design exam`;

const LEDGER = path.join(ASKS_DIR, 'ledger.jsonl');
const num = (name: string, fallback: number): number => {
  const v = arg(name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} must be a whole number`);
  return n;
};
const need = (name: string): string => {
  const v = arg(name);
  if (!v || v.startsWith('--')) throw new Error(`--${name} is missing\n${USAGE}`);
  return v;
};

function exam(): ExamPair[] {
  const size = num('size', 0);
  return readExam(need('exam'), flag('sealed-exam'), flag('choosing') || flag('sealed-exam'))
    .filter((p) => !size || p.size === size)
    .slice(num('from', 0), arg('to') === undefined ? undefined : num('to', 0));
}

/** One deck per pair, by a coin that knows nothing of the answers, or both. */
function decksOf(
  pairs: readonly ExamPair[],
  both = false,
): { id: string; deck: ExamPair['a']; size: Size }[] {
  return pairs.flatMap((p) => {
    const coin = hash32(`side:${p.id}`) % 2 ? ('a' as const) : ('b' as const);
    const sides = both ? (['a', 'b'] as const) : [coin];
    return sides.map((side) => ({ id: `${p.id}${side}`, deck: p[side], size: p.size }));
  });
}

function oneSize(pairs: readonly ExamPair[]): Size {
  const sizes = new Set(pairs.map((p) => p.size));
  if (sizes.size !== 1) throw new Error('these pairs have several sizes; pick one with --size');
  return [...sizes][0]!;
}

function scouts(index: CardIndex, size: Size): Scout[] {
  const taken = ['design-wide', 'design-plain', 'design-damaged', 'design-rebuilt'].flatMap((e) =>
    readExam(e).flatMap((p) => [p.a, p.b]),
  );
  return shelfScouts(index, taken, size);
}

function questions(command: string): Question[] {
  const index = loadCards();
  const ctx: JobContext = jobContext(index, arg('effort') ?? 'low');
  const names = (arg('names') ?? 'shown') as Names;
  if (!NAMES.includes(names)) throw new Error(`no --names ${names}`);
  const shape = (arg('shape') ?? PAIR_SHAPES[0]) as PairShape;
  if (!PAIR_SHAPES.includes(shape)) throw new Error(`no --shape ${shape}`);
  const orders: readonly Order[] = flag('one-order') ? ['ab'] : ORDERS;
  switch (command) {
    case 'pair': {
      const critics = arg('critics');
      const notes = critics && notesOf(readAnswers(path.join(ASKS_DIR, critics)));
      return pairQuestions(exam(), ctx, { shape, names, orders, ...(notes ? { notes } : {}) });
    }
    case 'critics':
      return criticQuestions(exam(), ctx, names);
    case 'grade': {
      const pairs = exam();
      const size = oneSize(pairs);
      const shelf = readShelf(size);
      const decks: GradedDeck[] = decksOf(pairs, flag('both-sides')).map((d) =>
        flag('neighbors')
          ? {
              ...d,
              neighbors: [
                { name: 'weak', deck: shelf[0]! },
                { name: 'strong', deck: shelf.at(-1)! },
              ],
            }
          : d,
      );
      return gradeQuestions(decks, size, shelf, ctx, num('repeat', 1));
    }
    case 'scout': {
      const size = num('size', 0) as Size;
      const list = scouts(index, size);
      const decks = list.map((d, i) => ({ id: `scout-${size}-${i + 1}`, deck: d.deck }));
      return gradeQuestions(decks, size, ladder(list, index), ctx, 1).map((q, i) => ({
        ...q,
        about: { ...q.about, source: list[i]!.id, group: list[i]!.group },
      }));
    }
    case 'clones': {
      const pairs = exam();
      return cloneQuestions(decksOf(pairs), oneSize(pairs), ctx, shape);
    }
    case 'trap': {
      const pool = index.pack.cards;
      const swaps = num('swaps', 6);
      const traps = decksOf(exam()).map((d): ExamPair => ({
        id: `${d.id}-trap`,
        kind: 'trap',
        size: d.size,
        a: d.deck,
        b: expensiveCopy(d.deck, index, pool, swaps, d.id),
      }));
      return pairQuestions(traps, ctx, { shape, names, orders });
    }
    case 'commander':
      return commanderQuestions(
        commanderDecks(index, num('to', 30)),
        commanderPool(index),
        ctx,
        5,
        names === 'hidden',
      );
    case 'rubric':
      return rubricQuestions(exam(), index, ctx, readRubric(false), orders);
    default:
      throw new Error(USAGE);
  }
}

function usage(): void {
  if (!existsSync(LEDGER)) return console.log('no calls yet');
  const rows = readFileSync(LEDGER, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as CallUsage & { run: string });
  const print = (name: string, list: CallUsage[]) => {
    const u = usageOf(list);
    console.log(
      `${name.padEnd(28)} ${String(u.calls).padStart(5)} calls ${String(u.tokens).padStart(9)} tokens, ${u.tokensPerCall} a call (${u.outPerCall} out), ${u.secondsPerCall} s`,
    );
  };
  for (const run of [...new Set(rows.map((r) => r.run))])
    print(
      run,
      rows.filter((r) => r.run === run),
    );
  print('all', rows);
}

async function main(): Promise<number> {
  const command = process.argv[2] ?? '';
  if (command === 'usage') {
    usage();
    return 0;
  }
  if (command === 'shelf') {
    if (existsSync(SHELF_FILE))
      throw new Error(`${SHELF_FILE} exists; delete it to make a new one`);
    const index = loadCards();
    const shelf = ([100, 60, 40, 20] as const).map((size) => {
      const wins = new Map(
        readAnswers(path.join(ASKS_DIR, `scout-${size}`)).map((a) => [
          String(a.about.source),
          gradeOf(a)!.mean,
        ]),
      );
      return [size, shelfFrom(scouts(index, size), wins, index)];
    });
    writeFileSync(SHELF_FILE, JSON.stringify(Object.fromEntries(shelf), null, 2) + '\n');
    return 0;
  }
  const list = questions(command);
  if (flag('dry')) {
    const q = list[0];
    if (q) console.log(`${q.system}\n\n=== message ===\n\n${q.user}\n`);
    console.log(`${list.length} questions`);
    return 0;
  }
  const run = need('run');
  if (!/^[\w-]+$/.test(run)) throw new Error('--run may hold letters, digits, - and _');
  need('cap');
  const report = await runQuestions(list, {
    dir: path.join(ASKS_DIR, run),
    ask: askClaude,
    cap: num('cap', 0),
    atOnce: Math.min(4, Math.max(1, num('at-once', 4))),
    log: (l) => console.log(l),
    ledger: LEDGER,
  });
  const answers = readAnswers(path.join(ASKS_DIR, run));
  const u = usageOf(answers.map((a) => a.usage));
  console.log(
    `${run}: ${report.kept} kept, ${report.asked - report.failed} answered, ${report.failed} failed, ${report.left} left`,
  );
  console.log(
    `${u.tokensPerCall} tokens a call (${u.outPerCall} out), ${u.secondsPerCall} s; no JSON in ${answers.filter((a) => !a.answer).length}`,
  );
  if (report.stopped === 'limit')
    console.log(
      `Stopped at the usage limit: ${report.message}. Run the same command later to go on.`,
    );
  if (report.stopped === 'cap') console.log('Stopped at --cap. Run the same command to go on.');
  if (report.stopped === 'errors') console.log(`Stopped after repeated errors: ${report.message}`);
  return report.stopped === 'limit' || report.stopped === 'errors' ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 2;
}
