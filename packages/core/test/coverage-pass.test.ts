// The labeller's coverage pass: shapes the effects layer reads by rule, each checked on cards
// that share it, with expectations written from the printed text (docs/guides/labels.md).
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects, type CardEffects, type EffectRecord } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { cardWants } from '../src/labeller/wants.ts';
import type { CardRecord } from '../src/types.ts';
import { COVERAGE_CARD } from './coverage-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);

function card(name: string): CardRecord {
  const c = COVERAGE_CARD[name];
  if (!c) throw new Error(`no fixture record for ${name}`);
  return c;
}

const read = (name: string): CardEffects => cardEffects(card(name), GRAMMAR);
const records = (name: string): EffectRecord[] =>
  read(name).abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects));
const unread = (name: string): string[] =>
  read(name).abilities.flatMap((a) =>
    a.sentences.flatMap((s) => (s.unread !== undefined ? [s.text] : [])),
  );
const labels = (name: string) => cardLabels(read(name), RULES, card(name));
const wants = (name: string) => cardWants(card(name), read(name), GRAMMAR);

describe('damage divided among targets', () => {
  it('reads how many targets the damage is divided among', () => {
    // "2 damage divided as you choose among one or two targets": at most two.
    const [bolt] = records('Forked Bolt');
    expect(bolt!.verb).toBe('damage');
    expect(bolt!.object?.count?.value).toBe(2);
    expect(bolt!.object?.upTo).toBe(true);
    // "X damage divided as you choose among any number of targets": no number at all.
    const [thunder] = records('Rolling Thunder');
    expect(thunder!.object?.count).toBeUndefined();
    expect(thunder!.object?.upTo).toBe(true);
    // "X damage divided evenly, rounded down, among any number of targets".
    const fire = records('Fireball').find((r) => r.verb === 'damage');
    expect(fire?.object?.upTo).toBe(true);
    expect(unread('Fireball')).toEqual([]);
  });

  it('labels damage among several targets as reaching several', () => {
    for (const name of ['Forked Bolt', 'Rolling Thunder']) {
      const removal = labels(name).find((l) => l.label === 'removal');
      expect(removal?.scope, name).toBe('several');
    }
  });

  it('reads counters distributed among one or two other targets', () => {
    const [put] = records('Cloudspire Skycycle').filter((r) => r.verb === 'put-counters');
    expect(put!.object?.count?.value).toBe(2);
    expect(put!.object?.upTo).toBe(true);
    expect(put!.object?.limits).toContain('another');
    // "Up to that many +1/+1 counters ... among any number of other target creatures".
    expect(unread('Lathiel, the Bounteous Dawn')).toEqual([]);
  });
});

describe('the times rider', () => {
  it('reads "incubate 2 twice" as two Incubators with two counters each', () => {
    const inc = records('Glissa, Herald of Predation').find((r) => r.detail === 'incubate');
    expect(inc?.token?.count).toEqual({ value: 2 });
    expect(inc?.amount).toEqual({ value: 2 });
    // "Incubate X twice, where X is the number of lands you control".
    const dawn = records('Glistening Dawn').find((r) => r.detail === 'incubate');
    expect(dawn?.token?.count).toEqual({ value: 2 });
  });

  it('leaves a cast of one card repeated four times unread', () => {
    expect(unread('The Octopus Official')).toContain(
      'If only one card remains, you may cast it without paying its mana cost four times.',
    );
  });
});

describe('a count of the player the effect names', () => {
  const each = (name: string) => records(name).find((r) => r.amount?.each)!.amount!.each!;

  it("counts that player's own lands, not everyone's", () => {
    // "Deals damage to that player equal to the number of snow lands they control".
    expect(each('Cold Snap').limits).toContain('named-player');
    // "Equal to the number of nonbasic lands that player controls", of a target player.
    expect(each('Anathemancer').limits).toContain('named-player');
    // "To each opponent equal to the number of lands that player controls": an opponent's.
    expect(each('Treacherous Terrain').whose).toBe('opponent');
  });

  it('wants no lands of a deck for a count of whichever player it hits', () => {
    // Cold Snap hits each player in turn, you too: your snow lands only hurt you.
    expect(wants('Cold Snap').some((w) => w.state === 'control')).toBe(false);
    // Anathemancer aims at a player, an opponent in play: their lands, not yours.
    expect(
      wants('Anathemancer')
        .filter((w) => w.state === 'control')
        .every((w) => w.opponents),
    ).toBe(true);
  });
});

