// Card needs from the labeller's reading: wants paired with resources, labels
// with what they supply, the per-card fallback, and the pairing's validation
// (config/card-needs.json `wants`, packages/core/src/needs-wants.ts).

import { describe, expect, it } from 'vitest';
import cardNeedsJson from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import { builderNeeds, cardNeeds, cardSupply, type CardNeedsConfig } from '../src/card-needs.ts';
import { validateConfig, type BulkBrewConfig } from '../src/config.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import {
  labelSupplies,
  makesItsOwn,
  needFamilyOf,
  needsOnWants,
  ownKindScales,
  supplyOnWants,
  wantIsRider,
  wantNeeds,
  type WantsPairing,
} from '../src/needs-wants.ts';
import { CardIndex } from '../src/pack.ts';
import {
  cardLabelsOf,
  cardWantsOf,
  encodeReadings,
  placedWants,
  READING_FORM,
} from '../src/reading.ts';
import type { CardRecord } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { WANT_CARD } from './wants-cards.ts';

const NEEDS = cardNeedsJson as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);

/** The fixture cards read by the labeller into one labelled pack; `unread` marks a card partly read. */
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
  'Nadir Kraken',
  'Blood Artist',
  'Viscera Seer',
  'Goblin King',
  'Giant Growth',
  'Gravedigger',
  'Hardened Scales',
  'Young Pyromancer',
  'Divination',
  'Thought Scour',
  'Tireless Tracker',
  'Tormenting Voice',
  'Zulaport Cutthroat',
  'Pitiless Plunderer',
  'Gemhide Sliver',
  'Pack Rat',
  'Mayhem Devil',
  'Ember-Fist Zubera',
  'Grim Haruspex',
  'Pawn of Ulamog',
  'Spellstutter Sprite',
  'Stridehangar Automaton',
  'Indulgent Aristocrat',
  'Festerhide Boar',
  'Ulvenwald Mysteries',
  'Horn of Gondor',
];
const CARDS = readCards(NAMES);
const card = (n: string) => CARDS.get(n)!;

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The config with these families' needs read from wants and their supply from labels. */
function moving(...ids: string[]): BulkBrewConfig {
  const c = clone(CONFIG);
  for (const f of c.cardNeeds.wants!.families) {
    f.needs = ids.includes(f.id) ? 'wants' : 'text';
    f.supply = ids.includes(f.id) ? 'labels' : 'text';
  }
  return c;
}

/** A card's needs from its wants as "family:resource|resource". */
const needs = (c: CardRecord) =>
  wantNeeds(c, CONFIG).map((n) => `${n.family}:${n.ref.anyOf.join('|')}`);

const resources = (n: ReturnType<typeof cardNeeds>) =>
  n.abilities.flatMap((a) => a.refs.flatMap((r) => r.anyOf));

