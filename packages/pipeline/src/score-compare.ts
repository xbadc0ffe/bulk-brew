// The card score on the reading (packages/core/src/card-score.ts,
// config/card-score.json) against today's card strength, on evidence that
// shares neither's definitions: blind judges' picks between two cards of one
// role and close mana value, and 17Lands games-in-hand win rates within a set.
// The score only orders similar cards, so every measure is within a group;
// cards fall in a design half (fitting) and a held-out half (proof) by their
// oracle id (score-evidence.ts). The pairs and answers live in
// eval/score-pairs.json and eval/score-pairs-2.json (one file a round), the
// win rates in eval/score-winrates.json, and the
// page in eval/score-compare.md.
//
// Usage: npm run score:compare                 the page, from the committed evidence
//        npm run score:compare -- --design     design-half numbers only, every round, on the console
//        npm run score:compare -- --fit        the coordinate search on the design halves, on the console
//        npm run score:compare -- --unread     the mean worth of a read ability, for config unread.values
//        npm run score:compare -- --pairs      sample the main pairs (and from round 2 the weak spots) into the round's file
//        npm run score:compare -- --sanity     sample the sanity panel: held-out pairs the scores disagree on
//        npm run score:compare -- --packets <batch>   blind packets (main, second, sanity) in data/review/score/
//        npm run score:compare -- --collect <batch>   the judges' answers into the round's file
//        npm run score:compare -- --winrates   17Lands win rates from data/corpus/raw into the win rates file
//        --round <n> picks the round for --pairs, --sanity, --packets, and --collect (default 1)

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CardIndex, parsePack, validateConfig } from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { arg, flag, hash32, rng, ROOT } from './corpus.ts';
import {
  cardText,
  colorClass,
  draftFiles,
  GROUPS,
  isScoreBulk,
  members,
  QUESTION,
  readGameData,
  samplePairs,
  WEAK_SPOTS,
  type Half,
  type PairAnswer,
  type PairsFile,
  type ScorePair,
  type WinRatesFile,
} from './score-evidence.ts';
import { fit, report, sanityPairs, unreadMeans } from './score-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const WINRATES_FILE = path.join(ROOT, 'eval', 'score-winrates.json');
const PAGE = path.join(ROOT, 'eval', 'score-compare.md');
const WORK = path.join(ROOT, 'data', 'review', 'score');

/** A round of judged pairs: its file, its seed, and the folder of its packets and answers. */
interface Round {
  n: number;
  file: string;
  seed: string;
  work: string;
}

/**
 * Round 1 designed and first measured the score; round 2 is fresh evidence
 * drawn after that half had been seen: new cards where the pool allows, and
 * the weak spots.
 */
const ROUNDS: readonly Round[] = [
  { n: 1, file: path.join(ROOT, 'eval', 'score-pairs.json'), seed: 'score-pairs-1', work: WORK },
  {
    n: 2,
    file: path.join(ROOT, 'eval', 'score-pairs-2.json'),
    seed: 'score-pairs-2',
    work: path.join(WORK, 'round-2'),
  },
];

function roundOf(): Round {
  const n = arg('round') ?? '1';
  const r = ROUNDS.find((x) => String(x.n) === n);
  if (!r) throw new Error(`no round ${n}; rounds are ${ROUNDS.map((x) => x.n).join(', ')}`);
  return r;
}
/** Pairs per judge's packet. */
const PACKET = 20;
/** Main pairs a second judge answers: a fifth. */
const SECOND_SHARE = 0.2;

function load() {
  if (!existsSync(PACK_PATH)) throw new Error('no data pack; run npm run data:pull first');
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const index = new CardIndex(pack);
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const problems = validateConfig(config);
  if (problems.length) throw new Error(`config problems:\n${problems.join('\n')}`);
  return { pack, index, config };
}

const readPairs = (r: Round): PairsFile => JSON.parse(readFileSync(r.file, 'utf8')) as PairsFile;
const writePairs = (r: Round, f: PairsFile) =>
  writeFileSync(r.file, `${JSON.stringify(f, null, 2)}\n`);

