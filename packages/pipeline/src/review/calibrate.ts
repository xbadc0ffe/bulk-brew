// Calibrate the blind panel on a ladder of decks: for each picked request, a
// random pile, the builder's deck with a third of its spells swapped for
// random pool cards, the builder's deck with its best spells swapped for its
// worst unused ones, and the builder's deck, whose order is known, plus a real
// deck of that size beside the builder's. Judges see adjacent rungs side by
// side; --check collates their answers and exits 1 unless the panel ranks the
// known rungs as the rule below asks. Usage and the rule's reasons:
// docs/evaluation.md.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { arg, flag, ROOT } from '../corpus.ts';
import { createContext, runJob, type ReviewJob } from './build.ts';
import { collateFromDisk, renderCollation, RESULTS_DIR, type Collation } from './collate.ts';
import {
  deckSignature,
  findDeckFiles,
  JOB_KEYS,
  KEYS_DIR,
  makeBatch,
  RUBRIC_FILE,
  readDecks,
  shuffled,
  spreadPicks,
  styleTexts,
  writeBatch,
  type BatchKey,
  type PairMatch,
  type PlanJob,
  type PlannedPair,
  type StoredDeck,
} from './packets.ts';
import { deckColorsOf } from './version.ts';

/** The ladder from worst to best; each rung is a builder version, `real` the reference decks. */
export const LADDER = ['random', 'diluted', 'weakened', 'head', 'real'] as const;
export type Rung = (typeof LADDER)[number];
/**
 * The top pair is reported, never gated: real decks are a floor for the builder,
 * not a known step above it, and a 40-card draft deck comes from one draft's cards.
 */
const UNGATED_HIGH: ReadonlySet<Rung> = new Set(['real']);

/** The pass rule. Every pair row pools the sizes; per-size rows are reported, not gated. */
export const CALIBRATION_RULE = {
  /** Random piles judged decent, at most. */
  randomDecentMax: 0.25,
  /** Builder and real decks judged decent, at least. */
  goodDecentMin: 2 / 3,
  /** The higher rung's share of each adjacent pair, at least. */
  winShareMin: 0.7,
  /** Two-sided sign test on each adjacent pair, below. */
  pMax: 0.05,
  /** Primary packets with a valid answer, at least. */
  answeredMin: 0.9,
} as const;

export const DEFAULT_PER_SIZE = 6;
export const DEFAULT_SIZES: readonly number[] = [100, 60, 40];
const REAL_DIR = 'data/review/decks/real';

export interface LadderOptions {
  prefix?: string;
  sizes: number[];
  perSize: number;
}

/** One rule line: what was measured, against what, and whether it passed. */
export interface RuleCheck {
  what: string;
  measured: string;
  needed: string;
  ok: boolean;
  /** False for a line that is reported only; the calibration passes whatever it shows. */
  gated: boolean;
}

export interface PairRow {
  low: Rung;
  high: Rung;
  size: number | null;
  match: PairMatch;
  games: number;
  /** Pairs the higher rung won. */
  highWins: number;
  winShare: number | null;
  p: number | null;
}

export interface Calibration {
  batch: string;
  checks: RuleCheck[];
  pairs: PairRow[];
  passed: boolean;
}

function pct(x: number | null): string {
  return x === null ? '-' : `${Math.round(x * 100)}%`;
}

