// Reading gaps and misreads closed at grammar 11, each by a rule shared by every card of its
// shape (docs/guides/labels.md), on real cards (reading-gaps-cards.ts).
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects } from '../src/labeller/effects.ts';
import type { EffectRecord } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import {
  cardLabels,
  compileLabels,
  type CardLabel,
  type LabelsConfig,
} from '../src/labeller/labels.ts';
import { cardWants } from '../src/labeller/wants.ts';
import { GAP_CARD } from './reading-gaps-cards.ts';

const GRAMMAR = compileGrammar(
  labeller as unknown as LabellerConfig,
  cardNeeds as unknown as CardNeedsConfig,
);
const RULES = compileLabels(
  labelsConfig as unknown as LabelsConfig,
  labeller as unknown as LabellerConfig,
);

function card(name: string) {
  const c = GAP_CARD[name];
  if (!c) throw new Error(`no fixture card ${name}`);
  return c;
}

function labelsOf(name: string, label?: string): CardLabel[] {
  const c = card(name);
  return cardLabels(cardEffects(c, GRAMMAR), RULES, c).filter((l) => !label || l.label === label);
}

function recordsOf(name: string): EffectRecord[] {
  return cardEffects(card(name), GRAMMAR).abilities.flatMap((a) =>
    a.sentences.flatMap((s) => s.effects),
  );
}

describe('costs', () => {
  it('reads putting the card itself into its library as a cost that spends it', () => {
    const [turn] = labelsOf('Timestream Navigator', 'extra-turn');
    expect(turn?.cost?.parts).toContain('tuck-self');
    expect(turn?.repeatable).toBe(false);
  });
});

describe('tokens', () => {
  it('reads an amass that opens its ability with a capital', () => {
    const [amass] = labelsOf('Barad-dûr', 'counters');
    expect(amass?.token?.subtypes).toEqual(['Orc', 'Army']);
  });
});

describe('clones', () => {
  it('reads entering as a copy as once, as it enters', () => {
    expect(labelsOf('Clone', 'copy')[0]?.repeatable).toBe(false);
  });

  it('reads "it" after a clone as the card itself', () => {
    const lose = recordsOf('Imposter Mech').find((r) => r.verb === 'become-type');
    expect(lose?.object?.kind).toBe('self');
  });

  it('reads the counter a clone enters with and keeps the words after it', () => {
    const copy = recordsOf('Spark Double').find((r) => r.verb === 'copy');
    expect(copy?.words).toMatch(/^it enters with an additional loyalty counter/);
    expect(labelsOf('Spark Double', 'copy')[0]?.object).toEqual(['creature', 'planeswalker']);
    expect(labelsOf('Spark Double', 'counters')[0]?.object).toEqual(['self']);
    expect(labelsOf('Littjara Mirrorlake', 'counters')[0]?.limits).toEqual(['token']);
  });

  it("reads the clone's own counters, keywords and abilities", () => {
    const ego = recordsOf('Altered Ego').find((r) => r.verb === 'put-counters');
    expect([ego?.object?.kind, ego?.counter, ego?.amount?.value, ego?.detail]).toEqual([
      'self',
      '+1/+1',
      'X',
      'as-enters',
    ]);
    const dack = recordsOf("Dack's Duplicate").find((r) => r.verb === 'has-keyword');
    expect(dack?.keywords).toEqual(['haste', 'dethrone']);
    expect(labelsOf("Dack's Duplicate", 'counters')[0]?.keyword).toBe('dethrone');
    const crook = recordsOf('Copycrook').find((r) => r.verb === 'grant-ability');
    expect(crook?.object?.kind).toBe('self');
    expect(labelsOf('Copycrook', 'card-flow')[0]?.kind).toBe('draw');
  });
});

describe('card advantage', () => {
  it('counts spells cast from the top of your library, of a kind too', () => {
    for (const name of ['Galea, Kindler of Hope', 'Vizier of the Menagerie']) {
      const [ca] = labelsOf(name, 'card-advantage');
      expect([ca?.kind, ca?.repeatable]).toEqual(['impulse', true]);
    }
  });

  it('counts cards from among a look put onto the battlefield or cast', () => {
    expect(labelsOf('Collected Company', 'card-advantage')[0]?.cards).toEqual({
      gained: 2,
      spent: 0,
    });
    expect(labelsOf('Gilgamesh, Master-at-Arms', 'card-advantage')[0]?.kind).toBe('look');
    expect(labelsOf('Svella, Ice Shaper', 'card-advantage')[0]?.repeatable).toBe(true);
  });

  it('leaves a part of open size to "the rest" put into your hand', () => {
    expect(labelsOf('Glorious Purpose', 'card-advantage')[0]?.cards?.gained).toBe(4);
  });
});

