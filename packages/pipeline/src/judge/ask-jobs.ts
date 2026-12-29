// Turns decks into questions. Pure: no files, no model, no answers. Nothing in
// an answer key is known here; what the asker itself built (a trap, the
// commander taken out) is kept in `about`, which the model never sees.

import { COLORS, type CardRecord } from '@bulk-brew/core';
import { hash32, rng } from '../corpus.ts';
import {
  cardLine,
  isLand,
  openingHands,
  resolveDeck,
  showDeck,
  viewFor,
  type CardSource,
  type JudgeDeck,
  type NameView,
} from './ask-deck.ts';
import type { Answer, Effort, Question } from './ask-model.ts';
import {
  commanderSystem,
  commanderUser,
  CRITICS,
  criticSystem,
  criticUser,
  gradeSystem,
  gradeUser,
  pairSystem,
  pairUser,
  type PairShape,
  type Size,
} from './ask-prompts.ts';

export interface ExamPair {
  id: string;
  kind: string;
  size: Size;
  a: JudgeDeck;
  b: JudgeDeck;
}

/** Which names the model reads: all, none, none in every second pair, or none in the other pairs. */
export const NAMES = ['shown', 'hidden', 'half', 'other-half'] as const;
export type Names = (typeof NAMES)[number];
export const ORDERS = ['ab', 'ba'] as const;
export type Order = (typeof ORDERS)[number];

export interface JobContext {
  source: CardSource;
  /** Words before a dash that would give a hidden card away (ask-deck.ts). */
  flavor: ReadonlySet<string>;
  effort: Effort;
}

const hiddenAt = (names: Names, i: number) =>
  names === 'hidden' ||
  (names === 'half' && i % 2 === 1) ||
  (names === 'other-half' && i % 2 === 0);

function pairView(p: ExamPair, hide: boolean, ctx: JobContext): NameView {
  return viewFor([p.a, p.b], ctx.source, hide, p.id, ctx.flavor);
}

/** Every pair in both orders. `notes` holds the critics' findings by "pair id:side". */
export function pairQuestions(
  pairs: readonly ExamPair[],
  ctx: JobContext,
  opts: {
    shape: PairShape;
    names: Names;
    orders?: readonly Order[];
    notes?: ReadonlyMap<string, string>;
  },
): Question[] {
  return pairs.flatMap((p, i) => {
    const hidden = hiddenAt(opts.names, i);
    const view = pairView(p, hidden, ctx);
    const text = { a: showDeck(p.a, ctx.source, { view }), b: showDeck(p.b, ctx.source, { view }) };
    const note = (side: 'a' | 'b') => {
      const n = opts.notes!.get(`${p.id}:${side}`);
      if (n === undefined) throw new Error(`no critics' notes for ${p.id}, deck ${side}`);
      return n;
    };
    return (opts.orders ?? ORDERS).map((order) => {
      const [first, second] = order === 'ab' ? (['a', 'b'] as const) : (['b', 'a'] as const);
      return {
        id: `${p.id}-${order}`,
        system: pairSystem(p.size, opts.shape, !!opts.notes),
        user: pairUser(
          text[first],
          text[second],
          opts.notes ? { a: note(first), b: note(second) } : undefined,
        ),
        effort: ctx.effort,
        about: { ask: 'pair', pair: p.id, kind: p.kind, size: p.size, order, hidden },
      };
    });
  });
}

const HANDS = 3;
const DRAWS = 6;

/** Three critics for each deck of each pair, one deck per question. */
export function criticQuestions(
  pairs: readonly ExamPair[],
  ctx: JobContext,
  names: Names,
): Question[] {
  return pairs.flatMap((p, i) => {
    const hidden = hiddenAt(names, i);
    const view = pairView(p, hidden, ctx);
    return (['a', 'b'] as const).flatMap((side) => {
      const deck = p[side];
      const text = showDeck(deck, ctx.source, { view });
      return CRITICS.map((critic) => ({
        id: `${p.id}-${side}-${critic}`,
        system: criticSystem(p.size, critic),
        user: criticUser(
          text,
          critic === 'pilot'
            ? openingHands(deck, ctx.source, view, `${p.id}:${side}`, HANDS, DRAWS)
            : undefined,
        ),
        effort: ctx.effort,
        about: { ask: 'critic', critic, pair: p.id, side, size: p.size, hidden },
      }));
    });
  });
}