/** Apply the pass rule to a collated calibration batch. Pure, so tests can feed it collations. */
export function checkCalibration(c: Collation): Calibration {
  const R = CALIBRATION_RULE;
  const checks: RuleCheck[] = [];
  const primaries = c.packets.singles + c.packets.pairs;
  const answered = primaries ? c.packets.answered / primaries : 0;
  checks.push({
    what: 'packets answered',
    measured: `${c.packets.answered} of ${primaries}`,
    needed: `at least ${pct(R.answeredMin)}`,
    ok: primaries > 0 && answered >= R.answeredMin && c.invalid.length <= primaries * 0.1,
    gated: true,
  });
  const decentOf = (version: string) => {
    const rows = c.bySize.filter((r) => r.version === version);
    const judged = rows.reduce((n, r) => n + r.judged, 0);
    const decent = rows.reduce((n, r) => n + r.decent, 0);
    return { judged, decent, share: judged ? decent / judged : null };
  };
  const random = decentOf('random');
  checks.push({
    what: 'random piles judged decent',
    measured: `${random.decent} of ${random.judged} (${pct(random.share)})`,
    needed: `at most ${pct(R.randomDecentMax)}`,
    ok: random.share !== null && random.share <= R.randomDecentMax,
    gated: true,
  });
  for (const v of ['head', 'real'] as const) {
    const d = decentOf(v);
    checks.push({
      what: `${v === 'head' ? "builder's decks" : 'real decks'} judged decent`,
      measured: `${d.decent} of ${d.judged} (${pct(d.share)})`,
      needed: `at least ${pct(R.goodDecentMin)}`,
      ok: d.share !== null && d.share >= R.goodDecentMin,
      gated: true,
    });
  }
  const pairs: PairRow[] = [];
  for (let i = 0; i < LADDER.length - 1; i++) {
    const low = LADDER[i]!;
    const high = LADDER[i + 1]!;
    const match: PairMatch = high === 'real' ? 'same-size' : 'same-request';
    const rows = c.headToHead.filter(
      (h) => h.match === match && new Set([h.a, h.b, low, high]).size === 2,
    );
    for (const h of rows) {
      const highWins = h.a === high ? h.wins : h.losses;
      pairs.push({
        low,
        high,
        size: h.size,
        match,
        games: h.games,
        highWins,
        winShare: h.games ? highWins / h.games : null,
        p: h.p,
      });
    }
    const all = pairs.find((p) => p.low === low && p.high === high && p.size === null);
    checks.push({
      what: `${high} over ${low}`,
      measured: all
        ? `${all.highWins} of ${all.games} (${pct(all.winShare)}), p ${all.p ?? '-'}`
        : 'no pairs judged',
      needed: `at least ${pct(R.winShareMin)}, p below ${R.pMax}`,
      ok:
        !!all &&
        all.winShare !== null &&
        all.winShare >= R.winShareMin &&
        all.p !== null &&
        all.p < R.pMax,
      gated: !UNGATED_HIGH.has(high),
    });
  }
  return { batch: c.batch, checks, pairs, passed: checks.every((x) => x.ok || !x.gated) };
}

export function renderCalibration(k: Calibration): string {
  const L = [
    `# Calibration: ${k.batch}`,
    '',
    k.passed
      ? 'Passed: the panel ranks the ladder as the rule asks.'
      : 'Failed: do not trust this panel setup for a ship decision.',
    '',
    '| Rule | Measured | Needed | Passed |',
    '| --- | --- | --- | --- |',
    ...k.checks.map(
      (x) =>
        `| ${x.what} | ${x.measured} | ${x.needed} | ${x.ok ? 'yes' : 'no'}${x.gated ? '' : ' (reported, not gated)'} |`,
    ),
    '',
    '## Adjacent rungs by size',
    '',
    '| Higher | Lower | Size | Pairs | Higher won | Win share | Sign test p |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...k.pairs.map(
      (p) =>
        `| ${p.high} | ${p.low} | ${p.size ?? 'all'} | ${p.games} | ${p.highWins} | ${pct(p.winShare)} | ${p.p ?? '-'} |`,
    ),
    '',
  ];
  return L.join('\n');
}