describe('a qualifier after a list of card types', () => {
  it('gives a creature-only qualifier to the creature alone', () => {
    // "Destroy target artifact, enchantment, or creature with flying".
    const o = records('Airship Crash')[0]!.object!;
    expect(o.limits).toEqual([]);
    expect(o.alts).toEqual([
      { type: 'artifact', limits: [] },
      { type: 'enchantment', limits: [] },
      { type: 'creature', limits: ['keyword:flying'] },
    ]);
    // "Exile target artifact, enchantment, or creature with power 4 or greater".
    const x = records('Exorcise')[0]!.object!;
    expect(x.alts?.map((a) => a.limits)).toEqual([[], [], ['power>=4']]);
  });
});

describe('the same is true for other keywords', () => {
  it('reads one copy for each keyword, its condition naming that keyword', () => {
    const copies = records('Soulflayer').filter((r) => r.copyOf);
    expect(copies.map((r) => r.keywords?.[0])).toEqual([
      'first strike',
      'double strike',
      'deathtouch',
      'haste',
      'hexproof',
      'indestructible',
      'lifelink',
      'reach',
      'trample',
      'vigilance',
    ]);
    expect(copies[0]!.conditions?.[0]?.reads).toBe(
      "a creature card with first strike was exiled with this creature's delve ability",
    );
    expect(unread('Soulflayer')).toEqual([]);
    const trample = labels('Soulflayer').find((l) => l.keywords?.includes('trample'));
    expect(trample?.label).toBe('pump');
    expect(trample?.condition).toMatch(/with trample was exiled/);
  });

  it('keeps what the copied record names, and acts as often as it does', () => {
    // "It enters with a flying counter on it if ... The same is true for first strike, ...":
    // each counter goes on the card, once, as it enters.
    const copies = records('Indominus Rex, Alpha').filter((r) => r.copyOf);
    expect(copies.length).toBe(11);
    expect(copies.every((r) => r.object?.select === 'self')).toBe(true);
    const counters = labels('Indominus Rex, Alpha').filter((l) => l.ability === 0);
    expect(counters.length).toBeGreaterThan(0);
    expect(counters.every((l) => !l.repeatable)).toBe(true);
  });

  it('leaves a copy unread when its condition names an object, not a keyword', () => {
    // "Each opponent who controls more creatures than you can't cast creature spells. The same
    // is true for artifacts and enchantments": the condition would count artifacts.
    expect(unread('Ward of Bones')).toEqual(['The same is true for artifacts and enchantments.']);
  });
});

describe('combat requirements', () => {
  it('reads "can\'t be blocked by more than one creature" as no evasion', () => {
    const [rhino] = records('Charging Rhino');
    expect(rhino!.verb).toBe('restrict');
    expect(rhino!.detail).toBe('be-blocked-by-more-than-one');
    expect(labels('Charging Rhino').some((l) => l.label === 'evasion-grant')).toBe(false);
  });

  it('reads "attacks or blocks each combat if able" as both requirements', () => {
    expect(records('Iron Golem').map((r) => r.detail)).toEqual(['must-attack', 'must-block']);
    // "Creatures the active player controls attack this turn if able".
    const call = records("Siren's Call").find((r) => r.detail === 'must-attack');
    expect(call?.object?.whose).toBe('any');
    expect(call?.duration?.kind).toBe('end-of-turn');
  });
});

describe('the player to your right', () => {
  it('is an opponent who gains control of the card, so it works once', () => {
    const gives = records('Hithlain Rope').filter((r) => r.verb === 'gain-control');
    expect(gives.map((r) => r.who)).toEqual(['opponent', 'opponent']);
    expect(gives.every((r) => r.object?.select === 'self')).toBe(true);
    expect(unread('Hithlain Rope')).toEqual([]);
    const ramp = labels('Hithlain Rope').find((l) => l.label === 'ramp');
    expect(ramp?.repeatable).toBe(false);
  });
});

describe('named tokens and token lists', () => {
  it('reads a token named before its description', () => {
    // "Create Mowu, a legendary 3/3 green Dog creature token".
    const t = records('Jiang Yanggu, Never Alone').find((r) => r.verb === 'create-token')?.token;
    expect(t?.name).toBe('Mowu');
    expect(t?.supertypes).toEqual(['legendary']);
    expect(t?.subtypes).toEqual(['Dog']);
  });

  it('reads the colors and supertypes said after or between the token words', () => {
    // "A 4/4 Dragon creature token named Reliquary Dragon that's all colors".
    const dragon = records("Dragonbroods' Relic").find((r) => r.verb === 'create-token')?.token;
    expect(dragon?.colors).toEqual(['W', 'U', 'B', 'R', 'G']);
    expect(dragon?.name).toBe('Reliquary Dragon');
    // "A colorless snow artifact token named Icy Manalith".
    const icy = records('Svella, Ice Shaper').find((r) => r.verb === 'create-token')?.token;
    expect(icy?.supertypes).toEqual(['snow']);
    expect(icy?.types).toEqual(['artifact']);
    expect(icy?.name).toBe('Icy Manalith');
  });

  it('reads a comma list of tokens, one record each', () => {
    const made = records('Fae Offering').filter((r) => r.verb === 'create-token');
    expect(made.map((r) => r.token?.subtypes)).toEqual([['Clue'], ['Food'], ['Treasure']]);
  });
});

