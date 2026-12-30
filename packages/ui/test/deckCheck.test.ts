// The deck check of the deck view: findings for a deck, and the line shown when there are none.

import { describe, expect, it, vi } from 'vitest';
import { buildDeck, CardIndex, type Deck, type DeckSize } from '@bulk-brew/core';
import { CONFIG, CONFIG_PROBLEMS, JUDGE } from '../src/data/config.ts';
import { deckFindings, nothingFoundLine } from '../src/data/deckCheck.ts';
import { bigPool, CONFIG_BUNDLE, PACK, SETTINGS } from '../../core/test/builder-fixtures.ts';

const index = new CardIndex(PACK);
const { deck } = buildDeck(
  { size: 40, colors: ['W'], settings: SETTINGS },
  bigPool(),
  index,
  CONFIG_BUNDLE,
);
const ids = (d: Deck) => deckFindings(d, index, CONFIG)?.map((f) => f.id);

describe('the deck check', () => {
  it('reads the shipped judge file, which decks do not record', () => {
    expect(CONFIG_PROBLEMS).toEqual([]);
    expect(Object.keys(CONFIG)).not.toContain('judge');
  });

  it('follows an edit of the deck', () => {
    expect(ids(deck)).not.toContain('deck-size');
    const lands = Object.values(deck.basics).reduce((a, b) => a + b, 0);
    const fewer = { ...deck, basics: { W: lands - 5 } };
    expect(ids(fewer)).toEqual(expect.arrayContaining(['deck-size', 'few-lands']));
    // The worst kind comes first.
    expect(ids(fewer)![0]).toBe('deck-size');
  });

  it('says nothing about a deck with a card the card data lacks', () => {
    const gone = { ...deck, cards: [...deck.cards, { cardId: 'no-such-card', qty: 1 }] };
    expect(deckFindings(gone as Deck, index, CONFIG)).toBeUndefined();
    expect(deckFindings({ ...deck, commander: 'no-such-card' }, index, CONFIG)).toBeUndefined();
  });

  it('reads an old, unfinished, or empty deck without failing', () => {
    const { explanation: _, colors: __, ...old } = deck;
    expect(deckFindings(old, index, CONFIG)).toEqual(deckFindings(deck, index, CONFIG));
    for (const size of [100, 60, 40, 20] as DeckSize[]) {
      const warn = vi.spyOn(console, 'warn');
      expect(ids({ ...deck, size, cards: [], basics: {} })).toContain('deck-size');
      expect(ids({ ...deck, size, cards: deck.cards.slice(0, 1) })).toContain('deck-size');
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    }
  });

  it('says what was looked at when nothing was found, and only that', () => {
    expect(nothingFoundLine(60)).toBe(
      'Checked the deck rules, land count, colors, costs, and cards that need others: nothing to point out. This does not rate the deck.',
    );
    // The colors are not checked at 20, nor cards that need others at 100.
    expect(JUDGE.checks.colors).not.toContain(20);
    expect(nothingFoundLine(20)).not.toMatch(/colors/);
    expect(nothingFoundLine(100)).not.toMatch(/need others/);
  });
});