describe('needs from wants', () => {
  it('pair each want at a need strength with the resource it needs', () => {
    expect(needs(card('Goblin King'))).toEqual(['tribe:tribe:Goblin']);
    expect(needs(card('Gravedigger'))).toEqual(['graveyard:graveyard:creature']);
    expect(needs(card('Young Pyromancer'))).toEqual(['spells:spells']);
    // A pump spell needs a creature; an outlet's cost needs one to sacrifice.
    expect(needs(card('Giant Growth'))).toEqual(['creatures:type:creature']);
    expect(needs(card('Viscera Seer'))).toEqual(['creatures:type:creature']);
  });

  it('leave out the event of a want on ordinary play, and keep what it names', () => {
    // "Whenever you draw a card": every deck draws each turn.
    expect(needs(card('Nadir Kraken'))).toEqual([]);
    const plain = clone(CONFIG);
    delete plain.cardNeeds.wants!.ordinary;
    expect(wantNeeds(card('Nadir Kraken'), plain).map((n) => n.ref.anyOf.join('|'))).toEqual([
      'draw',
    ]);
    // A sacrifice is made on purpose, not by ordinary play.
    expect(needs(card('Mayhem Devil'))).toContain('death:sacrifice');
  });

  it('ask the deck for deaths, which no deck makes on its own', () => {
    // A trigger that waits on another creature dying needs outlets: Grim Haruspex draws nothing without them.
    expect(needs(card('Grim Haruspex'))).toEqual(['death:death', 'creatures:type:creature']);
    expect(needs(card('Pitiless Plunderer'))).toContain('death:death');
    // Its Clue ability is fed by the deaths, so it holds no job of its own.
    expect(needs(card('Ulvenwald Mysteries'))).toContain('death:death');
    // No clause of ordinary play names a death.
    const ordinary = CONFIG.cardNeeds.wants!.ordinary!;
    expect(ordinary.some((c) => c.events?.includes('dies'))).toBe(false);
  });

  it('leave out a death that is a rider on a card with a job of its own', () => {
    // Morbid counters on a trampler: the body holds the job.
    const boar = card('Festerhide Boar');
    expect(needs(boar)).toEqual([]);
    const morbid = cardWantsOf(boar).find((w) => w.event === 'dies')!;
    expect(wantIsRider(boar, morbid, cardWantsOf(boar), cardLabelsOf(boar), CONFIG)).toBe(true);
    // Without the rider clause it needs deaths again.
    const plain = clone(CONFIG);
    delete plain.cardNeeds.wants!.riders;
    expect(wantNeeds(boar, plain).map((n) => n.ref.anyOf.join('|'))).toEqual(['death']);
  });

  it('let many creatures meet a death need that only scales', () => {
    // "This creature or another creature dies": it fires on its own death and pays per death.
    expect(needs(card('Blood Artist'))).toEqual(['death:death|creatures']);
    expect(needs(card('Zulaport Cutthroat'))).toEqual([
      'death:death|creatures',
      'creatures:type:creature',
    ]);
    // "Nontoken": creature cards meet it, tokens do not.
    expect(needs(card('Pawn of Ulamog'))[0]).toBe('death:death|type:nontoken&creature');
    expect(cardSupply(card('Pawn of Ulamog'), CONFIG, 60)).toContain('type:nontoken&creature');
    expect(cardSupply(card('Giant Growth'), CONFIG, 60)).not.toContain('type:nontoken&creature');
    // A count of the creatures that died this turn scales the same way.
    expect(needs(card('Ember-Fist Zubera'))).toEqual(['death:death|creatures']);
    // Without the soft clauses they are needs of deaths alone.
    const hard = clone(CONFIG);
    delete hard.cardNeeds.wants!.soft;
    expect(wantNeeds(card('Blood Artist'), hard).map((n) => n.ref.anyOf.join('|'))).toEqual([
      'death',
    ]);
  });

  it("count a lord's own kind as others it wants, never as met by itself", () => {
    // "All Slivers have ..." on a Sliver: one of the kind is not the count.
    const gem = wantNeeds(card('Gemhide Sliver'), CONFIG);
    expect(gem.map((n) => `${n.family}:${n.ref.anyOf.join('|')}`)).toEqual(['tribe:tribe:Sliver']);
    expect(gem[0]!.ref.other).toBe(true);
    const tribe = moving('tribe');
    const sliverRefs = builderNeeds(card('Gemhide Sliver'), tribe).abilities.flatMap((a) =>
      a.refs.filter((r) => r.anyOf.includes('tribe:Sliver')),
    );
    expect(sliverRefs.map((r) => [r.kind, r.self])).toEqual([['need', false]]);
  });

  it('let a count of its own kind scale on a card with a job of its own', () => {
    // Flash and flying hold a job; the Faeries only grow what it counters.
    const sprite = card('Spellstutter Sprite');
    expect(needs(sprite)).toEqual([]);
    const counted = cardWantsOf(sprite).find((w) => w.state === 'control')!;
    expect(ownKindScales(sprite, counted, cardWantsOf(sprite), cardLabelsOf(sprite), CONFIG)).toBe(
      true,
    );
    // Lifelink beside a sacrifice outlet whose counters go on Vampires.
    expect(needs(card('Indulgent Aristocrat'))).not.toContain('tribe:tribe:Vampire');
    // Its other abilities asked nothing of it: the Sliver's grant is all it does.
    const gem = card('Gemhide Sliver');
    const grant = cardWantsOf(gem).find((w) => w.state === 'control')!;
    expect(ownKindScales(gem, grant, cardWantsOf(gem), cardLabelsOf(gem), CONFIG)).toBe(false);
  });

  it('meet a count of a kind the card keeps making itself', () => {
    // Pack Rat counts Rats and copies itself again and again: it asks the deck for no Rats.
    expect(needs(card('Pack Rat'))).not.toContain('tribe:tribe:Rat');
    const rat = card('Pack Rat');
    const counted = cardWantsOf(rat).find((w) => w.state === 'control')!;
    expect(makesItsOwn(counted, cardLabelsOf(rat))).toBe(true);
    // Without its maker the same count is a need again.
    expect(makesItsOwn(counted, [])).toBe(false);
    // Horn of Gondor's own activation makes the Humans it counts.
    expect(needs(card('Horn of Gondor'))).not.toContain('tribe:tribe:Human');
  });

  it('ask the deck for the kind a maker only adds to', () => {
    // Its Thopter comes only when another artifact token would be made: it makes none alone.
    const auto = card('Stridehangar Automaton');
    expect(needs(auto)).toContain('tribe:tribe:Thopter');
    const counted = cardWantsOf(auto).find((w) => w.state === 'control')!;
    expect(makesItsOwn(counted, cardLabelsOf(auto), cardWantsOf(auto))).toBe(false);
    expect(makesItsOwn(counted, cardLabelsOf(auto))).toBe(true);
  });

  it('keep "another" and leave out wants the card meets itself', () => {
    expect(wantNeeds(card('Goblin King'), CONFIG)[0]!.ref.other).toBe(true);
    // Divination wants nothing; Thought Scour's mill and draw are what it does.
    expect(needs(card('Divination'))).toEqual([]);
    expect(needs(card('Thought Scour'))).toEqual([]);
  });

  it('read only the families the config moves, and leave cardNeeds the text reader', () => {
    const kraken = card('Nadir Kraken');
    expect(builderNeeds(kraken, moving())).toEqual(cardNeeds(kraken, CONFIG));
    // Its draw trigger is ordinary play; without that rule it is the need that moves.
    const draw = moving('draw');
    delete draw.cardNeeds.wants!.ordinary;
    expect(resources(builderNeeds(kraken, draw))).toContain('draw');
    expect(resources(cardNeeds(kraken, draw))).not.toContain('draw');
  });

  it("replace a moved family's text needs with its wants' needs", () => {
    const king = card('Goblin King');
    const read = needsOnWants(king, cardNeeds(king, CONFIG), CONFIG, new Set(['tribe']));
    const tribe = read.abilities.flatMap((a) =>
      a.refs.filter((r) => r.kind === 'need' && needFamilyOf(r.anyOf[0]!, CONFIG) === 'tribe'),
    );
    expect(tribe.map((r) => r.text)).toEqual([wantNeeds(king, CONFIG)[0]!.ref.text]);
  });

  it('keep the text needs of a family on a card read in part whose wants give it nothing', () => {
    const partly = readCards(['Hardened Scales', 'Gravedigger'], {
      'Hardened Scales': 1,
      Gravedigger: 1,
    });
    const scales = partly.get('Hardened Scales')!;
    const old = cardNeeds(scales, CONFIG);
    expect(needsOnWants(scales, old, CONFIG, new Set(['tribe']))).toBe(old);
    // Its wants give a graveyard need, so that family reads them even on a card read in part.
    const digger = partly.get('Gravedigger')!;
    const read = needsOnWants(digger, cardNeeds(digger, CONFIG), CONFIG, new Set(['graveyard']));
    expect(resources(read)).toContain('graveyard:creature');
  });

  it('meet a trigger on tokens the card makes itself', () => {
    // "Whenever you sacrifice a Clue": it investigates on landfall, so its own Clues feed it.
    expect(needs(card('Tireless Tracker'))).toEqual(['lands:type:land']);
  });

  it('give a card without the reading the text reader alone', () => {
    const plain = { ...WANT_CARD['Nadir Kraken']! };
    expect(wantNeeds(plain, CONFIG)).toEqual([]);
    const text = cardNeeds(plain, CONFIG);
    expect(needsOnWants(plain, text, CONFIG, new Set(['draw']))).toBe(text);
  });
});

