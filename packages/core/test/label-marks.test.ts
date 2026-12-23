// The reading's marks a consumer asked for (how often an ability works, a temporary or capped
// token, built-up costs, a trigger's events) and the label rules that came with them, on real
// cards (label-marks-cards.ts).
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
import { readWants } from '../src/labeller/wants.ts';
import { selfNames } from '../src/labeller/text.ts';
import { labelTrigger, placedWants } from '../src/reading.ts';
import { MARK_CARD } from './label-marks-cards.ts';

const GRAMMAR = compileGrammar(
  labeller as unknown as LabellerConfig,
  cardNeeds as unknown as CardNeedsConfig,
);
const RULES = compileLabels(
  labelsConfig as unknown as LabelsConfig,
  labeller as unknown as LabellerConfig,
);

function card(name: string) {
  const c = MARK_CARD[name];
  if (!c) throw new Error(`no fixture card ${name}`);
  return c;
}

function labelsOf(name: string, label?: string): CardLabel[] {
  const c = card(name);
  return cardLabels(cardEffects(c, GRAMMAR), RULES, c).filter((l) => !label || l.label === label);
}

function triggerOf(name: string, label: string) {
  const c = card(name);
  const e = cardEffects(c, GRAMMAR);
  const wants = placedWants(readWants(c, e, GRAMMAR));
  const l = cardLabels(e, RULES, c).find((x) => x.label === label)!;
  return labelTrigger(l, wants);
}

describe('marks on the reading', () => {
  it('counts the uses a Saga fixes, and reads chapter mana as a ritual', () => {
    // "I, II — You may discard a card. If you do, draw a card. III, IV — Add {R}."
    const ifrit = labelsOf('Summon: G.F. Ifrit');
    expect(ifrit.find((l) => l.label === 'card-flow')).toMatchObject({ repeatable: true, uses: 2 });
    expect(ifrit.find((l) => l.label === 'ritual')).toMatchObject({ repeatable: true, uses: 2 });
    expect(ifrit.some((l) => l.label === 'ramp')).toBe(false);
  });

  it('reads mana an attack adds as a burst, though it lasts the turn', () => {
    // "Whenever this creature attacks, add {R} or {G}. Until end of turn, you don't lose this mana."
    const k = labelsOf('Kessig Naturalist // Lord of the Ulvenwald');
    expect(k.filter((l) => l.label === 'ramp')).toEqual([]);
    expect(k.filter((l) => l.label === 'ritual').length).toBe(2);
  });

  it('marks tokens the same ability takes away again', () => {
    // "Sacrifice that token at end of combat."
    expect(labelsOf('Kavaron Harrier', 'token-maker')[0]!.token).toMatchObject({ temporary: true });
    // "That token gains haste. Exile it at the beginning of the next end step."
    expect(labelsOf('Cogwork Assembler', 'token-maker')[0]!.token).toMatchObject({
      temporary: true,
    });
    expect(labelsOf('Ophiomancer', 'token-maker')[0]!.token!.temporary).toBeUndefined();
  });

  it('caps a maker that makes one only while you control none of its kind', () => {
    // "If you control no Snakes", "if you don't control a Glimmer creature", "no creatures with decayed".
    for (const name of ['Ophiomancer', 'Glimmer Seeker', 'Jadar, Ghoulcaller of Nephalia'])
      expect(labelsOf(name, 'token-maker')[0]!.token, name).toMatchObject({ most: 1 });
    expect(labelsOf('Kavaron Harrier', 'token-maker')[0]!.token!.most).toBeUndefined();
  });

  it('reads the energy and counters a cost spends', () => {
    // "Pay eight {E}: Create a 6/6 colorless Beast artifact creature token."
    expect(labelsOf('Architect of the Untamed', 'token-maker')[0]!.cost).toMatchObject({
      parts: ['energy'],
      energy: 8,
    });
    // "{T}, Remove all aim counters from Hankyu": as many as were put on.
    expect(labelsOf('Hankyu', 'removal')[0]!.cost).toMatchObject({ counters: 'X' });
  });

  it('marks what a trigger watches for', () => {
    // "Whenever you attack with one or more creatures with counters on them": narrow.
    expect(triggerOf('Metropolis Angel', 'card-advantage')).toEqual({
      events: ['attack'],
      narrow: true,
      own: false,
    });
    // "Whenever you cast a red spell or a Mountain you control enters."
    expect(triggerOf('Staff of the Flame Magus', 'lifegain')).toEqual({
      events: ['cast', 'enters'],
      narrow: true,
      own: false,
    });
    expect(triggerOf('Kessig Naturalist // Lord of the Ulvenwald', 'ritual')).toEqual({
      events: ['attack'],
      narrow: false,
      own: true,
    });
    expect(triggerOf('Ophiomancer', 'token-maker')).toEqual({
      events: ['step'],
      narrow: false,
      own: false,
    });
  });
});