function samplePairsFile(): void {
  const r = roundOf();
  if (existsSync(r.file) && !flag('force')) {
    console.error(`${path.relative(ROOT, r.file)} exists; --force samples it again`);
    process.exitCode = 1;
    return;
  }
  const { pack, config } = load();
  const pool = members(pack.cards, config);
  const taken = new Set<string>();
  // A later round leaves out the cards earlier rounds judged, where the pool has enough others.
  const seen = new Set<string>();
  for (const e of ROUNDS.filter((x) => x.n < r.n && existsSync(x.file)))
    for (const p of readPairs(e).pairs) {
      seen.add(p.a).add(p.b);
      taken.add(p.a < p.b ? `${p.a}|${p.b}` : `${p.b}|${p.a}`);
    }
  const earlier = new Set(seen);
  const tag = r.n > 1 ? `r${r.n}-` : '';
  const pairs: ScorePair[] = [];
  const draw = (
    g: (typeof GROUPS)[number],
    half: Half,
    count: number,
    seed: string,
    accept?: Parameters<typeof samplePairs>[6],
    options: Parameters<typeof samplePairs>[7] = {},
  ) => {
    const fresh = samplePairs(pool, g, half, count, seed, taken, accept, {
      ...options,
      exclude: seen,
    });
    if (fresh.length >= count || !seen.size) return fresh;
    return [
      ...fresh,
      ...samplePairs(pool, g, half, count - fresh.length, `${seed}:top-up`, taken, accept, options),
    ];
  };
  for (const g of GROUPS)
    for (const half of ['design', 'held-out'] as Half[]) {
      const drawn = draw(g, half, Math.round(g.pairs / 2), r.seed);
      drawn.forEach(([a, b], i) =>
        pairs.push({
          id: `${tag}${g.id}-${half === 'design' ? 'd' : 'h'}${String(i + 1).padStart(2, '0')}`,
          group: g.id,
          half,
          set: 'main',
          a: a.id,
          b: b.id,
          names: [a.name, b.name],
          answers: [],
        }),
      );
    }
  if (r.n > 1) {
    // The weak spots' pairs avoid every card judged so far, this round's main pairs included.
    for (const p of pairs) seen.add(p.a).add(p.b);
    for (const w of WEAK_SPOTS)
      for (const [gid, n] of Object.entries(w.groups))
        for (const half of ['design', 'held-out'] as Half[]) {
          const g = GROUPS.find((x) => x.id === gid)!;
          const drawn = draw(g, half, Math.round(n / 2), `${r.seed}:${w.spot}`, w.accept, {
            close: w.close,
            opener: w.opener,
          });
          for (const p of drawn.flat()) seen.add(p.id);
          drawn.forEach(([a, b], i) =>
            pairs.push({
              id: `${tag}${w.spot}-${g.id}-${half === 'design' ? 'd' : 'h'}${String(i + 1).padStart(2, '0')}`,
              group: g.id,
              half,
              set: 'weak',
              spot: w.spot,
              a: a.id,
              b: b.id,
              names: [a.name, b.name],
              answers: [],
            }),
          );
        }
  }
  // A fifth of each half gets a second judge, for agreement.
  const rand = rng(hash32(`${r.seed}:second`));
  for (const half of ['design', 'held-out'] as Half[]) {
    const ofHalf = pairs.filter((p) => p.half === half);
    const n = Math.round(ofHalf.length * SECOND_SHARE);
    const order = ofHalf.map((p) => ({ p, r: rand() })).sort((x, y) => x.r - y.r);
    for (const { p } of order.slice(0, n)) p.second = true;
  }
  writePairs(r, { seed: r.seed, question: QUESTION, pairs });
  const by = new Map<string, number>();
  for (const p of pairs) {
    const k = p.spot ? `${p.spot} ${p.group}` : p.group;
    by.set(k, (by.get(k) ?? 0) + 1);
  }
  const reused = pairs.filter((p) => earlier.has(p.a) || earlier.has(p.b)).length;
  console.log(
    `wrote ${pairs.length} pairs (${[...by].map(([g, n]) => `${g} ${n}`).join(', ')}), ${pairs.filter((p) => p.second).length} for a second judge${r.n > 1 ? `; ${reused} pairs hold a card an earlier round judged` : ''}`,
  );
}

function sampleSanity(): void {
  const r = roundOf();
  const { pack, config } = load();
  const file = readPairs(r);
  if (file.pairs.some((p) => p.set === 'sanity') && !flag('force')) {
    console.error('the sanity panel is already sampled; --force samples it again');
    process.exitCode = 1;
    return;
  }
  file.pairs = file.pairs.filter((p) => p.set !== 'sanity');
  file.pairs.push(...sanityPairs(pack, config, file, `${r.seed}:sanity`));
  writePairs(r, file);
  console.log(`wrote ${file.pairs.filter((p) => p.set === 'sanity').length} sanity pairs`);
}

