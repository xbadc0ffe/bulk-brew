// The evidence the card score is measured against (npm run score:compare):
// within-role pairs of commons and uncommons judged blind, and 17Lands
// games-in-hand win rates. The score only has to order similar cards, so every
// comparison is between two cards of one group (a role, or a creature slot by
// mana value) and close mana value; nothing here compares across groups.
// Cards fall in two halves by a hash of their oracle id: the design half fits
// the score, the held-out half proves it.

import { createReadStream, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import {
  cardLabelsOf,
  cardRoleIds,
  isCreature,
  isLand,
  manaCostsOf,
  type BulkBrewConfig,
  type CardIndex,
  type CardRecord,
} from '@bulk-brew/core';
import { CORPUS_RAW, hash32, rng, splitCsvLine } from './corpus.ts';

export type Half = 'design' | 'held-out';

/** A card's half: fixed by its oracle id, so a card never sits in both. */
export function halfOf(id: string): Half {
  return hash32(`score-half-1:${id}`) % 2 === 0 ? 'design' : 'held-out';
}

export interface ScoreGroup {
  id: string;
  /** The effect a deck wants, as the judges read it. */
  effect: string;
  /** Judged pairs over both halves. */
  pairs: number;
  has: (card: CardRecord, roles: readonly string[]) => boolean;
  /** Labels a pair must share one of, where the group mixes jobs that do not stand in for each other. */
  share?: readonly string[];
}

const creatureAt = (lo: number, hi: number) => (c: CardRecord) =>
  isCreature(c) && c.mv >= lo && c.mv <= hi;

/**
 * The groups: the builder's spell roles, and creature slots by mana value.
 * Pair counts follow how often the builder fills each (removal and creatures
 * most), about 400 in all.
 */
export const GROUPS: readonly ScoreGroup[] = [
  {
    id: 'removal',
    effect: 'removal: getting rid of an opposing creature or other threat',
    pairs: 70,
    has: (_, r) => r.includes('removal'),
  },
  {
    id: 'sweeper',
    effect: 'a sweeper: clearing several creatures at once',
    pairs: 16,
    has: (_, r) => r.includes('sweeper'),
  },
  {
    id: 'card-advantage',
    effect: 'card advantage: drawing or getting extra cards',
    pairs: 50,
    has: (_, r) => r.includes('cardAdvantage'),
  },
  {
    id: 'card-flow',
    effect: 'card flow: a cantrip, looting, or picking the best of the top cards',
    pairs: 30,
    has: (_, r) => r.includes('cardFlow') && !r.includes('cardAdvantage'),
  },
  {
    id: 'ramp',
    effect: 'ramp: extra mana that lasts (a mana creature or rock, or an extra land)',
    pairs: 36,
    has: (_, r) => r.includes('ramp'),
  },
  {
    id: 'interaction',
    effect:
      'cheap interaction: a trick, counter, or answer for two mana or less that is not removal',
    pairs: 34,
    has: (_, r) => r.includes('cheapInteraction') && !r.includes('removal'),
    share: ['counterspell', 'pump', 'protection', 'tempo', 'counters'],
  },
  {
    id: 'creature-1-2',
    effect: 'a creature costing one or two mana',
    pairs: 44,
    has: creatureAt(1, 2),
  },
  { id: 'creature-3', effect: 'a creature costing three mana', pairs: 44, has: creatureAt(3, 3) },
  { id: 'creature-4', effect: 'a creature costing four mana', pairs: 40, has: creatureAt(4, 4) },
  {
    id: 'creature-5',
    effect: 'a creature costing five mana or more',
    pairs: 36,
    has: creatureAt(5, 99),
  },
];

/** Two cards close enough in mana value to compete for one slot. */
export function closeMv(a: CardRecord, b: CardRecord): boolean {
  return Math.abs(a.mv - b.mv) <= 1;
}

const ODD_TYPES =
  /\b(Conspiracy|Scheme|Plane|Phenomenon|Vanguard|Dungeon|Attraction|Contraption)\b/;

/** Commons and uncommons a bulk deck can play: no lands, Un-cards, or draft-only and odd cards. */
export function isScoreBulk(c: CardRecord): boolean {
  return (
    (c.rarity === 'common' || c.rarity === 'uncommon') &&
    !c.unset &&
    !isLand(c) &&
    !ODD_TYPES.test(c.typeLine) &&
    !/\bdraft\b/i.test(c.text)
  );
}

export interface Member {
  card: CardRecord;
  groups: string[];
}

/** Every bulk card with the groups it falls in. */
export function members(cards: readonly CardRecord[], config: BulkBrewConfig): Member[] {
  const out: Member[] = [];
  for (const card of cards) {
    if (!isScoreBulk(card)) continue;
    const roles = cardRoleIds(card, config);
    const groups = GROUPS.filter((g) => g.has(card, roles)).map((g) => g.id);
    if (groups.length) out.push({ card, groups });
  }
  return out;
}

/** The card's name and its faces' names, longest first, and the short name before a comma. */
function namesOf(card: CardRecord): string[] {
  const names = new Set<string>([card.name, ...(card.faces ?? []).map((f) => f.name)]);
  for (const n of [...names]) {
    if (n.includes(' // ')) for (const part of n.split(' // ')) names.add(part);
    const short = n.split(',')[0]!;
    if (short !== n && short.length >= 4) names.add(short);
  }
  return [...names].sort((a, b) => b.length - a.length);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The card as a judge sees it: cost, type, stats, and text, its name hidden. */
export function cardText(card: CardRecord): string {
  const hide = (t: string) =>
    namesOf(card).reduce((s, n) => s.replace(new RegExp(escape(n), 'g'), 'this card'), t);
  const faceLine = (f: {
    manaCost?: string;
    typeLine: string;
    text?: string;
    power?: string;
    toughness?: string;
    loyalty?: string;
  }) => {
    const head = [f.manaCost || '(no cost)', f.typeLine];
    if (f.power !== undefined) head.push(`${f.power}/${f.toughness}`);
    if (f.loyalty !== undefined) head.push(`loyalty ${f.loyalty}`);
    const text = hide(f.text ?? '')
      .split('\n')
      .filter(Boolean)
      .join(' / ');
    return `${head.join(', ')}${text ? `. ${text}` : ''}`;
  };
  if (card.faces?.length && card.faces.length > 1)
    return card.faces.map((f, i) => `Face ${i + 1}: ${faceLine(f)}`).join('\n    ');
  return faceLine(card);
}

/**
 * Pairs drawn to test where the first score was weak: a creature against a
 * spell of one role, an X spell against fixed-cost spells of its role, and two
 * removal spells of one mana value that differ in speed or terms.
 */
export type WeakSpot = 'creature-spell' | 'x-spell' | 'removal-terms';

/** A judged pair: the two cards' oracle ids, in the order the judge saw them. */
export interface ScorePair {
  id: string;
  group: string;
  half: Half;
  /**
   * `main` is the within-role test set, `sanity` the panel on pairs where the
   * two scores disagree, `weak` the pairs drawn for a weak spot.
   */
  set: 'main' | 'sanity' | 'weak';
  spot?: WeakSpot;
  a: string;
  b: string;
  names: [string, string];
  /** Whether a second judge answers it too (a fifth of the main set). */
  second?: true;
  answers: PairAnswer[];
}

export type Pick = 'a' | 'b' | 'equal';

export interface PairAnswer {
  judge: string;
  pick: Pick;
  margin?: 'clear' | 'slight';
  why: string;
}

export interface PairsFile {
  seed: string;
  question: string;
  pairs: ScorePair[];
}

export const QUESTION =
  'In an ordinary deck that wants this effect, which card would you rather have, or are they about equal?';

const labelSet = (c: CardRecord) => new Set(cardLabelsOf(c).map((l) => l.label));

/** Text that says the same once names are hidden: a reprint under another name teaches nothing. */
const sameText = (a: CardRecord, b: CardRecord) => cardText(a) === cardText(b);

/**
 * Seeded pairs for one group and half: a random card, then a partner of the
 * group with close mana value, sharing a color where one can, each card in at
 * most two pairs of the group.
 */
export function samplePairs(
  pool: readonly Member[],
  group: ScoreGroup,
  half: Half,
  count: number,
  seed: string,
  taken: Set<string>,
  accept: (a: CardRecord, b: CardRecord) => boolean = () => true,
  options: {
    /** Cards to leave out (an earlier round's), and the mana value test in place of closeMv. */
    exclude?: ReadonlySet<string>;
    close?: ((a: CardRecord, b: CardRecord) => boolean) | undefined;
    /** Cards that may open a pair (all by default): the rarer side of a weak spot. */
    opener?: ((c: CardRecord) => boolean) | undefined;
  } = {},
): [CardRecord, CardRecord][] {
  const close = options.close ?? closeMv;
  const cards = pool
    .filter(
      (m) =>
        m.groups.includes(group.id) &&
        halfOf(m.card.id) === half &&
        !options.exclude?.has(m.card.id),
    )
    .map((m) => m.card)
    .sort((x, y) => (x.id < y.id ? -1 : 1));
  const openers = options.opener ? cards.filter(options.opener) : cards;
  if (!openers.length) return [];
  const rand = rng(hash32(`${seed}:${group.id}:${half}`));
  const uses = new Map<string, number>();
  const out: [CardRecord, CardRecord][] = [];
  const key = (x: CardRecord, y: CardRecord) =>
    x.id < y.id ? `${x.id}|${y.id}` : `${y.id}|${x.id}`;
  for (let tries = 0; out.length < count && tries < count * 200; tries++) {
    const a = openers[Math.floor(rand() * openers.length)]!;
    if ((uses.get(a.id) ?? 0) >= 2) continue;
    const share = group.share
      ? new Set([...labelSet(a)].filter((l) => group.share!.includes(l)))
      : undefined;
    const fits = cards.filter(
      (b) =>
        b.id !== a.id &&
        (uses.get(b.id) ?? 0) < 2 &&
        close(a, b) &&
        !taken.has(key(a, b)) &&
        !sameText(a, b) &&
        (!share || [...labelSet(b)].some((l) => share.has(l))) &&
        accept(a, b),
    );
    if (!fits.length) continue;
    const colored = fits.filter((b) => b.colors.some((c) => a.colors.includes(c)));
    const from = colored.length ? colored : fits;
    const b = from[Math.floor(rand() * from.length)]!;
    taken.add(key(a, b));
    uses.set(a.id, (uses.get(a.id) ?? 0) + 1);
    uses.set(b.id, (uses.get(b.id) ?? 0) + 1);
    // The order a judge sees is random too, so neither side means anything.
    out.push(rand() < 0.5 ? [a, b] : [b, a]);
  }
  return out;
}

/** The number of {X} in the card's (first face's) mana cost. */
export function xCount(card: CardRecord): number {
  return (manaCostsOf(card)[0] ?? '').match(/\{X\}/g)?.length ?? 0;
}

/**
 * An X spell against a fixed-cost one it stands in for: the fixed card costs
 * what the X spell costs with X from 1 to 3.
 */
function xPartner(a: CardRecord, b: CardRecord): boolean {
  const [x, f] = xCount(a) > 0 ? [a, b] : [b, a];
  const n = xCount(x);
  if (n === 0 || xCount(f) > 0) return false;
  return f.mv >= x.mv + n && f.mv <= x.mv + 3 * n;
}

/** What a removal spell's answer asks: its speed, a condition, its limits, and what it needs. */
function removalTerms(card: CardRecord): string {
  const ls = cardLabelsOf(card).filter((l) => l.label === 'removal');
  const instant =
    card.types.includes('instant') ||
    card.keywords.includes('Flash') ||
    ls.some((l) => l.speed === 'instant');
  const cond = ls.length > 0 && ls.every((l) => l.condition);
  const limits = [...new Set(ls.flatMap((l) => l.limits))].sort().join(',');
  const needs = [...new Set(ls.flatMap((l) => l.needs ?? []))].sort().join(',');
  return `${instant}|${cond}|${limits}|${needs}`;
}

export interface WeakSpotPlan {
  spot: WeakSpot;
  /** Pairs per role group over both halves. */
  groups: Record<string, number>;
  accept: (a: CardRecord, b: CardRecord) => boolean;
  close?: (a: CardRecord, b: CardRecord) => boolean;
  opener?: (c: CardRecord) => boolean;
}

/**
 * The weak spots' draws. Creature against spell: 60 over the roles both fill,
 * about in proportion to the main set (cheap interaction holds no creature).
 * X spells: 30 over the roles that hold them, by how many they hold (ramp
 * holds one). Removal terms: 30 pairs of one mana value and both creatures or
 * both not, whose removal differs in speed, condition, limits, or what it needs.
 */
export const WEAK_SPOTS: readonly WeakSpotPlan[] = [
  {
    spot: 'creature-spell',
    groups: { removal: 20, sweeper: 4, 'card-advantage': 14, 'card-flow': 10, ramp: 12 },
    accept: (a, b) => isCreature(a) !== isCreature(b),
  },
  {
    spot: 'x-spell',
    groups: { removal: 12, interaction: 8, 'card-advantage': 4, sweeper: 4, 'card-flow': 2 },
    accept: xPartner,
    close: xPartner,
    opener: (c) => xCount(c) > 0,
  },
  {
    spot: 'removal-terms',
    groups: { removal: 30 },
    accept: (a, b) => isCreature(a) === isCreature(b) && removalTerms(a) !== removalTerms(b),
    close: (a, b) => a.mv === b.mv,
  },
];

// ---- 17Lands games-in-hand win rates ----

export interface WinRateEntry {
  /** Set code, games with the card in the opening hand or drawn, and wins among them. */
  set: string;
  gih: number;
  gihWins: number;
  /** Games with the card in the deck, for the play rate. */
  deck: number;
}

export interface WinRatesFile {
  source: string;
  /** Per set: games and the mean games-in-hand win rate of its mono-colored commons, by color. */
  sets: Record<string, { games: number; colorBase: Record<string, number> }>;
  /** By oracle id: one entry per set the card was drafted in. */
  cards: Record<string, WinRateEntry[]>;
}

/** Sets with a 17Lands game data file in data/corpus/raw (npm run corpus:fetch -- --drafts ...). */
export function draftFiles(): { set: string; file: string }[] {
  if (!existsSync(CORPUS_RAW)) return [];
  return readdirSync(CORPUS_RAW)
    .map((f) => /^game_data_public\.([A-Z0-9]+)\.PremierDraft\.csv\.gz$/.exec(f))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ set: m[1]!, file: path.join(CORPUS_RAW, m[0]) }))
    .sort((a, b) => (a.set < b.set ? -1 : 1));
}