describe('label rules that came with the marks', () => {
  it('reads stun counters on an opposing creature as a freeze', () => {
    // "Tap target creature an opponent controls and put three stun counters on it."
    expect(labelsOf('Freeze in Place', 'tempo')).toMatchObject([
      { kind: 'freeze', side: 'opponents' },
    ]);
    // "Tap up to three target creatures. Put a stun counter on one of them."
    expect(labelsOf('Aerith Rescue Mission', 'tempo')).toMatchObject([{ kind: 'freeze' }]);
  });

  it('reads a counter its cost removes and its effect puts back as moved', () => {
    // "{2}, Remove a +1/+1 counter from this creature: Put a +1/+1 counter on target creature."
    const moves = labelsOf('Spike Rogue', 'counters').filter((l) => l.ability > 0);
    expect(moves.map((l) => l.kind)).toEqual(['move', 'move']);
    // "This creature enters with two +1/+1 counters on it" is still counters of its own.
    expect(labelsOf('Spike Rogue', 'counters')[0]!.kind).toBeUndefined();
  });

  it('gives energy its own label', () => {
    // "Whenever a land you control enters, you get {E}."
    expect(labelsOf('Architect of the Untamed', 'energy')).toMatchObject([
      { repeatable: true, side: 'yours', amount: { value: 1 } },
    ]);
  });

  it('reads a lure on the creature an Equipment or the card itself makes block', () => {
    // "All creatures able to block equipped creature do so."
    expect(labelsOf('Nemesis Mask', 'lure')).toMatchObject([
      { kind: 'lure', side: 'yours', object: ['creature'] },
    ]);
    // "This creature must be blocked if able."
    expect(labelsOf('Canopy Stalker', 'lure')).toMatchObject([
      { kind: 'must-be-blocked', object: ['self'] },
    ]);
  });

  it('reads a fetch land apart from ramp', () => {
    // "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped."
    expect(labelsOf('Evolving Wilds').map((l) => l.label)).toEqual(['fetch']);
    expect(labelsOf('Evolving Wilds', 'fetch')[0]).toMatchObject({
      limits: ['supertype:basic'],
      repeatable: false,
    });
  });

  it('reads a color the creature it helps must have as a limit', () => {
    // "Put a +1/+1 counter on equipped creature if it's white."
    expect(labelsOf('Ring of Thune', 'counters')[0]).toMatchObject({ limits: ['color:W'] });
    expect(labelsOf('Ring of Thune', 'counters')[0]!.condition).toBeUndefined();
    // "Gains trample if it's red, and gains vigilance if it's white": both keywords kept.
    const keyword = labelsOf('Aurelia, Exemplar of Justice', 'pump').find(
      (l) => l.kind === 'keyword',
    );
    expect(keyword?.keywords?.sort()).toEqual(['trample', 'vigilance']);
  });
});