const PROMPT = (answers: string) => `# Card pairs

You are judging pairs of Magic: The Gathering cards. Names are hidden: "this card" stands for the card's own name.

Each pair has an effect line saying what kind of card the deck is looking for. For each pair answer: ${QUESTION}

- An ordinary deck: a casual 60-card deck or a 40-card limited deck built from common and uncommon cards, played one on one.
- Assume the deck can cast either card: ignore color, but not the mana cost.
- Judge the whole card as printed: its cost, speed, body, how reliable and flexible it is, its other abilities, and its downsides.
- "equal" means you would not mind which of the two you got.
- Answer from the text alone. Do not look anything up and do not open any other file.

Write your answers as a JSON array to \`${answers}\`, one entry per pair, in order:

\`\`\`json
[{ "q": "Q01", "pick": "1", "margin": "clear", "why": "..." }]
\`\`\`

\`pick\` is "1", "2", or "equal"; \`margin\` is "clear" or "slight" (leave it out for "equal"); \`why\` is at most 15 words.
`;

interface KeyEntry {
  q: string;
  pair: string;
  /** The card shown as Card 1 is the pair's b. */
  flipped: boolean;
}

function writePackets(batch: string): void {
  const r = roundOf();
  const { index } = load();
  const file = readPairs(r);
  // The weak spots' pairs are judged with the main set, mixed into the same packets.
  const judgedSet = (p: ScorePair) => p.set === 'main' || p.set === 'weak';
  const want = file.pairs.filter((p) =>
    batch === 'main'
      ? judgedSet(p) && !p.answers.some((a) => a.judge.startsWith('main'))
      : batch === 'second'
        ? judgedSet(p) && p.second && !p.answers.some((a) => a.judge.startsWith('second'))
        : p.set === 'sanity' && !p.answers.length,
  );
  if (!want.length) {
    console.log(`no ${batch} pairs left to judge`);
    return;
  }
  // Packets mix groups, halves, and sets, in a seeded order.
  const rand = rng(hash32(`${r.seed}:packets:${batch}`));
  const order = want.map((p) => ({ p, r: rand() })).sort((x, y) => x.r - y.r);
  const dir = path.join(r.work, 'packets', batch);
  mkdirSync(dir, { recursive: true });
  mkdirSync(path.join(r.work, 'keys'), { recursive: true });
  mkdirSync(path.join(r.work, 'answers', batch), { recursive: true });
  const keys: Record<string, KeyEntry[]> = {};
  for (let k = 0; k * PACKET < order.length; k++) {
    const name = `${batch}-${String(k + 1).padStart(2, '0')}`;
    const answers = path.relative(ROOT, path.join(r.work, 'answers', batch, `${name}.json`));
    const lines = [PROMPT(answers)];
    keys[name] = [];
    order.slice(k * PACKET, (k + 1) * PACKET).forEach(({ p }, i) => {
      const q = `Q${String(i + 1).padStart(2, '0')}`;
      // A second judge sees the pair the other way round, so position cannot agree for them.
      const flipped = batch === 'second';
      const [one, two] = (flipped ? [p.b, p.a] : [p.a, p.b]).map((id) => index.get(id)!);
      const effect = GROUPS.find((g) => g.id === p.group)!.effect;
      lines.push(
        `## ${q}\n\nEffect: ${effect}\n\n- Card 1: ${cardText(one!)}\n- Card 2: ${cardText(two!)}\n`,
      );
      keys[name]!.push({ q, pair: p.id, flipped });
    });
    writeFileSync(path.join(dir, `${name}.md`), lines.join('\n'));
  }
  writeFileSync(path.join(r.work, 'keys', `${batch}.json`), `${JSON.stringify(keys, null, 2)}\n`);
  console.log(
    `wrote ${Object.keys(keys).length} packets of ${batch} (${want.length} pairs) in ${path.relative(ROOT, dir)}`,
  );
}

