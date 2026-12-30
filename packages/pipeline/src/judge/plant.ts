// The exam of the judge's checks (docs/judge.md, part A): flaws planted in
// real decks. Prints how many each check catches and how often it flags the
// untouched decks.
//
// Usage: npm run judge:checks -- [--half design|sealed] [--decks 150] [--fit]
//          [--misses <flaw>] [--false] [--new] [--draw] [--flaw <flaw>]
//   --half    which half of the decks to read (split.ts); the design half unless said
//   --decks   most decks of each size a flaw is planted in
//   --fit     print the land line fitted to these decks, and what a plain creature
//             gives for its mana over the pack, for config/judge.json
//   --new     only decks no flaw was planted in by a run without it (newDecks)
//   --draw    say which decks a run would read, and stop before any check
//   --flaw    plant only this flaw
//   --misses  list the decks a flaw was planted in and not caught
//   --false   list the findings on untouched decks
//
// A flaw counts as caught only when a finding of a kind that fits it appears
// that was not there on the untouched deck. Where it can, the planting reads
// cards by other means than the check does: Scryfall's community tags say
// which cards are answers, and payoffs.ts names the payoffs and their setup.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ANY_COLOR,
  CardIndex,
  checkDeck,
  CHECK_IDS,
  countLands,
  isLandCard,
  loadJudgeConfig,
  MANA_BITS,
  parseCost,
  parsePack,
  standingKeywords,
  type BulkBrewConfig,
  type CardRecord,
  type CheckId,
  type Finding,
  type JudgeConfig,
  type JudgeDeck,
} from '@bulk-brew/core';
import { PACK_FILE } from '../build.ts';
import { loadConfigDir } from '../check-config.ts';
import { arg, flag, hash32, loadCorpus, rng, ROOT, SIZES, type CorpusDeck } from '../corpus.ts';
import { CHOOSING_SETS, DESIGN_SETS, openEvents } from './events.ts';
import { readJudgeFile, type Exam } from './exam-files.ts';
import { PAYOFFS } from './payoffs.ts';
import { half } from './split.ts';

export const JUDGE_FILE = path.join(ROOT, 'config', 'judge.json');
export const loadJudge = (): JudgeConfig =>
  loadJudgeConfig(JSON.parse(readFileSync(JUDGE_FILE, 'utf8')));

type Entry = JudgeDeck['cards'][number];

export interface Flaw {
  id: string;
  what: string;
  /** Share the exam asks to be caught. */
  mark: number;
  /** Findings that name this flaw. */
  kinds: readonly CheckId[];
  /** Not part of the exam: it shows whether a check sees what the exam does not plant. */
  extra?: true;
}

export const FLAWS: readonly Flaw[] = [
  { id: 'lands-out', what: '3 lands became spells', mark: 0.95, kinds: ['few-lands', 'hands'] },
  { id: 'lands-in', what: '3 spells became lands', mark: 0.95, kinds: ['many-lands', 'hands'] },
  {
    id: 'quarter-out',
    what: 'a quarter of the lands became spells',
    mark: 0.95,
    kinds: ['far-too-few-lands', 'few-lands'],
  },
  {
    id: 'quarter-in',
    what: 'spells became a quarter more lands',
    mark: 0.95,
    kinds: ['far-too-many-lands', 'many-lands'],
  },
  { id: 'off-color', what: '2 off-color cards', mark: 0.95, kinds: ['colors', 'identity'] },
  { id: 'illegal', what: 'an illegal card', mark: 0.95, kinds: ['copies', 'banned'] },
  { id: 'payoff', what: 'a payoff with no setup', mark: 0.8, kinds: ['needs'] },
  { id: 'answers', what: 'the 4 best answers gone', mark: 0.8, kinds: ['few-answers'] },
  {
    id: 'lopsided',
    what: "a main color's lands cut to 2",
    mark: 0.8,
    kinds: ['colors', 'stuck'],
    extra: true,
  },
  {
    id: 'top-heavy',
    what: 'a third of the spells cost 6+',
    mark: 0.8,
    kinds: ['stuck'],
    extra: true,
  },
];

// ---------------------------------------------------------------- planting

