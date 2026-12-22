// The label layer on misreads a backlog pass found: whose a die row's or a reference's player
// is, conditions an ability's "Activate only if" sets, self-spending costs, protection you
// choose each time, -1/-1 counters as a drawback, delayed triggers on events, and forced
// sacrifices. Records come from labels-pass-cards.ts and the label layer's own fixtures.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import {
  cardLabels,
  compileLabels,
  type CardLabel,
  type LabelsConfig,
} from '../src/labeller/labels.ts';
import type { CardRecord } from '../src/types.ts';
import { EFFECTS_CARD } from './effects-cards.ts';
import { LABEL_CARD } from './label-cards.ts';
import { PASS_CARD } from './labels-pass-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);

function card(name: string): CardRecord {
  const c = PASS_CARD[name] ?? LABEL_CARD[name] ?? EFFECTS_CARD[name];
  if (!c) throw new Error(`no fixture record for ${name}`);
  return c;
}

function labelsOf(name: string): CardLabel[] {
  const c = card(name);
  return cardLabels(cardEffects(c, GRAMMAR), RULES, c);
}

/** The card's labels of one kind, in ability order. */
const all = (name: string, label: string): CardLabel[] =>
  labelsOf(name).filter((l) => l.label === label);

function one(name: string, label: string, ability?: number): CardLabel {
  const l = all(name, label).find((x) => ability === undefined || x.ability === ability);
  if (!l) throw new Error(`${name}: no ${label} label`);
  return l;
}

describe('whose a player is', () => {
  it("reads a die row's controller as the controller of what the roll's ability exiled", () => {
    // "Exile target creature, then roll a d20. 1—9 | Its controller creates a 4/4 green Ox
    // creature token": the exiled creature's controller, an opponent.
    const tokens = all('Contraband Livestock', 'token-maker');
    expect(tokens).toHaveLength(3);
    for (const l of tokens) expect(l.side).toBe('opponents');
  });

  it('reads "that player" after a search of its controller\'s zones as that controller', () => {
    // "Counter target instant or sorcery spell. Search its controller's graveyard, hand, and
    // library ... That player shuffles, then draws a card for each card exiled from their hand".
    expect(one('Test of Talents', 'card-advantage').side).toBe('opponents');
  });

  it('reads an Aura whose upkeep trigger may destroy what it is on as meant for theirs', () => {
    // "At the beginning of the upkeep of enchanted creature's controller, that player reveals
    // the top card of their library. If that card is a land card, destroy that creature.
    // Otherwise, it gets +3/+3 until end of turn."
    expect(one('Paroxysm', 'removal').side).toBe('opponents');
    expect(all('Paroxysm', 'pump')).toEqual([]);
    // "Enchanted creature has first strike and trample": a lasting help keeps it yours.
    expect(one('Aggression', 'pump').side).toBe('yours');
  });
});

describe('a condition the ability sets', () => {
  it('carries "Activate only if" into the label\'s condition', () => {
    // "{T}: This creature deals 4 damage to target creature. Activate only if this creature's
    // power is 4 or greater."
    expect(one('Bloodshot Trainee', 'removal').condition).toBe(
      "if this creature's power is 4 or greater",
    );
    // "Raid — {1}{B}: Return this card from your graveyard to the battlefield. Activate only if
    // you attacked this turn."
    expect(one('Bloodsoaked Champion', 'recursion').condition).toBe('if you attacked this turn');
  });
});

describe('a cost that spends the card', () => {
  it('reads the card named after "and" in a cost part as spent too', () => {
    // "{T}, Exile two cards from your graveyard and this creature: Destroy target nonblack
    // creature."
    const l = one('Zombie Assassin', 'removal');
    expect(l.cost?.parts).toEqual(['tap', 'exile', 'exile-self']);
    expect(l.repeatable).toBe(false);
    // "{G}, {T}, Sacrifice this creature and another green creature: Search your library ...":
    // the other creature is one sacrificed besides.
    const out = one('Magus of the Order', 'sacrifice-outlet');
    expect(out.cost?.parts).toEqual(['mana', 'tap', 'sacrifice-self', 'sacrifice']);
    expect([out.scope, out.limits]).toEqual(['one', ['another']]);
  });
});

describe('protection you choose to give each time', () => {
  it('covers only your side', () => {
    expect(one('Blood of the Martyr', 'protection')).toMatchObject({
      side: 'yours',
      scope: 'all',
      kind: 'prevent',
    });
  });
});

describe('-1/-1 counters the card must put on your own creature', () => {
  it('reads one at your upkeep as an upkeep drawback', () => {
    // "At the beginning of your upkeep, put a -1/-1 counter on this creature."
    expect(one('Magmaroth', 'drawback')).toMatchObject({ kind: 'upkeep', side: 'yours' });
    // Consuming Fervor's "Enchanted creature gets +3/+3 and has 'At the beginning of your
    // upkeep, put a -1/-1 counter on this creature.'"
    expect(one('Consuming Fervor', 'drawback')).toMatchObject({ kind: 'upkeep', granted: true });
  });

  it('reads one on another event as a minus-counters drawback', () => {
    // "Whenever an opponent casts a spell, put a -1/-1 counter on this creature."
    expect(one('Ammit Eternal', 'drawback').kind).toBe('minus-counters');
  });

  it('reads damage turned into -1/-1 counters on the creature as no protection', () => {
    // "If damage would be dealt to this creature, prevent that damage. Put a -1/-1 counter on
    // this creature for each 1 damage prevented this way."
    expect(all('Phyrexian Hydra', 'protection')).toEqual([]);
    expect(one('Phyrexian Hydra', 'drawback').kind).toBe('minus-counters');
  });

  it('reads no drawback for a chosen cost or for counters it enters with', () => {
    expect(all('Devoted Druid', 'drawback')).toEqual([]);
    expect(all('Flitterwing Nuisance', 'drawback')).toEqual([]);
  });
});

