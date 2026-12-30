import { describe, expect, it } from 'vitest';
import { sabotage } from '../src/judge/builds-exam.ts';

const card = (id: string, strength: number) => ({ id, strength });
// The pool's plan cards: a, b, c are in the deck, d to f are spare.
const PLAN = [card('a', 9), card('b', 7), card('c', 5), card('d', 1), card('e', 3), card('f', 2)];
const DECK = new Map([
  ['a', 1],
  ['b', 1],
  ['c', 1],
  ['removal', 1],
  ['Forest', 20],
]);

describe('the sabotaged build', () => {
  it('swaps the plan cards for the weakest the pool has, and touches nothing else', () => {
    const out = sabotage(DECK, PLAN, PLAN);
    expect([...out.keys()].sort()).toEqual(['Forest', 'd', 'e', 'f', 'removal']);
    expect(out.get('Forest')).toBe(20);
    expect(DECK.has('a')).toBe(true);
  });

  it('takes the strongest out first when the pool has too few to swap in', () => {
    const out = sabotage(DECK, PLAN.slice(0, 4), PLAN.slice(0, 4));
    expect([...out.keys()].sort()).toEqual(['Forest', 'b', 'c', 'd', 'removal']);
  });
});
