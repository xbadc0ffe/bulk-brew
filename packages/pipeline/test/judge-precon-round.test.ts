import { describe, expect, it } from 'vitest';
import { roundPairs, strengths } from '../src/judge/precon-round.ts';

const ids = Array.from({ length: 29 }, (_, i) => `d${i}`);

describe('the precon round', () => {
  it('gives every deck six different opponents', () => {
    const pairs = roundPairs(ids);
    expect(pairs).toHaveLength(87);
    expect(new Set(pairs.map((p) => [...p].sort().join())).size).toBe(87);
    for (const id of ids) expect(pairs.filter((p) => p.includes(id))).toHaveLength(6);
  });

  it('ranks by whom a deck beat, not only by how often', () => {
    const games = [
      ...[1, 2, 3].map((n) => ({ a: 'top', b: `weak${n}`, share: 1 })),
      ...[1, 2, 3].map((n) => ({ a: 'mid', b: `weak${n}`, share: 1 })),
      { a: 'top', b: 'mid', share: 1 },
    ];
    const s = strengths(games);
    expect(s.get('top')!).toBeGreaterThan(s.get('mid')!);
    expect(s.get('mid')!).toBeGreaterThan(s.get('weak1')!);
    expect(s.get('weak1')!).toBeCloseTo(s.get('weak2')!);
  });
});