describe('a delayed trigger', () => {
  it('on an event that may not happen leaves the ability to use again', () => {
    // "{T}: Target creature gets +2/+2 until end of turn. When that creature leaves the
    // battlefield this turn, sacrifice this creature."
    expect(one('Kjeldoran Elite Guard', 'pump').repeatable).toBe(true);
  });

  it('at a step always comes, so the card is spent', () => {
    // "{4}: Target creature gets +X/+0 until end of turn ... Sacrifice this artifact at the
    // beginning of the next end step."
    expect(one('Wine of Blood and Iron', 'pump').repeatable).toBe(false);
  });
});

describe('a sacrifice of your own in a trigger', () => {
  it('is no sacrifice outlet when it must be made', () => {
    // "At the beginning of your upkeep, sacrifice a creature. If you can't, sacrifice this
    // artifact."
    expect(all('Eldrazi Monument', 'sacrifice-outlet')).toEqual([]);
    expect(all('Demonic Taskmaster', 'sacrifice-outlet')).toEqual([]);
    expect(one('Demonic Taskmaster', 'drawback').kind).toBe('upkeep');
  });

  it('is one when you choose how many', () => {
    // "When God-Eternal Bontu enters, sacrifice any number of other permanents, then draw
    // that many cards."
    expect(one('God-Eternal Bontu', 'sacrifice-outlet').side).toBe('yours');
  });
});

describe('a delayed "whenever" trigger', () => {
  it('works on each event, an open number of times', () => {
    // "Whenever a creature you control deals combat damage to a player or planeswalker this
    // turn, draw a card": card advantage, two cards counted.
    const draw = one('Flitterwing Nuisance', 'card-advantage');
    expect(draw.cards).toEqual({ gained: 2, spent: 0 });
    expect(draw.amount?.text).toMatch(/^whenever a creature you control deals combat damage/);
    // "Whenever a nontoken creature you control dies this turn, create a 1/1 black Rat".
    expect(one('Gnawing Crescendo', 'token-maker').amount?.text).toBe(
      'whenever a nontoken creature you control dies this turn',
    );
  });

  it('on one named creature works once', () => {
    // "Whenever that creature deals combat damage to a player this turn, you draw two cards."
    const draw = one('Azra Oddsmaker', 'card-advantage');
    expect(draw.cards?.gained).toBe(2);
    expect(draw.amount?.text).toBeUndefined();
  });
});

describe('a put onto the battlefield that may be a land', () => {
  it('is ramp', () => {
    // "You may put any number of land and/or legendary permanent cards with mana value X or
    // less from among them onto the battlefield."
    expect(one("Kamahl's Druidic Vow", 'ramp').kind).toBe('land');
    // "If you're the monarch, instead you may put a creature or land card from your hand onto
    // the battlefield."
    expect(all('Court of Bounty', 'ramp').map((l) => l.condition)).toEqual([
      undefined,
      "if you're the monarch",
    ]);
  });

  it('is not yours when that opponent puts it', () => {
    // "That opponent may put an artifact, creature, enchantment, or land card from their hand
    // onto the battlefield."
    expect(all('Metamorphose', 'ramp')).toEqual([]);
    // "That opponent draws three cards."
    expect(one('Rules of Acquisition', 'card-advantage', 1).side).toBe('opponents');
  });
});

describe('what an object of two kinds may be', () => {
  it('is one limit when each kind narrows it', () => {
    // "Counter target creature or legendary spell unless its controller pays {3}."
    expect(one('Icy Reception', 'counterspell').limits).toEqual([
      'type:creature|supertype:legendary',
    ]);
    // "A Swamp, Mountain, black permanent, or red permanent": a subtype names its type.
    expect(one('Royal Decree', 'tempo').limits).toEqual(['subtype:Mountain|color:B|color:R']);
  });
});

describe('"their" zone when you act', () => {
  it("is the named opponent's", () => {
    // "Choose target opponent. ... you may play the top card of their library".
    const fx = cardEffects(card('Xanathar, Guild Kingpin'), GRAMMAR);
    const play = fx.abilities[0]!.sentences[1]!.effects.find((r) => r.verb === 'play-from-zone')!;
    expect(play.object?.whose).toBe('opponent');
    // "Choose an artifact or creature card from their graveyard. Exile the chosen cards."
    expect(one('Dreams of Steel and Oil', 'graveyard-hate').side).toBe('opponents');
  });

  it('keeps a quoted "exile it instead" on the stolen land from graveyard hate', () => {
    // "Put a land card from their graveyard onto the battlefield tapped under your control. It
    // gains 'If this land would leave the battlefield, exile it instead ...'"
    expect(all('Realmbreaker, the Invasion Tree', 'graveyard-hate')).toEqual([]);
    expect(one('Realmbreaker, the Invasion Tree', 'reanimation').side).toBe('yours');
  });
});

describe('a permanent put under their control', () => {
  it("is the acting player's from then on", () => {
    // "Target opponent ... puts target nonlegendary creature card from your graveyard onto the
    // battlefield under their control. It gains haste. Goad it. At the beginning of the next
    // end step, exile it."
    const name = 'The Beamtown Bullies';
    expect(one(name, 'reanimation').side).toBe('opponents');
    expect(one(name, 'goad').side).toBe('opponents');
    expect(all(name, 'pump')).toEqual([]);
    expect(all(name, 'removal')).toEqual([]);
  });
});