export interface Finding {
  finding: string;
  cards: string[];
  cost: string;
}

export function findingsOf(a: Pick<Answer, 'answer'>): Finding[] {
  const list = a.answer?.findings;
  if (!Array.isArray(list)) return [];
  return list.flatMap((f: unknown) => {
    const o = f as Partial<Finding> | null;
    if (typeof o?.finding !== 'string') return [];
    const cards = Array.isArray(o.cards) ? o.cards.filter((c) => typeof c === 'string') : [];
    return [{ finding: o.finding, cards, cost: String(o.cost ?? 'medium') }];
  });
}

/** The critics' findings per deck, as the pair question shows them. */
export function notesOf(answers: readonly Answer[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const critic of CRITICS)
    for (const a of answers) {
      if (a.about.critic !== critic) continue;
      const key = `${String(a.about.pair)}:${String(a.about.side)}`;
      const lines = findingsOf(a).map((f) => `- (${critic}, ${f.cost}) ${f.finding}`);
      out.set(key, [out.get(key), ...lines].filter((l) => l !== undefined).join('\n'));
    }
  return out;
}

export interface GradedDeck {
  id: string;
  deck: JudgeDeck;
  /** Test decks put beside it, for the neighbor test. */
  neighbors?: { name: string; deck: JudgeDeck }[];
}

/** One deck alone against the fixed shelf, `repeat` times. */
export function gradeQuestions(
  decks: readonly GradedDeck[],
  size: Size,
  shelf: readonly JudgeDeck[],
  ctx: JobContext,
  repeat: number,
): Question[] {
  const system = gradeSystem(
    size,
    shelf.map((d) => showDeck(d, ctx.source)),
  );
  return decks.flatMap(({ id, deck, neighbors }) => {
    const text = showDeck(deck, ctx.source);
    const ask = (name: string, neighbor?: JudgeDeck): Question => ({
      id: `${id}-${name}`,
      system,
      user: gradeUser(text, neighbor && showDeck(neighbor, ctx.source)),
      effort: ctx.effort,
      about: { ask: 'grade', deck: id, size, version: name },
    });
    return [
      ...Array.from({ length: repeat }, (_, i) => ask(`r${i + 1}`)),
      ...(neighbors ?? []).map((n) => ask(n.name, n.deck)),
    ];
  });
}

/** A deck against itself with each group of cards listed in another order. */
export function cloneQuestions(
  decks: readonly GradedDeck[],
  size: Size,
  ctx: JobContext,
  shape: PairShape,
): Question[] {
  return decks.map(({ id, deck }) => ({
    id: `${id}-clone`,
    system: pairSystem(size, shape),
    user: pairUser(
      showDeck(deck, ctx.source, { orderSeed: `${id}:1` }),
      showDeck(deck, ctx.source, { orderSeed: `${id}:2` }),
    ),
    effort: ctx.effort,
    about: { ask: 'clone', deck: id, size },
  }));
}

const isColorless = (c: CardRecord) => !c.colors.length;

/**
 * The deck with `swaps` of its cheapest spells replaced by rares and mythics of
 * five mana and up in its colors: each looks stronger alone, and together they
 * leave the deck unable to play its first turns.
 */
