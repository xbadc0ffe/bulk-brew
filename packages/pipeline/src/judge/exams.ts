// The judge's exam sets and their answers (docs/judge.md), written to
// data/review/judge. The sealed sets are read here and nowhere else, and only
// counts about them are printed.
//
// Usage: npm run judge:exams -- [--only design|choose|final|precons|precon-pairs|rebuilt|dose|offplan]
//
// 17Lands raw files come from data/corpus/raw; precon win rates from
// data/review/judge/sources/precon-winrates.json, typed in by hand from
// Playgroup.gg's published statistics (CC BY 4.0) and kept out of the repo.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  RARITIES,
  type BulkBrewConfig,
  type CardIndex,
  type CardRecord,
  type DeckSize,
  type Rarity,
} from '@bulk-brew/core';
import { loadConfigDir } from '../check-config.ts';
import { arg, hash32, loadCorpus, noiseSource, rng, ROOT, type CorpusDeck } from '../corpus.ts';
import { rarityOf } from '../transform.ts';
import { readJsonl } from '../read.ts';
import type { ScryfallCard } from '../scryfall.ts';
import { BOOSTER_ODDS, damage, shuffle } from './damage.ts';
import {
  CHOOSING_SETS,
  DESIGN_SETS,
  openEvents,
  readEvents,
  SEALED_SETS,
  type DraftEvent,
  type EventFile,
} from './events.ts';
import {
  deckOf,
  JUDGE_DIR,
  loadIndex,
  readJudgeFile,
  writeJudgeFile,
  type Answers,
  type Deck,
  type Pair,
  type PreconAnswers,
  type PreconExam,
} from './exam-files.ts';
import { fitLogit } from './logit.ts';
import { half } from './split.ts';

/** The examiner's card model learns from this share of a set's events, by date, and is used on the rest. */
const EARLY = 0.7;
const DAMAGED_EACH = 40;
/** 60-card decks that won or were built to, unlike starter products. */
const TOURNAMENT_KINDS = new Set([
  'World Championship Deck',
  'Pro Tour Deck',
  'Event Deck',
  'Modern Event Deck',
  'Challenger Deck',
  'Pioneer Challenger Deck',
]);
/** Precon pairs: the least gap in win rate, in points, and how many. */
const PRECON_GAP = 8;
const PRECON_PAIRS = 60;
const SIZES: readonly DeckSize[] = [100, 60, 40, 20];
const RANKS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'mythic'];

interface Match {
  set: string;
  better: DraftEvent;
  worse: DraftEvent;
  /** Both events are later than those the examiner's card model saw. */
  late: boolean;
}

const seeded = (name: string) => rng(hash32(`judge-exam:${name}`));