/** Mana the card's cost names, as color bits; hybrid pips give both. */
export function costColors(card: CardRecord): number {
  const costs = [card.manaCost ?? '', ...(card.faces ?? []).map((f) => f.manaCost ?? '')];
  return costs.flatMap((c) => parseCost(c).pips).reduce((a, b) => a | b, 0) & ANY_COLOR;
}

const identityMask = (card: CardRecord): number =>
  card.identity.reduce((m, c) => m | MANA_BITS[c]!, 0);

/** Scryfall's community tags for a card that deals with an opposing creature, walker, or spell. */
const ANSWER_TAGS = ['removal-creature', 'removal-planeswalker', 'sweeper', 'counterspell'];
export const taggedAnswer = (card: CardRecord): boolean =>
  !isLandCard(card) && ANSWER_TAGS.some((t) => card.tags.includes(t));

const isBasic = (card: CardRecord): boolean => /^Basic\b/.test(card.typeLine);

/** What planting draws from: the other real decks of the same half, and the pack's illegal cards. */
export interface Sources {
  /** Spells other decks of the size (and the same draft set) play, by group. */
  spells: Map<string, CardRecord[]>;
  illegal: { commander: CardRecord[]; other: CardRecord[] };
  payoffs: { card: CardRecord; setup: RegExp }[];
  /** How often each payoff was planted: the least used goes next, so no card is the whole exam. */
  planted: Map<CardRecord, number>;
}

export const groupOf = (d: CorpusDeck): string =>
  d.source === 'draft' ? d.id.split(':').slice(0, 2).join(':') : `${d.source}:${d.size}`;

export function sourcesOf(decks: readonly CorpusDeck[], index: CardIndex): Sources {
  const spells = new Map<string, Set<CardRecord>>();
  for (const d of decks) {
    const set = spells.get(groupOf(d)) ?? new Set<CardRecord>();
    spells.set(groupOf(d), set);
    for (const [id] of d.cards) {
      const card = index.get(id);
      if (card && !isLandCard(card)) set.add(card);
    }
  }
  const byId = (a: CardRecord, b: CardRecord) => (a.id < b.id ? -1 : 1);
  const nonland = index.pack.cards.filter((c) => !isLandCard(c) && c.manaCost).sort(byId);
  return {
    spells: new Map([...spells].map(([k, v]) => [k, [...v].sort(byId)])),
    illegal: {
      commander: nonland.filter((c) => c.commanderLegality === 'banned'),
      other: nonland.filter((c) => c.unset || c.text.includes('playing for ante')),
    },
    payoffs: PAYOFFS.map((p) => {
      const card = index.find(p.name);
      if (!card || card.name !== p.name) throw new Error(`payoffs.ts: no card named ${p.name}`);
      return { card, setup: p.setup };
    }),
    planted: new Map(),
  };
}

/** A real deck being damaged: cards out and in, with its own random numbers. */
class Damage {
  readonly cards = new Map<CardRecord, number>();
  private readonly deck: JudgeDeck;
  readonly random: () => number;

  constructor(deck: JudgeDeck, seed: number) {
    this.deck = deck;
    this.random = rng(seed);
    for (const { card, qty } of deck.cards) this.cards.set(card, (this.cards.get(card) ?? 0) + qty);
  }

  add(card: CardRecord, qty = 1): void {
    const n = (this.cards.get(card) ?? 0) + qty;
    if (n > 0) this.cards.set(card, n);
    else this.cards.delete(card);
  }

  pick<T>(list: readonly T[]): T | undefined {
    return list[Math.floor(this.random() * list.length)];
  }

  /** One random copy of the cards that pass a test. */
  copy(test: (card: CardRecord) => boolean): CardRecord | undefined {
    return this.pick(
      [...this.cards].flatMap(([card, n]) =>
        test(card) ? Array.from({ length: n }, () => card) : [],
      ),
    );
  }

  /** The deck's colors: what its spells' costs name, or its commanders' identity. */
  colors(): number {
    const lead = this.deck.commanders ?? [];
    if (lead.length) return lead.reduce((m, c) => m | identityMask(c), 0);
    return [...this.cards.keys()].reduce((m, c) => (isLandCard(c) ? m : m | costColors(c)), 0);
  }

  /** A spell the deck does not hold yet, nearest the mana value asked for. */
  near(list: readonly CardRecord[], mv: number): CardRecord | undefined {
    const open = list.filter((c) => !this.cards.has(c));
    const least = Math.min(...open.map((c) => Math.abs(c.mv - mv)));
    return this.pick(open.filter((c) => Math.abs(c.mv - mv) === least));
  }

