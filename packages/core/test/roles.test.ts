// Roles over the labeller's reading (roles.ts): real cards read by the labeller
// as the pack carries them, against the roles in config/roles.json, and the
// card strength effects that read the same label clauses; the fallbacks to
// tags for a card not read whole and for a pack without the reading; and the
// data version a labelled pack records.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import type { RoleDef } from '../src/config.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import { cardMatches } from '../src/matchers.ts';
import { CardIndex } from '../src/pack.ts';
import { cardIsRead, encodeReadings, placedWants, READING_FORM } from '../src/reading.ts';
import { cardHasRole, cardRoleIds, labelClauseMatches, labelsMeeting } from '../src/roles.ts';
import { cardHasEffect, cardStrength } from '../src/strength.ts';
import type { CardRecord, DataPack, PackLabel } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { LABEL_CARD } from './label-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const HEADER = { form: READING_FORM, grammar: '4', labels: '1', wants: '1' };

/** Every fixture card read by the labeller and encoded once, as a pack holds them. */
const ENCODED = (() => {
  const cards = Object.values(LABEL_CARD);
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
  return {
    tables: { labelTable: enc.labelTable, wantTable: enc.wantTable },
    cards: new Map(cards.map((c, i) => [c.name, { ...c, ...enc.cards[i] }])),
  };
})();

/** A copy of the fixture card with its reading's references, read only once a labelled pack's index ties it to the tables. */
function readingOf(card: CardRecord): CardRecord {
  return { ...ENCODED.cards.get(card.name)! };
}

function pack(cards: CardRecord[], labelled: boolean): DataPack {
  return {
    schema: 2,
    version: '2026-12-21',
    builtAt: '2026-12-21T00:00:00Z',
    cardCount: cards.length,
    cards,
    ...(labelled ? { reading: HEADER, ...ENCODED.tables } : {}),
  };
}

/** The fixture cards read by the labeller, in a pack whose index marks them read. */
function readCards(...names: string[]): CardRecord[] {
  const cards = names.map((n) => readingOf(LABEL_CARD[n]!));
  new CardIndex(pack(cards, true));
  return cards;
}

/** A copy of the card read as having just these label entries, each with `a`, its ability, when not 0. */
function withLabels(card: CardRecord, entries: (PackLabel & { a?: number })[]): CardRecord {
  const L: number[] = [];
  let at = 0;
  entries.forEach(({ a = 0 }, i) => {
    if (a !== at) L.push(-a - 1);
    at = a;
    L.push(i);
  });
  const { W: _w, ...rest } = card;
  const out: CardRecord = { ...rest, L };
  const labelTable = entries.map(({ a: _a, ...e }) => e);
  new CardIndex({ ...pack([out], true), labelTable, wantTable: [] });
  return out;
}

const role = (id: string): RoleDef => CONFIG.roles.roles.find((r) => r.id === id)!;
/** The roles roles.json reads from labels; the others stay on tags (eval/roles-on-labels.md). */
const ON_LABELS = ['removal', 'sweeper', 'cardAdvantage', 'cardFlow', 'cheapInteraction', 'ramp'];

