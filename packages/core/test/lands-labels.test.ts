// Land rules over the labeller's reading (landRules.labels): the land count's
// cheap mana sources on labels for a labelled pack, on tags for a pack without
// the reading and for a card the labeller did not read whole; and the config
// checks on the block.

import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { validateConfig, type BulkBrewConfig } from '../src/config.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import { manaSourceOf } from '../src/lands.ts';
import { manaSourceKind } from '../src/matchers.ts';
import { CardIndex } from '../src/pack.ts';
import { encodeReadings, placedWants, READING_FORM } from '../src/reading.ts';
import type { CardRecord, DataPack } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { LABEL_CARD } from './label-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const HEADER = { form: READING_FORM, grammar: '4', labels: '1', wants: '1' };
const NAMES = [
  'Llanowar Elves',
  'Mind Stone',
  'Rampant Growth',
  'Wild Growth',
  'Dark Ritual',
  'Awakening Zone',
];

/** The fixture cards as a pack holds them: read by the labeller when `labelled`, tied to their pack's tables. */
function cardsIn(labelled: boolean, unread: string[] = []): Map<string, CardRecord> {
  const cards = NAMES.map((n) => LABEL_CARD[n]!);
  const enc = encodeReadings(
    cards.map((card) => {
      const e = cardEffects(card, GRAMMAR);
      return {
        labels: cardLabels(e, RULES, card),
        wants: placedWants(readWants(card, e, GRAMMAR)),
        // A card left unread whole keeps its labels but takes the tags' credit too.
        effectsRead: fullyRead(e) && !unread.includes(card.name),
      };
    }),
  );
  const out = cards.map((c, i) => (labelled ? { ...c, ...enc.cards[i] } : { ...c }));
  const pack: DataPack = {
    schema: 2,
    version: '2026-12-21',
    builtAt: '2026-12-21T00:00:00Z',
    cardCount: out.length,
    cards: out,
    ...(labelled ? { reading: HEADER, labelTable: enc.labelTable, wantTable: enc.wantTable } : {}),
  };
  new CardIndex(pack);
  return new Map(out.map((c) => [c.name, c]));
}

const kinds = (cards: Map<string, CardRecord>, config: BulkBrewConfig = CONFIG) =>
  Object.fromEntries(NAMES.map((n) => [n, manaSourceOf(cards.get(n)!, config) ?? null]));

describe('land rules on the labeller reading', () => {
  it('credits lasting mana on labels, and no ritual or mana token', () => {
    expect(kinds(cardsIn(true))).toEqual({
      'Llanowar Elves': 'dork',
      'Mind Stone': 'rock',
      'Rampant Growth': 'landRamp',
      // An Aura on a land that adds mana is lasting mana; a ritual is not.
      'Wild Growth': 'rock',
      'Dark Ritual': null,
      // Eldrazi Spawn sacrificed for mana once each: a credit on tags, none on labels.
      'Awakening Zone': null,
    });
  });

  it('reads the tags on a pack without the reading and without the clauses', () => {
    const tags = Object.fromEntries(NAMES.map((n) => [n, manaSourceKind(LABEL_CARD[n]!) ?? null]));
    expect(kinds(cardsIn(false))).toEqual(tags);
    const { labels: _l, ...landRules } = CONFIG.landRules;
    expect(kinds(cardsIn(true), { ...CONFIG, landRules })).toEqual(tags);
  });

  it('keeps the tags for a card the labeller did not read whole', () => {
    const card = cardsIn(true, ['Awakening Zone']).get('Awakening Zone')!;
    expect(manaSourceOf(card, CONFIG)).toBe('rock');
  });

  it('flags a labels block that does not fit the land rules', () => {
    const bad: BulkBrewConfig = {
      ...CONFIG,
      landRules: {
        ...CONFIG.landRules,
        labels: {
          manaSource: { land: [] } as never,
          plan: { nope: [{ anyLabels: ['mill'] }], graveyard: [{ anyTags: ['x'] } as never] },
        },
      },
    };
    const problems = validateConfig(bad).join('\n');
    expect(problems).toMatch(/landRules\.labels\.manaSource: needs "land" and "mana"/);
    expect(problems).toMatch(/landRules\.labels\.manaSource\.land: must be a non-empty list/);
    expect(problems).toMatch(/landRules\.labels\.plan\.nope: no such style in mono\.planTags/);
    expect(problems).toMatch(/"anyTags" reads tags; a label clause may not/);
  });
});