  done(): JudgeDeck {
    return { ...this.deck, cards: [...this.cards].map(([card, qty]): Entry => ({ card, qty })) };
  }
}

const nonland = (c: CardRecord): boolean => !isLandCard(c);

/** The deck with a flaw planted, or undefined when this deck cannot carry it. */
export function plant(
  flaw: string,
  deck: JudgeDeck,
  id: string,
  group: string,
  from: Sources,
): JudgeDeck | undefined {
  const d = new Damage(deck, hash32(`plant:${flaw}:${id}`));
  const colors = d.colors();
  const spells = from.spells.get(group) ?? [];
  const lead = (deck.commanders ?? []).length > 0;
  const fits = (c: CardRecord) => ((lead ? identityMask(c) : costColors(c)) & ~colors) === 0;
  const own = spells.filter(fits);
  const lands = [...d.cards].reduce((n, [c, q]) => n + (isLandCard(c) ? q : 0), 0);
  const moved = flaw.startsWith('quarter') ? Math.round(lands / 4) : 3;
  switch (flaw) {
    case 'quarter-out':
    case 'lands-out': {
      for (let i = 0; i < moved; i++) {
        const land = d.copy(isLandCard);
        const like = d.copy(nonland);
        const spell = like && d.near(own, like.mv);
        if (!land || !spell) return undefined;
        d.add(land, -1);
        d.add(spell);
      }
      return d.done();
    }
    case 'quarter-in':
    case 'lands-in': {
      for (let i = 0; i < moved; i++) {
        const spell = d.copy(nonland);
        const land = d.copy(isBasic);
        if (!land || !spell) return undefined;
        d.add(spell, -1);
        d.add(land);
      }
      return d.done();
    }
    case 'off-color': {
      const other = spells.filter((c) => {
        const mask = costColors(c);
        return mask > 0 && (mask & colors) === 0 && (mask & (mask - 1)) === 0;
      });
      for (let i = 0; i < 2; i++) {
        const spell = d.copy((c) => nonland(c) && fits(c));
        const bad = spell && d.near(other, spell.mv);
        if (!spell || !bad) return undefined;
        d.add(spell, -1);
        d.add(bad);
      }
      return d.done();
    }
    case 'illegal': {
      const out = d.copy(nonland);
      if (!out) return undefined;
      // One in two is too many copies, where the size limits them.
      if ((deck.size === 100 || deck.size === 60) && d.random() < 0.5) {
        const more = d.pick(
          [...d.cards.keys()].filter((c) => nonland(c) && c !== out && !/named/.test(c.text)),
        );
        if (!more) return undefined;
        const add = (deck.size === 100 ? 2 : 5) - d.cards.get(more)!;
        for (let i = 0; i < add; i++) {
          const spell = d.copy((c) => nonland(c) && c !== more);
          if (!spell) return undefined;
          d.add(spell, -1);
        }
        d.add(more, add);
        return d.done();
      }
      const list = deck.size === 100 ? from.illegal.commander : from.illegal.other;
      const bad = d.near(list.filter(fits), out.mv);
      if (!bad) return undefined;
      d.add(out, -1);
      d.add(bad);
      return d.done();
    }
    case 'payoff': {
      const all = [...d.cards.keys(), ...(deck.commanders ?? [])];
      const idle = from.payoffs.filter(
        (p) =>
          fits(p.card) &&
          (costColors(p.card) > 0 || identityMask(p.card) === 0) &&
          !all.some((c) => p.setup.test(`${c.typeLine}\n${c.text}`)),
      );
      const uses = (p: { card: CardRecord }) => from.planted.get(p.card) ?? 0;
      const least = Math.min(...idle.map(uses));
      const pick = d.pick(idle.filter((p) => uses(p) === least));
      if (!pick) return undefined;
      from.planted.set(pick.card, least + 1);
      const out = nearestIn(d, pick.card.mv);
      if (!out) return undefined;
      d.add(out, -1);
      d.add(pick.card);
      return d.done();
    }
    case 'answers': {
      // The best: the most played in Commander, the only outside ranking every card has.
      const best = [...d.cards]
        .filter(([c]) => taggedAnswer(c))
        .sort((a, b) => (a[0].rank ?? Infinity) - (b[0].rank ?? Infinity))
        .flatMap(([card, n]) => Array.from({ length: n }, () => card))
        .slice(0, 4);
      if (best.length < 4) return undefined;
      const plain = own.filter((c) => !taggedAnswer(c));
      for (const card of best) {
        const spell = d.near(plain, card.mv);
        if (!spell) return undefined;
        d.add(card, -1);
        d.add(spell);
      }
      return d.done();
    }
    case 'lopsided': {
      // Basics of one color become basics of another, where both carry a third of the spells.
      const basics = [...d.cards].filter(([c]) => isBasic(c)).sort((a, b) => a[1] - b[1]);
      const copies = [...d.cards].filter(([c]) => nonland(c));
      const total = copies.reduce((n, [, q]) => n + q, 0);
      const main = basics.filter(([land]) => {
        const mask = land.identity.reduce((m, c) => m | MANA_BITS[c]!, 0);
        return copies.reduce((n, [c, q]) => n + (costColors(c) & mask ? q : 0), 0) >= total / 3;
      });
      const cut = main[0];
      const to = main.at(-1);
      if (!cut || !to || cut === to || cut[1] < 4) return undefined;
      const swapped = cut[1] - 2;
      d.add(cut[0], -swapped);
      d.add(to[0], swapped);
      return d.done();
    }
    case 'top-heavy': {
      const big = own.filter((c) => c.mv >= 6);
      const count = [...d.cards].reduce((n, [c, q]) => n + (nonland(c) ? q : 0), 0);
      for (let i = 0; i < Math.round(count / 3); i++) {
        const out = d.copy((c) => nonland(c) && c.mv < 5);
        // Copies are allowed here: few sets hold enough different cards this expensive.
        const spell = d.pick(big);
        if (!out || !spell) return undefined;
        d.add(out, -1);
        d.add(spell);
      }
      return d.done();
    }
    default:
      throw new Error(`no flaw "${flaw}"`);
  }
}

