import { describe, expect, it } from 'vitest';
import type { CardRecord } from '@bulk-brew/core';
import { splitOf, type CorpusDeck } from '../src/corpus.ts';
import { hidden, knownCandidates, spellRecall } from '../src/review/known.ts';
import type { ReviewDeck } from '../src/review/version.ts';

const draft = (id: string, wins: number): CorpusDeck => ({
  id,
  source: 'draft',
  kind: 'Draft',
  name: id,
  size: 40,
  cards: [['a', 1]],
  wins,
  games: 9,
});

const deckOf = (cards: [string, number][], commander?: string): ReviewDeck['deck'] => ({
  name: '',
  archetype: 'none',
  ...(commander ? { commander } : {}),
  cards: cards.map(([id, qty]) => ({ id, name: id, qty })),
  basics: {},
});

describe('the known deck test', () => {
  it('keeps to its split and to winning drafts', () => {
    const decks = Array.from({ length: 60 }, (_, i) => draft(`draft:FDN:${i}`, i % 2 ? 7 : 3));
    const index = { get: () => undefined };
    const train = knownCandidates(decks, 40, 'train', index);
    const test = knownCandidates(decks, 40, 'test', index);
    expect(train.length + test.length).toBe(30);
    expect(train.length).toBeGreaterThan(0);
    expect(test.length).toBeGreaterThan(0);
    expect(train.every((d) => splitOf(d.id) === 'train' && d.wins === 7)).toBe(true);
  });

  it('takes only decks whose commander the builder supports', () => {
    const precon = (id: string, commander: string): CorpusDeck => ({
      id,
      source: 'precon',
      kind: 'Commander Deck',
      name: id,
      size: 100,
      commander: [commander],
      cards: [],
    });
    const cards: Record<string, Partial<CardRecord>> = {
      legend: { typeLine: 'Legendary Creature — Elf', types: ['creature'], identity: ['G'] },
      colorless: { typeLine: 'Legendary Creature — Golem', types: ['creature'], identity: [] },
      bear: { typeLine: 'Creature — Bear', types: ['creature'], identity: ['G'] },
    };
    const index = {
      get: (id: string) =>
        cards[id] &&
        ({ id, name: id, text: '', keywords: [], tags: [], ...cards[id] } as CardRecord),
    };
    const decks = ['legend', 'colorless', 'bear', 'gone'].map((c) => precon(`p:${c}`, c));
    expect(knownCandidates(decks, 100, 'all', index).map((d) => d.id)).toEqual(['p:legend']);
  });

  it('hides the whole deck and its commander in the noise', () => {
    const pool = hidden({ cards: [['b', 2]], commander: ['c'] }, [
      ['a', 1],
      ['b', 1],
    ]);
    expect(pool).toEqual([
      ['a', 1],
      ['b', 3],
      ['c', 1],
    ]);
  });

  it('counts recall in spell copies, commander and lands left out', () => {
    const known = deckOf(
      [
        ['boss', 1],
        ['bolt', 4],
        ['bear', 2],
        ['land', 3],
      ],
      'boss',
    );
    const ours = deckOf([
      ['boss', 1],
      ['bolt', 3],
      ['land', 3],
    ]);
    expect(spellRecall(known, ours, (id) => id !== 'land')).toBe(0.5);
  });
});