describe('supply from labels', () => {
  it('names what each label makes', () => {
    expect(labelSupplies(card('Divination'), CONFIG)).toEqual(['draw']);
    expect(labelSupplies(card('Viscera Seer'), CONFIG)).toEqual(['death', 'sacrifice']);
    // A token maker supplies tokens and what its token is.
    expect(labelSupplies(card('Young Pyromancer'), CONFIG)).toEqual([
      'creatures',
      'tokens',
      'tribe:Elemental',
      'type:creature',
    ]);
    expect(labelSupplies(card('Thought Scour'), CONFIG)).toContain('draw');
  });

  it('keep what the card is and drop the text supply of a moved family', () => {
    const pyro = card('Young Pyromancer');
    const old = ['death', 'sacrifice', 'tokens', 'type:creature', 'tribe:Human'];
    const types = new Set(['type:creature', 'tribe:Human']);
    // Its token feeds no death or sacrifice: the theme said so, not its labels.
    expect(supplyOnWants(pyro, old, types, CONFIG, new Set(['death']))).toEqual([
      'tokens',
      'tribe:Human',
      'type:creature',
    ]);
    expect(supplyOnWants(pyro, old, types, CONFIG, new Set(['tribe']))).toEqual(
      [...old, 'tribe:Elemental'].sort(),
    );
  });

  it('read a cost the card pays itself as what it supplies', () => {
    // "As an additional cost to cast this spell, discard a card."
    expect(labelSupplies(card('Tormenting Voice'), CONFIG)).toEqual(
      expect.arrayContaining(['discard', 'graveyard:any']),
    );
  });

  it('keep the text supply beside the labels on a card read in part', () => {
    const pyro = readCards(['Young Pyromancer'], { 'Young Pyromancer': 1 }).get(
      'Young Pyromancer',
    )!;
    const old = ['death', 'tokens', 'type:creature'];
    expect(
      supplyOnWants(pyro, old, new Set(['type:creature']), CONFIG, new Set(['death', 'tribe'])),
    ).toEqual(['death', 'tokens', 'tribe:Elemental', 'type:creature']);
  });

  it('move supply with the family in the builder', () => {
    const divination = card('Divination');
    expect(cardSupply(divination, moving(), 60)).not.toContain('draw');
    expect(cardSupply(divination, moving('draw'), 60)).toContain('draw');
  });
});

