// Roles over the labeller's reading (roles.ts): real cards read by the labeller
// as the pack carries them, against the roles in config/roles.json; the
// fallbacks to tags for a card not read whole and for a pack without the
// reading; and the data version a labelled pack records.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import type { RoleDef } from '../src/config.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { cardWants } from '../src/labeller/wants.ts';
import { cardMatches } from '../src/matchers.ts';
import { CardIndex } from '../src/pack.ts';
import { encodeReading } from '../src/reading.ts';
import { cardHasRole, cardIsRead, cardRoleIds, labelClauseMatches } from '../src/roles.ts';
import type { CardRecord, DataPack } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { LABEL_CARD } from './label-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const HEADER = { grammar: '4', labels: '1', wants: '1' };

function readingOf(card: CardRecord): CardRecord {
  const e = cardEffects(card, GRAMMAR);
  return {
    ...card,
    ...encodeReading(cardLabels(e, RULES, card), cardWants(card, e, GRAMMAR), fullyRead(e)),
  };
}

function pack(cards: CardRecord[], labelled: boolean): DataPack {
  return {
    schema: 2,
    version: '2026-12-21',
    builtAt: '2026-12-21T00:00:00Z',
    cardCount: cards.length,
    cards,
    ...(labelled ? { labeller: HEADER } : {}),
  };
}

/** The fixture cards read by the labeller, in a pack whose index marks them read. */
function readCards(...names: string[]): CardRecord[] {
  const cards = names.map((n) => readingOf(LABEL_CARD[n]!));
  new CardIndex(pack(cards, true));
  return cards;
}

const role = (id: string): RoleDef => CONFIG.roles.roles.find((r) => r.id === id)!;
const SPELL_ROLES = ['removal', 'sweeper', 'cardAdvantage', 'cheapInteraction', 'ramp'];

describe('roles on the labeller reading', () => {
  it('gives each spell role by its label clauses, not by the tags', () => {
    const want: Record<string, string[]> = {
      Murder: ['removal'],
      'Doom Blade': ['removal', 'cheapInteraction'],
      'Journey to Nowhere': ['removal', 'cheapInteraction'],
      Pacifism: ['removal', 'cheapInteraction'],
      'Prey Upon': ['removal', 'cheapInteraction'],
      // Tempo, and a color hoser: answers, but no removal.
      Unsummon: ['cheapInteraction'],
      'Red Elemental Blast': [],
      'Wrath of God': ['sweeper'],
      Pyroclasm: ['sweeper'],
      Divination: ['cardAdvantage'],
      Gravedigger: ['cardAdvantage'],
      // A cantrip and a looter move cards without gaining any.
      Opt: [],
      'Merfolk Looter': [],
      'Llanowar Elves': ['ramp'],
      'Wild Growth': ['ramp'],
      // A ritual is not lasting mana.
      'Dark Ritual': [],
      'Giant Growth': ['cheapInteraction'],
    };
    const cards = readCards(...Object.keys(want));
    for (const card of cards) {
      expect(cardIsRead(card), card.name).toBe(true);
      const got = SPELL_ROLES.filter((id) => cardHasRole(card, role(id)));
      expect(got, card.name).toEqual(want[card.name]);
    }
  });

  it('moves the cards the tags and the labels disagree on', () => {
    const [unsummon, opt, reb] = readCards('Unsummon', 'Opt', 'Red Elemental Blast');
    // The tags call a bounce removal, a cantrip card advantage, and a hoser cheap interaction.
    expect(cardMatches(unsummon!, role('removal').match)).toBe(true);
    expect(cardMatches(opt!, role('cardAdvantage').match)).toBe(true);
    expect(cardMatches(reb!, role('cheapInteraction').match)).toBe(true);
    expect(cardHasRole(unsummon!, role('removal'))).toBe(false);
    expect(cardHasRole(opt!, role('cardAdvantage'))).toBe(false);
    expect(cardHasRole(reb!, role('cheapInteraction'))).toBe(false);
  });

  it('reads the mana value a deck can pay for a role with a mana value limit', () => {
    const [blade] = readCards('Doom Blade');
    expect(cardHasRole(blade!, role('cheapInteraction'))).toBe(true);
    expect(cardHasRole(blade!, role('cheapInteraction'), 3)).toBe(false);
  });

  it('reads a role with no label clauses from its tags', () => {
    const cards = readCards('Llanowar Elves', 'Mulldrifter', 'Wrath of God');
    for (const id of ['earlyCreature', 'finisher', 'commanderFinisher', 'evasiveThreat'])
      for (const card of cards)
        expect(cardHasRole(card, role(id)), `${card.name} ${id}`).toBe(
          cardMatches(card, role(id).match),
        );
  });
});

