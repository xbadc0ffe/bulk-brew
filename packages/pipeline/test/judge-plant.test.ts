// The judge's exam: the halves, the planted flaws, and what counts as caught.
// Cards come from core's fixtures, so no data pack is needed.

import { describe, expect, it } from 'vitest';
import {
  CardIndex,
  isLandCard,
  type CardRecord,
  type Finding,
  type JudgeDeck,
} from '@bulk-brew/core';
import { JUDGE_CARD } from '../../core/test/judge-cards.ts';
import type { CorpusDeck } from '../src/corpus.ts';
import {
  caught,
  FLAWS,
  groupOf,
  interval,
  isExamDeck,
  leastSquares,
  loadJudge,
  plant,
  taggedAnswer,
  toJudgeDeck,
  type Sources,
} from '../src/judge/plant.ts';
import { PAYOFFS } from '../src/judge/payoffs.ts';
import { half } from '../src/judge/split.ts';

const card = (name: string): CardRecord => {
  const c = JUDGE_CARD[name];
  if (!c) throw new Error(`no fixture card ${name}`);
  return c;
};
const deck: JudgeDeck = {
  size: 60,
  cards: (
    [
      ['Mountain', 12],
      ['Swamp', 12],
      ['Raging Goblin', 16],
      ['Murder', 4],
      ['Lightning Bolt', 4],
      ['Faithless Looting', 4],
      ['Fireball', 4],
      ['Phyrexian Arena', 4],
    ] as const
  ).map(([name, qty]) => ({ card: card(name), qty })),
};
const sources = (): Sources => ({
  spells: new Map([['g', Object.values(JUDGE_CARD).filter((c) => !isLandCard(c))]]),
  illegal: { commander: [card('Black Lotus')], other: [card('Black Lotus')] },
  payoffs: [
    { card: card('Crucible of Fire'), setup: /Dragon/ },
    { card: card('Goblin Grenade'), setup: /Goblin/ },
  ],
  planted: new Map(),
});
const put = (flaw: string, d = deck, from = sources()) => plant(flaw, d, 'some-id', 'g', from);

const count = (d: JudgeDeck, test: (c: CardRecord) => boolean) =>
  d.cards.reduce((n, e) => n + (test(e.card) ? e.qty : 0), 0);
const added = (d: JudgeDeck) =>
  d.cards.flatMap((e) => {
    const had = deck.cards.find((o) => o.card === e.card)?.qty ?? 0;
    return e.qty > had ? [[e.card.name, e.qty - had] as const] : [];
  });

describe('the halves', () => {
  it('puts a deck in the same half every time, about as many in each', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `draft:FDN:${i}`);
    const design = ids.filter((id) => half(id) === 'design');
    expect(ids.filter((id) => half(id) === 'design')).toEqual(design);
    expect(design.length).toBeGreaterThan(900);
    expect(design.length).toBeLessThan(1100);
  });
});

describe('planted flaws', () => {
  it.each(FLAWS.map((f) => f.id))(
    '%s keeps the deck size, repeats itself, and spares the original',
    (id) => {
      const before = structuredClone(deck.cards.map((e) => e.qty));
      const one = put(id);
      expect(put(id)).toEqual(one);
      if (one) expect(count(one, () => true)).toBe(60);
      expect(deck.cards.map((e) => e.qty)).toEqual(before);
    },
  );

  it('moves three cards between lands and spells', () => {
    expect(count(put('lands-out')!, isLandCard)).toBe(21);
    expect(count(put('lands-in')!, isLandCard)).toBe(27);
  });

  it('adds two cards of one color the deck does not play', () => {
    const names = added(put('off-color')!);
    expect(names.reduce((n, [, q]) => n + q, 0)).toBe(2);
    for (const [name] of names) expect(['W', 'U', 'G']).toContain(card(name).colors.join(''));
  });

  it('adds an illegal card, or copies past the limit', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const d = plant('illegal', deck, id, 'g', sources())!;
      const tooMany = d.cards.some((e) => !isLandCard(e.card) && e.qty === 5);
      expect(tooMany || added(d).some(([name]) => name === 'Black Lotus')).toBe(true);
    }
  });

  it('plants only a payoff whose setup the deck lacks', () => {
    // The deck is full of Goblins, so only the Dragon card has nothing to work with.
    expect(added(put('payoff')!)).toEqual([['Crucible of Fire', 1]]);
    const from = sources();
    from.payoffs = from.payoffs.slice(1);
    expect(put('payoff', deck, from)).toBeUndefined();
  });

  it('takes out four answers and puts none back', () => {
    const d = put('answers')!;
    expect(count(deck, taggedAnswer) - count(d, taggedAnswer)).toBe(4);
    const none = { ...deck, cards: deck.cards.filter((e) => !taggedAnswer(e.card)) };
    expect(put('answers', none)).toBeUndefined();
  });

  it('has a setup written for every payoff, each named once', () => {
    expect(new Set(PAYOFFS.map((p) => p.name)).size).toBe(PAYOFFS.length);
    // A global pattern would remember its place between decks.
    for (const p of PAYOFFS) expect(p.setup.global).toBe(false);
  });
});

describe('the exam', () => {
  const finding = (id: Finding['id']): Finding => ({
    id,
    severity: 'weak',
    reason: '1',
    cards: [],
  });
  const flaw = FLAWS.find((f) => f.id === 'lands-out')!;

  it('counts a flaw as caught only by a fitting finding that is new', () => {
    expect(caught(flaw, [], [finding('few-lands')])).toBe(true);
    expect(caught(flaw, [finding('few-lands')], [finding('few-lands')])).toBe(false);
    expect(caught(flaw, [], [finding('needs')])).toBe(false);
    expect(caught(flaw, [], [finding('few-lands')], () => false)).toBe(false);
  });

  it('reads precons and seven-win drafts, and skips a deck with an unknown card', () => {
    const base = { name: 'x', size: 40, cards: [[card('Murder').id, 40]] };
    const d = (more: object) => ({ ...base, ...more }) as unknown as CorpusDeck;
    expect(isExamDeck(d({ id: 'precon:x', source: 'precon' }))).toBe(true);
    expect(isExamDeck(d({ id: 'draft:FDN:a:0', source: 'draft', wins: 7 }))).toBe(true);
    expect(isExamDeck(d({ id: 'draft:FDN:a:0', source: 'draft', wins: 6 }))).toBe(false);
    expect(groupOf(d({ id: 'draft:FDN:a:0', source: 'draft' }))).toBe('draft:FDN');
    const index = new CardIndex({
      schema: 2,
      version: '2026-12-21',
      builtAt: '2026-12-21T00:00:00Z',
      cardCount: 1,
      cards: [card('Murder')],
    });
    expect(toJudgeDeck(d({}), index)?.cards).toHaveLength(1);
    expect(toJudgeDeck(d({ cards: [['nope', 40]] }), index)).toBeUndefined();
  });

  it('fits a line and gives an interval that stays between 0 and 100', () => {
    const [a, b] = leastSquares(
      [
        [1, 0],
        [1, 1],
        [1, 2],
      ],
      [3, 5, 7],
    );
    expect(a).toBeCloseTo(3, 3);
    expect(b).toBeCloseTo(2, 3);
    expect(interval(0, 50)).toBe('0 to 7');
    expect(interval(50, 50)).toBe('93 to 100');
  });

  it('loads the shipped limits', () => {
    expect(loadJudge().version).toBe(1);
  });
});