/** Games in hand and wins per card of one set's game data, keyed by oracle id. */
export async function readGameData(
  file: string,
  set: string,
  index: CardIndex,
): Promise<{ games: number; cards: Map<string, WinRateEntry> }> {
  const lines = createInterface({
    input: createReadStream(file).pipe(createGunzip()),
    crlfDelay: Infinity,
  });
  let header: string[] | undefined;
  let iWon = -1;
  let cols: { id: string; hand: number; drawn: number; deck: number }[] = [];
  let hand = new Uint32Array(0);
  let wins = new Uint32Array(0);
  let deck = new Uint32Array(0);
  let games = 0;
  for await (const line of lines) {
    if (!header) {
      header = splitCsvLine(line);
      iWon = header.indexOf('won');
      const at = new Map(header.map((h, i) => [h, i]));
      for (const h of header) {
        if (!h.startsWith('deck_')) continue;
        const name = h.slice(5);
        const id = index.find(name)?.id;
        const drawn = at.get(`drawn_${name}`);
        const open = at.get(`opening_hand_${name}`);
        if (!id || drawn === undefined || open === undefined) continue;
        cols.push({ id, hand: open, drawn, deck: at.get(h)! });
      }
      cols = cols.filter((c, i) => cols.findIndex((d) => d.id === c.id) === i);
      hand = new Uint32Array(cols.length);
      wins = new Uint32Array(cols.length);
      deck = new Uint32Array(cols.length);
      if (iWon < 0 || !cols.length) throw new Error(`${set}: unexpected columns in the game data`);
      continue;
    }
    // Data rows hold no quoted fields, so a plain split is safe and much faster.
    let f = line.split(',');
    if (f.length !== header.length) f = splitCsvLine(line);
    games++;
    const won = f[iWon] === 'True';
    for (let j = 0; j < cols.length; j++) {
      const c = cols[j]!;
      if (f[c.deck] !== '0') deck[j]!++;
      if (f[c.hand] !== '0' || f[c.drawn] !== '0') {
        hand[j]!++;
        if (won) wins[j]!++;
      }
    }
  }
  const cards = new Map<string, WinRateEntry>();
  cols.forEach((c, j) =>
    cards.set(c.id, { set, gih: hand[j]!, gihWins: wins[j]!, deck: deck[j]! }),
  );
  return { games, cards };
}