describe('a card the labeller did not read whole', () => {
  it('keeps what its labels give and takes the tags for the rest', () => {
    const [opt, murder] = readCards('Opt', 'Murder');
    // Opt's cantrip is card advantage by its tags only; Murder's removal is in its labels.
    const unreadOpt = { ...opt!, unread: 1 };
    const unreadMurder = { ...murder!, unread: 1, tags: [] };
    new CardIndex(pack([unreadOpt, unreadMurder], true));
    expect(cardHasRole(unreadOpt, role('cardAdvantage'))).toBe(true);
    expect(cardHasRole(unreadMurder, role('removal'))).toBe(true);
  });

  it('falls back only for an unread effect sentence, not an unread want', () => {
    const [opt] = readCards('Opt');
    const wantUnread = { ...opt!, unread: 2 };
    new CardIndex(pack([wantUnread], true));
    expect(cardHasRole(wantUnread, role('cardAdvantage'))).toBe(false);
  });

  it('has no role from its tags when it was read whole and no label gives it', () => {
    const [opt] = readCards('Opt');
    expect(opt!.unread).toBeUndefined();
    expect(cardHasRole(opt!, role('cardAdvantage'))).toBe(false);
  });
});

describe('a pack without the reading', () => {
  it('reads every role from its tags, as before labels existed', () => {
    const cards = Object.values(LABEL_CARD).map((c) => ({ ...c }));
    new CardIndex(pack(cards, false));
    for (const card of cards) {
      expect(cardIsRead(card)).toBe(false);
      expect(cardRoleIds(card, CONFIG)).toEqual(
        CONFIG.roles.roles.filter((r) => cardMatches(card, r.match)).map((r) => r.id),
      );
    }
  });

  it('ignores labels on a card whose pack has no labeller header', () => {
    const opt = readingOf(LABEL_CARD['Opt']!);
    new CardIndex(pack([opt], false));
    expect(cardHasRole(opt, role('cardAdvantage'))).toBe(true);
  });
});

describe('label clauses', () => {
  const [looter, ...rest] = readCards('Merfolk Looter', 'Overrun', 'Wrath of God');
  const [overrun, wrath] = rest;

  it('match the card fields and one label with every label field', () => {
    expect(labelClauseMatches(wrath!, { anyLabels: ['sweeper'], sides: ['both'] })).toBe(true);
    expect(labelClauseMatches(wrath!, { anyLabels: ['sweeper'], sides: ['opponents'] })).toBe(
      false,
    );
    expect(labelClauseMatches(wrath!, { anyLabels: ['sweeper'], maxMv: 3 })).toBe(false);
    expect(labelClauseMatches(looter!, { anyLabels: ['card-flow'], repeatable: true })).toBe(true);
    expect(labelClauseMatches(looter!, { anyLabels: ['card-flow'], speeds: ['sorcery'] })).toBe(
      false,
    );
  });

  it('read another label of the same ability with sameAbility and notSameAbility', () => {
    const pump = { anyLabels: ['pump'], kinds: ['stats'], scopes: ['all' as const] };
    const keyword = { anyLabels: ['pump'], kinds: ['keyword'] };
    expect(labelClauseMatches(overrun!, { ...pump, sameAbility: keyword })).toBe(true);
    expect(labelClauseMatches(overrun!, { ...pump, notSameAbility: keyword })).toBe(false);
  });
});

describe('the data version', () => {
  it('joins the labeller versions for a labelled pack, and stays as it was otherwise', () => {
    const cards = [{ ...LABEL_CARD['Murder']! }];
    expect(new CardIndex(pack(cards, true)).dataVersion).toBe('2026-12-21.s2.l4-1-1');
    expect(new CardIndex(pack(cards, false)).dataVersion).toBe('2026-12-21.s2');
    expect(new CardIndex({ ...pack(cards, false), schema: 1 }).dataVersion).toBe('2026-12-21');
  });
});