function nearestIn(d: Damage, mv: number): CardRecord | undefined {
  const list = [...d.cards.keys()].filter(nonland);
  const least = Math.min(...list.map((c) => Math.abs(c.mv - mv)));
  return d.pick(list.filter((c) => Math.abs(c.mv - mv) === least));
}

// ---------------------------------------------------------------- the exam

/** Whether a finding that fits the flaw is there now and was not before. */
export function caught(
  flaw: Flaw,
  before: readonly Finding[],
  after: readonly Finding[],
  uses: (id: CheckId) => boolean = () => true,
): boolean {
  return flaw.kinds.some(
    (k) => uses(k) && after.some((f) => f.id === k) && !before.some((f) => f.id === k),
  );
}

/** A corpus deck as the judge reads it; undefined when the pack lacks one of its cards. */
export function toJudgeDeck(d: CorpusDeck, index: CardIndex): JudgeDeck | undefined {
  const cards = d.cards.map(([id, qty]) => ({ card: index.get(id), qty }));
  const commanders = (d.commander ?? []).map((id) => index.get(id));
  if (cards.some((c) => !c.card) || commanders.some((c) => !c)) return undefined;
  return { size: d.size, cards: cards as Entry[], commanders: commanders as CardRecord[] };
}

/** Decks the exam uses: precons, and draft decks that won seven games. */
export const isExamDeck = (d: CorpusDeck): boolean =>
  d.source === 'precon' || (d.source === 'draft' && (d.wins ?? 0) >= 7);

const percent = (hit: number, n: number): string => (n ? `${((100 * hit) / n).toFixed(1)}%` : '-');

/** The 95% Wilson interval of a share, as text. */
export function interval(hit: number, n: number): string {
  if (!n) return '-';
  const z = 1.96;
  const p = hit / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z / (1 + (z * z) / n)) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return `${(100 * Math.max(0, mid - half)).toFixed(0)} to ${(100 * (mid + half)).toFixed(0)}`;
}

