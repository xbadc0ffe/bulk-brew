// Want clauses: label clauses that read what a card rewards (its wants),
// as display tags use them (config/README.md, "Want clauses").

import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { checkLabelMatcher, type LabelClause, type WantClause } from '../src/config.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import { CardIndex } from '../src/pack.ts';
import { encodeReadings, placedWants, READING_FORM } from '../src/reading.ts';
import { cardMeets, labelClauseMatches } from '../src/roles.ts';
import type { CardRecord } from '../src/types.ts';
import { WANT_CARD } from './wants-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);

/** The fixture cards read by the labeller and encoded into one labelled pack, by name. */
function readCards(names: string[], unread: Record<string, number> = {}): Map<string, CardRecord> {
  const cards = names.map((n) => WANT_CARD[n]!);
  const enc = encodeReadings(
    cards.map((card) => {
      const e = cardEffects(card, GRAMMAR);
      return {
        labels: cardLabels(e, RULES, card),
        wants: placedWants(readWants(card, e, GRAMMAR)),
        effectsRead: fullyRead(e),
      };
    }),
  );
  const out = cards.map((c, i) => ({ ...c, ...enc.cards[i], unread: unread[c.name] ?? 0 }));
  new CardIndex({
    schema: 2,
    version: '2026-12-21',
    builtAt: '2026-12-21T00:00:00Z',
    cardCount: out.length,
    cards: out,
    reading: { form: READING_FORM, grammar: '4', labels: '1', wants: '1' },
    labelTable: enc.labelTable,
    wantTable: enc.wantTable,
  });
  return new Map(out.map((c) => [c.name, c]));
}

const NAMES = [
  'Zulaport Cutthroat',
  'Blood Artist',
  'Viscera Seer',
  'Young Pyromancer',
  'Gravedigger',
  'Pack Rat',
  'Fleshbag Marauder',
  'Sram, Senior Edificer',
  'Megrim',
];
const CARDS = readCards(NAMES);

/** The fixture names that meet a clause with this want. */
const meeting = (want: WantClause, extra: Omit<LabelClause, 'want'> = {}) =>
  NAMES.filter((n) => labelClauseMatches(CARDS.get(n)!, { ...extra, want }));

describe('want clauses', () => {
  it('match a want by its event or state and its object', () => {
    expect(meeting({ events: ['dies'], kinds: ['creature'] })).toEqual([
      'Zulaport Cutthroat',
      'Blood Artist',
    ]);
    expect(meeting({ states: ['graveyard'] })).toEqual(['Gravedigger']);
    expect(meeting({ spends: ['sacrifice'] })).toEqual(['Viscera Seer']);
  });

  it('leave out a want the card meets by itself, unless self is set', () => {
    // "When this creature enters" and "Rats you control" (Pack Rat is one) reward nothing else.
    expect(meeting({ events: ['enters'] })).toEqual([]);
    expect(meeting({ states: ['control'], subtypes: ['Rat'] })).toEqual([]);
    expect(meeting({ events: ['enters'], self: true })).toEqual([
      'Gravedigger',
      'Fleshbag Marauder',
    ]);
    expect(meeting({ states: ['control'], subtypes: ['Rat'], self: true })).toEqual(['Pack Rat']);
  });

  it('leave out a want only the opponents meet, unless opponents is set', () => {
    expect(meeting({ events: ['discard'] })).toEqual([]);
    expect(meeting({ events: ['discard'], opponents: true })).toEqual(['Megrim']);
  });

  it('read who, strength, and limits', () => {
    // Zulaport Cutthroat counts your creatures; Blood Artist counts any player's.
    expect(meeting({ events: ['dies'], who: ['you'] })).toEqual(['Zulaport Cutthroat']);
    expect(meeting({ events: ['dies'], strengths: ['needs'] })).toEqual([]);
    expect(meeting({ events: ['dies'], limits: ['^another$'] })).toEqual([
      'Zulaport Cutthroat',
      'Blood Artist',
    ]);
    expect(meeting({ events: ['dies'], notLimits: ['^another$'] })).toEqual([]);
  });

  it('need the object to be what the clause names whichever way it is met', () => {
    // "An instant or sorcery spell" is no instant alone; "an Aura, Equipment, or Vehicle" no Aura alone.
    expect(meeting({ events: ['cast'], types: ['instant'] })).toEqual([]);
    expect(meeting({ events: ['cast'], types: ['instant', 'sorcery'] })).toEqual([
      'Young Pyromancer',
    ]);
    expect(meeting({ events: ['cast'], subtypes: ['Aura'] })).toEqual([]);
    expect(meeting({ events: ['cast'], subtypes: ['Aura', 'Equipment', 'Vehicle'] })).toEqual([
      'Sram, Senior Edificer',
    ]);
  });

  it('hold together with the card fields of the same clause', () => {
    expect(meeting({ events: ['dies'] }, { typeLineAny: ['Vampire'] })).toEqual(['Blood Artist']);
  });

  it('fall back on the tag matcher for a card whose wants were not read whole', () => {
    const cards = readCards(['Blood Artist', 'Fleshbag Marauder'], { 'Blood Artist': 2 });
    const artist = cards.get('Blood Artist')!;
    const marauder = { ...cards.get('Fleshbag Marauder')!, tags: ['sacrifice-outlet'] };
    const match = [{ anyTags: ['sacrifice-outlet'] }];
    const wants: LabelClause[] = [{ want: { events: ['sacrifice'] } }];
    // Fleshbag Marauder was read whole: its wants hold no sacrifice, so the tag does not count.
    expect(cardMeets(marauder, match, wants)).toBe(false);
    // Blood Artist's wants were not read whole, so its tag counts; label-only clauses do not fall back.
    expect(cardMeets({ ...artist, tags: ['sacrifice-outlet'] }, match, wants)).toBe(true);
    expect(
      cardMeets({ ...artist, tags: ['sacrifice-outlet'] }, match, [{ anyLabels: ['mill'] }]),
    ).toBe(false);
  });
});

describe('want clause validation', () => {
  const withWant = (want: unknown) => {
    const problems: string[] = [];
    checkLabelMatcher('labels', [{ want }], problems);
    return problems;
  };

  it('accepts a well-formed want clause', () => {
    expect(
      withWant({
        events: ['dies'],
        kinds: ['creature'],
        who: ['you', 'any'],
        strengths: ['needs', 'scales'],
        from: ['trigger'],
        limits: ['^another$'],
        self: false,
      }),
    ).toEqual([]);
  });

  it('names each problem', () => {
    const at = 'labels[0].want';
    expect(withWant({})).toEqual([expect.stringContaining(`${at}: needs a positive condition`)]);
    expect(withWant({ events: ['dies'], who: ['me'] })).toEqual([
      expect.stringContaining(`${at}.who`),
    ]);
    expect(withWant({ events: ['dies'], strengths: ['huge'] })).toEqual([
      expect.stringContaining(`${at}.strengths`),
    ]);
    expect(withWant({ events: ['dies'], limits: ['('] })).toEqual([
      expect.stringContaining(`${at}.limits`),
    ]);
    expect(withWant({ events: ['dies'], self: 'yes' })).toEqual([
      expect.stringContaining(`${at}.self`),
    ]);
    expect(withWant({ events: ['dies'], colour: ['W'] })).toEqual([
      expect.stringContaining('colour'),
    ]);
    expect(withWant({ events: [] })).toEqual([expect.stringContaining(`${at}.events`)]);
  });
});