export function expensiveCopy(
  deck: JudgeDeck,
  source: CardSource,
  pool: readonly CardRecord[],
  swaps: number,
  seed: string,
): JudgeDeck {
  const { cards } = resolveDeck(deck, source);
  // Main colors only: a splash would make the swapped card uncastable, not costly.
  const spells = cards.filter((c) => !isLand(c.card));
  const copies = (list: typeof spells) => list.reduce((n, c) => n + c.count, 0);
  const colors = new Set(
    COLORS.filter(
      (x) => copies(spells.filter((c) => c.card.colors.includes(x))) >= copies(spells) / 5,
    ),
  );
  const held = new Set(cards.map((c) => c.card.id));
  const costly = pool.filter(
    (c) =>
      (c.rarity === 'rare' || c.rarity === 'mythic') &&
      c.mv >= 5 &&
      c.mv <= 7 &&
      !c.unset &&
      !isLand(c) &&
      !held.has(c.id) &&
      !isColorless(c) &&
      c.colors.every((x) => colors.has(x)) &&
      c.identity.every((x) => colors.has(x)),
  );
  const next = rng(hash32(`trap:${seed}`));
  const cheap = spells
    .filter((c) => c.card.mv <= 2)
    .flatMap((c) => Array.from({ length: c.count }, () => c.card))
    .sort((a, b) => a.mv - b.mv || (a.id < b.id ? -1 : 1))
    .slice(0, swaps);
  const count = new Map(deck.cards.map((c) => [c.id, { ...c }]));
  for (const c of cheap) {
    const out = count.get(c.id)!;
    if (--out.count === 0) count.delete(c.id);
    const [pick] = costly.splice(Math.floor(next() * costly.length), 1);
    if (!pick) throw new Error('not enough costly cards in these colors');
    count.set(pick.id, { id: pick.id, name: pick.name, count: 1 });
  }
  return { ...deck, cards: [...count.values()] };
}

/**
 * How alike two commanders are: the creature types and function tags they
 * share, each counting more the fewer commanders have it. It only picks
 * rivals; the model never sees it.
 */
export function likeness(pool: readonly CardRecord[]): (a: CardRecord, b: CardRecord) => number {
  const marks = (c: CardRecord) =>
    new Set([...c.tags, ...(c.typeLine.split('—')[1] ?? '').split(/[\s/]+/).filter(Boolean)]);
  const count = new Map<string, number>();
  for (const c of pool) for (const m of marks(c)) count.set(m, (count.get(m) ?? 0) + 1);
  return (a, b) => {
    const theirs = marks(b);
    let sum = 0;
    for (const m of marks(a))
      if (theirs.has(m)) sum += Math.log((pool.length + 1) / (count.get(m) ?? 1));
    return sum;
  };
}

/** Rivals of the real commander that share its types or theme; the rest are any of its colors. */
const HARD_RIVALS = 2;

/**
 * The deck without its commander beside five commanders of the same colors. A
 * deck whose colors have too few commanders is left out.
 */
export function commanderQuestions(
  decks: readonly GradedDeck[],
  commanders: readonly CardRecord[],
  ctx: JobContext,
  choices = 5,
  hide = false,
): Question[] {
  const alike = likeness(commanders);
  return decks.flatMap(({ id, deck }) => {
    const { cards, commanders: own } = resolveDeck(deck, ctx.source);
    if (own.length !== 1) throw new Error(`${id} needs exactly one commander`);
    const real = own[0]!;
    const key = (c: CardRecord) => [...c.identity].sort().join('');
    const held = new Set(cards.map((c) => c.card.id));
    const order = (salt: string) => (x: CardRecord, y: CardRecord) =>
      hash32(`${salt}:${id}:${x.id}`) - hash32(`${salt}:${id}:${y.id}`);
    const rivals = commanders.filter(
      (c) => c.id !== real.id && !held.has(c.id) && key(c) === key(real),
    );
    const hard = [...rivals]
      .sort((x, y) => alike(real, y) - alike(real, x) || order('other')(x, y))
      .slice(0, HARD_RIVALS);
    const others = [...hard, ...rivals.filter((c) => !hard.includes(c)).sort(order('other'))].slice(
      0,
      choices - 1,
    );
    if (others.length < choices - 1) return [];
    const list = [real, ...others].sort(order('seat'));
    const view = viewFor(
      [deck, { cards: others.map((c) => ({ id: c.id, name: c.name, count: 1 })) }],
      ctx.source,
      hide,
      id,
      ctx.flavor,
    );
    return [
      {
        id: `${id}-commander`,
        system: commanderSystem(choices),
        user: commanderUser(
          showDeck(deck, ctx.source, { view, hideCommander: true }),
          list.map((c) => cardLine(c, view)),
        ),
        effort: ctx.effort,
        about: {
          ask: 'commander',
          deck: id,
          hidden: hide,
          right: list.indexOf(real) + 1,
          hard: hard.map((c) => list.indexOf(c) + 1),
        },
      },
    ];
  });
}

export const deckSize = (d: JudgeDeck) => d.cards.reduce((n, c) => n + c.count, 0);