describe('counts read into amounts', () => {
  const amountOf = (name: string, verb: string) =>
    records(name).find((r) => r.verb === verb)?.amount;

  it('reads a count of two kinds as one object of either', () => {
    // "Where X is the number of creatures you control plus the number of Foods you control".
    const sting = amountOf("Hobbit's Sting", 'damage')!;
    expect(sting.each?.whose).toBe('yours');
    expect(sting.each?.alts?.map((a) => a.type)).toEqual(['creature', 'artifact']);
    expect(sting.each?.alts?.[1]?.limits).toEqual(['subtype:Food']);
    // "Equal to the number of creatures you control plus the number of Equipment you control".
    expect(amountOf('Slash of Light', 'damage')?.each?.types).toEqual(['creature', 'artifact']);
  });

  it('reads the count after a base number, the base kept in the words', () => {
    // "Where X is 3 plus the number of artifacts you control".
    const sparks = amountOf('Welding Sparks', 'damage')!;
    expect(sparks.each?.kind).toBe('artifact');
    expect(sparks.text).toBe('3 plus the number of artifacts you control');
  });

  it("reads cards in your opponents' graveyards", () => {
    const wight = amountOf('Wight of Precinct Six', 'pump')!;
    expect(wight.each?.kind).toBe('card-in-graveyard');
    expect(wight.each?.whose).toBe('opponent');
    expect(records("Kaya's Guile").some((r) => r.verb === 'exile')).toBe(true);
  });

  it('reads the X of a stat change from its "where X is"', () => {
    // "It gets +X/+X until end of turn, where X is the number of creatures you control".
    const pump = amountOf('Angelic Exaltation', 'pump')!;
    expect(pump.value).toBe('X');
    expect(pump.each?.kind).toBe('creature');
    expect(pump.each?.whose).toBe('yours');
  });
});

describe('lists of counters', () => {
  it('reads each kind in a list of counters as its own record', () => {
    // "Put two +1/+1 counters and a flying counter on target creature".
    const put = records('Kheru Goldkeeper').filter((r) => r.verb === 'put-counters');
    expect(put.map((r) => [r.counter, r.amount?.value])).toEqual([
      ['+1/+1', 2],
      ['flying', 1],
    ]);
    expect(put.every((r) => r.object?.select === 'target')).toBe(true);
    // "This artifact enters with a +1/+1 counter, a flying counter, a deathtouch counter, and a
    // shield counter on it".
    const enters = records("Agent's Toolkit").filter((r) => r.detail === 'as-enters');
    expect(enters.map((r) => r.counter)).toEqual(['+1/+1', 'flying', 'deathtouch', 'shield']);
  });

  it('reads a keyword counter of two words', () => {
    // "Put a double strike counter on Mai".
    const [put] = records('Mai, Jaded Edge').filter((r) => r.verb === 'put-counters');
    expect(put?.counter).toBe('double strike');
    expect(put?.object?.select).toBe('self');
  });
});

describe('reflexive triggers and the card an intervening "if" names', () => {
  it('reads "When you discard a nonland card this way" as a reflexive trigger', () => {
    expect(unread('Teo, Spirited Glider')).toEqual([]);
    const put = records('Teo, Spirited Glider').find((r) => r.verb === 'put-counters')!;
    expect(put.riders?.map((r) => r.kind)).toContain('when-you-do');
    expect(put.conditions?.map((c) => c.kind)).toEqual(['if']);
    expect(put.object?.whose).toBe('yours');
  });

  it('reads "it" after "if this permanent is an enchantment" as the card', () => {
    // "When an opponent casts an enchantment spell, if this permanent is an enchantment, it
    // becomes a 5/5 Treefolk creature": the card becomes the creature, not the spell.
    const [become] = records('Hidden Ancients');
    expect(become?.verb).toBe('become-type');
    expect(become?.object?.select).toBe('self');
  });

  it('reads "it" after "if you cast a creature spell this way" as that spell, yours', () => {
    const grant = records('Thundermane Dragon').find((r) => r.verb === 'grant-keyword')!;
    expect(grant.object?.select).toBe('referenced');
    expect(grant.object?.kind).toBe('spell');
    expect(grant.object?.whose).toBe('yours');
    expect(labels('Thundermane Dragon').some((l) => l.label === 'pump' && l.side === 'yours')).toBe(
      true,
    );
  });
});