describe('roles on the labeller reading', () => {
  it('gives the roles on labels by their label clauses', () => {
    const want: Record<string, string[]> = {
      Murder: ['removal'],
      'Doom Blade': ['removal', 'cheapInteraction'],
      // A lock Aura, a fight, an edict, and taking control for good are removal.
      Pacifism: ['removal', 'cheapInteraction'],
      'Prey Upon': ['removal', 'cheapInteraction'],
      'Diabolic Edict': ['removal', 'cheapInteraction'],
      'Control Magic': ['removal'],
      // A lasting Aura that makes it a 1/1 with no abilities is removal; -2/-0 is not.
      Frogify: ['removal', 'cheapInteraction'],
      Despondency: ['cheapInteraction'],
      // A pinger used at will kills small creatures; one damage once does not.
      'Prodigal Pyromancer': ['removal'],
      'Mogg Fanatic': [],
      // Bounce is tempo: cheap interaction, not removal; a one-turn steal is neither.
      Unsummon: ['cheapInteraction'],
      'Act of Treason': [],
      // A hoser of one color earns no role.
      'Celestial Purge': [],
      'Wrath of God': ['sweeper'],
      Pyroclasm: ['sweeper'],
      // Overloaded bounce is tempo, not a sweeper.
      'Cyclonic Rift': ['cheapInteraction'],
      'Giant Growth': ['cheapInteraction'],
      Divination: ['cardAdvantage'],
      Gravedigger: ['cardAdvantage'],
      'Demonic Tutor': ['cardAdvantage'],
      // A cantrip and a looter move cards without gaining any: card flow.
      Opt: ['cardFlow'],
      'Merfolk Looter': ['cardFlow'],
      'Elvish Visionary': ['cardFlow'],
      'Llanowar Elves': ['ramp'],
      'Wild Growth': ['ramp'],
      'Rampant Growth': ['ramp'],
      // A ritual is not lasting mana.
      'Dark Ritual': [],
    };
    expect(CONFIG.roles.roles.filter((r) => r.labels).map((r) => r.id)).toEqual(ON_LABELS);
    const cards = readCards(...Object.keys(want));
    for (const card of cards) {
      expect(cardIsRead(card), card.name).toBe(true);
      const got = ON_LABELS.filter((id) => cardHasRole(card, role(id)));
      expect(got, card.name).toEqual(want[card.name]);
    }
  });

  it('moves the cards the tags and the labels disagree on', () => {
    const [opt, looter] = readCards('Opt', 'Merfolk Looter');
    // The tags call a cantrip and a looter card advantage.
    for (const card of [opt!, looter!]) {
      expect(cardMatches(card, role('cardAdvantage').match), card.name).toBe(true);
      expect(cardHasRole(card, role('cardAdvantage')), card.name).toBe(false);
      // Card flow, on tags, keeps them: a labelled pack's quotas ask for it instead.
      expect(cardHasRole(card, role('cardFlow')), card.name).toBe(true);
    }
    // The tags call bounce and a hoser removal; the labels do not.
    const [unsummon, purge] = readCards('Unsummon', 'Celestial Purge');
    for (const card of [unsummon!, purge!]) {
      expect(cardMatches(card, role('removal').match), card.name).toBe(true);
      expect(cardHasRole(card, role('removal')), card.name).toBe(false);
    }
  });

  it('reads the mana value a deck can pay for a role with a mana value limit', () => {
    const [growth] = readCards('Wild Growth');
    expect(cardHasRole(growth!, role('ramp'))).toBe(true);
    expect(cardHasRole(growth!, role('ramp'), 4)).toBe(false);
  });

  it('reads a role with no label clauses from its tags', () => {
    const cards = readCards(
      'Llanowar Elves',
      'Mulldrifter',
      'Wrath of God',
      'Unsummon',
      'Murder',
      'Opt',
      'Merfolk Looter',
    );
    for (const r of CONFIG.roles.roles.filter((x) => !x.labels))
      for (const card of cards)
        expect(cardHasRole(card, r), `${card.name} ${r.id}`).toBe(cardMatches(card, r.match));
  });
});