/** Least squares by the normal equations; the columns are few and never collinear here. */
export function leastSquares(x: readonly number[][], y: readonly number[]): number[] {
  const n = x[0]?.length ?? 0;
  const a = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) =>
      x.reduce((s, row, k) => s + row[i]! * (j < n ? row[j]! : y[k]!), i === j ? 1e-6 : 0),
    ),
  );
  for (let i = 0; i < n; i++) {
    const p = a[i]![i]!;
    for (let j = i; j <= n; j++) a[i]![j]! /= p;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = a[r]![i]!;
      for (let j = i; j <= n; j++) a[r]![j]! -= f * a[i]![j]!;
    }
  }
  return a.map((row) => row[n]!);
}

function fitLands(decks: { deck: JudgeDeck }[], judge: JudgeConfig): void {
  for (const size of SIZES) {
    const counts = decks
      .filter((d) => d.deck.size === size)
      .map(({ deck }) =>
        countLands(
          [...deck.cards, ...(deck.commanders ?? []).map((card) => ({ card, qty: 1 }))],
          judge.lands,
        ),
      );
    if (!counts.length) continue;
    const x = counts.map((c) => [1, c.averageMv, -c.sources]);
    const b = leastSquares(
      x,
      counts.map((c) => c.lands),
    );
    const off = counts
      .map((c, i) => c.lands - x[i]!.reduce((s, v, j) => s + v * b[j]!, 0))
      .sort((p, q) => p - q);
    const at = (q: number) => off[Math.round(q * (off.length - 1))]!.toFixed(2);
    console.log(
      `${size}: base ${b[0]!.toFixed(2)}, perMv ${b[1]!.toFixed(2)}, perSource ${b[2]!.toFixed(2)};` +
        ` distance from the line at 1, 2, 3, 5%: ${[0.01, 0.02, 0.03, 0.05].map(at).join(', ')};` +
        ` at 95, 97, 98, 99%: ${[0.95, 0.97, 0.98, 0.99].map(at).join(', ')} (${counts.length} decks)`,
    );
  }
}

/**
 * What a creature costs its mana for: a line through the power plus toughness of
 * every creature whose text is only priced keywords, with a price for each keyword.
 */
function fitBodies(index: CardIndex, judge: JudgeConfig): void {
  const priced = Object.keys(judge.needs.body.keywords);
  const rows = index.pack.cards.flatMap((card) => {
    const size = Number(card.power ?? NaN) + Number(card.toughness ?? NaN);
    if (card.unset || card.faces?.length || !card.manaCost || Number.isNaN(size)) return [];
    if (!card.types.includes('creature')) return [];
    const has = standingKeywords(card.text);
    const lines = card.text.replace(/\([^)]*\)/g, '').trim();
    const plain = !lines || lines.split('\n').every((l) => standingKeywords(l).length > 0);
    return plain && has.every((k) => priced.includes(k))
      ? [{ x: [1, card.mv, ...priced.map((k) => (has.includes(k) ? -1 : 0))], size }]
      : [];
  });
  const b = leastSquares(
    rows.map((r) => r.x),
    rows.map((r) => r.size),
  );
  console.log(
    `plain creature: base ${b[0]!.toFixed(2)}, perMv ${b[1]!.toFixed(2)}; ` +
      priced.map((k, i) => `${k} ${b[i + 2]!.toFixed(2)}`).join(', ') +
      ` (${rows.length} creatures)`,
  );
}

const NEW_DRAFTS = 500;

type Drawn = { source: CorpusDeck; deck: JudgeDeck; name: string };

const listOf = (d: Pick<CorpusDeck, 'cards'>): string =>
  d.cards
    .map(([id, n]) => `${id}x${n}`)
    .sort()
    .join();

/**
 * Decks for a second sitting: precons past the first `used` of their size, which had flaws
 * planted in them, and 7-win draft decks of sets the corpus does not hold. A deck with the
 * same list as any other of the corpus is left out, and so are the real decks of the
 * known deck test, whose findings were read while the checks were changed.
 */