/** A card's color class for the color baseline: one color, or "multi" / "colorless". */
export function colorClass(card: CardRecord): string {
  if (card.colors.length === 1) return card.colors[0]!;
  return card.colors.length ? 'multi' : 'colorless';
}

/** Least games in hand for a card's win rate in a set to count. */
export const MIN_GIH = 1500;

/**
 * The card's games-in-hand win rate in a set, less its color's baseline there,
 * so a card is not rated up for sitting in the format's best color.
 */
export function adjustedWinRate(
  file: WinRatesFile,
  card: CardRecord,
  e: WinRateEntry,
): number | undefined {
  if (e.gih < MIN_GIH) return undefined;
  const base = file.sets[e.set]?.colorBase;
  if (!base) return undefined;
  const cls = colorClass(card);
  const ref =
    cls === 'multi'
      ? card.colors.reduce((s, c) => s + (base[c] ?? 0), 0) / card.colors.length
      : (base[cls] ?? base['all'] ?? 0);
  return e.gihWins / e.gih - ref;
}

/** Disjoint seeded pairs within each set and group: each card once, so pairs are independent. */
export interface WinRatePair {
  set: string;
  group: string;
  half: Half;
  a: CardRecord;
  b: CardRecord;
  /** Adjusted win rate of a less b. */
  diff: number;
}