describe('the lands and Hidden enchantments a fresh card check named', () => {
  it("reads a state trigger on an opponent's creature as a want on the opponent", () => {
    // "When an opponent controls a creature with power 4 or greater, if this permanent is an
    // enchantment, it becomes a 4/4 Beast creature."
    const [w] = wants('Hidden Predators');
    expect(w?.unread).toBeUndefined();
    expect(w?.state).toBe('control');
    expect(w?.who).toBe('opponent');
    expect(w?.object?.limits).toEqual(['power>=4']);
    expect(records('Hidden Predators')[0]?.object?.select).toBe('self');
  });

  it('reads the spells a one-turn flash permission names', () => {
    // "{2}{G}, {T}: You may cast creature spells this turn as though they had flash."
    const flash = records('Winding Canyons').find((r) => r.detail === 'flash')!;
    expect(flash.object?.types).toEqual(['creature']);
    expect(flash.duration?.kind).toBe('end-of-turn');
  });
});

describe('counts, players, and costs in other words', () => {
  it('reads "a number of cards ... equal to" as that many', () => {
    // "Target player reveals a number of cards from their hand equal to the number of Swamps you
    // control. You choose one of them. That player discards that card."
    const [reveal, choose] = records("Mire's Toll");
    expect(reveal?.verb).toBe('reveal');
    expect(reveal?.object?.kind).toBe('card-in-hand');
    expect(reveal?.object?.select).toBe('chosen');
    expect(reveal?.amount?.each?.limits).toEqual(['subtype:Swamp']);
    expect(choose?.object?.kind).toBe('card-in-hand');
    // "Target player discards a number of cards equal to the sacrificed creature's power."
    const [discard] = records('Tormented Thoughts').filter((r) => r.verb === 'discard');
    expect(discard?.amount?.text).toBe("the sacrificed creature's power");
  });

  it('reads "may each" after a subject', () => {
    // "Any number of target players may each search their library for a basic land card ...".
    expect(unread('Turtle Tracks')).toEqual([]);
    const search = records('Turtle Tracks').find((r) => r.verb === 'search')!;
    expect(search.who).toBe('target-player');
    expect(search.optional).toBe(true);
  });

  it('reads a loyalty ability given in quotes, its cost in brackets', () => {
    // 'Planeswalkers you control have "[+1]: Add {R}."'
    const [grant] = records('Way of the Pyromancer').filter((r) => r.verb === 'grant-ability');
    expect(grant?.granted?.[0]?.shape).toBe('activated');
    const ramp = labels('Way of the Pyromancer').find((l) => l.label === 'ramp');
    expect(ramp?.cost?.parts).toEqual(['loyalty']);
    expect(ramp?.speed).toBe('sorcery');
    expect(wants('Way of the Pyromancer').every((w) => w.unread === undefined)).toBe(true);
  });
});

describe('references the reference step now finds', () => {
  it('reads "it" after "if that mana is spent on a creature spell" as that spell', () => {
    const grant = records('Generator Servant').find((r) => r.verb === 'grant-keyword')!;
    expect(grant.object?.select).toBe('referenced');
    expect(grant.object?.kind).toBe('spell');
    expect(grant.object?.types).toEqual(['creature']);
  });

  it('reads "it" after a list of counters on one creature as that creature', () => {
    // "Put a +1/+1 counter, a reach counter, and a deathtouch counter on target creature. Untap it."
    const untap = records('Gift of the Viper').find((r) => r.verb === 'untap')!;
    expect(untap.object?.kind).toBe('creature');
    expect(untap.object?.ref?.rule).not.toBe('unresolved');
  });
});

describe('abilities of permanents, several targets, and a planeswalker controller', () => {
  it('reads "Activated abilities of artifacts can\'t be activated" as a restriction on artifacts', () => {
    const [r] = records('Null Rod');
    expect(r?.verb).toBe('restrict');
    expect(r?.detail).toBe('activate');
    expect(r?.object?.kind).toBe('artifact');
    expect(r?.object?.select).toBe('each');
    // "Activated" names abilities, never a new clause: "or activated an ability of a card".
    expect(unread('Laboratory Drudge')).toEqual([]);
  });

  it('reads "one or more target creatures" as targets, as many as chosen', () => {
    const [r] = records('Dwarven Song');
    expect(r?.object?.select).toBe('target');
    expect(r?.object?.upTo).toBe(true);
    expect(r?.colors).toEqual(['R']);
  });

  it("reads creatures that player or that planeswalker's controller controls", () => {
    // "1 damage to target creature that player or that planeswalker's controller controls",
    // then "3 damage to that player or planeswalker and 3 damage to that creature instead".
    expect(unread('Searing Blaze')).toEqual([]);
    const later = read('Searing Blaze').abilities[1]!.sentences[0]!.effects;
    expect(later.map((r) => r.object?.types ?? [r.object?.kind])).toEqual([
      ['player', 'planeswalker'],
      ['creature'],
    ]);
  });
});