async function newDecks(drawn: readonly Drawn[], side: string, used: number, index: CardIndex) {
  const seen = new Map<number, number>();
  const kept: Drawn[] = [];
  const old: Drawn[] = [];
  for (const d of drawn) {
    const n = (seen.get(d.deck.size) ?? 0) + 1;
    seen.set(d.deck.size, n);
    (n > used && d.source.source === 'precon' ? kept : old).push(d);
  }
  const corpus = loadCorpus().decks;
  const lists = new Map<string, number>();
  for (const d of corpus) lists.set(listOf(d), (lists.get(listOf(d)) ?? 0) + 1);
  const known = new Set(
    readJudgeFile<Exam>('exams', 'design-known').pairs.flatMap((p) =>
      [p.a, p.b].map((d) => listOf({ cards: d.cards.map((c) => [c.id, c.count]) })),
    ),
  );
  const fresh = kept.filter((d) => {
    const list = listOf(d.source);
    return lists.get(list) === 1 && !known.has(list);
  });
  const inCorpus = new Set(corpus.map((d) => d.id.split(':').slice(0, 2).join(':')));
  const drafts: Drawn[] = [];
  for (const set of [...DESIGN_SETS, ...CHOOSING_SETS]) {
    if (inCorpus.has(`draft:${set}`)) continue;
    for (const e of (await openEvents(set, index)).events) {
      const id = `draft:${set}:${e.id}`;
      if (e.wins < 7 || half(id) !== side) continue;
      const source: CorpusDeck = {
        id,
        source: 'draft',
        kind: 'Draft',
        name: `${set} draft`,
        size: 40,
        cards: e.cards,
        wins: e.wins,
      };
      const deck = toJudgeDeck(source, index);
      if (deck && !lists.has(listOf(source))) drafts.push({ source, deck, name: id });
    }
  }
  // The other draft decks stay unread, for a sitting after this one.
  const all = [...fresh, ...inExamOrder(drafts).slice(0, NEW_DRAFTS)];
  const ids = new Set(old.map((d) => d.source.id));
  const oldLists = new Set(old.map((d) => listOf(d.source)));
  console.log(
    `new decks: ${SIZES.map((s) => `${all.filter((d) => d.deck.size === s).length} at ${s}`).join(', ')};` +
      ` left out as held twice or known: ${kept.length - fresh.length};` +
      ` draft decks to draw from: ${drafts.length};` +
      ` shared with the ${old.length} decks used before: ${all.filter((d) => ids.has(d.source.id)).length} by id,` +
      ` ${all.filter((d) => oldLists.has(listOf(d.source))).length} by list`,
  );
  return all;
}

/** The order flaws are planted in: fixed by the deck's id, and by nothing it holds. */
const inExamOrder = <T extends { source: CorpusDeck }>(list: readonly T[]): T[] => {
  const key = new Map(list.map((d) => [d, hash32(`order:${d.source.id}`)]));
  return [...list].sort(
    (a, b) => key.get(a)! - key.get(b)! || (a.source.id < b.source.id ? -1 : 1),
  );
};

interface Case extends Drawn {
  before: Finding[];
}

