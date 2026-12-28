// Entry point for `npm run review:known`: the owner's test of the builder. A
// known good deck (an official precon, a winning draft deck) is hidden in a
// large random bulk pool, the builder builds from that pool, and blind judges
// compare the two decks. Every card of the known deck was there to take, so a
// lost pair is the builder's choices, never the pool. Not rebuilding the known
// deck is no failure by itself: recall is reported beside the judges' picks.
// Method and commands: docs/evaluation.md, "The known deck test".

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  canBeCommander,
  factsFor,
  isBasicLand,
  type CardIndex,
  type CardRecord,
  type Color,
} from '@bulk-brew/core';
import {
  arg,
  CORPUS_FILE,
  flag,
  hash32,
  loadCorpus,
  mean,
  noisePool,
  noiseSource,
  ROOT,
  round,
  shapeOf,
  splitOf,
  type CorpusDeck,
} from '../corpus.ts';
import { candidatesFor, groupOf, MIN_WINS, realDeck, spreadSample } from './anchors.ts';
import {
  createContext,
  runJob,
  writeReviewDeck,
  type ReviewJob,
  type RunContext,
} from './build.ts';
import { collateFromDisk, renderCollation, RESULTS_DIR, signTestP } from './collate.ts';
import type { PairAnswer, SideAnswer } from './collate.ts';
import {
  JUDGMENTS_DIR,
  KEYS_DIR,
  makeBatch,
  readRubric,
  styleTexts,
  writeBatch,
  type BatchKey,
  type PlannedPair,
  type StoredDeck,
} from './packets.ts';
import type { ReviewDeck, ReviewSize } from './version.ts';

export const KNOWN_VERSION = 'known';
const NOISE = 3000;
const SIZES: readonly ReviewSize[] = [100, 60, 40, 20];
const POOLS_DIR = path.join(ROOT, 'data', 'review', 'pools', 'known');

const rel = (file: string) => path.relative(ROOT, file).replace(/\\/g, '/');

export type Split = 'train' | 'test' | 'all';

/** Real decks the builder can be asked for: the anchor rule, one split, and a commander it supports. */
export function knownCandidates(
  decks: readonly CorpusDeck[],
  size: ReviewSize,
  split: Split,
  index: Pick<CardIndex, 'get'>,
): CorpusDeck[] {
  return candidatesFor(decks, size, MIN_WINS).filter((d) => {
    if (split !== 'all' && splitOf(d.id) !== split) return false;
    if (size !== 100) return true;
    const commander = index.get(d.commander![0]!);
    return !!commander && canBeCommander(commander) && commander.identity.length > 0;
  });
}