function collect(batch: string): void {
  const r = roundOf();
  const file = readPairs(r);
  const keys = JSON.parse(
    readFileSync(path.join(r.work, 'keys', `${batch}.json`), 'utf8'),
  ) as Record<string, KeyEntry[]>;
  const byId = new Map(file.pairs.map((p) => [p.id, p]));
  const dir = path.join(r.work, 'answers', batch);
  let n = 0;
  const problems: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const packet = f.replace(/\.json$/, '');
    const key = keys[packet];
    if (!key) {
      problems.push(`${f}: no such packet`);
      continue;
    }
    const got = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as {
      q: string;
      pick: string;
      margin?: string;
      why?: string;
    }[];
    for (const k of key) {
      const a = got.find((x) => x.q === k.q);
      if (!a || !['1', '2', 'equal'].includes(String(a.pick))) {
        problems.push(`${packet} ${k.q}: no answer`);
        continue;
      }
      const pair = byId.get(k.pair)!;
      const shown = String(a.pick);
      const pick: PairAnswer['pick'] =
        shown === 'equal' ? 'equal' : (shown === '1') !== k.flipped ? 'a' : 'b';
      pair.answers = pair.answers.filter((x) => x.judge !== packet);
      const answer: PairAnswer = { judge: packet, pick, why: String(a.why ?? '').slice(0, 200) };
      if (pick !== 'equal' && (a.margin === 'clear' || a.margin === 'slight'))
        answer.margin = a.margin;
      pair.answers.push(answer);
      n++;
    }
  }
  writePairs(r, file);
  console.log(
    `collected ${n} answers of ${batch}${problems.length ? `; problems:\n${problems.join('\n')}` : ''}`,
  );
  if (problems.length) process.exitCode = 1;
}

async function winRates(): Promise<void> {
  const { index, pack } = load();
  const files = draftFiles();
  if (!files.length) {
    console.error(
      'no 17Lands game data in data/corpus/raw; run npm run corpus:fetch -- --drafts <sets>',
    );
    process.exitCode = 1;
    return;
  }
  const out: WinRatesFile = {
    source:
      '17Lands public game data (CC BY 4.0), Premier Draft; npm run score:compare -- --winrates',
    sets: {},
    cards: {},
  };
  const byId = new Map(pack.cards.map((c) => [c.id, c]));
  for (const { set, file } of files) {
    const t0 = Date.now();
    const { games, cards } = await readGameData(file, set, index);
    // The color baseline: the win rate in hand of the set's one-color cards, weighted by games.
    const sum = new Map<string, [number, number]>();
    for (const [id, e] of cards) {
      const card = byId.get(id);
      if (!card || e.gih < 500) continue;
      for (const cls of [colorClass(card), 'all']) {
        if (cls === 'multi' || cls === 'colorless') continue;
        const s = sum.get(cls) ?? [0, 0];
        s[0] += e.gihWins;
        s[1] += e.gih;
        sum.set(cls, s);
      }
    }
    const colorBase: Record<string, number> = {};
    for (const [cls, [w, g]] of [...sum].sort((x, y) => (x[0] < y[0] ? -1 : 1)))
      colorBase[cls] = Math.round((w / g) * 10000) / 10000;
    out.sets[set] = { games, colorBase };
    // Only the cards the pairs can hold are kept: the baseline above already read the rest.
    for (const [id, e] of cards) {
      const card = byId.get(id);
      if (e.gih && card && isScoreBulk(card)) (out.cards[id] ??= []).push(e);
    }
    console.log(
      `${set}: ${games} games, ${cards.size} cards (${((Date.now() - t0) / 1000).toFixed(0)} s)`,
    );
  }
  const sorted: WinRatesFile['cards'] = {};
  for (const id of Object.keys(out.cards).sort()) sorted[id] = out.cards[id]!;
  out.cards = sorted;
  writeFileSync(WINRATES_FILE, `${JSON.stringify(out)}\n`);
  console.log(`wrote ${path.relative(ROOT, WINRATES_FILE)}: ${Object.keys(sorted).length} cards`);
}

async function main(): Promise<void> {
  if (flag('pairs')) return samplePairsFile();
  if (flag('sanity')) return sampleSanity();
  if (flag('winrates')) return winRates();
  const packets = arg('packets');
  if (packets) return writePackets(packets);
  const batch = arg('collect');
  if (batch) return collect(batch);
  const { pack, config } = load();
  if (flag('unread')) return void console.log(unreadMeans(pack, config).join('\n'));
  const input = {
    pack,
    config,
    rounds: ROUNDS.filter((r) => existsSync(r.file)).map((r) => ({
      n: r.n,
      name: path.relative(ROOT, r.file),
      file: readPairs(r),
    })),
    winRates: existsSync(WINRATES_FILE)
      ? (JSON.parse(readFileSync(WINRATES_FILE, 'utf8')) as WinRatesFile)
      : undefined,
    designOnly: flag('design'),
  };
  if (flag('fit')) return void console.log(fit(input).join('\n'));
  const page = report(input);
  if (flag('design')) console.log(page);
  else {
    writeFileSync(PAGE, page);
    console.log(`wrote ${path.relative(ROOT, PAGE)}`);
  }
}

await main();