describe('ways out and the breadth of a lock', () => {
  it('reads another player state or an exception as a way out, not a condition', () => {
    const fall = labelsOf('Fall from Favor', 'lockdown')[0];
    expect(fall?.condition).toBeUndefined();
    expect(fall?.unless?.text).toBe('unless that player is the monarch');
    const fetters = labelsOf("Faith's Fetters", 'lockdown').find((l) => l.kind === 'activate');
    expect(fetters?.condition).toBeUndefined();
    expect(fetters?.unless?.text).toBe("unless they're mana abilities");
    const galleon = labelsOf('Armored Galleon', 'drawback')[0];
    expect(galleon?.condition).toBeUndefined();
    expect(galleon?.unless?.text).toBe('unless defending player controls an Island');
  });

  it("keeps another player's act a condition beside its way out", () => {
    const shard = labelsOf('Crystal Shard', 'tempo')[0];
    expect(shard?.condition).toBe('unless its controller pays {1}');
    expect(shard?.unless).toEqual({ text: 'unless its controller pays {1}', mana: 1 });
    const gambit = labelsOf('Decoy Gambit', 'tempo')[0];
    expect(gambit?.condition).toMatch(/^unless its controller has you draw a card/);
  });

  it('keeps any nonland permanent on a lock Aura that makes it a Treasure', () => {
    const lock = labelsOf('Minimus Containment', 'lockdown')[0];
    expect(lock?.side).toBe('opponents');
    expect(lock?.object).toEqual(['permanent']);
    expect(lock?.limits).toEqual(['not-type:land']);
    expect(lock?.condition).toBeUndefined();
  });
});

describe('combat rules the theme jobs asked for', () => {
  it("reads a forced attack of a creature that may be an opponent's as goad", () => {
    expect(labelsOf('Courtly Provocateur', 'goad')[0]).toMatchObject({
      kind: 'must-attack',
      side: 'opponents',
    });
    expect(labelsOf('Alluring Siren', 'goad')[0]?.kind).toBe('must-attack');
    expect(labelsOf('Goblin Diplomats', 'goad')[0]).toMatchObject({ scope: 'all', side: 'both' });
    expect(labelsOf('Juggernaut', 'goad')).toEqual([]);
    expect(labelsOf('Juggernaut', 'drawback')[0]?.kind).toBe('must-attack');
  });
});

describe('limits and repeats the judges found', () => {
  it('marks a target player who picks what is discarded', () => {
    expect(labelsOf('Hymn to Tourach', 'discard')[0]?.limits).toEqual(['random', 'target-player']);
  });

  it('repeats a grant to every Sliver whose cost sacrifices its holder', () => {
    expect(labelsOf('Mindlash Sliver', 'sacrifice-outlet')[0]?.repeatable).toBe(true);
    expect(labelsOf('Mindlash Sliver', 'discard')[0]?.repeatable).toBe(true);
    expect(labelsOf('Basal Sliver', 'ramp')).toEqual([]);
    expect(labelsOf('Basal Sliver', 'ritual')[0]?.repeatable).toBe(true);
  });

  it('keeps each type where only one alternative narrows the object', () => {
    expect(labelsOf('Shattered Wings', 'removal')[0]?.limits).toEqual([
      'type:artifact|type:enchantment|type:creature+keyword:flying',
    ]);
  });

  it('aims what a picked player acts on or controls, also as "that player"', () => {
    const stax = labelsOf('Cease-Fire', 'stax')[0];
    expect([stax?.side, stax?.limits]).toEqual(['opponents', ['target-player']]);
    const sweep = labelsOf('Flame Wave', 'sweeper')[0];
    expect([sweep?.side, sweep?.limits]).toEqual(['opponents', ['target-player']]);
    expect(labelsOf('Klaw, Sonic Subjugator', 'discard')[0]?.limits).toEqual(['target-player']);
  });

  it('names the keyword a keyword counter grants', () => {
    const counter = labelsOf('Voidpouncer', 'pump').find((l) => l.kind === 'counter');
    expect(counter?.keywords).toEqual(['trample']);
  });

  it('reads a copy of a card to cast as a spell copy, and a clone as a permanent', () => {
    expect(labelsOf('God-Eternal Kefnet', 'copy')[0]?.kind).toBe('spell');
    expect(labelsOf('Body Double', 'copy')[0]?.kind).toBe('permanent');
  });
});

describe('the names a card goes by', () => {
  it('reads "a Lukka planeswalker" as any card of that type, not the card', () => {
    const names = selfNames(MARK_CARD['Lukka, Coppercoat Outcast']!);
    const hits = (t: string) => names.some((re) => new RegExp(re.source).test(t));
    expect(hits('Lukka deals damage')).toBe(true);
    expect(hits('as long as you control a Lukka planeswalker')).toBe(false);
  });
});
