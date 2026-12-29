// Today's judge, the blind panel, asked through the slim runner: its rubric
// and its pair packet, unchanged, so the two judges can sit the same exam.

import { COLORS, type CardIndex, type Color } from '@bulk-brew/core';
import { renderPairPacket } from '../review/packets.ts';
import type { ReviewDeck } from '../review/version.ts';
import { isBasic, isLand, resolveDeck, type JudgeDeck } from './ask-deck.ts';
import { ORDERS, type ExamPair, type JobContext, type Order } from './ask-jobs.ts';
import type { Question } from './ask-model.ts';
import { rubricSystem, type Size } from './ask-prompts.ts';

const BASIC: Record<string, Color> = {
  Plains: 'W',
  Island: 'U',
  Swamp: 'B',
  Mountain: 'R',
  Forest: 'G',
};

/** The deck in the panel's stored form, with no pool, version, or style. */
function reviewDeck(deck: JudgeDeck, size: Size, index: CardIndex): ReviewDeck {
  const { cards, commanders } = resolveDeck(deck, index);
  const seen = new Set(cards.filter((c) => !isLand(c.card)).flatMap((c) => c.card.colors));
  const colors = COLORS.filter((c) => seen.has(c));
  const basics: Partial<Record<Color, number>> = {};
  const list: ReviewDeck['deck']['cards'] = commanders.map((c) => ({
    id: c.id,
    name: c.name,
    qty: 1,
  }));
  for (const { card, count } of cards) {
    const color = isBasic(card) ? BASIC[card.name] : undefined;
    if (color) basics[color] = (basics[color] ?? 0) + count;
    else list.push({ id: card.id, name: card.name, qty: count });
  }
  return {
    version: '',
    pool: { id: '', source: '', hash: '' } as ReviewDeck['pool'],
    request: { size, colors, seed: 0 },
    deck: {
      name: '',
      archetype: '',
      colors,
      cards: list,
      basics,
      ...(commanders[0] ? { commander: commanders[0].id } : {}),
    },
    buildMs: 0,
    builtAt: '',
    dataVersion: '',
  };
}

export function rubricQuestions(
  pairs: readonly ExamPair[],
  index: CardIndex,
  ctx: JobContext,
  rubric: string,
  orders: readonly Order[] = ORDERS,
): Question[] {
  const system = rubricSystem(rubric);
  return pairs.flatMap((p) => {
    const deck = { a: reviewDeck(p.a, p.size, index), b: reviewDeck(p.b, p.size, index) };
    return orders.map((order) => ({
      id: `${p.id}-${order}`,
      system,
      user: renderPairPacket(
        'pair-1',
        order === 'ab' ? deck.a : deck.b,
        order === 'ab' ? deck.b : deck.a,
        index,
        undefined,
        { match: 'same-size' },
      ),
      effort: ctx.effort,
      about: { ask: 'rubric', pair: p.id, kind: p.kind, size: p.size, order, hidden: false },
    }));
  });
}