describe('answers', () => {
  it('reads an exchange of one of yours for one of theirs as a steal of theirs', () => {
    expect(labelsOf('Political Trickery', 'steal')).toMatchObject([
      { kind: 'exchange', side: 'opponents', object: ['land'] },
    ]);
    expect(labelsOf('Gilded Drake', 'steal')[0]?.object).toEqual(['creature']);
  });

  it("reads a card exiled from an opponent's hand as discard", () => {
    expect(labelsOf('Thought-Knot Seer', 'discard')).toMatchObject([
      { kind: 'exile', side: 'opponents' },
    ]);
  });

  it("reads that player's library as the chosen opponent's", () => {
    const [loss] = labelsOf('The Ruinous Powers', 'player-damage');
    expect(loss?.side).toBe('opponents');
  });

  it('gives no fight to a creature that fights one of your own', () => {
    expect(labelsOf('Hans Eriksson', 'fight')).toEqual([]);
    expect(labelsOf('Prey Upon', 'fight')).toHaveLength(1);
  });

  it('reads the copies of cards you cast as yours', () => {
    expect(labelsOf('Spelltwine', 'copy')).toMatchObject([{ side: 'yours', kind: 'spell' }]);
    expect(labelsOf('Spelltwine').every((l) => !l.partial)).toBe(true);
  });

  it('lets a pronoun name the enchanted creature its condition names', () => {
    expect(labelsOf('Dog Umbra', 'drawback')).toEqual([]);
    expect(labelsOf('Dog Umbra', 'lockdown')[0]?.side).toBe('opponents');
    expect(labelsOf('Dog Umbra', 'protection')[0]?.keyword).toBe('umbra armor');
  });
});

describe('drawbacks', () => {
  it('reads damage to your own creature at your upkeep', () => {
    expect(labelsOf('Spiteful Bully', 'drawback')[0]?.kind).toBe('upkeep');
  });

  it('reads a harm to the card that an opponent may pay for', () => {
    expect(labelsOf('Flailing Ogre', 'drawback')[0]?.kind).toBe('opponent-use');
    expect(labelsOf('Carrion Wurm', 'drawback')[0]?.kind).toBe('opponent-use');
  });

  it('keeps an upkeep price whose harm comes with a card', () => {
    expect(labelsOf("Lim-Dûl's Paladin", 'drawback')[0]?.kind).toBe('upkeep');
  });

  it('reads no drawback in a card put onto the battlefield for the turn', () => {
    expect(labelsOf('Shallow Grave', 'drawback')).toEqual([]);
    expect(labelsOf('Shallow Grave', 'reanimation')[0]?.scope).toBe('one');
    expect(labelsOf('Scampire', 'drawback')).toEqual([]);
    expect(labelsOf('Stone Giant', 'drawback')[0]?.kind).toBe('destroy-own');
  });

  it('reads no drawback on a back face reached by dying', () => {
    expect(labelsOf('Loyal Cathar // Unhallowed Cathar', 'drawback')).toEqual([]);
  });

  it('reads no drawback in a sacrifice once the uses are spent', () => {
    expect(labelsOf('Serrated Arrows', 'drawback')).toEqual([]);
    expect(labelsOf('Blastoderm', 'drawback')[0]?.kind).toBe('sacrifice');
  });
});

describe('the failing theme sides', () => {
  it('reads "is goaded" after an "if able" without taking "able" as a condition', () => {
    expect(labelsOf('Predatory Impetus', 'goad')).toHaveLength(1);
  });

  it("reads exiling an opponent's top cards as a mill of kind exile, ingest too", () => {
    expect(labelsOf('Thought Harvester', 'mill')[0]).toMatchObject({
      kind: 'exile',
      side: 'opponents',
    });
    expect(labelsOf('Mist Intruder', 'mill')[0]?.kind).toBe('exile');
  });

  it('says how many of the cards spent go to your graveyard when not all do', () => {
    expect(labelsOf('Brainstorm', 'card-flow')[0]?.cards).toEqual({
      gained: 3,
      spent: 2,
      discarded: 0,
    });
    expect(labelsOf('Faithless Looting', 'card-flow')[0]?.cards?.discarded).toBeUndefined();
  });

  it('reads an Aura that silences or weakens what it is on as meant for theirs', () => {
    expect(labelsOf('Gaseous Form', 'lockdown')[0]?.kind).toBe('prevent');
    expect(labelsOf('Gaseous Form', 'protection')).toEqual([]);
    expect(labelsOf('Defensive Stance', 'lockdown')[0]?.kind).toBe('weaken');
    expect(labelsOf('Defensive Stance', 'pump')).toEqual([]);
    expect(labelsOf('Maze of Ith', 'protection')).toHaveLength(1);
  });

  it('tells a drawback that sacrifices the card from one that takes it away otherwise', () => {
    expect(labelsOf('Mark of Fury', 'drawback')[0]?.kind).toBe('leaves');
    expect(labelsOf('Emperor Crocodile', 'drawback')[0]?.kind).toBe('sacrifice');
  });

  it('reads "that\'s a Wolf or a Werewolf" as subtype alternatives', () => {
    expect(labelsOf('Howlpack Resurgence', 'pump')[0]?.limits).toEqual(['subtype:Wolf|Werewolf']);
  });

  it('reads mana spent only on kicked spells as a want of them', () => {
    const c = card('Elfhame Druid');
    const [want] = cardWants(c, cardEffects(c, GRAMMAR), GRAMMAR);
    expect([want?.event, want?.object?.kind, want?.object?.limits]).toEqual([
      'cast',
      'spell',
      ['kicked'],
    ]);
  });

  it('reads counters "on her" as on the card itself', () => {
    expect(labelsOf('Arwen, Mortal Queen', 'protection')[0]?.kind).toBe('counter');
  });

  it('reads a Walker as a 2/2 black Zombie creature token', () => {
    expect(labelsOf('Enkira, Hostile Scavenger', 'token-maker')[0]).toMatchObject({
      kind: 'creature',
      token: { count: { value: 2 }, subtypes: ['Zombie'], name: 'Walker' },
    });
  });
});