/** Every event is used at most once: 7 wins beside 0 or 1, same rank, win rate bucket, and part of the season. */
export function matchPairs(set: string, events: readonly DraftEvent[]): Match[] {
  const cut = Math.floor(events.length * EARLY);
  const groups = new Map<string, [DraftEvent[], DraftEvent[]]>();
  events.forEach((e, i) => {
    if (e.wins !== 7 && e.wins > 1) return;
    const key = `${i >= cut ? 'late' : 'early'}|${e.rank}|${e.skill}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = [[], []]));
    g[e.wins === 7 ? 0 : 1].push(e);
  });
  const next = seeded(`match:${set}`);
  const out: Match[] = [];
  for (const [key, [good, bad]] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const g = shuffle(good, next);
    const b = shuffle(bad, next);
    for (let i = 0; i < Math.min(g.length, b.length); i++)
      out.push({ set, better: g[i]!, worse: b[i]!, late: key.startsWith('late') });
  }
  return out;
}

/** The examiner's card-by-card model, fitted to a set's earlier events: a score for any of its decks. */
export function cardModel(
  events: readonly DraftEvent[],
  index: CardIndex,
): (e: DraftEvent) => number {
  const early = events.slice(0, Math.floor(events.length * EARLY));
  const col = new Map<string, number>();
  for (const e of early) for (const [id] of e.cards) if (!col.has(id)) col.set(id, col.size + 2);
  const basic = (id: string) => /^Basic\b/.test(index.get(id)!.typeLine);
  const value = (id: string, n: number) => (basic(id) ? Math.min(n, 10) / 4 : n);
  const rows = early.map((e) => ({
    cols: [0, 1, ...e.cards.map(([id]) => col.get(id)!)],
    vals: [
      (e.skill - 0.55) * 10,
      (RANKS.indexOf(e.rank) - 3) / 2,
      ...e.cards.map(([id, n]) => value(id, n)),
    ],
    wins: e.wins,
    losses: e.losses,
  }));
  const w = fitLogit(
    rows.length,
    (i) => rows[i]!,
    col.size + 2,
    (c) => (c < 2 ? 1e-3 : 20),
  );
  return (e) => e.cards.reduce((z, [id, n]) => z + (w[col.get(id) ?? -1] ?? 0) * value(id, n), 0);
}

/** `total` items spread evenly over the lists, the remainder to the first of them. */
function spread<T>(lists: T[][], total: number): T[] {
  const out: T[] = [];
  let left = total;
  // Short lists first, so the others make up for them.
  const order = [...lists].sort((a, b) => a.length - b.length);
  order.forEach((list, i) => {
    const n = Math.min(list.length, Math.round(left / (order.length - i)));
    out.push(...list.slice(0, n));
    left -= n;
  });
  return out;
}

interface Item {
  kind: Pair['kind'];
  size: number;
  better: Deck;
  worse: Deck;
  set?: string;
  source: { better: string; worse: string };
}

function write(name: string, items: Item[]): void {
  const next = seeded(`sides:${name}`);
  const pairs: Pair[] = [];
  const answers: Answers = {};
  shuffle(items, next).forEach((item, i) => {
    const id = `${name}-${String(i + 1).padStart(items.length > 999 ? 5 : 3, '0')}`;
    const better = next() < 0.5 ? 'a' : 'b';
    const [a, b] = better === 'a' ? [item.better, item.worse] : [item.worse, item.better];
    pairs.push({ id, kind: item.kind, size: item.size, a, b });
    answers[id] = { better, ...(item.set ? { set: item.set } : {}), source: item.source };
  });
  writeJudgeFile('exams', name, { name, pairs });
  writeJudgeFile('keys', name, answers);
  const count = (key: (p: Pair) => string) => {
    const m = new Map<string, number>();
    for (const p of pairs) m.set(key(p), (m.get(key(p)) ?? 0) + 1);
    return [...m]
      .sort()
      .map(([k, n]) => `${k} ${n}`)
      .join(', ');
  };
  console.log(
    `${name}: ${pairs.length} pairs (${count((p) => answers[p.id]!.set ?? `size ${p.size}`)}); better side a in ${pairs.filter((p) => answers[p.id]!.better === 'a').length}`,
  );
}

/** The wide and plain exams of one group of sets, and every matched pair when `all` names a third. */
function draftExams(prefix: string, files: EventFile[], index: CardIndex, all?: string): void {
  const matched = files.map((f) => matchPairs(f.set, f.events));
  const item = (kind: Pair['kind']) => (m: Match) => ({
    kind,
    size: 40,
    better: deckOf(index, m.better.cards),
    worse: deckOf(index, m.worse.cards),
    set: m.set,
    source: { better: m.better.id, worse: m.worse.id },
  });
  const plain = spread(
    matched.map((ms, i) => shuffle(ms, seeded(`plain:${files[i]!.set}`))),
    200,
  );
  const taken = new Set(plain);
  const wide = spread(
    matched.map((ms, i) => {
      const score = cardModel(files[i]!.events, index);
      const late = ms
        .filter((m) => m.late)
        .map((m) => ({ m, gap: Math.abs(score(m.better) - score(m.worse)) }))
        .sort((x, y) => y.gap - x.gap);
      const quarter = late.slice(0, Math.floor(late.length / 4)).map((x) => x.m);
      console.log(
        `  ${files[i]!.set}: ${ms.length} matched pairs, ${late.length} late, ${quarter.length} wide`,
      );
      if (prefix !== 'final') {
        const right = (list: Match[]) =>
          (list.filter((m) => score(m.better) > score(m.worse)).length / list.length).toFixed(3);
        console.log(
          `    the card model is right on ${right(late.map((x) => x.m))} of the late pairs, ${right(quarter)} of the wide`,
        );
      }
      return shuffle(
        quarter.filter((m) => !taken.has(m)),
        seeded(`wide:${files[i]!.set}`),
      );
    }),
    100,
  );
  write(`${prefix}-plain`, plain.map(item('plain')));
  write(`${prefix}-wide`, wide.map(item('wide')));
  if (all) write(all, matched.flat().map(item('plain')));
}

const listKey = (cards: readonly [string, number][]) =>
  [...cards]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([id, n]) => `${id}${n}`)
    .join();

/** Real decks beside their damaged copies: precons of one half, then 7-win draft decks to fill size 40. */
function damagedExam(
  side: 'design' | 'sealed',
  files: EventFile[],
  precons: CorpusDeck[],
  index: CardIndex,
  config: BulkBrewConfig,
): void {
  const bulk = noiseSource(index);
  const name = side === 'design' ? 'design-damaged' : 'final-damaged';
  // The same list sold twice must not stand on both sides of the split.
  const other = new Set(precons.filter((d) => half(d.id) !== side).map((d) => listKey(d.cards)));
  const items: Item[] = [];
  for (const size of SIZES) {
    const next = seeded(`${name}:${size}`);
    const seen = new Set<string>();
    const real = shuffle(
      precons.filter((d) => {
        const key = listKey(d.cards);
        if (d.size !== size || half(d.id) !== side || other.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
      next,
    );
    const drafted =
      size === 40
        ? shuffle(
            files.flatMap((f) => f.events.filter((e) => e.wins === 7 && half(e.id) === side)),
            next,
          )
        : [];
    let made = 0;
    let fromPrecons = 0;
    for (const deck of [...real, ...drafted]) {
      if (made === DAMAGED_EACH) break;
      const commander = 'commander' in deck ? deck.commander : undefined;
      const worse = damage(
        { size, cards: deck.cards, ...(commander ? { commander } : {}) },
        bulk,
        index,
        config,
        next,
      );
      if (!worse) continue;
      made++;
      if (!('set' in deck)) fromPrecons++;
      items.push({
        kind: 'damaged',
        size,
        better: deckOf(index, deck.cards, commander),
        worse: deckOf(index, worse, commander),
        source: { better: deck.id, worse: `damaged:${deck.id}` },
      });
    }
    console.log(`  size ${size}: ${made} pairs, ${fromPrecons} from precons`);
  }
  write(name, items);
}

/**
 * The cards of each set that its drafters played, by their rarity in that
 * set. Tens of thousands of decks play nearly every card of the packs;
 * Scryfall's own booster flag is still unset for the newer sets.
 */
async function draftedCards(
  files: readonly EventFile[],
  index: CardIndex,
): Promise<Map<string, Map<Rarity, CardRecord[]>>> {
  const played = new Map(
    files.map((f) => [
      f.set.toLowerCase(),
      new Set(f.events.flatMap((e) => e.cards.map(([id]) => id))),
    ]),
  );
  const found = new Map(files.map((f) => [f.set.toLowerCase(), new Map<string, Rarity>()]));
  const file = path.join(ROOT, 'data', 'raw', 'default_cards.jsonl.gz');
  for await (const p of readJsonl<ScryfallCard>(file)) {
    const rarity = rarityOf(p.rarity);
    const id = p.oracle_id;
    if (!id || !rarity || !played.get(p.set)?.has(id)) continue;
    const cards = found.get(p.set)!;
    // A card printed at two rarities in one set counts at the lower.
    const have = cards.get(id);
    if (!have || RARITIES.indexOf(rarity) < RARITIES.indexOf(have)) cards.set(id, rarity);
  }
  return new Map(
    files.map((f) => {
      const by = new Map<Rarity, CardRecord[]>(BOOSTER_ODDS.map(([r]) => [r, []]));
      const cards = [...found.get(f.set.toLowerCase())!];
      for (const [id, rarity] of cards.sort((x, y) => (x[0] < y[0] ? -1 : 1)))
        by.get(rarity)!.push(index.get(id)!);
      return [f.set, by];
    }),
  );
}

/** Deck ids already used by exams on disk, so no deck comes back with another set of swaps. */
function usedIn(names: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const name of names)
    for (const { source } of Object.values(readJudgeFile<Answers>('keys', name)))
      for (const id of [source.better, source.worse]) out.add(id.replace(/^damaged:/, ''));
  return out;
}

/** Winning decks beside worse rebuilds: draft decks with cards of their own set, tournament decks with bulk. */
async function rebuiltExam(
  prefix: 'design' | 'choose' | 'final',
  files: EventFile[],
  precons: CorpusDeck[],
  index: CardIndex,
  config: BulkBrewConfig,
): Promise<void> {
  const name = `${prefix}-rebuilt`;
  const earlier = ['plain', 'wide', ...(prefix === 'choose' ? [] : ['damaged'])];
  const used = usedIn(earlier.map((e) => `${prefix}-${e}`));
  const items: Item[] = [];
  const add = (size: DeckSize, id: string, cards: [string, number][], worse: [string, number][]) =>
    items.push({
      kind: 'rebuilt',
      size,
      better: deckOf(index, cards),
      worse: deckOf(index, worse),
      source: { better: id, worse: `rebuilt:${id}` },
    });

  const packs = await draftedCards(files, index);
  const drafted = files.map((f) => {
    const next = seeded(`${name}:${f.set}`);
    const source = packs.get(f.set)!;
    const wins = f.events.filter((e) => e.wins === 7 && !used.has(e.id));
    const out: { id: string; cards: [string, number][]; worse: [string, number][] }[] = [];
    for (const e of shuffle(wins, next)) {
      if (out.length === DAMAGED_EACH) break;
      const worse = damage({ size: 40, cards: e.cards }, source, index, config, next, BOOSTER_ODDS);
      if (worse) out.push({ id: e.id, cards: e.cards, worse });
    }
    const n = [...source.values()].map((c) => c.length).join('/');
    console.log(`  ${f.set}: ${n} commons/uncommons/rares/mythics to swap in`);
    return out;
  });
  for (const d of spread(drafted, DAMAGED_EACH)) add(40, d.id, d.cards, d.worse);

  if (prefix !== 'choose') {
    const side = prefix === 'design' ? 'design' : 'sealed';
    const other = new Set(precons.filter((d) => half(d.id) !== side).map((d) => listKey(d.cards)));
    const next = seeded(`${name}:60`);
    const bulk = noiseSource(index);
    const seen = new Set<string>();
    const own = precons.filter(
      (d) => d.size === 60 && TOURNAMENT_KINDS.has(d.kind) && half(d.id) === side,
    );
    const fresh = own.filter((d) => {
      const key = listKey(d.cards);
      if (used.has(d.id) || other.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    let made = 0;
    for (const d of shuffle(fresh, next)) {
      if (made === DAMAGED_EACH) break;
      const worse = damage({ size: 60, cards: d.cards }, bulk, index, config, next);
      if (!worse) continue;
      made++;
      add(60, d.id, d.cards, worse);
    }
    console.log(
      `  size 60: ${made} pairs of ${own.length} tournament decks in this half, ${fresh.length} not used before`,
    );
  }
  write(name, items);
}

/**
 * How small a harm a judge still sees: real design-half decks beside copies
 * with 5%, 10%, and 20% of the spells swapped. No exam; a scale for reading one.
 */
function doseExam(precons: CorpusDeck[], index: CardIndex, config: BulkBrewConfig): void {
  const bulk = noiseSource(index);
  const items: Item[] = [];
  for (const size of [100, 60] as const) {
    const own = precons.filter(
      (d) =>
        d.size === size &&
        half(d.id) === 'design' &&
        (size === 100 || TOURNAMENT_KINDS.has(d.kind)),
    );
    for (const share of [0.05, 0.1, 0.2]) {
      const next = seeded(`design-dose:${size}:${share}`);
      let made = 0;
      for (const d of shuffle(own, next)) {
        if (made === DAMAGED_EACH) break;
        const deck = { size, cards: d.cards, ...(d.commander ? { commander: d.commander } : {}) };
        const worse = damage(deck, bulk, index, config, next, undefined, share);
        if (!worse) continue;
        made++;
        items.push({
          kind: 'damaged',
          size,
          set: `${size} cards, ${Math.round(100 * share)}% swapped`,
          better: deckOf(index, d.cards, d.commander),
          worse: deckOf(index, worse, d.commander),
          source: { better: d.id, worse: `dose:${d.id}` },
        });
      }
    }
  }
  write('design-dose', items);
}

/**
 * Does a judge see a plan, or only good cards? Real design-half Commander
 * decks beside copies whose swapped cards are as popular as the ones they
 * replace, but chosen without the deck in mind.
 */
function planExam(precons: CorpusDeck[], index: CardIndex, config: BulkBrewConfig): void {
  const bulk = noiseSource(index);
  const items: Item[] = [];
  for (const share of [0.15, 1 / 3]) {
    const next = seeded(`design-offplan:${share}`);
    let made = 0;
    for (const d of shuffle(
      precons.filter((x) => x.size === 100 && x.commander && half(x.id) === 'design'),
      next,
    )) {
      if (made === DAMAGED_EACH) break;
      const deck = { size: 100 as const, cards: d.cards, commander: d.commander! };
      const worse = damage(deck, bulk, index, config, next, undefined, share, true);
      if (!worse) continue;
      made++;
      items.push({
        kind: 'damaged',
        size: 100,
        set: `${Math.round(100 * share)}% off plan`,
        better: deckOf(index, d.cards, d.commander),
        worse: deckOf(index, worse, d.commander),
        source: { better: d.id, worse: `offplan:${d.id}` },
      });
    }
  }
  write('design-offplan', items);

  // Decks the critics cannot know by heart: out since their training ended, each harmed several ways.
  const fresh: Item[] = [];
  const recent = new Map(
    precons
      .filter((x) => x.size === 100 && x.commander && (x.released ?? '') >= '2026-10-01')
      .map((x) => [x.name.replace(/ Collector.*$/, ''), x]),
  );
  for (const [name, d] of [...recent].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const next = seeded(`recent-offplan:${name}`);
    const deck = { size: 100 as const, cards: d.cards, commander: d.commander! };
    for (let i = 0; i < 4; i++) {
      const worse = damage(deck, bulk, index, config, next, undefined, 0.15, true);
      if (!worse) continue;
      fresh.push({
        kind: 'damaged',
        size: 100,
        set: (d.released ?? '') >= '2026-11-01' ? 'out in November' : 'out in October',
        better: deckOf(index, d.cards, d.commander),
        worse: deckOf(index, worse, d.commander),
        source: { better: d.id, worse: `offplan:${d.id}:${i}` },
      });
    }
  }
  write('design-offplan-recent', fresh);
}

/** Precons whose win rates lie well apart, every deck about as often as the others on its side of the gap. */
function preconPairs(): void {
  const { decks } = readJudgeFile<PreconExam>('exams', 'precons');
  const key = readJudgeFile<PreconAnswers>('keys', 'precons');
  const rate = (d: { id: string }) => key[d.id]!.winRate;
  const next = seeded('precon-pairs');
  let open = shuffle(
    decks.flatMap((x) =>
      decks.filter((y) => rate(x) - rate(y) >= PRECON_GAP).map((y) => ({ better: x, worse: y })),
    ),
    next,
  );
  const uses = new Map(decks.map((d) => [d.id, 0]));
  const items: Item[] = [];
  while (items.length < PRECON_PAIRS && open.length > 0) {
    const cost = (p: (typeof open)[number]) => uses.get(p.better.id)! + uses.get(p.worse.id)!;
    const pick = open.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    open = open.filter((p) => p !== pick);
    for (const d of [pick.better, pick.worse]) uses.set(d.id, uses.get(d.id)! + 1);
    items.push({
      kind: 'precon',
      size: 100,
      better: pick.better.deck,
      worse: pick.worse.deck,
      source: { better: pick.better.id, worse: pick.worse.id },
    });
  }
  const times = (list: PreconExam['decks']) =>
    `${Math.min(...list.map((d) => uses.get(d.id)!))} to ${Math.max(...list.map((d) => uses.get(d.id)!))} times`;
  const top = new Set(items.map((i) => i.source.better));
  console.log(
    `  ${top.size} stronger decks used ${times(decks.filter((d) => top.has(d.id)))}, ${decks.length - top.size} weaker ones ${times(decks.filter((d) => !top.has(d.id)))}`,
  );
  write('precon-pairs', items);
}

function preconExam(precons: CorpusDeck[], index: CardIndex): void {
  const file = path.join(JUDGE_DIR, 'sources', 'precon-winrates.json');
  if (!existsSync(file)) {
    console.log(`precons: skipped, no ${path.relative(ROOT, file)}`);
    return;
  }
  const rows = JSON.parse(readFileSync(file, 'utf8')) as [string, number, number][];
  const exam: PreconExam = { name: 'precons', decks: [] };
  const answers: PreconAnswers = {};
  const missing: string[] = [];
  for (const [name, winRate, games] of shuffle(rows, seeded('precons'))) {
    const decks = precons.filter(
      (d) => d.size === 100 && d.name.toLowerCase() === name.toLowerCase(),
    );
    // A collector's edition repeats the list; two different lists under one name would be ambiguous.
    if (decks.length === 0 || new Set(decks.map((d) => listKey(d.cards))).size > 1) {
      missing.push(`${name} (${decks.length} lists)`);
      continue;
    }
    const deck = decks[0]!;
    const id = `precon-${String(exam.decks.length + 1).padStart(2, '0')}`;
    exam.decks.push({ id, size: 100, deck: deckOf(index, deck.cards, deck.commander) });
    answers[id] = { name, winRate, games, source: deck.id };
  }
  writeJudgeFile('exams', 'precons', exam);
  writeJudgeFile('keys', 'precons', answers);
  console.log(
    `precons: ${exam.decks.length} decks; not in the corpus: ${missing.join(', ') || 'none'}`,
  );
}

function report(f: EventFile, sealed: boolean): void {
  const c = f.counts;
  const un = c.unmatchedColumns.length;
  console.log(
    `${f.set}: ${c.games} Premier Draft games (${c.otherEventTypes} of other events left out), ${c.finishedSingleBuild} finished 40-card events with one build, ${c.withSkillAndRank} with 100+ games and a rank, ${f.events.length} kept, ${c.droppedUnmatched} dropped for an unmatched card; card names matched ${c.cardColumns - un} of ${c.cardColumns}${un && !sealed ? ` (not: ${c.unmatchedColumns.join('; ')})` : ''}`,
  );
}

async function main(): Promise<void> {
  const only = arg('only');
  const wanted = (part: string) => !only || only === part;
  const index = loadIndex();
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const precons = loadCorpus().decks.filter((d) => d.source === 'precon');
  const groups = [
    { part: 'design', sets: DESIGN_SETS, read: openEvents },
    { part: 'choose', sets: CHOOSING_SETS, read: openEvents },
    { part: 'final', sets: SEALED_SETS, read: readEvents },
  ] as const;
  for (const { part, sets, read } of groups) {
    if (!wanted(part) && only !== 'rebuilt') continue;
    const files: EventFile[] = [];
    for (const set of sets) {
      const f = await read(set, index);
      report(f, part === 'final');
      files.push(f);
    }
    if (wanted(part)) {
      draftExams(part, files, index, part === 'final' ? 'final-all' : undefined);
      if (part === 'design') damagedExam('design', files, precons, index, config);
      if (part === 'final') damagedExam('sealed', files, precons, index, config);
    }
    await rebuiltExam(part, files, precons, index, config);
    files.length = 0;
  }
  if (only === 'dose') doseExam(precons, index, config);
  if (only === 'offplan') planExam(precons, index, config);
  if (wanted('precons')) preconExam(precons, index);
  if (wanted('precons') || only === 'precon-pairs') preconPairs();
}

if (import.meta.main) await main();