describe('pairing validation', () => {
  const problems = (edit: (w: WantsPairing) => void) => {
    const c = clone(CONFIG);
    edit(c.cardNeeds.wants!);
    return validateConfig(c);
  };

  it('passes the committed pairing', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
  });

  it('names a bad family, pair, and supply clause', () => {
    expect(
      problems((w) => {
        w.families[0]!.needs = 'tags' as never;
        w.families.push({ ...w.families[1]!, supply: 'text' });
        w.pairs[0]!.needs = ['not a resource'];
        w.pairs[1]!.want = { events: 'draw' as never };
        w.supply[0]!.labels = [{ kinds: ['draw'] }];
        w.supply[1]!.labels[0]!.minSpent = 'one' as never;
        w.ordinary = [{ events: ['dies'], from: ['effect'], maxThreshold: 0 }];
        w.soft = [{ want: { events: ['dies'] }, or: ['{object}'] }];
        w.riders = [];
      }),
    ).toEqual([
      'cardNeeds: wants.families[0].needs: must be "wants" or "text"',
      `cardNeeds: wants.families[${CONFIG.cardNeeds.wants!.families.length}].id: "graveyard" is given twice`,
      'cardNeeds: wants.pairs[0]: "not a resource" is not a resource id or template',
      'cardNeeds: wants.pairs[1].want.events: must be a non-empty list of strings',
      'cardNeeds: wants.ordinary[0].maxThreshold: must be a whole number of at least 1',
      'cardNeeds: wants.ordinary[0].from: must list only "trigger" and "condition", or also "effect" with strengths ["scales"]',
      'cardNeeds: wants.riders: must be a non-empty list',
      'cardNeeds: wants.soft[0].or: must be a non-empty list of resource ids',
      'cardNeeds: wants.supply[0].labels[0]: label fields need "anyLabels"',
      'cardNeeds: wants.supply[0].labels[0]: empty clause would match every card',
      'cardNeeds: wants.supply[0].labels[0]: a supply clause needs "anyLabels" or "want"',
      'cardNeeds: wants.supply[1].labels[0].minSpent: must be a number',
    ]);
  });
});