/** The known deck, commander included, on top of its noise, as sorted [oracle id, copies]. */
export function hidden(
  deck: Pick<CorpusDeck, 'cards' | 'commander'>,
  noise: readonly [string, number][],
): [string, number][] {
  const qty = new Map<string, number>(noise);
  const own: [string, number][] = [
    ...deck.cards,
    ...(deck.commander ?? []).map((id): [string, number] => [id, 1]),
  ];
  for (const [id, n] of own) qty.set(id, (qty.get(id) ?? 0) + n);
  return [...qty.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** Copies of `known`'s spells that `ours` also plays, over all of them; the commander is given, so it is left out. */
export function spellRecall(
  known: ReviewDeck['deck'],
  ours: ReviewDeck['deck'],
  isSpell: (id: string) => boolean,
): number {
  const have = new Map(ours.cards.map((c) => [c.id, c.qty]));
  let all = 0;
  let found = 0;
  for (const c of known.cards) {
    if (c.id === known.commander || !isSpell(c.id)) continue;
    all += c.qty;
    found += Math.min(c.qty, have.get(c.id) ?? 0);
  }
  return all ? found / all : NaN;
}

interface KnownPair {
  pool: string;
  corpusId: string;
  name: string;
  kind: string;
  size: ReviewSize;
  known: string;
  ours: string;
  recall: number;
}

interface KnownFile {
  batch: string;
  prefix: string;
  split: Split;
  version: string;
  pairs: KnownPair[];
}

const knownFile = (batch: string) => path.join(KEYS_DIR, `${batch}-known.json`);

async function make(
  batch: string,
  opts: {
    prefix: string;
    split: Split;
    sizes: ReviewSize[];
    perSize: number;
    version: string;
    seed: number;
    twoJudges: number;
  },
): Promise<void> {
  const ctx = createContext({ force: flag('rebuild') });
  const corpus = loadCorpus();
  const source = noiseSource(ctx.index);
  const isSpell = (id: string) => {
    const card = ctx.index.get(id);
    return !!card && factsFor(ctx.index, ctx.config, card).spell;
  };
  const pairs: PlannedPair[] = [];
  const rows: KnownPair[] = [];
  const notes: string[] = [];
  mkdirSync(POOLS_DIR, { recursive: true });
  for (const size of opts.sizes) {
    const cands = knownCandidates(corpus.decks, size, opts.split, ctx.index);
    const order = spreadSample(
      cands,
      groupOf,
      (d) => d.id,
      cands.length,
      hash32(`review:known:${opts.prefix}:${size}`),
    );
    let taken = 0;
    for (const deck of order) {
      if (taken >= opts.perSize) break;
      const poolId = `${opts.prefix}-known-${size}-${String(taken + 1).padStart(2, '0')}`;
      const poolFile = path.join(POOLS_DIR, `${poolId}.json`);
      const noise = noisePool(source, hash32(`review:${opts.prefix}:known:${deck.id}`), NOISE);
      // No name or corpus id in the pool file: the deck hidden in it is part of the answer key.
      writeFileSync(poolFile, JSON.stringify({ id: poolId, cards: hidden(deck, noise) }) + '\n');
      ctx.pools.delete(poolFile);
      const real = realDeck(deck, ctx.index, ctx.config, new Date(0).toISOString()).review;
      if (!real.request.colors.length) {
        notes.push(`${size}: ${deck.id} skipped, colorless`);
        continue;
      }
      const job: ReviewJob = {
        version: opts.version,
        pool: rel(poolFile),
        colors: real.request.colors as Color[],
        size,
        ...(real.request.commander ? { commander: real.request.commander } : {}),
      };
      const built = await runJob(job, ctx);
      if (built.deck.error) {
        notes.push(`${size}: ${deck.id} skipped, no deck built: ${built.deck.error}`);
        continue;
      }
      const review: ReviewDeck = {
        ...real,
        version: KNOWN_VERSION,
        pool: built.deck.pool,
        request: built.deck.request,
      };
      const file = path.join(ctx.outDir, KNOWN_VERSION, path.basename(built.file));
      writeReviewDeck(file, review);
      const known: StoredDeck = { file: rel(file), deck: review };
      const ours: StoredDeck = { file: rel(built.file), deck: built.deck };
      pairs.push({ A: known, B: ours, match: 'same-request' });
      rows.push({
        pool: poolId,
        corpusId: deck.id,
        name: deck.name,
        kind: deck.kind,
        size,
        known: known.file,
        ours: ours.file,
        recall: round(spellRecall(review.deck, built.deck.deck, isSpell), 3),
      });
      taken++;
    }
    console.log(`${size}: ${cands.length} known decks in the ${opts.split} split, took ${taken}`);
    if (taken < opts.perSize) notes.push(`${size}: ${taken} of ${opts.perSize} pairs`);
  }
  const rubric = readRubric(false);
  const b = makeBatch({
    batch,
    decks: pairs.flatMap((p) => [p.A, p.B]),
    decksSpec: `known deck test ${opts.prefix}`,
    index: ctx.index,
    basicNames: ctx.config.landRules.basics.names,
    styles: styleTexts(ctx.config.archetypes.archetypes),
    dataVersion: ctx.index.dataVersion,
    rubric,
    seed: opts.seed,
    quota: 0,
    twoJudges: opts.twoJudges,
    anchors: 0,
    extraPairs: pairs,
  });
  b.key.notes.push(...notes);
  const where = writeBatch(b, { rubric, force: flag('force') });
  const out: KnownFile = {
    batch,
    prefix: opts.prefix,
    split: opts.split,
    version: opts.version,
    pairs: rows,
  };
  writeFileSync(knownFile(batch), JSON.stringify(out, null, 2) + '\n');
  for (const n of b.key.notes) console.log(`note: ${n}`);
  console.log(
    `${pairs.length} pairs and ${b.packets.length - pairs.length} second copies in ${rel(where.dir)}/`,
  );
}

// ---------------------------------------------------------------- report

/** One deck's makeup, counted the same way on both sides of a pair. */
function makeup(d: ReviewDeck, ctx: RunContext): Record<string, number> {
  const cards: [CardRecord, number][] = [];
  for (const c of d.deck.cards) {
    const card = ctx.index.get(c.id);
    if (card && c.id !== d.deck.commander) cards.push([card, c.qty]);
  }
  const basics = Object.values(d.deck.basics).reduce((a, n) => a + (n ?? 0), 0);
  const s = shapeOf(cards, ctx.index, ctx.config);
  const strength = cards.flatMap(([card, qty]) => {
    const f = factsFor(ctx.index, ctx.config, card);
    return f.spell ? Array<number>(qty).fill(f.strength) : [];
  });
  return {
    lands: s.lands + basics,
    'nonbasic lands': cards.reduce(
      (n, [c, q]) => n + (!factsFor(ctx.index, ctx.config, c).spell && !isBasicLand(c) ? q : 0),
      0,
    ),
    'average mana value': s.avgMv,
    'spells at 2 or less': s.curve[0]! + s.curve[1]! + s.curve[2]!,
    'spells at 5 or more': s.curve[5]! + s.curve[6]! + s.curve[7]!,
    creatures: s.creatures,
    'distinct spells': s.distinct,
    'mean strength': mean(strength),
    ...Object.fromEntries(Object.entries(s.roles).map(([k, n]) => [`role ${k}`, n])),
  };
}

interface Judged extends KnownPair {
  won: boolean;
  margin: 'clear' | 'slight';
  oursAnswer: SideAnswer;
  knownAnswer: SideAnswer;
  /** The letter the packet showed our deck as; the reason uses the letters. */
  side: 'A' | 'B';
  reason: string;
}

function report(batch: string): number {
  const file = knownFile(batch);
  if (!existsSync(file)) {
    console.error(`no known deck batch "${batch}" at ${rel(file)}`);
    return 2;
  }
  const known = JSON.parse(readFileSync(file, 'utf8')) as KnownFile;
  const key = JSON.parse(readFileSync(path.join(KEYS_DIR, `${batch}.json`), 'utf8')) as BatchKey;
  const c = collateFromDisk(batch);
  const bad = new Set([...c.unanswered, ...c.invalid.map((x) => path.basename(x.file, '.json'))]);
  const byOurs = new Map(known.pairs.map((p) => [p.ours, p]));
  const judged: Judged[] = [];
  for (const [id, e] of Object.entries(key.packets)) {
    if (e.kind !== 'pair' || e.duplicateOf || bad.has(id)) continue;
    const answer = path.join(JUDGMENTS_DIR, batch, `${id}.json`);
    if (!existsSync(answer)) continue;
    const a = JSON.parse(readFileSync(answer, 'utf8')) as PairAnswer;
    const side = e.pair.A.version === KNOWN_VERSION ? 'B' : 'A';
    const pair = byOurs.get(e.pair[side].file);
    if (!pair) continue;
    judged.push({
      ...pair,
      won: a.better === side,
      margin: a.margin,
      oursAnswer: a[side],
      knownAnswer: a[side === 'A' ? 'B' : 'A'],
      side,
      reason: a.reason,
    });
  }
  const ctx = createContext();
  const read = (f: string) => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')) as ReviewDeck;
  const lines = [
    `# Known deck test ${batch}`,
    '',
    `${known.pairs.length} pairs from the ${known.split} split, prefix ${known.prefix}, builder version ${known.version}. "Ours" is the builder's deck from bulk that holds the known deck.`,
    '',
    '| Size | Pairs | Recall | Ours preferred | Clear wins, losses | Sign test p | Ours decent | Known decent |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  const sizes: (ReviewSize | 'all')[] = [...SIZES.filter((s) => judged.some((j) => j.size === s))];
  if (sizes.length > 1) sizes.push('all');
  for (const size of sizes) {
    const js = judged.filter((j) => size === 'all' || j.size === size);
    const wins = js.filter((j) => j.won).length;
    const clear = (won: boolean) => js.filter((j) => j.won === won && j.margin === 'clear').length;
    const p = signTestP(wins, js.length - wins);
    lines.push(
      `| ${size} | ${js.length} | ${round(mean(js.map((j) => j.recall)))} | ${wins} of ${js.length} | ${clear(true)}, ${clear(false)} | ${p === null ? '-' : round(p, 4)} | ${js.filter((j) => j.oursAnswer.decent).length} | ${js.filter((j) => j.knownAnswer.decent).length} |`,
    );
  }
  lines.push('', '## Makeup, ours against known (means)', '');
  for (const size of sizes) {
    if (size === 'all') continue;
    const js = judged.filter((j) => j.size === size);
    const a = js.map((j) => makeup(read(j.ours), ctx));
    const b = js.map((j) => makeup(read(j.known), ctx));
    const keys = [...new Set([...a, ...b].flatMap((m) => Object.keys(m)))];
    lines.push(`### ${size}`, '', '| | Ours | Known | Ours in lost pairs | Known there |');
    lines.push('| --- | ---: | ---: | ---: | ---: |');
    const avg = (ms: Record<string, number>[], k: string) => round(mean(ms.map((m) => m[k] ?? 0)));
    const lost = (ms: Record<string, number>[]) => ms.filter((_, i) => !js[i]!.won);
    for (const k of keys)
      lines.push(
        `| ${k} | ${avg(a, k)} | ${avg(b, k)} | ${avg(lost(a), k)} | ${avg(lost(b), k)} |`,
      );
    lines.push('');
  }
  lines.push('## Pairs', '');
  for (const j of [...judged].sort((x, y) => y.size - x.size || Number(x.won) - Number(y.won))) {
    const side = (s: SideAnswer) =>
      `score ${s.score}${s.failures.length ? `, fails ${s.failures.join(', ')}` : ''}; cut: ${s.cut.join('; ') || 'none'}`;
    lines.push(
      `### ${j.size}: ${j.won ? 'ours' : 'known'} preferred, ${j.margin} (${j.pool}: ${j.name}, ${j.kind})`,
      '',
      `Recall ${j.recall}. Style built: ${read(j.ours).deck.archetype}.`,
      '',
      `- Reason (ours is ${j.side}): ${j.reason}`,
      `- Ours: ${side(j.oursAnswer)}`,
      `- Known: ${side(j.knownAnswer)}`,
      '',
    );
  }
  mkdirSync(RESULTS_DIR, { recursive: true });
  const md = path.join(RESULTS_DIR, `${batch}.md`);
  writeFileSync(md, lines.join('\n') + '\n' + renderCollation(c));
  writeFileSync(
    path.join(RESULTS_DIR, `${batch}.json`),
    JSON.stringify({ known, judged, collation: c }, null, 2) + '\n',
  );
  console.log(lines.slice(4, lines.indexOf('## Makeup, ours against known (means)')).join('\n'));
  if (bad.size) console.log(`${bad.size} packets unanswered or invalid: ${[...bad].join(', ')}`);
  console.log(`wrote ${rel(md)}`);
  return bad.size ? 1 : 0;
}

const USAGE = `Usage: npm run review:known -- --batch <name> --seed-prefix <p> [--split train|test|all]
  [--sizes 100,60,40,20] [--per-size 12] [--version head] [--seed 1] [--two-judges 0.125] [--force] [--rebuild]
then, once every packet is answered: npm run review:known -- --report <name>`;

async function main(): Promise<number> {
  const reporting = arg('report');
  if (reporting) return report(reporting);
  const batch = arg('batch');
  const prefix = arg('seed-prefix');
  const sizes = (arg('sizes') ?? SIZES.join(',')).split(',').map(Number) as ReviewSize[];
  const perSize = Number(arg('per-size') ?? 12);
  const split = (arg('split') ?? 'train') as Split;
  const twoJudges = Number(arg('two-judges') ?? 0.125);
  if (
    !batch ||
    !/^[A-Za-z0-9._-]+$/.test(batch) ||
    !prefix ||
    !/^[a-z0-9]+$/.test(prefix) ||
    sizes.some((s) => !SIZES.includes(s)) ||
    !(perSize >= 1) ||
    !['train', 'test', 'all'].includes(split) ||
    !(twoJudges >= 0 && twoJudges <= 1)
  ) {
    console.error(USAGE);
    return 2;
  }
  if (!existsSync(CORPUS_FILE)) {
    console.error('no corpus at data/corpus/decks.json; run npm run corpus:fetch');
    return 1;
  }
  try {
    await make(batch, {
      prefix,
      split,
      sizes,
      perSize,
      version: arg('version') ?? 'head',
      seed: Number(arg('seed') ?? 1),
      twoJudges,
    });
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
  return 0;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/review/known.ts')) {
  process.exitCode = await main();
}
