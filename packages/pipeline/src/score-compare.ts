// The card score on the reading (packages/core/src/card-score.ts,
// config/card-score.json) against today's card strength, on evidence that
// shares neither's definitions: blind judges' picks between two cards of one
// role and close mana value, and 17Lands games-in-hand win rates within a set.
// The score only orders similar cards, so every measure is within a group;
// cards fall in a design half (fitting) and a held-out half (proof) by their
// oracle id (score-evidence.ts). The pairs and answers live in
// eval/score-pairs.json, the win rates in eval/score-winrates.json, and the
// page in eval/score-compare.md.
//
// Usage: npm run score:compare                 the page, from the committed evidence
//        npm run score:compare -- --design     design-half numbers only, on the console
//        npm run score:compare -- --fit        the coordinate search on the design half, on the console
//        npm run score:compare -- --pairs      sample the main pairs into the pairs file
//        npm run score:compare -- --sanity     sample the sanity panel: held-out pairs the scores disagree on
//        npm run score:compare -- --packets <batch>   blind packets (main, second, sanity) in data/review/score/
//        npm run score:compare -- --collect <batch>   the judges' answers into the pairs file
//        npm run score:compare -- --winrates   17Lands win rates from data/corpus/raw into the win rates file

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
  type Half,
  type PairAnswer,
  type PairsFile,
  type ScorePair,
  type WinRatesFile,
} from './score-evidence.ts';
import { fit, report, sanityPairs } from './score-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const PAIRS_FILE = path.join(ROOT, 'eval', 'score-pairs.json');
const WINRATES_FILE = path.join(ROOT, 'eval', 'score-winrates.json');
const PAGE = path.join(ROOT, 'eval', 'score-compare.md');
const WORK = path.join(ROOT, 'data', 'review', 'score');
const SEED = 'score-pairs-1';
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

const readPairs = (): PairsFile => JSON.parse(readFileSync(PAIRS_FILE, 'utf8')) as PairsFile;
const writePairs = (f: PairsFile) => writeFileSync(PAIRS_FILE, `${JSON.stringify(f, null, 2)}\n`);

function samplePairsFile(): void {
  if (existsSync(PAIRS_FILE) && !flag('force')) {
    console.error(`${path.relative(ROOT, PAIRS_FILE)} exists; --force samples it again`);
    process.exitCode = 1;
    return;
  }
  const { pack, config } = load();
  const pool = members(pack.cards, config);
  const taken = new Set<string>();
  const pairs: ScorePair[] = [];
  for (const g of GROUPS)
    for (const half of ['design', 'held-out'] as Half[]) {
      const drawn = samplePairs(pool, g, half, Math.round(g.pairs / 2), SEED, taken);
      drawn.forEach(([a, b], i) =>
        pairs.push({
          id: `${g.id}-${half === 'design' ? 'd' : 'h'}${String(i + 1).padStart(2, '0')}`,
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
  // A fifth of each half gets a second judge, for agreement.
  const rand = rng(hash32(`${SEED}:second`));
  for (const half of ['design', 'held-out'] as Half[]) {
    const ofHalf = pairs.filter((p) => p.half === half);
    const n = Math.round(ofHalf.length * SECOND_SHARE);
    const order = ofHalf.map((p) => ({ p, r: rand() })).sort((x, y) => x.r - y.r);
    for (const { p } of order.slice(0, n)) p.second = true;
  }
  writePairs({ seed: SEED, question: QUESTION, pairs });
  const by = new Map<string, number>();
  for (const p of pairs) by.set(p.group, (by.get(p.group) ?? 0) + 1);
  console.log(
    `wrote ${pairs.length} pairs (${[...by].map(([g, n]) => `${g} ${n}`).join(', ')}), ${pairs.filter((p) => p.second).length} for a second judge`,
  );
}

function sampleSanity(): void {
  const { pack, config } = load();
  const file = readPairs();
  if (file.pairs.some((p) => p.set === 'sanity') && !flag('force')) {
    console.error('the sanity panel is already sampled; --force samples it again');
    process.exitCode = 1;
    return;
  }
  file.pairs = file.pairs.filter((p) => p.set !== 'sanity');
  file.pairs.push(...sanityPairs(pack, config, file, `${SEED}:sanity`));
  writePairs(file);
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
  const { index } = load();
  const file = readPairs();
  const want = file.pairs.filter((p) =>
    batch === 'main'
      ? p.set === 'main' && !p.answers.some((a) => a.judge.startsWith('main'))
      : batch === 'second'
        ? p.set === 'main' && p.second && !p.answers.some((a) => a.judge.startsWith('second'))
        : p.set === 'sanity' && !p.answers.length,
  );
  if (!want.length) {
    console.log(`no ${batch} pairs left to judge`);
    return;
  }
  // Packets mix groups and halves, in a seeded order.
  const rand = rng(hash32(`${SEED}:packets:${batch}`));
  const order = want.map((p) => ({ p, r: rand() })).sort((x, y) => x.r - y.r);
  const dir = path.join(WORK, 'packets', batch);
  mkdirSync(dir, { recursive: true });
  mkdirSync(path.join(WORK, 'keys'), { recursive: true });
  mkdirSync(path.join(WORK, 'answers', batch), { recursive: true });
  const keys: Record<string, KeyEntry[]> = {};
  for (let k = 0; k * PACKET < order.length; k++) {
    const name = `${batch}-${String(k + 1).padStart(2, '0')}`;
    const answers = path.relative(ROOT, path.join(WORK, 'answers', batch, `${name}.json`));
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
  writeFileSync(path.join(WORK, 'keys', `${batch}.json`), `${JSON.stringify(keys, null, 2)}\n`);
  console.log(
    `wrote ${Object.keys(keys).length} packets of ${batch} (${want.length} pairs) in ${path.relative(ROOT, dir)}`,
  );
}

function collect(batch: string): void {
  const file = readPairs();
  const keys = JSON.parse(readFileSync(path.join(WORK, 'keys', `${batch}.json`), 'utf8')) as Record<
    string,
    KeyEntry[]
  >;
  const byId = new Map(file.pairs.map((p) => [p.id, p]));
  const dir = path.join(WORK, 'answers', batch);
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
  writePairs(file);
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
  const input = {
    pack,
    config,
    pairs: readPairs(),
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