/** Head jobs with no requested style from every `*-head.json` in a jobs folder, by size. */
function headJobs(dir: string, opts: LadderOptions): Map<number, PlanJob[]> {
  if (!existsSync(dir)) throw new Error(`no jobs folder at ${dir}; run npm run review:requests`);
  const out = new Map<number, PlanJob[]>();
  for (const f of readdirSync(dir).sort()) {
    if (!f.endsWith('-head.json')) continue;
    const jobs = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as PlanJob[];
    for (const j of jobs) {
      const pool = path.basename(j.pool);
      if (j.style || !opts.sizes.includes(j.size)) continue;
      if (opts.prefix && !pool.startsWith(`${opts.prefix}-`)) continue;
      out.set(j.size, [...(out.get(j.size) ?? []), j]);
    }
  }
  return out;
}

/** Build the ladder decks and write a batch of adjacent-rung pair packets. */
async function make(batch: string, jobsDir: string, opts: LadderOptions, seed: number) {
  const ctx = createContext({ force: flag('rebuild') });
  const reals = readDecks(findDeckFiles(REAL_DIR)).decks.filter((s) => !s.deck.error);
  const byVersion: Record<string, StoredDeck[]> = {};
  const pairs: PlannedPair[] = [];
  const notes: string[] = [];
  const usedReal = new Set<string>();
  const jobs = headJobs(path.resolve(ROOT, jobsDir), opts);
  for (const size of opts.sizes) {
    const list = jobs.get(size) ?? [];
    const order = spreadPicks(
      shuffled(list, `review:calibrate:${seed}:${size}`),
      list.length,
      JOB_KEYS,
    );
    const realOrder = shuffled(
      reals.filter((s) => s.deck.request.size === size),
      `review:calibrate:${seed}:real:${size}`,
    );
    if (!realOrder.length)
      throw new Error(`no real ${size}-card decks in ${REAL_DIR}; run npm run review:anchors`);
    let taken = 0;
    for (const j of order) {
      if (taken >= opts.perSize) break;
      const rungs: StoredDeck[] = [];
      for (const version of LADDER.slice(0, 4)) {
        const job: ReviewJob = {
          version,
          pool: j.pool,
          colors: j.colors,
          size: j.size,
          ...(j.commander ? { commander: j.commander } : {}),
        };
        const r = await runJob(job, ctx);
        rungs.push({ file: path.relative(ROOT, r.file).replace(/\\/g, '/'), deck: r.deck });
      }
      const bad = rungs.find((s) => s.deck.error);
      if (bad) {
        notes.push(
          `${size}: ${path.basename(j.pool)} ${j.colors} skipped, ${bad.deck.version} built no deck`,
        );
        continue;
      }
      const head = rungs[3]!;
      const colors = deckColorsOf(head.deck).join('');
      const unused = realOrder.filter((s) => !usedReal.has(s.file));
      const real =
        unused.find((s) => deckColorsOf(s.deck).join('') === colors) ?? unused[0] ?? realOrder[0]!;
      usedReal.add(real.file);
      rungs.push(real);
      const sameAt = rungs.findIndex(
        (s, i) => i < 3 && deckSignature(s.deck) === deckSignature(rungs[i + 1]!.deck),
      );
      if (sameAt >= 0) {
        notes.push(
          `${size}: ${path.basename(j.pool)} ${j.colors} skipped, two rungs built one deck`,
        );
        continue;
      }
      taken++;
      rungs.forEach((s) => (byVersion[s.deck.version] ??= []).push(s));
      for (let i = 0; i < 4; i++)
        pairs.push({
          A: rungs[i]!,
          B: rungs[i + 1]!,
          match: i < 3 ? 'same-request' : 'same-size',
        });
    }
    if (taken < opts.perSize) notes.push(`${size}: ${taken} of ${opts.perSize} requests found`);
  }
  const rubric = readFileSync(RUBRIC_FILE, 'utf8');
  const decks = Object.values(byVersion).flat();
  const twoJudges = Number(arg('two-judges') ?? 0.125);
  if (!(twoJudges >= 0 && twoJudges <= 1)) throw new Error('--two-judges is a share from 0 to 1');
  const b = makeBatch({
    batch,
    decks,
    decksSpec: `calibration ladder from ${jobsDir}`,
    index: ctx.index,
    basicNames: ctx.config.landRules.basics.names,
    styles: styleTexts(ctx.config.archetypes.archetypes),
    dataVersion: ctx.index.dataVersion,
    rubric,
    seed,
    quota: 0,
    twoJudges,
    anchors: 0,
    extraPairs: pairs,
  });
  b.key.options.ladder = opts;
  b.key.notes.push(...notes);
  const where = writeBatch(b, { rubric, force: flag('force') });
  const pairCount = Object.values(b.key.packets).filter((e) => !e.duplicateOf).length;
  console.log(
    `${pairCount} pair packets and ${b.packets.length - pairCount} second copies for ${pairs.length / 4} requests`,
  );
  for (const n of b.key.notes) console.log(`note: ${n}`);
  const rel = (p: string) => path.relative(ROOT, p).replace(/\\/g, '/');
  console.log(
    `wrote ${rel(where.dir)}/ (packets, index.json, PROMPT.md) and ${rel(where.keyFile)}`,
  );
}