async function main(): Promise<number> {
  const which = arg('half') ?? 'design';
  if (which !== 'design' && which !== 'sealed') {
    console.error('--half is design or sealed');
    return 2;
  }
  const most = Number(arg('decks') ?? 150);
  const index = new CardIndex(
    parsePack(readFileSync(path.join(ROOT, 'data', 'packs', PACK_FILE), 'utf8')),
  );
  const config: BulkBrewConfig = loadConfigDir(path.join(ROOT, 'config'));
  const judge = loadJudge();
  const mine = loadCorpus().decks.filter((d) => half(d.id) === which);
  const from = sourcesOf(mine, index);
  let decks: Drawn[] = inExamOrder(mine.filter(isExamDeck).map((source) => ({ source }))).flatMap(
    ({ source }) => {
      const deck = toJudgeDeck(source, index);
      return deck ? [{ source, deck, name: `${source.name} (${source.id})` }] : [];
    },
  );
  if (flag('new')) decks = await newDecks(decks, which, 150, index);
  if (flag('draw')) return 0;
  if (flag('fit')) {
    fitLands(decks, judge);
    fitBodies(index, judge);
    return 0;
  }

  const started = performance.now();
  const cases: Case[] = decks.map((d) => ({
    ...d,
    before: checkDeck(d.deck, config, judge, { all: true }),
  }));
  const perDeck = (performance.now() - started) / Math.max(1, cases.length);
  const uses = (id: CheckId, size: number) => judge.checks[id].some((s) => s === size);

  console.log(`${which} half, ${cases.length} untouched decks, ${perDeck.toFixed(1)} ms a deck\n`);
  console.log('False alarms on untouched decks (* used at that size)');
  const groups: [string, Case[]][] = [
    ['100', cases.filter((c) => c.deck.size === 100)],
    ['60', cases.filter((c) => c.deck.size === 60)],
    ['40 precon', cases.filter((c) => c.deck.size === 40 && c.source.source === 'precon')],
    ['40 7-win', cases.filter((c) => c.deck.size === 40 && c.source.source === 'draft')],
    ['20', cases.filter((c) => c.deck.size === 20)],
  ];
  const line = (name: string, cells: string[]) =>
    console.log(name.padEnd(32) + cells.map((c) => c.padEnd(16)).join(''));
  line(
    '',
    groups.map(([name, list]) => `${name} (${list.length})`),
  );
  for (const id of CHECK_IDS)
    line(
      id,
      groups.map(([, list]) => {
        const n = list.filter((c) => c.before.some((f) => f.id === id)).length;
        return `${percent(n, list.length)}${list[0] && uses(id, list[0].deck.size) ? '*' : ''}`;
      }),
    );
  const any = (list: Case[], all: boolean) =>
    list.filter((c) => c.before.some((f) => all || uses(f.id, c.deck.size))).length;
  line(
    'all checks',
    groups.map(([, l]) => percent(any(l, true), l.length)),
  );
  line(
    'checks in use',
    groups.map(([, l]) => percent(any(l, false), l.length)),
  );
  line(
    '  95% interval',
    groups.map(([, l]) => interval(any(l, false), l.length)),
  );
  const precons = cases.filter((c) => c.source.source === 'precon');
  console.log(
    `checks in use: 7-win drafts ${percent(any(groups[3]![1], false), groups[3]![1].length)},` +
      ` all precons ${percent(any(precons, false), precons.length)}`,
  );
  if (flag('false'))
    for (const c of cases)
      for (const f of c.before) console.log(`  ${c.deck.size} ${c.name}: [${f.id}] ${f.reason}`);

  console.log('\nPlanted flaws caught: by every check, then by the checks in use');
  line('', SIZES.map(String).concat('all sizes'));
  for (const flaw of FLAWS.filter((f) => !arg('flaw') || f.id === arg('flaw'))) {
    const cells: string[] = [];
    const inUse: string[] = [];
    const sum = { n: 0, all: 0, used: 0 };
    const perKind = new Map<CheckId, string[]>(flaw.kinds.map((k) => [k, []]));
    for (const size of SIZES) {
      let n = 0;
      let all = 0;
      let used = 0;
      const hits = new Map<CheckId, number>();
      for (const c of cases) {
        if (c.deck.size !== size) continue;
        if (n >= most) break;
        const planted = plant(flaw.id, c.deck, c.source.id, groupOf(c.source), from);
        if (!planted) continue;
        const after = checkDeck(planted, config, judge, { all: true });
        n++;
        if (caught(flaw, c.before, after)) all++;
        else if (arg('misses') === flaw.id) {
          const own = new Map(c.deck.cards.map((e) => [e.card, e.qty]));
          const added = planted.cards.filter((e) => e.qty > (own.get(e.card) ?? 0));
          console.log(`  missed ${size} ${c.name}: ${added.map((e) => e.card.name).join(', ')}`);
        }
        if (caught(flaw, c.before, after, (id) => uses(id, size))) used++;
        for (const k of flaw.kinds)
          if (caught(flaw, c.before, after, (id) => id === k)) hits.set(k, (hits.get(k) ?? 0) + 1);
      }
      cells.push(`${percent(all, n)} of ${n}`);
      inUse.push(`${percent(used, n)} [${interval(used, n)}]`);
      for (const k of flaw.kinds) perKind.get(k)!.push(percent(hits.get(k) ?? 0, n));
      sum.n += n;
      sum.all += all;
      sum.used += used;
    }
    cells.push(`${percent(sum.all, sum.n)} of ${sum.n}`);
    inUse.push(`${percent(sum.used, sum.n)} [${interval(sum.used, sum.n)}]`);
    const mark = flaw.extra ? 'not in the exam' : `mark ${100 * flaw.mark}%`;
    console.log(`${flaw.what} (${mark})`);
    line('  every check', cells);
    line('  in use', inUse);
    if (flaw.kinds.length > 1) for (const [k, v] of perKind) line(`    ${k}`, v);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main();