describe('a card the labeller did not read whole', () => {
  it('keeps what its labels give and takes the tags for the rest', () => {
    const [opt, divination] = readCards('Opt', 'Divination');
    // Opt's cantrip is card advantage by its tags only; Divination's is in its labels.
    const unreadOpt = { ...opt!, unread: 1 };
    const unreadDivination = { ...divination!, unread: 1, tags: [] };
    new CardIndex(pack([unreadOpt, unreadDivination], true));
    expect(cardHasRole(unreadOpt, role('cardAdvantage'))).toBe(true);
    expect(cardHasRole(unreadDivination, role('cardAdvantage'))).toBe(true);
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

  it('ignores the references on a card whose pack carries no reading', () => {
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

  it('read the cost mana, needs, condition, and face of a label', () => {
    const at = (l: Partial<PackLabel>): CardRecord =>
      withLabels(wrath!, [{ l: 'tempo', k: 'tap', f: 'ro', ...l }]);
    const tap = { anyLabels: ['tempo'] };
    // "{4}, {T}: Tap target creature" is no cheap tap; "{2}, {T}" is.
    expect(labelClauseMatches(at({ p: 'mt', c: 4 }), { ...tap, maxCostMana: 2 })).toBe(false);
    expect(labelClauseMatches(at({ p: 'mt', c: 2 }), { ...tap, maxCostMana: 2 })).toBe(true);
    expect(labelClauseMatches(at({}), { ...tap, maxCostMana: 0 })).toBe(true);
    expect(labelClauseMatches(at({ d: ['combat'] }), { ...tap, notNeeds: ['combat'] })).toBe(false);
    expect(labelClauseMatches(at({ f: 'roc' }), { ...tap, condition: false })).toBe(false);
    expect(labelClauseMatches(at({ f: 'ro' }), { ...tap, condition: false })).toBe(true);
    expect(labelClauseMatches(at({ e: 1 }), { ...tap, faces: [0] })).toBe(false);
    expect(labelClauseMatches(at({}), { ...tap, faces: [0] })).toBe(true);
  });

  it("read a label's way out and its cost in life", () => {
    const at = (l: Partial<PackLabel>): CardRecord =>
      withLabels(wrath!, [{ l: 'counterspell', o: ['spell'], f: 'o', ...l }]);
    const counter = { anyLabels: ['counterspell'] };
    // Counterspell has no way out, Mana Leak "unless its controller pays {3}", Condescend {X}.
    const hard = at({});
    const leak = at({ f: 'ow', y: 3 });
    const spike = at({ f: 'ow', y: 1 });
    const scaling = at({ f: 'ow', y: 'X' });
    const sacrifice = at({ f: 'ow' });
    expect(labelClauseMatches(hard, { ...counter, unless: false })).toBe(true);
    expect(labelClauseMatches(leak, { ...counter, unless: false })).toBe(false);
    expect(labelClauseMatches(leak, { ...counter, unless: true })).toBe(true);
    expect(labelClauseMatches(sacrifice, { ...counter, unless: true })).toBe(true);
    const atLeast2 = { ...counter, unless: { minMana: 2 } };
    expect(labelClauseMatches(leak, atLeast2)).toBe(true);
    expect(labelClauseMatches(scaling, atLeast2)).toBe(true);
    expect(labelClauseMatches(spike, atLeast2)).toBe(false);
    // A way out that asks no plain mana meets no bound, and a hard counter has no way out at all.
    expect(labelClauseMatches(sacrifice, atLeast2)).toBe(false);
    expect(labelClauseMatches(hard, atLeast2)).toBe(false);
    const atMost1 = { ...counter, unless: { maxMana: 1 } };
    expect(labelClauseMatches(spike, atMost1)).toBe(true);
    expect(labelClauseMatches(scaling, atMost1)).toBe(false);
    // Aetherflux Reservoir's "Pay 50 life" cannot be paid from 20; X is the payer's to choose.
    const removal = (i?: number | 'X'): CardRecord =>
      withLabels(wrath!, [{ l: 'removal', o: ['creature'], f: 'ro', p: 'l', ...(i ? { i } : {}) }]);
    const payable = { anyLabels: ['removal'], maxCostLife: 20 };
    expect(labelClauseMatches(removal(50), payable)).toBe(false);
    expect(labelClauseMatches(removal(7), payable)).toBe(true);
    expect(labelClauseMatches(removal('X'), payable)).toBe(true);
    expect(labelClauseMatches(removal(), payable)).toBe(true);
  });

  it('read the keywords a label grants', () => {
    // Blight Sickle: "Equipped creature gets +1/+0 and has wither."
    const sickle = withLabels(wrath!, [
      { l: 'pump', k: 'keyword', o: ['creature'], w: ['wither'] },
    ]);
    const trick = withLabels(wrath!, [{ l: 'pump', o: ['creature'], s: '+2/+2' }]);
    const grantsWither = { anyLabels: ['pump'], keywords: ['wither', 'infect'] };
    expect(labelClauseMatches(sickle, grantsWither)).toBe(true);
    expect(labelClauseMatches(trick, grantsWither)).toBe(false);
  });

  it('count a label as conditional where its ability gives the card a keyword under a condition', () => {
    // Idol of False Gods: "As long as it has eight or more +1/+1 counters, it has
    // annihilator 2". The annihilator's edict carries no condition of its own.
    const idol = (grant: string): CardRecord =>
      withLabels(wrath!, [
        { l: 'pump', k: 'keyword', o: ['self'], f: grant, u: 'while', w: ['annihilator 2'], a: 2 },
        { l: 'edict', o: ['permanent'], f: 'ro', a: 2 },
      ]);
    const edict = { anyLabels: ['edict'], condition: false };
    expect(labelClauseMatches(idol('rc'), edict)).toBe(false);
    expect(labelsMeeting(idol('rc'), edict)).toEqual([]);
    expect(labelClauseMatches(idol('rc'), { anyLabels: ['edict'] })).toBe(true);
    // Granted with no condition ("it has annihilator 2"), the edict is unconditional.
    expect(labelClauseMatches(idol('r'), edict)).toBe(true);
  });

  it('read the amount of a label with minAmount and maxAmount', () => {
    const at = (n?: number | 'X'): CardRecord =>
      withLabels(wrath!, [{ l: 'removal', k: 'burn', f: 'o', ...(n !== undefined ? { n } : {}) }]);
    const kill = { anyLabels: ['removal'], minAmount: 2 };
    // "Deals 1 damage to any target" kills little; 2, X, or no number passes.
    expect(labelClauseMatches(at(1), kill)).toBe(false);
    expect(labelClauseMatches(at(2), kill)).toBe(true);
    expect(labelClauseMatches(at('X'), kill)).toBe(true);
    expect(labelClauseMatches(at(), kill)).toBe(true);
    // maxAmount wants a number: "draw a card" passes 1; 2, X, or no number fails.
    const one = { anyLabels: ['removal'], maxAmount: 1 };
    expect(labelClauseMatches(at(1), one)).toBe(true);
    expect(labelClauseMatches(at(2), one)).toBe(false);
    expect(labelClauseMatches(at('X'), one)).toBe(false);
    expect(labelClauseMatches(at(), one)).toBe(false);
  });

  it('read the keywords a label grants with notKeywords', () => {
    const at = (w: string[]): CardRecord =>
      withLabels(wrath!, [{ l: 'pump', k: 'keyword', f: 'I', w }]);
    const trick = { anyLabels: ['pump'], notKeywords: ['haste'] };
    // "Target creature gains haste until end of turn" is no combat trick; first strike is.
    expect(labelClauseMatches(at(['haste']), trick)).toBe(false);
    expect(labelClauseMatches(at(['first strike']), trick)).toBe(true);
    expect(
      labelClauseMatches({ ...wrath! }, { anyLabels: ['sweeper'], notKeywords: ['haste'] }),
    ).toBe(true);
  });

  it('read every other label of the card with notSameCard', () => {
    // An Equipment that pumps your creature and taps a blocker when it attacks.
    const bat = withLabels(wrath!, [
      { l: 'pump', k: 'stats', o: ['creature'], f: 'r' },
      { l: 'tempo', k: 'tap', o: ['creature'], f: 'ro', a: 1 },
    ]);
    const answer = { anyLabels: ['tempo'], sides: ['opponents' as const] };
    const own = { anyLabels: ['pump'], sides: ['yours' as const], repeatable: true };
    expect(labelClauseMatches(bat, answer)).toBe(true);
    expect(labelClauseMatches(bat, { ...answer, notSameAbility: own })).toBe(true);
    expect(labelClauseMatches(bat, { ...answer, notSameCard: own })).toBe(false);
  });

  it('read the limits, objects, duration, and varying amount of a label', () => {
    const at = (l: Partial<PackLabel>): CardRecord =>
      withLabels(wrath!, [{ l: 'removal', k: 'destroy', f: 'o', ...l }]);
    // "Destroy target attacking creature" is limited to attackers; a label with no limits is not.
    const attackers = { anyLabels: ['removal'], limits: ['^attacking'] };
    expect(labelClauseMatches(at({ m: ['attacking'] }), attackers)).toBe(true);
    expect(labelClauseMatches(at({ m: ['color:R'] }), attackers)).toBe(false);
    expect(labelClauseMatches(at({}), attackers)).toBe(false);
    // "Destroy target artifact or creature" acts on a creature too; a label with no object passes.
    const notCreature = { anyLabels: ['removal'], notObjects: ['creature'] };
    expect(labelClauseMatches(at({ o: ['artifact', 'creature'] }), notCreature)).toBe(false);
    expect(labelClauseMatches(at({ o: ['artifact'] }), notCreature)).toBe(true);
    expect(labelClauseMatches(at({}), notCreature)).toBe(true);
    // A static "get +1/+1" lasts while the card stays; a label with no duration does not pass.
    const lasting = { anyLabels: ['removal'], durations: ['while'] };
    expect(labelClauseMatches(at({ u: 'while' }), lasting)).toBe(true);
    expect(labelClauseMatches(at({ u: 'end-of-turn' }), lasting)).toBe(false);
    expect(labelClauseMatches(at({}), lasting)).toBe(false);
    // "For each creature you control" varies; a fixed number does not.
    expect(labelClauseMatches(at({ f: 'ov' }), { anyLabels: ['removal'], varies: true })).toBe(
      true,
    );
    expect(labelClauseMatches(at({}), { anyLabels: ['removal'], varies: true })).toBe(false);
    expect(labelClauseMatches(at({}), { anyLabels: ['removal'], varies: false })).toBe(true);
  });

  it('read another label of the same ability with sameAbility and notSameAbility', () => {
    const pump = { anyLabels: ['pump'], kinds: ['stats'], scopes: ['all' as const] };
    const keyword = { anyLabels: ['pump'], kinds: ['keyword'] };
    expect(labelClauseMatches(overrun!, { ...pump, sameAbility: keyword })).toBe(true);
    expect(labelClauseMatches(overrun!, { ...pump, notSameAbility: keyword })).toBe(false);
  });
});

describe('strength effects on the labeller reading', () => {
  const effects = CONFIG.cardStrength.effects;
  /** The effects card-strength.json reads from labels; the others stay on tags (eval/strength-on-labels.md). */
  const ON_LABELS = [
    'removal',
    'removal ready to use',
    'sweeper',
    'sweeper ready to use',
    'exile removal',
    'removal that hits any nonland permanent',
    'removal only for attackers or blockers',
    'artifact or enchantment removal',
    'counterspell',
    'repeatable card advantage',
    'repeatable card advantage ready to use',
    'card draw',
    'cantrip or looting',
    'mana source',
    'recursion',
    'recursion ready to use',
    'protection',
    'drawback',
    'aura or equipment that only adds stats or keywords',
  ];
  const onLabels = (card: CardRecord) =>
    effects.filter((e) => e.labels && cardHasEffect(card, e)).map((e) => e.label);

  it('gives the effects on labels by their label clauses', () => {
    const want: Record<string, string[]> = {
      Murder: ['removal', 'removal ready to use'],
      // Taking control for good is removal; bounce is tempo and a color hoser is no removal.
      'Control Magic': ['removal', 'removal ready to use'],
      Unsummon: [],
      'Celestial Purge': [],
      'Wrath of God': ['sweeper', 'sweeper ready to use'],
      Divination: ['card draw'],
      Mulldrifter: ['card draw'],
      // A cantrip and a looter replace themselves: no card draw.
      Opt: ['cantrip or looting'],
      'Merfolk Looter': ['cantrip or looting'],
      'Llanowar Elves': ['mana source'],
      'Rampant Growth': ['mana source'],
      // A ritual is not lasting mana.
      'Dark Ritual': [],
      Gravedigger: ['recursion', 'recursion ready to use'],
      'Animate Dead': ['recursion', 'recursion ready to use'],
      // The removal quality modifiers read the removal label's own kind, objects, and limits.
      'Path to Exile': ['removal', 'removal ready to use', 'exile removal'],
      Vindicate: ['removal', 'removal ready to use', 'removal that hits any nonland permanent'],
      'Divine Verdict': [
        'removal',
        'removal ready to use',
        'removal only for attackers or blockers',
      ],
      // Seven mana to use, or a creature each time: half of the removal's worth.
      'Goblin Firebomb': ['removal', 'removal that hits any nonland permanent'],
      'Blasting Station': ['removal'],
      // Anthem reads tags: its card check failed (eval/strength-on-labels.md).
      'Glorious Anthem': [],
      'Gods Willing': ['protection'],
      // A counter its controller avoids for three mana is mostly a tax (eval/rule-checks.json).
      'Mana Leak': [],
      // "At the beginning of the next end step, destroy that creature": a drawback on your own creature.
      'Stone Giant': ['drawback'],
    };
    expect(effects.filter((e) => e.labels).map((e) => e.label)).toEqual(ON_LABELS);
    for (const card of readCards(...Object.keys(want)))
      expect(onLabels(card), card.name).toEqual(want[card.name]);
  });

  it('moves the cards the tags and the labels disagree on, and the score with them', () => {
    const [unsummon, purge] = readCards('Unsummon', 'Celestial Purge');
    const removal = effects.find((e) => e.label === 'removal')!;
    for (const card of [unsummon!, purge!]) {
      expect(cardMatches(card, removal.match), card.name).toBe(true);
      expect(cardHasEffect(card, removal), card.name).toBe(false);
      expect(cardStrength(card, CONFIG.cardStrength).parts.map((p) => p.label)).not.toContain(
        'removal',
      );
    }
  });

  it('reads an effect with no label clauses from its tags', () => {
    const cards = readCards('Merfolk Looter', 'Celestial Purge', 'Vindicate', 'Glorious Anthem');
    for (const e of effects.filter((x) => !x.labels))
      for (const card of cards)
        expect(cardHasEffect(card, e), `${card.name} ${e.label}`).toBe(cardMatches(card, e.match));
  });

  it('takes the tags for a card not read whole, and for a pack without the reading', () => {
    const [unsummon] = readCards('Unsummon');
    const removal = effects.find((e) => e.label === 'removal')!;
    const unread = { ...unsummon!, unread: 1 };
    new CardIndex(pack([unread], true));
    expect(cardHasEffect(unread, removal)).toBe(true);
    const cards = Object.values(LABEL_CARD).map((c) => ({ ...c }));
    new CardIndex(pack(cards, false));
    for (const card of cards)
      for (const e of effects)
        expect(cardHasEffect(card, e), `${card.name} ${e.label}`).toBe(cardMatches(card, e.match));
  });
});

describe('the data version', () => {
  it('joins the labeller versions and the form for a labelled pack, and stays as it was otherwise', () => {
    const cards = [{ ...LABEL_CARD['Murder']! }];
    expect(new CardIndex(pack(cards, true)).dataVersion).toBe('2026-12-21.s2.l4-1-1.f1');
    expect(new CardIndex(pack(cards, false)).dataVersion).toBe('2026-12-21.s2');
    expect(new CardIndex({ ...pack(cards, false), schema: 1 }).dataVersion).toBe('2026-12-21');
  });
});

describe('the removal role on fights', () => {
  it('takes a bite only at any creature, as a removal spell must hit', () => {
    // "{T}: This creature deals damage equal to its power to target creature with flying."
    const [archers, prey, contest] = readCards('Jagged-Scar Archers', 'Prey Upon', 'Grim Contest');
    expect(cardHasRole(archers!, role('removal'))).toBe(false);
    expect(cardHasRole(prey!, role('removal'))).toBe(true);
    // Two creatures dealing damage to each other fight.
    expect(cardHasRole(contest!, role('removal'))).toBe(true);
  });
});