/** Collate a calibration batch, write its results, and say whether it passed. */
function check(batch: string): number {
  const keyFile = path.join(KEYS_DIR, `${batch}.json`);
  if (!existsSync(keyFile)) {
    console.error(`no key for batch "${batch}" at ${keyFile}`);
    return 2;
  }
  const key = JSON.parse(readFileSync(keyFile, 'utf8')) as BatchKey;
  if (!key.options.ladder) {
    console.error(`batch "${batch}" was not made by review:calibrate`);
    return 2;
  }
  const c = collateFromDisk(batch);
  const k = checkCalibration(c);
  mkdirSync(RESULTS_DIR, { recursive: true });
  const md = path.join(RESULTS_DIR, `${batch}.md`);
  const json = path.join(RESULTS_DIR, `${batch}.json`);
  writeFileSync(json, JSON.stringify({ calibration: k, collation: c }, null, 2) + '\n');
  writeFileSync(md, renderCalibration(k) + '\n' + renderCollation(c));
  for (const x of k.checks)
    console.log(
      `${x.ok ? 'pass' : x.gated ? 'FAIL' : 'miss (reported, not gated)'}: ${x.what}: ${x.measured} (needs ${x.needed})`,
    );
  const rel = (p: string) => path.relative(ROOT, p).replace(/\\/g, '/');
  console.log(`wrote ${rel(md)} and ${rel(json)}`);
  console.log(k.passed ? 'Calibration passed.' : 'Calibration failed.');
  return k.passed ? 0 : 1;
}

const USAGE = `Usage: npm run review:calibrate -- --batch <name> [--jobs data/review/jobs] [--prefix <pool prefix>]
  [--sizes 100,60,40] [--per-size ${DEFAULT_PER_SIZE}] [--seed 1] [--two-judges 0.125] [--force] [--rebuild]
then, once every packet is answered: npm run review:calibrate -- --check <name>`;

async function main(): Promise<number> {
  const checking = arg('check');
  if (checking) return check(checking);
  const batch = arg('batch');
  if (!batch || !/^[A-Za-z0-9._-]+$/.test(batch)) {
    console.error(USAGE);
    return 2;
  }
  const sizes = (arg('sizes') ?? DEFAULT_SIZES.join(',')).split(',').map(Number);
  const perSize = Number(arg('per-size') ?? DEFAULT_PER_SIZE);
  const seed = Number(arg('seed') ?? 1);
  if (sizes.some((s) => ![100, 60, 40, 20].includes(s)) || !(perSize >= 1) || !(seed >= 0)) {
    console.error(USAGE);
    return 2;
  }
  const prefix = arg('prefix');
  try {
    await make(
      batch,
      arg('jobs') ?? 'data/review/jobs',
      { sizes, perSize, ...(prefix ? { prefix } : {}) },
      seed,
    );
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
  return 0;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/review/calibrate.ts')) {
  process.exitCode = await main();
}