describe('coverage', () => {
  it('reads a two-capital short name as the card', () => {
    expect(labelsOf('MJ, Rising Star', 'counters')[0]?.object).toEqual(['self']);
  });

  it('reads him or her returned or put somewhere as the card itself', () => {
    const recs = recordsOf("Jace, Vryn's Prodigy // Jace, Telepath Unbound");
    expect(recs.find((r) => r.verb === 'put-onto-battlefield')?.detail).toBe('transformed');
  });

  it('reads a land with a basic land type as a limit', () => {
    expect(labelsOf('Perilous Forays', 'ramp')[0]?.limits).toEqual(['basic-land-type']);
  });

  it('reads the player or planeswalker it is attacking as the defending player', () => {
    expect(labelsOf('Hellrider', 'player-damage')[0]?.side).toBe('opponents');
  });
});

describe('the changed-card panel', () => {
  it("reads a card put onto the battlefield under your control as yours, whoever's it was", () => {
    expect(labelsOf('Sepulchral Primordial', 'reanimation')[0]?.side).toBe('yours');
    expect(labelsOf('Lord of the Void', 'card-advantage')[0]?.side).toBe('yours');
  });

  it('reads the player your creature hits in combat as an opponent', () => {
    expect(labelsOf('Grenzo, Havoc Raiser', 'mill')).toMatchObject([
      { kind: 'exile', side: 'opponents' },
    ]);
  });

  it('reads "that player" the reference layer found an opponent as the opponents\' side', () => {
    expect(labelsOf('Boseiju, Who Endures', 'fetch')).toEqual([]);
  });

  it('counts "spells from among them" as an open number of cards', () => {
    expect(labelsOf('Apex of Power', 'card-advantage')[0]?.cards).toEqual({
      gained: 2,
      spent: 0,
    });
  });

  it("never reads a reference to another ability's record as this ability's own", () => {
    expect(labelsOf('The Spot, Living Portal', 'recursion')).toEqual([]);
    expect(labelsOf('The Spot, Living Portal', 'card-flow')[0]?.object).toEqual(['card-in-exile']);
  });

  it('reads no discard in a hand the same ability gives back', () => {
    expect(labelsOf('Suppress', 'discard')).toEqual([]);
    expect(labelsOf('Thought-Knot Seer', 'discard')).toHaveLength(1);
  });

  it("keeps a copy another player makes on that player's side", () => {
    expect(labelsOf('Eye of the Storm', 'copy')[0]?.side).toBe('both');
  });
});

describe('the changed-card panel, second round', () => {
  it("reads no discard in a hand exile that pays for the same player's draw", () => {
    expect(labelsOf('Arcane Artisan', 'discard')).toEqual([]);
  });

  it('reads no mill in an exile that replaces a draw, but one that replaces damage', () => {
    expect(labelsOf('Urabrask, Heretic Praetor', 'mill')).toEqual([]);
    expect(labelsOf('Crumbling Sanctuary', 'mill')[0]?.kind).toBe('exile');
  });

  it('reads a harm whose branch also sweeps as the price of the sweep', () => {
    expect(labelsOf('Fraying Line', 'drawback')).toEqual([]);
    expect(labelsOf("Lim-Dûl's Paladin", 'drawback')[0]?.kind).toBe('upkeep');
  });

  it('reads what a lasting steal took as yours after it, not in a second steal', () => {
    expect(labelsOf('Kevin, Questing Dragon', 'ritual')[0]?.side).toBe('yours');
    expect(labelsOf('Welcome to the Fold', 'steal')).toHaveLength(2);
  });
});