/** Pairs whose win rates differ by less than this say nothing beyond noise. */
export const MIN_DIFF = 0.015;

export function winRatePairs(
  file: WinRatesFile,
  pool: readonly Member[],
  seed: string,
): WinRatePair[] {
  const out: WinRatePair[] = [];
  for (const set of Object.keys(file.sets).sort()) {
    for (const group of GROUPS) {
      for (const half of ['design', 'held-out'] as Half[]) {
        const cards: { card: CardRecord; wr: number }[] = [];
        for (const m of pool) {
          if (!m.groups.includes(group.id) || halfOf(m.card.id) !== half) continue;
          const e = file.cards[m.card.id]?.find((x) => x.set === set);
          const wr = e && adjustedWinRate(file, m.card, e);
          if (wr !== undefined) cards.push({ card: m.card, wr });
        }
        cards.sort((x, y) => (x.card.id < y.card.id ? -1 : 1));
        const rand = rng(hash32(`${seed}:${set}:${group.id}:${half}`));
        const left = [...cards];
        // Fisher-Yates, then greedy partners: each card in one pair at most.
        for (let i = left.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [left[i], left[j]] = [left[j]!, left[i]!];
        }
        const used = new Set<number>();
        for (let i = 0; i < left.length; i++) {
          if (used.has(i)) continue;
          const a = left[i]!;
          const shareOk = (b: CardRecord) =>
            !group.share ||
            [...labelSet(a.card)].some((l) => group.share!.includes(l) && labelSet(b).has(l));
          let k = -1;
          for (let j = i + 1; j < left.length; j++)
            if (!used.has(j) && closeMv(a.card, left[j]!.card) && shareOk(left[j]!.card)) {
              k = j;
              break;
            }
          if (k < 0) continue;
          used.add(i).add(k);
          const b = left[k]!;
          if (Math.abs(a.wr - b.wr) < MIN_DIFF) continue;
          out.push({ set, group: group.id, half, a: a.card, b: b.card, diff: a.wr - b.wr });
        }
      }
    }
  }
  return out;
}
