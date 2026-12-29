import { describe, expect, it } from 'vitest';
import type { DraftEvent } from '../src/judge/events.ts';
import { openEvents } from '../src/judge/events.ts';
import { mark, pickBy } from '../src/judge/examine.ts';
import { matchPairs } from '../src/judge/exams.ts';
import { fitLogit } from '../src/judge/logit.ts';
import { half } from '../src/judge/split.ts';
import { ranks, spearman, wilson } from '../src/judge/stats.ts';

const event = (i: number, wins: number, over: Partial<DraftEvent> = {}): DraftEvent => ({
  id: `e${i}`,
  set: 'AAA',
  time: `2026-01-01 00:00:${String(i).padStart(2, '0')}`,
  rank: 'gold',
  skill: 0.56,
  wins,
  losses: wins === 7 ? 1 : 3,
  cards: [],
  ...over,
});

describe('judge exams', () => {
  it('pairs 7 wins with 0 or 1 at the same rank and win rate, each event once', () => {
    const events = [
      event(0, 7),
      event(1, 0),
      event(2, 7),
      event(3, 1, { rank: 'mythic' }),
      event(4, 3),
      event(5, 1),
      event(6, 7, { skill: 0.6 }),
    ];
    const pairs = matchPairs('AAA', events);
    expect(pairs.length).toBeGreaterThan(0);
    const used = pairs.flatMap((p) => [p.better.id, p.worse.id]);
    expect(new Set(used).size).toBe(used.length);
    for (const { better, worse } of pairs) {
      expect(better.wins).toBe(7);
      expect(worse.wins).toBeLessThanOrEqual(1);
      expect([worse.rank, worse.skill]).toEqual([better.rank, better.skill]);
    }
  });

  it('keeps the sealed sets shut outside the exam maker', async () => {
    await expect(openEvents('HOB', undefined as never)).rejects.toThrow(/sealed/);
  });

  it('splits decks by a fixed hash', () => {
    const sides = Array.from({ length: 400 }, (_, i) => half(`precon:${i}`));
    expect(half('precon:7')).toBe(half('precon:7'));
    const design = sides.filter((s) => s === 'design').length;
    expect(design).toBeGreaterThan(150);
    expect(design).toBeLessThan(250);
  });

  it('marks ties and gaps as half', () => {
    expect([mark('a', 'a'), mark('b', 'a'), mark('tie', 'a'), mark(undefined, 'a')]).toEqual([
      1, 0, 0.5, 0.5,
    ]);
    const deck = (count: number) => ({ cards: [{ name: 'x', id: 'x', count }] });
    const pair = { id: 'p', kind: 'plain' as const, size: 40, a: deck(1), b: deck(2) };
    const count = (d: { cards: { count: number }[] }) => d.cards[0]!.count;
    expect(pickBy([pair], count)).toEqual({ p: 'b' });
  });
});

describe('judge statistics', () => {
  it('fits the log-odds behind win counts', () => {
    // 80% with the trait, 50% without.
    const rows = [
      { cols: [0], vals: [1], wins: 800, losses: 200 },
      { cols: [0], vals: [0], wins: 500, losses: 500 },
    ];
    const [w, base] = fitLogit(
      2,
      (i) => rows[i]!,
      1,
      () => 1e-9,
    );
    expect(w).toBeCloseTo(Math.log(4), 3);
    expect(base).toBeCloseTo(0, 3);
  });

  it('knows its intervals and ranks', () => {
    const [lo, hi] = wilson(50, 100);
    expect(lo).toBeCloseTo(0.404, 3);
    expect(hi).toBeCloseTo(0.596, 3);
    expect(ranks([3, 1, 3])).toEqual([2.5, 1, 2.5]);
    expect(spearman([1, 2, 3], [10, 20, 30])).toBeCloseTo(1);
  });
});
