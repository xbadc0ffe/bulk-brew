// The label layer: expectations written from each card's printed text (the
// guideline for every label is in docs/guides/labels.md), never from the
// layer's own output.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import {
  cardLabels,
  checkLabels,
  compileLabels,
  type CardLabel,
  type LabelsConfig,
} from '../src/labeller/labels.ts';
import type { CardRecord } from '../src/types.ts';
import { EFFECTS_CARD } from './effects-cards.ts';
import { LABEL_CARD } from './label-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const CONFIG = labelsConfig as unknown as LabelsConfig;
const RULES = compileLabels(CONFIG, LABELLER);

function card(name: string): CardRecord {
  const c = LABEL_CARD[name] ?? EFFECTS_CARD[name];
  if (!c) throw new Error(`no fixture record for ${name}`);
  return c;
}

function labelsOf(name: string): CardLabel[] {
  const c = card(name);
  return cardLabels(cardEffects(c, GRAMMAR), RULES, c);
}

/** What a test asks of one label; every field given must hold. */
interface Want {
  label: string;
  ability?: number;
  repeatable?: boolean;
  /** null: no speed is given. */
  speed?: 'instant' | 'sorcery' | null;
  scope?: 'one' | 'several' | 'all';
  side?: 'yours' | 'opponents' | 'both';
  kind?: string;
  /** Every one of these is among the label's object types. */
  object?: string[];
  /** Every one of these is among the label's limits. */
  limits?: string[];
  /** Every one of these is among the cost's parts. */
  cost?: string[];
  condition?: RegExp;
  trigger?: RegExp;
  amount?: number | 'X';
  needs?: string[];
  duration?: string;
  stats?: string;
  keywords?: string[];
  tokenCount?: number;
  cards?: [number, number];
  optional?: boolean;
  granted?: boolean;
  partial?: boolean;
  keyword?: string;
}

function fits(l: CardLabel, w: Want): string[] {
  const bad: string[] = [];
  const eq = (k: string, a: unknown, b: unknown) => {
    if (b !== undefined && a !== b) bad.push(`${k}=${String(a)}`);
  };
  eq('ability', l.ability, w.ability);
  eq('repeatable', l.repeatable, w.repeatable);
  if (w.speed !== undefined && (l.speed ?? null) !== w.speed) bad.push(`speed=${l.speed}`);
  eq('scope', l.scope, w.scope);
  eq('side', l.side, w.side);
  eq('kind', l.kind, w.kind);
  for (const o of w.object ?? [])
    if (!l.object?.includes(o)) bad.push(`object=${l.object?.join(',')}`);
  for (const x of w.limits ?? [])
    if (!l.limits.includes(x)) bad.push(`limits=${l.limits.join(',')}`);
  for (const p of w.cost ?? [])
    if (!l.cost?.parts.includes(p)) bad.push(`cost=${l.cost?.parts.join(',')}`);
  if (w.condition && !w.condition.test(l.condition ?? '')) bad.push(`condition=${l.condition}`);
  if (w.trigger && !w.trigger.test(l.trigger ?? '')) bad.push(`trigger=${l.trigger}`);
  eq('amount', l.amount?.value, w.amount);
  if (w.needs && JSON.stringify(l.needs) !== JSON.stringify(w.needs))
    bad.push(`needs=${l.needs?.join(',')}`);
  eq('duration', l.duration, w.duration);
  eq('stats', l.stats, w.stats);
  for (const k of w.keywords ?? [])
    if (!l.keywords?.includes(k)) bad.push(`keywords=${l.keywords?.join(',')}`);
  eq('tokenCount', l.token?.count.value, w.tokenCount);
  if (w.cards && (l.cards?.gained !== w.cards[0] || l.cards?.spent !== w.cards[1]))
    bad.push(`cards=${JSON.stringify(l.cards)}`);
  eq('optional', !!l.optional, w.optional);
  eq('granted', !!l.granted, w.granted);
  eq('partial', !!l.partial, w.partial);
  eq('keyword', l.keyword, w.keyword);
  return bad;
}

function expectLabel(name: string, w: Want): void {
  const ls = labelsOf(name);
  const same = ls.filter((l) => l.label === w.label);
  const misses = same.map((l) => fits(l, w));
  if (!misses.some((m) => m.length === 0))
    throw new Error(
      `${name}: no ${w.label} label fits ${JSON.stringify(w)}; ` +
        (same.length
          ? `found ${misses.map((m, i) => `#${same[i]!.ability} [${m.join(' ')}]`).join('; ')}`
          : `labels: ${ls.map((l) => `${l.label}#${l.ability}`).join(', ') || 'none'}`),
    );
}

function expectNo(name: string, ...labels: string[]): void {
  const have = labelsOf(name).map((l) => l.label);
  for (const l of labels) expect(have, `${name} must not be ${l}`).not.toContain(l);
}

describe('labels config', () => {
  it('is valid and names only verbs the grammar has', () => {
    expect(checkLabels(labelsConfig, LABELLER)).toEqual([]);
  });

  it('reports a rule with an unknown verb, predicate, or label', () => {
    const bad = JSON.parse(JSON.stringify(labelsConfig)) as LabelsConfig;
    bad.labels[0]!.rules![0]!.verbs = ['obliterate'];
    bad.labels[0]!.rules![0]!.test = ['noSuchTest'];
    bad.labels[0]!.rules![0]!.notOther = { whose: 'yours' } as never;
    bad.labels.push({ ...bad.labels[1]! });
    const problems = checkLabels(bad, LABELLER).join('\n');
    expect(problems).toMatch(/obliterate/);
    expect(problems).toMatch(/noSuchTest/);
    expect(problems).toMatch(/twice/);
    expect(problems).toMatch(/notOther\.whose: must be a list/);
  });

  it('gives every label a plain one-line definition with no em-dashes', () => {
    for (const l of CONFIG.labels) {
      expect(l.definition.length, l.label).toBeGreaterThan(20);
      expect(l.definition, l.label).not.toMatch(/—/);
    }
  });
});

describe('gates a label carries', () => {
  const one = (name: string, label: string, ability?: number): CardLabel => {
    const l = labelsOf(name).find(
      (x) => x.label === label && (ability === undefined || x.ability === ability),
    );
    if (!l) throw new Error(`${name}: no ${label} label`);
    return l;
  };

  it('a quoted ability or keyword given under a condition keeps that condition', () => {
    // "As long as you control your commander, this creature gets +2/+2 and has 'Whenever this
    // creature deals combat damage to a player, that player sacrifices a creature'".
    expectLabel('Demon of Wailing Agonies', {
      label: 'edict',
      granted: true,
      condition: /you control your commander/,
    });
    expectLabel("Tyrant's Familiar", {
      label: 'removal',
      kind: 'burn',
      amount: 7,
      condition: /you control your commander/,
    });
    // "As long as you've surveilled this turn, this creature has deathtouch and 'Whenever this
    // creature deals combat damage to a player, you draw a card.'"
    expectLabel('Darkblade Agent', { label: 'card-advantage', condition: /surveilled/ });
    // "As long as this artifact has eight or more +1/+1 counters on it, ... it has annihilator 2".
    expectLabel('Idol of False Gods', { label: 'edict', ability: 2, condition: /eight or more/ });
  });

  it('"until this leaves the battlefield" is how long an exile lasts, not a condition', () => {
    const l = one('Banishing Light', 'removal');
    expect(l.kind).toBe('exile');
    expect(l.duration).toBe('while');
    expect(l.condition).toBeUndefined();
  });

  it('the controller of a source a replacement watches for may be any player', () => {
    // "If a source would deal damage to this creature, prevent that damage. The source's
    // controller draws cards equal to the damage prevented this way."
    expectLabel('Swans of Bryn Argoll', {
      label: 'card-advantage',
      side: 'both',
      condition: /would deal damage/,
    });
  });

  it('reads colorless mana and a life payment in a cost', () => {
    // "{1}{C}, {T}: Create a 0/1 colorless Eldrazi Spawn creature token ..."
    const spawn = one('Idol of False Gods', 'token-maker', 0);
    expect(spawn.cost?.parts).toEqual(['mana', 'colorless', 'tap']);
    expect(spawn.cost?.mana).toBe(2);
    // "Pay 50 life: This artifact deals 50 damage to any target."
    const burn = one('Aetherflux Reservoir', 'removal');
    expect(burn.cost?.parts).toEqual(['life']);
    expect(burn.cost?.life).toBe(50);
  });

  it('a die row costs what the ability that rolls the die costs', () => {
    // "Search the Room — {5}{U}: Roll a d20. 1—9 | Draw a card."
    const draw = one('Arcane Investigator', 'card-advantage', 1);
    expect(draw.cost?.mana).toBe(6);
    expect(draw.speed).toBe('instant');
  });

  it("a Class level's ability is the caster's choice to pay for, not a condition", () => {
    // "{3}{B}: Level 3 / At the beginning of your draw step, draw an additional card ..."
    const draw = one("Bandit's Talent", 'card-advantage');
    expect(draw.choice).toMatch(/level 3/i);
    expect(draw.condition).toBeUndefined();
    // Level 2's "if that player has one or fewer cards in hand" stays a condition.
    const loss = one("Bandit's Talent", 'player-damage');
    expect(loss.choice).toMatch(/level 2/i);
    expect(loss.condition).toMatch(/one or fewer/);
    expect(one("Bandit's Talent", 'discard').choice).toBeUndefined();
  });

  it("a counterspell's terms are its own: a soft counter's price, and what it can counter", () => {
    // "Counter target spell unless its controller pays {3}."
    const leak = one('Mana Leak', 'counterspell');
    expect(leak.condition).toBeUndefined();
    expect(leak.unless).toEqual({ text: 'unless its controller pays {3}', mana: 3 });
    expect(one('Mystic Confluence', 'counterspell', 1).unless?.mana).toBe(3);
    // "Counter target spell if it's red": only red spells.
    const blast = one('Hydroblast', 'counterspell', 1);
    expect(blast.limits).toContain('color:R');
    expect(blast.condition).toBeUndefined();
    // "Counter target spell if it was kicked", on a card without kicker: only kicked spells.
    const trickery = one("Ertai's Trickery", 'counterspell');
    expect(trickery.limits).toContain('kicked');
    expect(trickery.condition).toBeUndefined();
    expect(trickery.choice).toBeUndefined();
    expect(one('Counterspell', 'counterspell').unless).toBeUndefined();
  });

  it("other labels keep an opponent's way out as a condition and say what it costs", () => {
    // "When this creature enters, each opponent sacrifices a permanent of their choice unless
    // they pay {1}."
    const edict = one('Rishadan Cutpurse', 'edict');
    expect(edict.condition).toMatch(/unless they pay/);
    expect(edict.unless?.mana).toBe(1);
  });
});

describe('the structure the effect layer reads', () => {
  it('ends a trigger before a list that runs to the end of its sentence', () => {
    // "Whenever you cast a noncreature spell, Birds, Frogs, Otters, and Rats you control get
    // +1/+1 until end of turn": the list is what gets +1/+1, not part of the event.
    expectLabel('Valley Floodcaller', {
      label: 'pump',
      kind: 'stats',
      stats: '+1/+1',
      limits: ['subtype:Bird|Frog|Otter|Rat'],
    });
  });
});

describe('references the reference step resolved', () => {
  it('takes what the record a reference points at acted on', () => {
    // "You may search your library and/or graveyard for a card named Angrath, Minotaur Pirate":
    // the card searched for, not the creature destroyed before it.
    expectLabel("Angrath's Fury", {
      label: 'card-advantage',
      object: ['card-in-library'],
      limits: ['named:Angrath, Minotaur Pirate'],
    });
    // "You may tap any number of untapped Vampire creatures you control. If you do, put a +1/+1
    // counter on each of those Vampires."
    expectLabel('Urge to Feed', {
      label: 'counters',
      scope: 'several',
      limits: ['untapped', 'subtype:Vampire'],
    });
    // "... you choose a nonland card from it for each card discarded this way. That player
    // discards those cards": the cards chosen, not the whole hand revealed.
    expectLabel('Last Rites', { label: 'discard', limits: ['not-type:land'] });
  });

  it('counts the rest of a group as the group less a part of known size', () => {
    // "Reveal the top three cards ... An opponent chooses one of them. Put that card into your
    // graveyard and the rest into your hand."
    expectLabel('Murmurs from Beyond', { label: 'card-advantage', cards: [2, 0] });
    // "Reveal the top six cards ... An opponent exiles a nonland card from among them, then you
    // put the rest into your hand."
    expectLabel('Allure of the Unknown', { label: 'card-advantage', cards: [5, 0] });
    // "Put any number of permanent cards from among them onto the battlefield and the rest into
    // your hand": the part may be none, so the rest may be all five.
    expectLabel('Genesis Ultimatum', { label: 'card-advantage', cards: [5, 0] });
  });
});

describe('removal', () => {
  it('destroy, exile, burn, and shrink aimed at an opposing permanent', () => {
    expectLabel('Murder', {
      label: 'removal',
      ability: 0,
      kind: 'destroy',
      repeatable: false,
      speed: 'instant',
      scope: 'one',
      side: 'opponents',
      object: ['creature'],
    });
    expectLabel('Lightning Bolt', { label: 'removal', kind: 'burn', amount: 3 });
    expectLabel('Flametongue Kavu', {
      label: 'removal',
      kind: 'burn',
      amount: 4,
      repeatable: false,
      speed: 'sorcery',
      trigger: /enters/,
    });
    expectLabel('Swords to Plowshares', { label: 'removal', kind: 'exile' });
    expectLabel('Disfigure', {
      label: 'removal',
      kind: 'shrink',
      stats: '-2/-2',
      duration: 'end-of-turn',
    });
    expectLabel('Journey to Nowhere', {
      label: 'removal',
      ability: 0,
      kind: 'exile',
      repeatable: false,
    });
    expectLabel('Vindicate', { label: 'removal', kind: 'destroy', object: ['permanent'] });
    expectLabel('Mogg Fanatic', {
      label: 'removal',
      kind: 'burn',
      repeatable: false,
      cost: ['sacrifice-self'],
    });
  });

  it('keeps a limit or a condition rather than judging it', () => {
    expectLabel('Doom Blade', { label: 'removal', limits: ['not-color:B'] });
    expectLabel('Red Elemental Blast', { label: 'removal', ability: 2, limits: ['color:U'] });
    // "Destroy target permanent if it's red": the condition is the limit.
    expectLabel('Hydroblast', { label: 'removal', ability: 2, limits: ['color:R'] });
  });

  it('is repeatable on a permanent with a tap cost', () => {
    expectLabel('Prodigal Pyromancer', {
      label: 'removal',
      kind: 'burn',
      repeatable: true,
      speed: 'instant',
      cost: ['tap'],
    });
  });

  it('is not bounce, fight, an edict, a steal, a lock, or your own permanent', () => {
    expectNo('Unsummon', 'removal');
    expectNo('Prey Upon', 'removal');
    expectNo('Ram Through', 'removal');
    expectNo('Diabolic Edict', 'removal');
    expectNo('Control Magic', 'removal');
    expectNo('Pacifism', 'removal', 'tempo');
    expectNo('Cloudshift', 'removal');
    expectNo('Restoration Angel', 'removal');
    expectNo('Kor Skyfisher', 'removal', 'tempo');
    // -1/-0 lowers no toughness.
    expectNo('Animate Dead', 'removal');
  });
});

describe('sweeper', () => {
  it('scope all with its side', () => {
    expectLabel('Wrath of God', { label: 'sweeper', kind: 'destroy', scope: 'all', side: 'both' });
    expectLabel('Day of Black Sun', { label: 'sweeper', side: 'both', scope: 'all' });
    expectLabel("In Garruk's Wake", {
      label: 'sweeper',
      side: 'opponents',
      object: ['creature', 'planeswalker'],
    });
    expectLabel('Pyroclasm', { label: 'sweeper', kind: 'burn', amount: 2, side: 'both' });
    expectLabel('Massacre Wurm', {
      label: 'sweeper',
      ability: 0,
      kind: 'shrink',
      side: 'opponents',
      repeatable: false,
    });
    expectLabel('Pestilence', {
      label: 'sweeper',
      ability: 1,
      kind: 'burn',
      side: 'both',
      repeatable: true,
      cost: ['mana'],
    });
    expectLabel("Elspeth, Sun's Champion", {
      label: 'sweeper',
      ability: 1,
      limits: ['power>=4'],
      cost: ['loyalty'],
    });
  });

  it('is not spot removal as well', () => {
    expectNo('Wrath of God', 'removal');
    expectNo('Day of Black Sun', 'removal');
    expectNo('Armageddon', 'sweeper');
  });

  it('is not the copies or kin of a target, which ride with its removal', () => {
    // "Destroy target nonland permanent and all other permanents with the same name as that
    // permanent": removal, no sweeper and no land destruction.
    expectLabel('Maelstrom Pulse', { label: 'removal', kind: 'destroy', scope: 'one' });
    expectNo('Maelstrom Pulse', 'sweeper', 'land-destruction');
    // "Target creature and each other creature that shares a color with it".
    expectNo('Cleansing Beam', 'sweeper');
  });
});

describe('tempo and lockdown', () => {
  it('bounce, tap, and freeze', () => {
    expectLabel('Unsummon', { label: 'tempo', kind: 'bounce', side: 'opponents' });
    expectLabel('Frost Breath', { label: 'tempo', kind: 'tap', scope: 'several' });
    expectLabel('Icy Manipulator', {
      label: 'tempo',
      kind: 'tap',
      repeatable: true,
      cost: ['mana', 'tap'],
      object: ['artifact', 'creature', 'land'],
    });
    expectLabel('Mystic Confluence', { label: 'tempo', ability: 2, kind: 'bounce' });
  });

  it('a lasting lock is lockdown', () => {
    expectLabel('Pacifism', { label: 'lockdown', ability: 1, repeatable: true });
    expectLabel('Arrest', { label: 'lockdown' });
    // "Enchanted permanent is a colorless land ... and loses all other card types": no longer a
    // creature, it can't attack or block.
    expectLabel('Imprisoned in the Moon', {
      label: 'lockdown',
      kind: 'attack-block',
      side: 'opponents',
    });
  });

  it('returning your own permanent is no tempo', () => {
    expectNo('Kor Skyfisher', 'tempo');
  });
});

describe('fight', () => {
  it('needs a creature of your own', () => {
    expectLabel('Prey Upon', { label: 'fight', needs: ['creature-you-control'], speed: 'sorcery' });
    expectLabel('Ram Through', { label: 'fight', needs: ['creature-you-control'] });
    expectLabel('Go for Blood', { label: 'fight', needs: ['creature-you-control'] });
  });
});

describe('card advantage and card flow', () => {
  it('draw two or more, a repeatable draw, regrowth, and a search to hand', () => {
    expectLabel('Divination', {
      label: 'card-advantage',
      kind: 'draw',
      cards: [2, 0],
      repeatable: false,
      speed: 'sorcery',
    });
    expectLabel('Phyrexian Arena', {
      label: 'card-advantage',
      repeatable: true,
      trigger: /upkeep/,
    });
    expectLabel('Mulldrifter', { label: 'card-advantage', ability: 1, repeatable: false });
    expectLabel("Night's Whisper", { label: 'card-advantage' });
    expectLabel('Gravedigger', { label: 'card-advantage', kind: 'regrowth', optional: true });
    expectLabel('Demonic Tutor', { label: 'card-advantage', kind: 'search' });
    expectLabel('Light Up the Stage', { label: 'card-advantage', kind: 'impulse', ability: 1 });
    expectLabel('Village Rites', { label: 'card-advantage', ability: 1 });
    expectLabel('Cultivate', { label: 'card-advantage', kind: 'search' });
  });

  it('a symmetric draw keeps its label with side both', () => {
    expectLabel('Rites of Flourishing', {
      label: 'card-advantage',
      ability: 0,
      side: 'both',
      repeatable: true,
      partial: false,
    });
  });

  it('a cantrip, looting, rummaging, and scry are card flow', () => {
    expectLabel('Opt', { label: 'card-flow' });
    // Draw two, discard two, and again with flashback: counted per card.
    expectLabel('Faithless Looting', { label: 'card-flow', cards: [4, 4] });
    expectLabel('Merfolk Looter', { label: 'card-flow', repeatable: true, cost: ['tap'] });
    expectLabel('Elvish Visionary', { label: 'card-flow', ability: 0 });
    expectLabel('Brainstorm', { label: 'card-flow' });
    expectLabel('Viscera Seer', { label: 'card-flow', kind: 'scry' });
    expectLabel('Big Score', { label: 'card-flow' });
    expectLabel('Cathartic Reunion', { label: 'card-flow', cards: [3, 2] });
    expectLabel('Explore', { label: 'card-flow', ability: 1 });
    expectLabel('Mystic Confluence', { label: 'card-flow', ability: 3 });
    expectLabel('Charming Prince', { label: 'card-flow', ability: 1, kind: 'scry' });
    expectLabel('Mind Stone', { label: 'card-flow', ability: 1, repeatable: false });
  });

  it('one card for one card is not card advantage', () => {
    expectNo('Opt', 'card-advantage');
    expectNo('Faithless Looting', 'card-advantage');
    expectNo('Merfolk Looter', 'card-advantage');
    expectNo('Elvish Visionary', 'card-advantage');
    expectNo('Brainstorm', 'card-advantage');
    expectNo('Cathartic Reunion', 'card-advantage');
    expectNo('Mind Stone', 'card-advantage');
    expectNo('Vampiric Tutor', 'card-advantage');
  });
});

describe('mana', () => {
  it('lasting mana is ramp', () => {
    expectLabel('Llanowar Elves', { label: 'ramp', kind: 'mana', repeatable: true, cost: ['tap'] });
    expectLabel('Sol Ring', { label: 'ramp', kind: 'mana' });
    expectLabel('Azorius Signet', { label: 'ramp', cost: ['mana', 'tap'] });
    expectLabel('Rampant Growth', {
      label: 'ramp',
      kind: 'land',
      repeatable: false,
      speed: 'sorcery',
    });
    expectLabel('Cultivate', { label: 'ramp', kind: 'land' });
    expectLabel('Explore', { label: 'ramp', kind: 'land-drop', ability: 0 });
    expectLabel('Wild Growth', { label: 'ramp', repeatable: true, trigger: /tapped for mana/ });
    expectLabel('Cryptolith Rite', {
      label: 'ramp',
      granted: true,
      repeatable: true,
      side: 'yours',
    });
    expectLabel('Sakura-Tribe Elder', {
      label: 'ramp',
      kind: 'land',
      repeatable: false,
      cost: ['sacrifice-self'],
    });
    expectLabel('Mind Stone', { label: 'ramp', ability: 0 });
  });

  it('one-shot mana is a ritual, and Treasure is a mana token', () => {
    expectLabel('Dark Ritual', { label: 'ritual', speed: 'instant', repeatable: false });
    expectLabel('Lotus Petal', { label: 'ritual', repeatable: false, cost: ['sacrifice-self'] });
    expectLabel('Big Score', { label: 'mana-token', amount: 2 });
    expectLabel('Smothering Tithe', {
      label: 'mana-token',
      repeatable: true,
      condition: /doesn't/,
    });
  });

  it('a filter, a land, and a self-sacrificing fetch land are not ramp', () => {
    expectNo('Prismite', 'ramp', 'ritual');
    expectNo('Evolving Wilds', 'ramp');
    expectNo('Command Tower', 'ramp');
    expectNo("Rogue's Passage", 'ramp');
    expectNo('Bojuka Bog', 'ramp');
    expectNo('Dark Ritual', 'ramp');
    expectNo('Lotus Petal', 'ramp');
    expectNo('Rites of Flourishing', 'ramp');
  });
});

describe('the stack, hands, and libraries', () => {
  it('counterspells', () => {
    expectLabel('Counterspell', { label: 'counterspell', speed: 'instant', object: ['spell'] });
    expect(
      labelsOf('Mystic Confluence').find((l) => l.label === 'counterspell')!.unless?.text,
    ).toBe('unless its controller pays {3}');
    expectLabel('Red Elemental Blast', { label: 'counterspell', ability: 1, limits: ['color:U'] });
  });

  // "Creature or legendary spell", "triggered ability or colorless spell": the last noun's words
  // are its own, so neither is a legendary creature or a colorless ability. Each alternative
  // that narrows the object is said in one limit, joined by "|".
  it('what a counter of two kinds can counter', () => {
    const one = (name: string) => labelsOf(name).find((l) => l.label === 'counterspell')!;
    expect([one('Icy Reception').object, one('Icy Reception').limits]).toEqual([
      ['spell'],
      ['type:creature|supertype:legendary'],
    ]);
    expect([one('Consign to Memory').object, one('Consign to Memory').limits]).toEqual([
      ['ability', 'spell'],
      [],
    ]);
    // "A Swamp, Mountain, black permanent, or red permanent" is no black and red Mountain.
    const tap = labelsOf('Royal Decree').find((l) => l.label === 'tempo')!;
    expect([tap.object, tap.limits]).toEqual([['permanent'], ['subtype:Mountain|color:B|color:R']]);
  });

  it("discard of an opponent's hand", () => {
    expectLabel('Mind Rot', { label: 'discard', side: 'opponents', amount: 2 });
    expectLabel('Thoughtseize', { label: 'discard', side: 'opponents' });
    expectLabel('Liliana of the Veil', {
      label: 'discard',
      ability: 0,
      side: 'both',
      speed: 'sorcery',
      cost: ['loyalty'],
      repeatable: true,
    });
  });

  it('mill on either side', () => {
    expectLabel('Tome Scour', { label: 'mill', side: 'opponents', amount: 5 });
    expectLabel("Stitcher's Supplier", { label: 'mill', side: 'yours', repeatable: false });
  });

  it('tutors name where the card goes', () => {
    expectLabel('Demonic Tutor', { label: 'tutor', kind: 'hand' });
    expectLabel('Vampiric Tutor', { label: 'tutor', kind: 'library-top' });
    expectLabel('Entomb', { label: 'tutor', kind: 'graveyard' });
    expectNo('Rampant Growth', 'tutor');
    expectNo('Cultivate', 'tutor');
  });
});

describe('life', () => {
  it('lifegain keeps who gains it', () => {
    expectLabel('Soul Warden', { label: 'lifegain', repeatable: true, side: 'yours' });
    expectLabel('Swords to Plowshares', { label: 'lifegain', side: 'opponents' });
    // Its controller searches for the land: the exiled creature's controller ramps, not you.
    expectNo('Path to Exile', 'ramp');
    expectLabel('Charming Prince', { label: 'lifegain', ability: 2, amount: 3 });
    expectLabel('Approach of the Second Sun', { label: 'lifegain', amount: 7 });
  });

  it('drain is a loss for them and a gain for you in one ability', () => {
    expectLabel('Zulaport Cutthroat', { label: 'drain', repeatable: true });
    expectLabel('Zulaport Cutthroat', { label: 'player-damage', side: 'opponents' });
    expectNo("Night's Whisper", 'drain');
    expectNo('Phyrexian Arena', 'drain');
  });

  it('player damage and life loss keep their side', () => {
    expectLabel('Lightning Bolt', { label: 'player-damage', side: 'opponents' });
    expectLabel('Pestilence', { label: 'player-damage', ability: 1, side: 'both' });
    expectLabel('Massacre Wurm', { label: 'player-damage', ability: 1, side: 'opponents' });
    expectLabel("Night's Whisper", { label: 'player-damage', side: 'yours' });
    expectLabel('Thoughtseize', { label: 'player-damage', side: 'yours' });
  });
});

describe('creatures and combat', () => {
  it('token makers carry the token', () => {
    expectLabel('Raise the Alarm', {
      label: 'token-maker',
      kind: 'creature',
      tokenCount: 2,
      speed: 'instant',
    });
    expectLabel('Bitterblossom', { label: 'token-maker', repeatable: true, kind: 'creature' });
    expectLabel("Elspeth, Sun's Champion", {
      label: 'token-maker',
      ability: 0,
      tokenCount: 3,
      speed: 'sorcery',
    });
    expectLabel('Big Score', { label: 'token-maker', kind: 'noncreature' });
    // The first tokens each turn become copies of a creature: copy tokens, on that condition.
    expectLabel('Esix, Fractal Bloom', { label: 'token-maker', kind: 'copy', ability: 1 });
  });

  it('pump: temporary or lasting, one or the team', () => {
    expectLabel('Giant Growth', {
      label: 'pump',
      kind: 'stats',
      scope: 'one',
      side: 'yours',
      duration: 'end-of-turn',
      stats: '+3/+3',
    });
    expectLabel('Glorious Anthem', {
      label: 'pump',
      scope: 'all',
      duration: 'while',
      repeatable: true,
    });
    expectLabel('Overrun', { label: 'pump', kind: 'stats', scope: 'all', duration: 'end-of-turn' });
    expectLabel('Overrun', { label: 'pump', kind: 'keyword', keywords: ['trample'] });
    expectLabel("Elspeth, Sun's Champion", {
      label: 'pump',
      ability: 2,
      granted: true,
      scope: 'all',
    });
    expectLabel('Lightning Greaves', { label: 'pump', kind: 'keyword', keywords: ['haste'] });
  });

  it('+1/+1 counters on your own creatures', () => {
    expectLabel('Travel Preparations', { label: 'counters', scope: 'several', side: 'yours' });
    expectLabel("Ajani's Pridemate", { label: 'counters', repeatable: true, object: ['self'] });
    expectLabel('Carrion Feeder', { label: 'counters', object: ['self'] });
    expectNo('Hardened Scales', 'counters');
    expectNo('Glorious Anthem', 'counters');
  });

  it('protection and evasion for your own', () => {
    expectLabel('Heroic Intervention', {
      label: 'protection',
      scope: 'all',
      side: 'yours',
      duration: 'end-of-turn',
    });
    expectLabel('Lightning Greaves', { label: 'protection', repeatable: true });
    expectLabel('Jump', { label: 'evasion-grant', duration: 'end-of-turn' });
    expectLabel("Rogue's Passage", {
      label: 'evasion-grant',
      ability: 1,
      repeatable: true,
      cost: ['mana', 'tap'],
    });
    expectLabel("Elspeth, Sun's Champion", {
      label: 'evasion-grant',
      ability: 2,
      granted: true,
      side: 'yours',
    });
    // A permanent made a creature with flying gets evasion too.
    expectLabel('Wind Zendikon', { label: 'evasion-grant', kind: 'keyword', side: 'yours' });
    expectLabel('Halcyon Glaze', {
      label: 'evasion-grant',
      keywords: ['flying'],
      duration: 'end-of-turn',
    });
  });
});

describe('graveyards', () => {
  it('reanimation brings back another card; recursion brings back the card itself', () => {
    expectLabel('Reanimate', { label: 'reanimation', speed: 'sorcery' });
    expectLabel('Zombify', { label: 'reanimation' });
    expectLabel('Reassembling Skeleton', {
      label: 'recursion',
      repeatable: true,
      cost: ['mana'],
    });
    expectNo('Reassembling Skeleton', 'reanimation');
    expectNo('Gravedigger', 'reanimation', 'recursion');
  });

  it('a reading with an unread sentence in the same ability is partial', () => {
    expectLabel('Animate Dead', { label: 'reanimation', partial: true });
    expect(fullyRead(cardEffects(card('Animate Dead'), GRAMMAR))).toBe(false);
    expect(fullyRead(cardEffects(card('Murder'), GRAMMAR))).toBe(true);
    expect(labelsOf('Murder').every((l) => !l.partial)).toBe(true);
  });

  it('graveyard hate exiles a graveyard', () => {
    expectLabel('Bojuka Bog', { label: 'graveyard-hate', repeatable: false });
  });
});

describe('sacrifice', () => {
  it('an outlet sacrifices something other than itself', () => {
    expectLabel('Viscera Seer', {
      label: 'sacrifice-outlet',
      repeatable: true,
      cost: ['sacrifice'],
      object: ['creature'],
    });
    expectLabel('Carrion Feeder', { label: 'sacrifice-outlet', repeatable: true });
    expectLabel('Village Rites', { label: 'sacrifice-outlet', ability: 0, repeatable: false });
    expectNo('Sakura-Tribe Elder', 'sacrifice-outlet');
    expectNo('Mogg Fanatic', 'sacrifice-outlet');
    expectNo('Lotus Petal', 'sacrifice-outlet');
    // "Sacrifice this creature unless you sacrifice a land": the land is yours to choose.
    expectLabel('Bog Elemental', {
      label: 'sacrifice-outlet',
      repeatable: true,
      side: 'yours',
      object: ['land'],
    });
  });

  it('an edict makes another player sacrifice', () => {
    expectLabel('Diabolic Edict', { label: 'edict', side: 'opponents' });
    expectLabel('Fleshbag Marauder', { label: 'edict', side: 'both', repeatable: false });
    expectLabel('Liliana of the Veil', { label: 'edict', ability: 1, side: 'opponents' });
  });
});

describe('keyword lines', () => {
  it('a card with lifelink gains life', () => {
    const l = labelsOf('Vampire Nighthawk').find((x) => x.label === 'lifegain');
    // Lifelink is the third line, the first keyword on it: its records are under -1.
    expect(l).toMatchObject({ ability: 2, kind: 'lifelink', side: 'yours', keyword: 'lifelink' });
    expect(l!.records).toEqual([[-1, 0, 0]]);
  });

  it('cycling is card flow at instant speed, spent once', () => {
    const l = labelsOf('Agonasaur Rex').find((x) => x.keyword === 'cycling');
    expect(l).toMatchObject({
      label: 'card-flow',
      kind: 'draw',
      repeatable: false,
      speed: 'instant',
      cost: { parts: ['mana', 'discard-self'] },
    });
  });

  it('modular puts counters on the card and moves them on death', () => {
    const l = labelsOf('Arcbound Bruiser').filter((x) => x.keyword === 'modular');
    expect(l.map((x) => `${x.label}/${x.kind ?? ''}`).sort()).toEqual([
      'counters/',
      'counters/move',
    ]);
  });

  it('myriad makes token copies', () => {
    const l = labelsOf('Banshee of the Dread Choir').filter((x) => x.keyword === 'myriad');
    expect(l.map((x) => `${x.label}:${x.kind}`)).toEqual(['token-maker:copy', 'copy:token']);
  });

  it('a predefined token does what the token table says, for the player who gets it', () => {
    expectLabel('Big Score', { label: 'mana-token', side: 'yours' });
    // A Treasure sacrifices itself for mana: a mana token, not a ritual.
    expectNo('Big Score', 'ritual');
    expectLabel('Lotus Petal', { label: 'ritual' });
    // "Its controller investigates": the Clue's draw is the opponent's.
    expectLabel('Fateful Absence', { label: 'card-flow', kind: 'draw', side: 'opponents' });
    expectNo('Fateful Absence', 'card-advantage');
    // "Each player creates a Lander token": both sides ramp.
    expectLabel('Edge Rover', { label: 'ramp', kind: 'land', side: 'both' });
  });

  it('a keyword with no effect of its own gives no label', () => {
    expectNo('Acridian', 'sacrifice-outlet');
  });
});

describe('control, copies, and blinks', () => {
  it('steal keeps how long in its kind; a steal for a turn is tempo', () => {
    // "You control enchanted creature": while the Aura stays.
    expectLabel('Control Magic', { label: 'steal', kind: 'while', duration: 'while' });
    // "For as long as this creature remains on the battlefield" is the same, and no condition.
    const sower = labelsOf('Sower of Temptation').find((l) => l.label === 'steal');
    expect(sower).toMatchObject({ kind: 'while', side: 'opponents' });
    expect(sower!.condition).toBeUndefined();
    // "Gain control of target permanent": for good.
    expectLabel('Agent of Treachery', { label: 'steal', kind: 'lasting' });
    // "Gain control of target creature until end of turn": a threaten.
    expectLabel('Act of Treason', { label: 'tempo', kind: 'threaten', duration: 'end-of-turn' });
    expectNo('Act of Treason', 'steal');
    // Won on a clash and lost the same way: the condition stays on the label.
    expectLabel('Captivating Glance', { label: 'steal', condition: /you win/ });
  });

  it('copy', () => {
    expectLabel('Twincast', { label: 'copy', kind: 'spell' });
    expectLabel('Dualcaster Mage', { label: 'copy', kind: 'spell', speed: 'instant' });
  });

  it('blink exiles your own permanent and returns it', () => {
    expectLabel('Cloudshift', { label: 'blink', side: 'yours' });
    expectLabel('Ephemerate', { label: 'blink' });
    expectLabel('Restoration Angel', { label: 'blink', optional: true, speed: 'instant' });
    expectLabel('Charming Prince', { label: 'blink', ability: 3 });
  });
});

describe('lands, rules, and the game', () => {
  it('land destruction', () => {
    expectLabel('Stone Rain', { label: 'land-destruction', scope: 'one' });
    expectLabel('Armageddon', { label: 'land-destruction', scope: 'all', side: 'both' });
    expectLabel('Vindicate', { label: 'land-destruction' });
    expectNo('Stone Rain', 'removal');
  });

  it('stax holds back every player or the opponents', () => {
    expectLabel('Thalia, Guardian of Thraben', { label: 'stax', kind: 'cost', side: 'both' });
    expectLabel('Ghostly Prison', { label: 'stax', kind: 'tax' });
    expectLabel('Rule of Law', { label: 'stax', side: 'both' });
  });

  it('cost reducers for your own spells', () => {
    expectLabel('Foundry Inspector', { label: 'cost-reducer', repeatable: true, side: 'yours' });
    expectNo('Thalia, Guardian of Thraben', 'cost-reducer');
  });

  it('win the game, extra turns, extra combats, goad', () => {
    expectLabel('Laboratory Maniac', { label: 'wincon', condition: /library/ });
    expectLabel('Approach of the Second Sun', { label: 'wincon', condition: /cast/ });
    expectLabel('Time Warp', { label: 'extra-turn', side: 'yours' });
    expectLabel('Relentless Assault', { label: 'extra-combat' });
    expectLabel('Disrupt Decorum', { label: 'goad', scope: 'all', side: 'opponents' });
  });
});

// Rules fixed after the hand check against Scryfall tags; expectations from the printed text.
describe('rules from the tag comparison', () => {
  it('a replacement changes another event and is no answer or life gain', () => {
    expectNo('Rest in Peace', 'removal', 'sweeper');
    expectLabel('Rest in Peace', { label: 'graveyard-hate', scope: 'all' });
    expectNo('Honor Troll', 'lifegain');
  });

  it('explore and clash look at the top card', () => {
    expectLabel('Merfolk Branchwalker', { label: 'counters', kind: 'explore' });
    expectLabel('Merfolk Branchwalker', { label: 'card-flow', kind: 'explore' });
    expectLabel('Broken Ambitions', { label: 'card-flow', kind: 'clash' });
  });

  it('a quoted ability given to a group works on each of them', () => {
    expectLabel('Armor Sliver', {
      label: 'pump',
      scope: 'all',
      granted: true,
      repeatable: true,
      limits: ['subtype:Sliver'],
    });
    expectLabel('Mindlash Sliver', { label: 'sacrifice-outlet', scope: 'all', granted: true });
  });

  it('a fog protects every creature; prevention is protection', () => {
    expectLabel('Lull', { label: 'protection', kind: 'prevent', side: 'both', scope: 'all' });
  });

  it('a drain needs your gain and their loss', () => {
    expectNo('Collapsing Borders', 'drain');
  });

  it('how often: chapters, power-up, "when and whenever", one-shot grants, spent selves', () => {
    expectLabel('Summon: Knights of Round', {
      label: 'token-maker',
      repeatable: true,
      tokenCount: 3,
    });
    expectLabel('Summon: Knights of Round', { label: 'pump', repeatable: false });
    expectLabel('Ultron Drone', { label: 'token-maker', repeatable: false });
    expectLabel('Rendmaw, Creaking Nest', { label: 'token-maker', repeatable: true, side: 'both' });
    expectLabel('Launch the Fleet', { label: 'token-maker', repeatable: false, granted: true });
    expectLabel("Trickster's Talisman", {
      label: 'token-maker',
      kind: 'copy',
      repeatable: false,
      granted: true,
    });
    expectLabel('Splinter Twin', { label: 'token-maker', kind: 'copy', repeatable: true });
    expectLabel('Venomous Brutalizer', {
      label: 'counters',
      kind: 'proliferate',
      scope: 'several',
      repeatable: false,
    });
  });

  it('removing what the ability made is no answer and no outlet', () => {
    expectNo('Splinter Twin', 'removal');
    expectNo('Kindred Charge', 'removal', 'sacrifice-outlet');
    expectLabel('Kindred Charge', { label: 'token-maker', kind: 'copy' });
    expectNo('Fatal Frenzy', 'sacrifice-outlet');
  });

  it('costs read as alternatives; a discard is avoided only by paying another price', () => {
    expectLabel('Final Payment', { label: 'sacrifice-outlet', cost: ['sacrifice'] });
    expectLabel('Final Payment', { label: 'removal', kind: 'destroy' });
    // "Then discard a card unless you attacked this turn": a condition, so the card spends one.
    expectLabel('Chart a Course', { label: 'card-flow', cards: [2, 1] });
    // "If you do, discard a card unless a permanent entered face down": a repeatable loot.
    expectLabel('Oblivious Bookworm', { label: 'card-flow', kind: 'draw', cards: [1, 1] });
    expectNo('Oblivious Bookworm', 'card-advantage');
    // "Discard two cards unless you discard an artifact card": one card at least.
    expectLabel('Thirst for Knowledge', { label: 'card-advantage', cards: [3, 1] });
    // "Unless you return a land you control to its owner's hand": another price, no card spent.
    expectLabel('Tragic Lesson', { label: 'card-advantage', cards: [2, 0] });
  });

  it('connive, learn, the monarch, and playing from the top of your library count cards', () => {
    // Connive: draw a card, then discard a card.
    expectLabel("Raffine's Silencer", { label: 'card-flow', kind: 'draw', cards: [1, 1] });
    expectLabel('Mob Lookout', { label: 'card-flow', kind: 'draw', cards: [1, 1] });
    expectLabel('Security Bypass', { label: 'card-flow', kind: 'draw', repeatable: true });
    // Learn counts as its rummage: the decks have no sideboard to fetch a Lesson from.
    expectLabel('Divide by Zero', { label: 'card-flow', kind: 'draw', cards: [1, 1] });
    // The monarch draws a card each end step: an open number of cards.
    expectLabel('Emberwilde Captain', { label: 'card-advantage', kind: 'draw' });
    expectLabel('Future Sight', { label: 'card-advantage', kind: 'impulse', repeatable: true });
    expectLabel('Courser of Kruphix', { label: 'card-advantage', kind: 'impulse' });
  });

  it('keyword counters, Lander tokens, mana a land makes anyway', () => {
    expectLabel('Void Beckoner', { label: 'pump', kind: 'counter' });
    expectLabel('Dauntless Scrapbot', { label: 'ramp', kind: 'land' });
    expectLabel('Dauntless Scrapbot', { label: 'graveyard-hate', side: 'opponents' });
    expectNo('Abundant Growth', 'ramp');
    expectLabel('Abundant Growth', { label: 'card-flow', cards: [1, 0] });
  });

  it('a colored permanent is no land', () => {
    expectLabel('Celestial Purge', { label: 'removal', kind: 'exile' });
    expectNo('Celestial Purge', 'land-destruction');
  });
});

describe('rules from the role check (eval/roles-on-labels.md)', () => {
  it('an answer on a creature fighting yours needs combat', () => {
    // "Whenever this creature deals combat damage to a creature, destroy that creature."
    expectLabel('Serpentine Basilisk', {
      label: 'removal',
      kind: 'destroy',
      side: 'opponents',
      needs: ['combat'],
    });
    // "Whenever enchanted creature deals damage to a creature, destroy the other creature."
    expectLabel('Venomous Fangs', { label: 'removal', ability: 1, needs: ['combat'] });
    // The same, in a quoted ability given until end of turn.
    expectLabel('Simic Basilisk', { label: 'removal', granted: true, needs: ['combat'] });
    // Flanking: "the blocking creature gets -1/-1".
    expectLabel('Benalish Cavalry', { label: 'removal', kind: 'shrink', needs: ['combat'] });
    expect(labelsOf('Murder')[0]!.needs).toBeUndefined();
    // "Whenever equipped creature blocks or becomes blocked by a Vampire, destroy that creature."
    expectLabel('Wooden Stake', { label: 'removal', side: 'opponents', needs: ['combat'] });
    // "When enchanted creature blocks, destroy it": "it" is the enchanted creature itself.
    const dwindle = labelsOf('Dwindle').find((l) => l.label === 'removal');
    expect(dwindle).toMatchObject({ side: 'opponents' });
    expect(dwindle!.needs).toBeUndefined();
  });

  it('a steal or a goad after a help is still aimed at an opponent', () => {
    // "Untap target nonlegendary creature and gain control of it until end of turn."
    expectLabel('Blind with Anger', { label: 'tempo', kind: 'threaten', side: 'opponents' });
    // "Equipped creature gets +2/+0 and is goaded. {1}: Attach this Equipment to target creature an opponent controls."
    expectLabel('Bloodthirsty Blade', { label: 'goad', side: 'opponents' });
    // "Return enchanted creature card to the battlefield under your control ... Enchanted creature gets -1/-0."
    expectNo('Animate Dead', 'lockdown');
  });

  it('what an ability lent you, put onto the battlefield, or equipped is yours', () => {
    // "Return the top creature card of your graveyard to the battlefield. That creature
    // gains haste until end of turn. Exile it at the beginning of the next end step."
    expectNo('Shallow Grave', 'removal');
    expectNo('Corpse Dance', 'removal');
    // "When the creature put onto the battlefield with this enchantment dies, exile it."
    expectNo('Diabolic Servitude', 'removal');
    // "Target creature gains islandwalk ... destroy that creature."
    expectNo('War Barge', 'removal');
    expectLabel('War Barge', { label: 'evasion-grant', side: 'yours' });
    // Equipment is only ever on your own creature.
    expectNo('Hot Soup', 'removal');
    expectNo("Captain's Hook", 'removal', 'land-destruction');
    expectLabel("Captain's Hook", { label: 'pump', side: 'yours' });
  });

  it('an Aura that helps its creature is meant for yours; its enchant line says what it may enchant', () => {
    // "Enchanted creature gets +3/+3. At the beginning of the upkeep ..., put a -1/-1 counter on that creature."
    expectNo('Unstable Mutation', 'removal');
    expectLabel('Unstable Mutation', { label: 'pump', side: 'yours' });
    // "Enchanted creature has flying. Enchanted creature can block only creatures with flying."
    expectNo('Air Bladder', 'lockdown');
    // "Enchant creature you control"
    expectNo('Cocoon', 'tempo', 'lockdown');
    // "+2/+2 as long as it's a Vampire. Otherwise, it gets -2/-2": the help has a condition.
    expectLabel('Gift of Fangs', { label: 'removal', kind: 'shrink', side: 'opponents' });
    // "Enchant artifact or enchantment ... Destroy enchanted permanent."
    expectLabel('Quiet Disrepair', { label: 'removal', object: ['artifact', 'enchantment'] });
    expect(labelsOf('Quiet Disrepair').find((l) => l.label === 'removal')!.object).not.toContain(
      'permanent',
    );
    expectNo('Quiet Disrepair', 'land-destruction');
    // "Enchant red or green creature ... You control enchanted creature."
    expectLabel('Mind Harness', { label: 'steal', limits: ['color:R|G'] });
  });

  it('a freeze for one untap step is tempo; a conditional one keeps its condition', () => {
    // "Tap that creature. It doesn't untap during its controller's next untap step."
    expectLabel('Scion of Stygia', { label: 'tempo', ability: 3, kind: 'freeze' });
    expectNo('Scion of Stygia', 'lockdown');
    // "... doesn't untap during its controller's untap step if it attacked during its controller's last turn."
    expectLabel('Tangle Kelp', { label: 'lockdown', kind: 'freeze', condition: /attacked/ });
    // "... doesn't untap during its controller's untap step for as long as you control this creature."
    expectLabel('Dungeon Geists', { label: 'lockdown', kind: 'freeze', side: 'opponents' });
    expect(
      labelsOf('Dungeon Geists').find((l) => l.label === 'lockdown')!.condition,
    ).toBeUndefined();
  });

  it('a lockdown or a restriction for a turn keeps what it stops in its kind', () => {
    expectLabel('Pacifism', { label: 'lockdown', kind: 'attack-block' });
    expectLabel('Arrest', { label: 'lockdown', kind: 'attack-block' });
    // "... and its activated abilities can't be activated": "its" is the enchanted creature.
    expectLabel('Arrest', { label: 'lockdown', kind: 'activate', side: 'opponents' });
    // '"{T}: Add {C}. This mana can't be spent to cast a nonartifact spell."': restricted
    // mana in a quoted ability, and in a Powerstone token's.
    const spent = /^spend-only: This mana can't be spent to cast a nonartifact spell$/;
    for (const name of ['Battery Bearer', 'Argothian Opportunist'])
      expect(
        labelsOf(name)
          .find((l) => l.label === 'ramp')!
          .limits.some((x) => spent.test(x)),
        name,
      ).toBe(true);
    // "Whenever Grunn attacks alone, double its power and toughness": "its" is Grunn.
    expectLabel('Grunn, the Lonely King', { label: 'pump', kind: 'stats', object: ['self'] });
    expectLabel('Forced Worship', { label: 'lockdown', kind: 'attack' });
    expectLabel('Demotion', { label: 'lockdown', kind: 'block' });
    expectLabel('Stupefying Touch', { label: 'lockdown', kind: 'activate' });
    expectLabel('Panic', { label: 'tempo', kind: 'block', duration: 'end-of-turn' });
  });

  it('-N/-0 weakens a creature that stays', () => {
    // "Target creature gets -4/-0 until end of turn."
    expectLabel('Stream of Unconsciousness', {
      label: 'tempo',
      kind: 'weaken',
      side: 'opponents',
      speed: 'instant',
    });
    expectNo('Stream of Unconsciousness', 'removal');
    // "Enchanted creature gets -4/-0."
    expectLabel('Aether Meltdown', { label: 'lockdown', kind: 'weaken', ability: 3 });
    // "Enchanted creature gets -2/-0 and loses all abilities."
    expectLabel('Mystic Subdual', { label: 'lockdown', kind: 'weaken' });
  });

  it('"if it\'s an artifact" narrows what the record acts on', () => {
    // "Tap target permanent. If it's an artifact, destroy it."
    expectLabel('Topple the Statue', {
      label: 'removal',
      object: ['artifact'],
    });
    expect(
      labelsOf('Topple the Statue').find((l) => l.label === 'removal')!.condition,
    ).toBeUndefined();
    expectLabel('Topple the Statue', { label: 'tempo', kind: 'tap', object: ['permanent'] });
    expectNo('Topple the Statue', 'land-destruction');
  });

  it('a player exiling one of their own is an edict, not removal', () => {
    // "Target opponent exiles a creature they control."
    expectLabel('Doomfall', { label: 'edict', kind: 'exile', side: 'opponents' });
    expectNo('Doomfall', 'removal');
    // "Each player exiles a creature they control."
    expectLabel('Swallow the Hero Whole', { label: 'edict', kind: 'exile', side: 'both' });
    expectNo('Swallow the Hero Whole', 'removal');
  });

  it('a vote picks one; each player marking one is several, not all', () => {
    // "Each player votes for a nonland permanent you don't control. Exile each permanent with the most votes."
    expectLabel("Council's Judgment", {
      label: 'removal',
      kind: 'exile',
      scope: 'one',
      side: 'opponents',
    });
    expectNo("Council's Judgment", 'sweeper', 'land-destruction');
    expectLabel("Vault 11: Voter's Dilemma", { label: 'removal', kind: 'destroy', scope: 'one' });
    expectNo("Vault 11: Voter's Dilemma", 'sweeper');
    // "Each player chooses a nonland permanent and puts a doom counter on it. ... Destroy each permanent with a doom counter on it."
    expectLabel('Eye of Doom', { label: 'removal', scope: 'several', side: 'both' });
    expectNo('Eye of Doom', 'sweeper', 'land-destruction');
    // "Each player chooses a creature they control. Destroy the rest.": a sweeper that spares one each.
    expectLabel('Divine Reckoning', { label: 'sweeper', limits: ['not-chosen'] });
  });

  it('overload reads both ways to cast the spell', () => {
    expectLabel('Electrickery', {
      label: 'removal',
      kind: 'burn',
      scope: 'one',
      side: 'opponents',
    });
    expectLabel('Electrickery', {
      label: 'sweeper',
      kind: 'burn',
      scope: 'all',
      side: 'opponents',
      condition: /overload/,
    });
    expect(labelsOf('Electrickery').find((l) => l.label === 'sweeper')!.cost?.mana).toBe(2);
    expectLabel('Cyclonic Rift', { label: 'tempo', kind: 'bounce', scope: 'one' });
    expectLabel('Cyclonic Rift', {
      label: 'tempo',
      kind: 'bounce',
      scope: 'all',
      condition: /overload/,
    });
  });

  it('carries the mana of an activation and the face of the ability', () => {
    // "{4}, {T}: Tap target creature."
    const machine = labelsOf("Tyrant's Machine").find((l) => l.label === 'tempo')!;
    expect(machine.cost).toMatchObject({ parts: ['mana', 'tap'], mana: 4 });
    expect(labelsOf('Trip Noose').find((l) => l.label === 'tempo')!.cost?.mana).toBe(2);
    // The tap lives on the crafted back face.
    expectLabel('Inverted Iceberg // Iceberg Titan', { label: 'tempo' });
    expect(
      labelsOf('Inverted Iceberg // Iceberg Titan').find((l) => l.label === 'tempo')!.face,
    ).toBe(1);
    expect(labelsOf('Murder')[0]!.face).toBeUndefined();
  });

  it('untapping a land you control each turn is ramp', () => {
    // "{T}: Untap target Forest."
    expectLabel('Arbor Elf', { label: 'ramp', kind: 'untap', repeatable: true, side: 'yours' });
    expectLabel('Voyaging Satyr', { label: 'ramp', kind: 'untap', repeatable: true });
    // "Draw three cards, then discard three cards. Untap up to three lands." Once: a ritual.
    expectLabel('Frantic Search', { label: 'ritual', kind: 'untap', side: 'yours' });
    expectNo('Frantic Search', 'ramp');
  });

  it('evasion says whether it is full, partial, or a keyword', () => {
    expectLabel("Rogue's Passage", { label: 'evasion-grant', kind: 'unblockable' });
    expectLabel('Apocalypse Runner', { label: 'evasion-grant', kind: 'unblockable' });
    // "Can't be blocked by creatures with power 2 or greater"
    expectLabel('Arctic Foxes', { label: 'evasion-grant', kind: 'partial' });
    expectLabel('Jump', { label: 'evasion-grant', kind: 'keyword', keywords: ['flying'] });
  });

  it('counts cards per card where a keyword gives an ability a second time, judged per cast', () => {
    // "Draw a card." with flashback: two cards from one, but each cast is a cantrip.
    expectLabel('Think Twice', { label: 'card-flow', kind: 'draw', cards: [2, 0] });
    expectNo('Think Twice', 'card-advantage');
    // An enters draw with unearth: it enters twice, a cantrip each time.
    expectLabel('Scrapwork Rager', { label: 'card-flow', kind: 'draw', cards: [2, 0] });
    // Sacrificing it draws, and so does its going to the graveyard.
    expectLabel('Implement of Examination', { label: 'card-advantage', cards: [2, 0] });
    // "Investigate twice": two Clues, each a draw, by the count in the guideline.
    expectLabel('Wavesifter', { label: 'card-advantage', kind: 'draw', cards: [2, 0] });
  });
});

describe('rules from the second role check', () => {
  it('reads "those creatures fight each other" as a fight of the two targets', () => {
    // "Choose target creature you control and target creature you don't control. ... Then those
    // creatures fight each other."
    for (const n of ['Blizzard Brawl', 'Joust', 'Tail Swipe'])
      expectLabel(n, {
        label: 'fight',
        kind: 'fight',
        side: 'opponents',
        needs: ['creature-you-control'],
      });
    // "Target creature fights another target creature": two creatures that may both be theirs.
    for (const n of ['Blood Feud', 'Clash of Titans']) {
      expectLabel(n, { label: 'fight', kind: 'fight', side: 'opponents' });
      expect(labelsOf(n).find((l) => l.label === 'fight')!.needs).toBeUndefined();
    }
    // "Choose two target creatures that share no creature types. Those creatures fight each other."
    expectLabel("Rivals' Duel", { label: 'fight', kind: 'fight', side: 'opponents' });
  });

  it('reads +N/-N that can kill as shrink removal, and a bigger power gain as a pump', () => {
    // "Target creature gets +4/-4 until end of turn."
    expectLabel('Auger Spree', {
      label: 'removal',
      kind: 'shrink',
      side: 'opponents',
      amount: 4,
    });
    expectNo('Auger Spree', 'pump');
    for (const [n, a] of [
      ['Flowstone Infusion', 2],
      ['Lash of Malice', 2],
      ['Spatial Contortion', 3],
      ['Nameless Inversion', 3],
    ] as const)
      expectLabel(n, { label: 'removal', kind: 'shrink', side: 'opponents', amount: a });
    // "Enchanted creature gets +2/-1": more power than toughness lost, a pump.
    expectLabel('Riot Spikes', { label: 'pump', side: 'yours' });
    expectNo('Riot Spikes', 'removal');
    // "-2/-2 until end of turn" keeps its amount.
    expectLabel('Disfigure', { label: 'removal', kind: 'shrink', amount: 2 });
  });

  it('reads a base power and toughness of 0/0 as removal and 1/1 or 0/1 as weaken', () => {
    // "Target creature has base power and toughness 0/0 until end of turn."
    expectLabel('Multiply by Zero', { label: 'removal', kind: 'shrink', side: 'opponents' });
    // "... 1/1 until end of turn": for a turn.
    expectLabel('Diminish', { label: 'tempo', kind: 'weaken', side: 'opponents' });
    // An Aura: "loses all abilities and has base power and toughness 1/1".
    expectLabel('Utter Insignificance', { label: 'lockdown', kind: 'weaken', side: 'opponents' });
    // A creature you take: "You control enchanted creature. Enchanted creature has base power
    // and toughness 1/1, has deathtouch".
    expectNo('Coerced to Kill', 'lockdown', 'tempo');
  });

  it("reads an Aura that costs the enchanted creature's controller as aimed at theirs", () => {
    // Enchanted creature has "At the beginning of your upkeep, sacrifice a creature."
    expectLabel('Inevitable End', { label: 'edict', side: 'opponents', granted: true });
    expectNo('Inevitable End', 'sacrifice-outlet');
    // "At the beginning of your upkeep, enchanted creature's controller sacrifices it".
    expectLabel('Parasitic Implant', { label: 'edict', side: 'opponents' });
    // "... sacrifice this creature unless you pay its mana cost": a tax, so a condition.
    expectLabel('Pendrell Flux', { label: 'edict', side: 'opponents', condition: /unless/ });
    expectNo('Pendrell Flux', 'sacrifice-outlet');
    // "Enchanted creature gets +3/+2. When this Aura leaves the battlefield, destroy enchanted
    // creature." With fading 1: removal, not a pump of yours.
    expectLabel('Parallax Dementia', { label: 'removal', kind: 'destroy', side: 'opponents' });
    expectNo('Parallax Dementia', 'pump');
    // "+3/+3. At the beginning of the upkeep of enchanted creature's controller, put a -1/-1
    // counter on that creature": a pump with a drawback, still yours.
    expectLabel('Unstable Mutation', { label: 'pump', side: 'yours' });
  });

  it('reads an exile whose return is on a branch as removal, a blink of yours only on your branch', () => {
    // "If the gift wasn't promised, return that creature to the battlefield": removal of theirs,
    // and a blink of yours when you keep the gift.
    expectLabel('Parting Gust', { label: 'removal', kind: 'exile', side: 'opponents' });
    expectLabel('Parting Gust', { label: 'blink', side: 'yours' });
    // "you may pay {3}{B}. If you don't, return that card to the battlefield".
    expectLabel('Koya, Death from Above', { label: 'removal', kind: 'exile' });
    expectNo('Koya, Death from Above', 'blink');
  });

  it('reads a kicker condition as a choice, not a condition', () => {
    // "When this creature enters, if it was kicked, target player sacrifices a creature".
    const l = labelsOf('Gatekeeper of Malakir').find((x) => x.label === 'edict')!;
    expect(l.side).toBe('opponents');
    expect(l.condition).toBeUndefined();
    expect(l.choice).toBe('if it was kicked');
  });

  it('reads "if it was kicked" on a card without kicker as a limit on the target', () => {
    // "Counter target spell if it was kicked."
    const l = labelsOf("Ertai's Trickery").find((x) => x.label === 'counterspell')!;
    expect(l.limits).toContain('kicked');
    expect(l.condition).toBeUndefined();
    expect(l.choice).toBeUndefined();
  });

  it('reads annihilator as an edict on each attack', () => {
    // "Annihilator 2 (Whenever this creature attacks, defending player sacrifices two permanents".
    expectLabel("Ulamog's Crusher", {
      label: 'edict',
      side: 'opponents',
      repeatable: true,
      trigger: /attacks/,
    });
  });

  it('reads a Saga answer that ends with the Saga as temporary', () => {
    // "Tap target creature an opponent controls. It doesn't untap ... for as long as you control
    // this Saga."
    expectLabel('Time of Ice', {
      label: 'tempo',
      kind: 'freeze',
      side: 'opponents',
      duration: 'saga',
    });
    expectNo('Time of Ice', 'lockdown');
    // "I — Exile up to one target creature. ... III — Return the exiled card to the battlefield".
    expectLabel('The Princess Takes Flight', {
      label: 'tempo',
      kind: 'exile',
      side: 'opponents',
      duration: 'saga',
    });
    expectNo('The Princess Takes Flight', 'removal');
  });

  it('reads a sacrifice the player may decline as no edict', () => {
    // "Each player may sacrifice a creature. ... Each player who didn't ... loses 3 life."
    expectNo('Distract the Hydra', 'edict');
  });

  it('reads a granted "when this creature dies, return it" as protection', () => {
    for (const n of ['Feign Death', 'Not Dead After All'])
      expectLabel(n, { label: 'protection', kind: 'return', side: 'yours', granted: true });
  });

  it('reads preventing the damage a target creature deals as tempo', () => {
    // "Prevent all combat damage that would be dealt by target attacking creature this turn."
    expectLabel('Warning', { label: 'tempo', kind: 'prevent', side: 'opponents' });
    // "The next time target creature would deal damage this turn, prevent that damage."
    expectLabel('Awe Strike', { label: 'tempo', kind: 'prevent', side: 'opponents' });
  });

  it('reads damage after a power-only pump as removal', () => {
    // "Target creature gets +2/+0 until end of turn. Burning Cloak deals 2 damage to that
    // creature."
    expectLabel('Burning Cloak', {
      label: 'removal',
      kind: 'burn',
      side: 'opponents',
      amount: 2,
    });
  });

  it('reads "that player" after combat damage to a player as an opponent', () => {
    // "Whenever this creature deals combat damage to a player, choose one — That player
    // returns a permanent ... That player discards a card."
    expectLabel('Blizzard Specter', { label: 'tempo', kind: 'bounce', side: 'opponents' });
    expectLabel('Blizzard Specter', { label: 'discard', side: 'opponents' });
  });

  it("reads untapping a permanent each turn as ramp, but not on an opponent's turn", () => {
    // "{T}: Untap another target permanent." A land among them: its mana again.
    expectLabel('Vizier of Tumbling Sands', { label: 'ramp', kind: 'untap', repeatable: true });
    // "Untap target basic land. Activate only during an opponent's upkeep."
    expectNo('Trade Caravan', 'ramp');
  });

  it("reads a token's own death ping as no removal of the card's", () => {
    // "Create a 1/1 red Devil creature token with 'When this token dies, it deals 1 damage to
    // any target.'"
    expectNo('Tibalt, Rakish Instigator', 'removal');
    expectLabel('Tibalt, Rakish Instigator', { label: 'player-damage', granted: true });
  });

  it('reads a token given a sacrifice-for-mana ability afterwards as a mana token', () => {
    // "you may create a 0/1 colorless Eldrazi Spawn creature token. It has 'Sacrifice this
    // token: Add {C}.'"
    expectLabel('Awakening Zone', { label: 'mana-token', side: 'yours', repeatable: true });
    expectNo('Awakening Zone', 'ritual');
  });

  it("reads a card cast from an opponent's library as yours once cast", () => {
    // "You may cast that card ... If you cast a creature spell this way, it gains haste".
    expectLabel('Strago and Relm', { label: 'pump', side: 'yours', keywords: ['haste'] });
  });
});

describe('rules from the second role check: their edges', () => {
  it('reads a delayed harm after a power-only pump as removal too', () => {
    // "Target attacking or blocking creature gets +4/+0 until end of turn. Destroy that
    // creature at the beginning of the next end step."
    expectLabel('Blood Frenzy', { label: 'pump', side: 'yours' });
    expectLabel('Blood Frenzy', {
      label: 'removal',
      kind: 'destroy',
      side: 'opponents',
      limits: ['attacking|blocking'],
    });
    // "Target creature gains trample and gets +X/+0 ... destroy that creature if it attacked
    // this turn": trample helps it, so the destroy is the price.
    expectNo('Berserk', 'removal');
  });

  it("reads an Aura's own enters counters as a help and its condition's permanent as attached", () => {
    // "When this Aura enters, put X +1/+1 counters on enchanted permanent. As long as enchanted
    // permanent is a creature, it has base power and toughness 1/1."
    expectNo('Awakened Awareness', 'lockdown');
    // "You control enchanted permanent ... tap enchanted permanent": yours once taken.
    expectLabel('Tractor Beam', { label: 'steal', side: 'opponents' });
    expectNo('Tractor Beam', 'tempo', 'lockdown');
    // "This Aura deals 2 damage to enchanted artifact's controller."
    expectLabel('Gremlin Infestation', { label: 'player-damage', side: 'opponents' });
    // Goaded: an opponent's creature, whatever it gives it.
    expectNo('Redemption Arc', 'protection');
  });

  it('tells a sacrifice of your own permanent and your choice of edict from an edict', () => {
    // "{7}: Hold for Ransom's controller sacrifices it": you sacrifice the Aura.
    expectNo('Hold for Ransom', 'edict');
    // "you may have target opponent sacrifice a creature of their choice".
    expectLabel('Predatory Nightstalker', { label: 'edict', side: 'opponents' });
  });

  it('untaps a permanent as ramp only in an ability you activate', () => {
    // "whenever a creature you control deals combat damage to a player, you may tap or untap
    // target permanent": an event, not mana each turn.
    expectNo('Derevi, Empyrial Tactician', 'ramp');
  });

  it("counts each token's cost and a card exiled from your hand as spent", () => {
    // "Create two Blood tokens": each discards a card and draws one.
    expectLabel("Vampire's Kiss", { label: 'card-flow', cards: [2, 2], granted: true });
    // "{T}: Draw a card, then exile a card from your hand face down": a repeatable loot.
    expectLabel('Bane Alley Broker', {
      label: 'card-flow',
      repeatable: true,
      cards: [1, 1],
    });
  });
});

describe('rules from the display tags check', () => {
  it('tells damage to a player from life loss', () => {
    expectLabel('Lightning Bolt', { label: 'player-damage', kind: 'damage', amount: 3 });
    // "Target player draws two cards and loses 2 life."
    expectLabel('Sign in Blood', { label: 'player-damage', kind: 'life-loss', amount: 2 });
  });

  it("reads damage equal to the card's own power or toughness as a bite", () => {
    // "you may have it deal damage equal to its power to target creature defending player controls"
    expectLabel('Cyclops Gladiator', { label: 'fight', kind: 'bite', needs: ['self'] });
    expectNo('Cyclops Gladiator', 'removal');
    // "{R}, {T}: This creature deals damage equal to its power to target creature."
    expectLabel('Vein Drinker', { label: 'fight', kind: 'bite', needs: ['self'] });
    // Given: "{T}: This creature deals damage equal to its power to target creature."
    expectLabel('Gruesome Slaughter', {
      label: 'fight',
      kind: 'bite',
      needs: ['creature-you-control'],
      granted: true,
    });
    // "deals X damage to any target, where X is the number of fuse counters": burn.
    expectLabel('Incendiary', { label: 'removal', kind: 'burn' });
  });

  it('reads the card naming itself in a quoted cost as the card', () => {
    // Equipped creature has "{1}, {T}, Sacrifice Ninja's Kunai: Ninja's Kunai deals 3 damage".
    expectNo("Ninja's Kunai", 'sacrifice-outlet');
    expectLabel("Ninja's Kunai", { label: 'removal', kind: 'burn', repeatable: false });
    // "you may sacrifice a Blood token": an outlet for Blood tokens still.
    expectLabel('Bloodcrazed Socialite', { label: 'sacrifice-outlet' });
  });

  it('does not read a card from the library in its place as a blink', () => {
    // "its controller reveals cards ... puts that card onto the battlefield"
    expectNo('Chaotic Transformation', 'blink', 'removal');
    expectNo('Identity Echo', 'blink');
    // "shuffles the rest into their library" orders nothing.
    expectNo('Polymorph', 'card-flow');
    // The same card comes back by way of the library: "Then they put it onto the battlefield".
    expectLabel('The Grand Tour', { label: 'blink' });
  });

  it("reads the card's own tokens, exiled lands, and an opponent's search on the right side", () => {
    // "create a token that's a copy ... Exile those tokens at end of combat."
    expectNo('Mirror Match', 'removal');
    // "create three 0/1 black Serf creature tokens ... exile all Serf tokens"
    expectNo('Sengir Autocrat', 'sweeper');
    // "return the exiled card to the battlefield under its owner's control"
    expectNo('Petravark', 'ramp');
    expectLabel('Petravark', { label: 'land-destruction', side: 'opponents' });
    // "Search that player's library ... The player puts those cards into their hand"
    expectNo('Head Games', 'tutor');
  });

  it('reads a phase-out until the card leaves as removal, or a sweeper for all', () => {
    expectLabel('Oubliette', { label: 'removal', kind: 'phase-out', side: 'opponents' });
    expectNo('Oubliette', 'protection');
    expectLabel('Out of Time', { label: 'sweeper', kind: 'phase-out', side: 'both' });
    expectNo('Out of Time', 'removal', 'protection');
  });

  it('tells an exile you may play from an exile for good', () => {
    // "exile it face down ... you may cast that card"
    expectLabel('Beseech the Mirror', { label: 'tutor', kind: 'play' });
    // "Search your library for up to three cards, exile them"
    expectLabel('Foresight', { label: 'tutor', kind: 'exile' });
  });

  it('gives -1/-1 counters their own kind', () => {
    expectLabel('Grim Affliction', { label: 'removal', kind: 'minus-counters', amount: 1 });
  });

  it('counts draws for each card discarded this turn and scarce prices', () => {
    // "discard a card. Then draw a card for each card you've discarded this turn"
    expectLabel('Green Goblin, Revenant', { label: 'card-flow', cards: [1, 1] });
    // "Then discard a card unless you exile a historic card from your graveyard"
    expectLabel("Urza's Tome", { label: 'card-flow', cards: [1, 1], repeatable: true });
    // "Then discard a card at random unless you pay {E}{E}"
    expectLabel('Rush of Inspiration // Crackling Falls', { label: 'card-flow', cards: [2, 1] });
    // "Then discard a card unless you return a land you control to its owner's hand"
    expectLabel('Tragic Lesson', { label: 'card-advantage', cards: [2, 0] });
  });
});

describe('determinism', () => {
  it('the same card gives the same labels', () => {
    for (const n of ['Charming Prince', 'Pestilence', "Elspeth, Sun's Champion"])
      expect(JSON.stringify(labelsOf(n))).toBe(JSON.stringify(labelsOf(n)));
  });
});

describe('keywords from the table and the ways of milling', () => {
  const keywordOf = (name: string, label: string) =>
    labelsOf(name).find((l) => l.label === label)?.keyword;

  it('reads scavenge, reinforce, and awaken as counters on a creature or land of yours', () => {
    // "Scavenge {3}{B}{G} ({3}{B}{G}, Exile this card from your graveyard: Put a number of +1/+1
    // counters equal to this card's power on target creature. Scavenge only as a sorcery.)"
    expectLabel('Dreg Mangler', {
      label: 'counters',
      side: 'yours',
      speed: 'sorcery',
      repeatable: false,
    });
    expect(keywordOf('Dreg Mangler', 'counters')).toBe('scavenge');
    // "Reinforce 2—{2}{G} ({2}{G}, Discard this card: Put two +1/+1 counters on target creature.)"
    expectLabel('Fowl Strike', {
      label: 'counters',
      side: 'yours',
      speed: 'instant',
      repeatable: false,
      amount: 2,
    });
    expect(keywordOf('Fowl Strike', 'counters')).toBe('reinforce');
    // "Reinforce X—{X}{W}{W}": the X is the number of counters.
    expectLabel('Swell of Courage', { label: 'counters', side: 'yours', amount: 'X' });
    // "Awaken 4—{5}{B}{B} (If you cast this spell for {5}{B}{B}, also put four +1/+1 counters on
    // target land you control and it becomes a 0/0 Elemental creature with haste.)"
    expectLabel('Ruinous Path', {
      label: 'counters',
      side: 'yours',
      amount: 4,
      repeatable: false,
      condition: /cast/,
    });
    expect(keywordOf('Ruinous Path', 'counters')).toBe('awaken');
  });

  it('reads transmute as a tutor at sorcery speed', () => {
    // "Transmute {1}{B}{B} ({1}{B}{B}, Discard this card: Search your library for a card with the
    // same mana value as this card, reveal it, put it into your hand, then shuffle.)"
    expectLabel('Dimir House Guard', {
      label: 'tutor',
      side: 'yours',
      speed: 'sorcery',
      repeatable: false,
      limits: ['same-mv'],
    });
    expect(keywordOf('Dimir House Guard', 'tutor')).toBe('transmute');
  });

  it('reads recover as the card returning to your hand, with a cost in mana or an act', () => {
    // "Recover {2}{B} (... you may pay {2}{B}. If you do, return this card from your graveyard to
    // your hand. Otherwise, exile this card.)"
    expectLabel('Grim Harvest', { label: 'recursion', side: 'yours', repeatable: false });
    expect(keywordOf('Grim Harvest', 'recursion')).toBe('recover');
    // "Recover—Pay half your life, rounded up."
    expectLabel("Garza's Assassin", { label: 'recursion', side: 'yours' });
    expect(keywordOf("Garza's Assassin", 'recursion')).toBe('recover');
  });

  it('reads umbra armor as regeneration of the enchanted creature', () => {
    // "Umbra armor (If enchanted creature would be destroyed, instead remove all damage from it and
    // destroy this Aura.)"
    expectLabel('Bear Umbra', { label: 'protection', kind: 'regenerate', side: 'yours' });
    expect(keywordOf('Bear Umbra', 'protection')).toBe('umbra armor');
    // "The next time target land would be destroyed this turn, remove all damage marked on it
    // instead."
    expectLabel('Pyramids', { label: 'protection', kind: 'regenerate', side: 'yours' });
  });

  it('reads cards revealed until one turns up and put into the graveyard as mill', () => {
    // "target player reveals cards from the top of their library until they reveal a land card,
    // then puts those cards into their graveyard."
    expectLabel('Balustrade Spy', { label: 'mill', side: 'opponents', scope: 'one' });
    // "Target opponent reveals cards ... until four land cards are revealed. That player puts all
    // cards revealed this way into their graveyard."
    expectLabel('Mind Funeral', { label: 'mill', side: 'opponents', speed: 'sorcery' });
    // "{G}, {T}: Reveal cards ... until you reveal a basic land card. Put that card into your hand
    // and all other cards revealed this way into your graveyard."
    expectLabel('Hermit Druid', { label: 'mill', side: 'yours', repeatable: true });
    // "Reveal the top four cards ... You may put ... into your hand. Put the rest into your
    // graveyard.": cards chosen from fill your graveyard as kind dig, the rest of the top four.
    expectLabel('Vessel of Nascency', {
      label: 'mill',
      kind: 'dig',
      side: 'yours',
      object: ['card-in-library'],
      limits: ['top'],
    });
  });

  it('reads the rest of cards looked at put into your graveyard as mill kind dig', () => {
    // "look at the top three cards of your library, then put one of them into your hand and the
    // rest into your graveyard."
    expectLabel('Organ Hoarder', { label: 'mill', kind: 'dig', side: 'yours', scope: 'one' });
    // A searched card put into the graveyard is a tutor, not this (Entomb).
    expectNo('Entomb', 'mill');
    // "You may put a land card from among them into your hand. Put the rest into your graveyard."
    expectLabel('Satyr Wayfinder', { label: 'mill', kind: 'dig', object: ['card-in-library'] });
    // "look at that many cards from the top of your library ... Put the rest on the bottom": the
    // library is yours, so is the card gained.
    expectLabel('Doomskar Warrior', { label: 'card-advantage', kind: 'look', side: 'yours' });
  });

  it('marks a player-verb label whose player is a target the caster picks', () => {
    // "Target player mills X cards": aimed at the opponents, yours to pick for your own graveyard.
    expectLabel('Font of Progress', {
      label: 'mill',
      side: 'opponents',
      limits: ['target-player'],
    });
    expectLabel('Ancestral Recall', { label: 'card-advantage', limits: ['target-player'] });
  });

  it('reads dredge as self-mill and the card returning itself', () => {
    // "Dredge 3 (If you would draw a card, you may mill three cards instead. If you do, return
    // this card from your graveyard to your hand.)"
    expectLabel('Shambling Shell', {
      label: 'mill',
      side: 'yours',
      amount: 3,
      keyword: 'dredge',
      optional: true,
    });
    expectLabel('Shambling Shell', { label: 'recursion', keyword: 'dredge' });
  });

  it('reads the older wording of mill', () => {
    // "then puts the top card of their library into their graveyard".
    expectLabel('Largepox', { label: 'mill', side: 'both', scope: 'all', amount: 1 });
  });

  it('reads rad counters on a player as mill on that player', () => {
    // "When this creature enters, target player gets two rad counters."
    expectLabel('Mirelurk Queen', { label: 'mill', side: 'opponents', amount: 2 });
    // "When this creature dies, each opponent gets a number of rad counters equal to its power."
    expectLabel('Feral Ghoul', { label: 'mill', side: 'opponents', scope: 'all' });
    // "Whenever a land you control enters, you may get two rad counters."
    expectLabel('Tato Farmer', { label: 'mill', side: 'yours', optional: true });
    // "Whenever this creature attacks, each player gets two rad counters."
    expectLabel('Screeching Scorchbeast', { label: 'mill', side: 'both', scope: 'all' });
  });
});

describe('repeatable, by the rule in the guideline', () => {
  it('works once as the card enters: a static "enters with" or "as it enters"', () => {
    expectLabel('Bogardan Lancer', { label: 'counters', repeatable: false });
    expectLabel('Pouncing Kavu', { label: 'counters', repeatable: false });
    expectLabel('Gatekeeper Gargoyle', { label: 'counters', repeatable: false });
  });

  it('works once for "Activate only once", monstrosity, and adapt', () => {
    expectLabel('Mild-Mannered Librarian', { label: 'card-flow', repeatable: false });
    expectLabel('Aeromunculus', { label: 'counters', repeatable: false });
    expectLabel('Clay Golem', { label: 'counters', repeatable: false });
  });

  it('works once when a cost joined by "and" sacrifices the card', () => {
    expectLabel('Soul Stair Expedition', {
      label: 'card-advantage',
      repeatable: false,
      cost: ['counters', 'sacrifice-self'],
    });
  });

  it('works once on the branch that uses the card up, again elsewhere', () => {
    // "If that player can't, ..., then you sacrifice this enchantment": the edict repeats.
    expectLabel('Doom Foretold', { label: 'edict', repeatable: true });
    expectLabel('Doom Foretold', { label: 'token-maker', repeatable: false });
    // "Then if it has two or more velocity counters on it, sacrifice it and draw two cards."
    expectLabel('Daredevil Dragster', { label: 'card-advantage', repeatable: false });
    // "Then if ..., sacrifice it. If you do, draw a card": once, so one card is card flow.
    expectLabel('Charitable Levy', { label: 'card-flow', repeatable: false });
    // "Gandalf's owner shuffles him into their library and draws three cards."
    expectLabel('Gandalf, Wandering Wizard', { label: 'card-advantage', repeatable: false });
  });

  it('repeats a trigger on entering and at each upkeep, and a self-blink', () => {
    expectLabel('Obsessive Pursuit', { label: 'token-maker', repeatable: true });
    expectLabel('Obsessive Pursuit', { label: 'card-advantage', kind: 'draw', granted: true });
    expectLabel('Flickering Spirit', { label: 'blink', kind: 'self', repeatable: true });
    expectLabel('Ghost Council of Orzhova', { label: 'blink', kind: 'self', repeatable: true });
  });

  it('gives a die result row and a mode "that hasn\'t been chosen" the roll\'s or once', () => {
    expectLabel('Nothic', { label: 'card-advantage', amount: 2, repeatable: false });
    expectLabel('Scion of Stygia', { label: 'tempo', kind: 'freeze', repeatable: false });
    expectLabel("Survivor's Med Kit", { label: 'card-flow', repeatable: false });
  });

  it('repeats what a token made again and again does, even when it sacrifices itself', () => {
    expectLabel('Magnifying Glass', { label: 'card-advantage', granted: true, repeatable: true });
    // A Treasure's mana is a mana token's, never ramp, however often the card makes them.
    expectLabel('Ancient Copper Dragon', { label: 'mana-token', repeatable: true });
    expectNo('Ancient Copper Dragon', 'ramp');
  });

  it('repeats a spell cast again and again from one card: buyback, retrace', () => {
    expectLabel('Sprout Swarm', { label: 'token-maker', repeatable: true });
    expectLabel('Call the Skybreaker', { label: 'token-maker', repeatable: true });
  });

  it('repeats the monarch: a card at each of your end steps', () => {
    expectLabel('Knights of the Black Rose', { label: 'card-advantage', repeatable: true });
  });
});

describe('card counts from the labeller fixes', () => {
  it('counts the cards kept from a look, not those looked at', () => {
    expectLabel('Impulse', { label: 'card-flow', kind: 'look', cards: [1, 0] });
    expectLabel('Dig Through Time', { label: 'card-advantage', kind: 'look', cards: [2, 0] });
  });

  it('counts a gain that may not come only when nothing sure gains', () => {
    // "If a card with the chosen name was milled this way, you draw a card" beside a sure draw.
    expectLabel('Foreshadow', { label: 'card-flow', cards: [1, 0] });
    // Two cards or one: the lesser branch.
    expectLabel('Predict', { label: 'card-flow', cards: [1, 0] });
  });

  it('decides card advantage per cast', () => {
    // Draw two each cast; jump-start's discard is the second cast's price.
    expectLabel("Chemister's Insight", { label: 'card-advantage', cards: [4, 1] });
  });

  it('reads the token a quoted ability makes (a Blood token rummages)', () => {
    expectLabel('Ceremonial Knife', { label: 'card-flow', granted: true, cards: [1, 1] });
  });

  it('does not take a transform flip for a blink', () => {
    expectNo('Boseiju Reaches Skyward // Branch of Boseiju', 'blink');
  });
});

describe('keywords that make tokens, counters, or searches', () => {
  it('reads token keywords from the keyword table', () => {
    // Fabricate: counters or Servos, one or the other.
    expectLabel('Angel of Invention', {
      label: 'token-maker',
      keyword: 'fabricate',
      tokenCount: 2,
    });
    expectLabel('Angel of Invention', { label: 'counters', keyword: 'fabricate', amount: 2 });
    expectLabel('Arco-Flagellant', { label: 'token-maker', kind: 'copy', keyword: 'squad' });
    expectLabel('Bone-Cairn Butcher', {
      label: 'token-maker',
      keyword: 'mobilize',
      repeatable: true,
      tokenCount: 2,
    });
    // "Mobilize X, where X is the number of creature cards in your graveyard."
    expectLabel('Avenger of the Fallen', { label: 'token-maker', keyword: 'mobilize' });
    expectLabel('Batterbone', {
      label: 'token-maker',
      keyword: 'living weapon',
      repeatable: false,
    });
    expectLabel('Barbed Batterfist', { label: 'token-maker', keyword: 'for mirrodin!' });
    expectLabel("Debtors' Transport", {
      label: 'token-maker',
      keyword: 'afterlife',
      tokenCount: 2,
    });
  });

  it('reads token keyword actions: endure, recruit, populate, and the older "put a token"', () => {
    expectLabel('Anafenza, Unyielding Lineage', { label: 'token-maker', kind: 'creature' });
    expectLabel('Anafenza, Unyielding Lineage', { label: 'counters', amount: 2 });
    expectLabel("Bard's Company", { label: 'token-maker', kind: 'creature' });
    // Populate copies a creature token.
    expectLabel('Wayfaring Temple', { label: 'token-maker', kind: 'creature', repeatable: true });
    expectLabel('Robot Chicken', { label: 'token-maker', kind: 'creature', repeatable: true });
  });

  it('reads counter keywords, once or repeatable by the rule', () => {
    expectLabel('Ainok Bond-Kin', {
      label: 'counters',
      keyword: 'outlast',
      repeatable: true,
      speed: 'sorcery',
    });
    expectLabel('Apprentice Sharpshooter', {
      label: 'counters',
      keyword: 'training',
      repeatable: true,
    });
    expectLabel('Enraged Revolutionary', {
      label: 'counters',
      keyword: 'dethrone',
      repeatable: true,
    });
    expectLabel('Ambitious Augmenter', {
      label: 'counters',
      keyword: 'increment',
      repeatable: true,
    });
    expectLabel('Aquastrand Spider', { label: 'counters', keyword: 'graft', repeatable: false });
    expectLabel('Aquastrand Spider', { label: 'counters', kind: 'move', keyword: 'graft' });
    expectLabel('Burning-Tree Vandal', { label: 'counters', keyword: 'riot', repeatable: false });
    expectLabel('Etched Oracle', { label: 'counters', keyword: 'sunburst', repeatable: false });
    // Sunburst on a noncreature is charge counters.
    expectNo('Baton of Courage', 'counters');
    expectLabel("Raffine's Informant", { label: 'counters', kind: 'connive' });
  });

  it('reads moving and doubling +1/+1 counters', () => {
    expectLabel('Bioshift', { label: 'counters', kind: 'move' });
    expectLabel('Solidarity of Heroes', { label: 'counters', kind: 'double', scope: 'several' });
  });

  it('reads searching keywords: transfigure and type cycling', () => {
    expectLabel('Fleshwrither', { label: 'tutor', kind: 'battlefield', keyword: 'transfigure' });
    expectLabel('Step Through', {
      label: 'tutor',
      kind: 'hand',
      keyword: 'wizardcycling',
      limits: ['subtype:Wizard'],
    });
  });

  it('gives a keyword granted to other creatures its ability', () => {
    // "Equipped creature has menace and mobilize X, where X is its power."
    expectLabel('Infantry Shield', {
      label: 'token-maker',
      keyword: 'mobilize',
      granted: true,
      repeatable: true,
    });
    // "Until end of turn, creatures you control gain persist."
    expectLabel('Cauldron Haze', { label: 'protection', kind: 'return', granted: true });
  });
});

describe('clauses joined by "or"', () => {
  it('reads two clauses as one or the other', () => {
    // "You may discard a card or sacrifice a land. If you do, draw two cards."
    expectLabel('Highway Robbery', { label: 'card-flow', cards: [2, 1] });
  });

  it('does not split under a negation or an open condition', () => {
    // "You can't play lands or cast spells from your hand" is no permission.
    expect(labelsOf('Experimental Frenzy').filter((l) => l.ability === 2)).toEqual([]);
    // "unless that permanent's controller or that player pays {2}" is one condition: the
    // sentence stays unread rather than split into a sure 4 damage and a payment.
    expect(labelsOf('Rhystic Lightning').some((l) => l.amount?.value === 4)).toBe(false);
  });
});

describe('lockdown, damage shields, and untaps from the label fixes', () => {
  it('reads an Aura that prevents the damage of its creature as lockdown, whatever else it gives', () => {
    // "Enchanted creature has shadow" is no help beside "Prevent all damage ... dealt by enchanted creature".
    expectLabel('Temporal Isolation', { label: 'lockdown', kind: 'prevent', side: 'opponents' });
    expectNo('Temporal Isolation', 'evasion-grant');
    expectLabel('Muzzle', { label: 'lockdown', kind: 'prevent', side: 'opponents' });
    // Damage to and by it: what it is on deals none, the Aura's point (Gaseous Form).
    expectLabel('Gaseous Form', { label: 'lockdown', kind: 'prevent', side: 'opponents' });
    expectNo('Gaseous Form', 'protection');
  });

  it("reads damage prevented to and by an attacker as tempo, and one creature's as no fog", () => {
    // "Untap target attacking creature. Prevent all combat damage that would be dealt to and
    // dealt by that creature this turn."
    expectLabel('Maze of Ith', { label: 'tempo', kind: 'prevent', side: 'opponents' });
    // "Prevent all combat damage target creature would deal this turn": not every creature safe.
    expect(
      labelsOf('Azorius Ploy').some((l) => l.label === 'protection' && l.scope === 'all'),
    ).toBe(false);
  });

  it('reads a Saga chapter that prevents the damage of a creature while the Saga stays as tempo', () => {
    expectLabel("Old Fat Spider Can't See Me", {
      label: 'tempo',
      kind: 'prevent',
      side: 'opponents',
      duration: 'saga',
    });
  });

  it('reads damage to your permanents prevented, reduced, or sent elsewhere as protection', () => {
    // "If a source would deal damage to a creature you control, prevent 1 of that damage".
    expectLabel('Lashknife Barrier', {
      label: 'protection',
      kind: 'prevent',
      side: 'yours',
      scope: 'all',
      object: ['creature'],
    });
    expectLabel('Daunting Defender', { label: 'protection', kind: 'prevent', scope: 'all' });
    expectLabel('Phantom Centaur', { label: 'protection', kind: 'prevent', object: ['self'] });
    // "The next 1 damage that would be dealt to enchanted creature this turn is dealt to any target instead".
    expectLabel('Ward of Piety', { label: 'protection', kind: 'prevent', side: 'yours' });
    expectLabel('Charm Peddler', { label: 'protection', kind: 'prevent', object: ['creature'] });
    expectLabel('Kor Chant', { label: 'protection', kind: 'prevent', side: 'yours' });
    expectLabel('Mirrorwood Treefolk', { label: 'protection', kind: 'prevent', object: ['self'] });
    // "Would cause a source to deal damage to that creature".
    expectLabel('Silhouette', { label: 'protection', kind: 'prevent', object: ['creature'] });
    // The damage the card's own creature would deal is no shield.
    expectNo('Weeping Angel', 'protection');
    // Sent to the controller of an opposing creature: no shield for you.
    expectNo('Treacherous Link', 'protection');
  });

  it('reads damage some sources would deal prevented as a fog for those sources', () => {
    // "Prevent all combat damage that would be dealt this turn by creatures with power 4 or greater".
    expectLabel('Thwart the Enemy', { label: 'protection', kind: 'prevent', scope: 'all' });
    expectLabel('Harmless Assault', {
      label: 'protection',
      kind: 'prevent',
      side: 'both',
      scope: 'all',
    });
  });

  it('keeps a shield for you, the player, out of protection', () => {
    expectNo('Circle of Protection: Red', 'protection');
    expectNo('Eye for an Eye', 'protection');
  });

  it('does not read the damage a replacement changes as player damage', () => {
    // "Instead that source deals that much damage to you and Eye for an Eye deals that much damage
    // to that source's controller": only the second is the card's damage.
    expectLabel('Eye for an Eye', { label: 'player-damage', kind: 'damage', side: 'opponents' });
    expect(labelsOf('Eye for an Eye').filter((l) => l.label === 'player-damage')).toHaveLength(1);
    expectNo('Forethought Amulet', 'player-damage');
    expectNo('Divine Presence', 'player-damage');
  });

  it('reads an Aura that returns its creature when it dies as protection, not reanimation', () => {
    // "When enchanted creature dies, return that card to the battlefield under your control".
    for (const name of ['False Demise', 'Unholy Indenture', 'Necrogen Communion']) {
      expectLabel(name, { label: 'protection', kind: 'return', side: 'yours', limits: ['holder'] });
      expectNo(name, 'reanimation');
    }
    // A creature the Aura took returns to its owner: no shield for you.
    expectNo('Abduction', 'protection');
  });

  it('reads a counter of what targets your permanent as protection, not a counterspell', () => {
    // "Whenever this creature becomes the target of a spell an opponent controls, counter that
    // spell unless its controller discards a card".
    for (const name of ['Reality Smasher', 'Frost Titan']) {
      expectLabel(name, { label: 'protection', kind: 'protect', side: 'yours', object: ['self'] });
      expectNo(name, 'counterspell');
    }
    expectLabel('Diffusion Sliver', {
      label: 'protection',
      kind: 'protect',
      side: 'yours',
      scope: 'all',
      limits: ['subtype:Sliver'],
    });
    // Given to "Creatures you control" in quotes.
    expectLabel('Kira, Great Glass-Spinner', {
      label: 'protection',
      kind: 'protect',
      side: 'yours',
      granted: true,
    });
    expectNo('Kira, Great Glass-Spinner', 'counterspell');
    // "Whenever you become the target": the player, not a permanent.
    expectNo('Amulet of Safekeeping', 'protection', 'counterspell');
  });

  it('reads the ward a Royal Role gives as protection on the creature it is on', () => {
    expectLabel('Besotted Knight // Betroth the Beast', {
      label: 'protection',
      kind: 'protect',
      side: 'yours',
      keywords: ['ward {1}'],
      granted: true,
    });
  });

  it('reads an untap of your lands as ramp only when it nets mana for your main phase', () => {
    // Activated: "{T}: Untap all Forests and all green creatures. Activate only once each turn."
    expectLabel('Patron of the Orochi', { label: 'ramp', kind: 'untap', repeatable: true });
    expectLabel('Garruk Wildspeaker', { label: 'ramp', kind: 'untap', cost: ['loyalty'] });
    // A trigger you control at a useful time: "Whenever you attack, untap each land you control".
    expectLabel('Shriekwood Devourer', { label: 'ramp', kind: 'untap', side: 'yours' });
    expectLabel('Tiller Engine', { label: 'ramp', kind: 'untap' });
    // At your end step, on combat damage, or later the same turn: mana for that moment only.
    for (const name of [
      'Wilderness Reclamation',
      "Nature's Will",
      'Innocuous Researcher',
      'Teferi, Hero of Dominaria',
    ]) {
      expectLabel(name, { label: 'ritual', kind: 'untap', side: 'yours' });
      expectNo(name, 'ramp');
    }
    // Once: "When this creature enters, untap up to five lands".
    expectLabel('Peregrine Drake', { label: 'ritual', kind: 'untap', repeatable: false });
  });
});

describe('mana a trigger adds', () => {
  it('is ramp when you can spend it in your main phase', () => {
    expectLabel('Lotus Cobra', { label: 'ramp', kind: 'mana', repeatable: true });
    expectLabel('Carpet of Flowers', { label: 'ramp', kind: 'mana' });
    // "Until end of turn, you don't lose this mana as steps and phases end."
    expectLabel('Karn, Legacy Reforged', { label: 'ramp', kind: 'mana' });
  });

  it('is a ritual when it comes at a moment you do not choose', () => {
    // Firebending: "Whenever this creature attacks, add {R}. This mana lasts until end of combat."
    expectLabel('Fire Sages', { label: 'ritual', repeatable: true, keyword: 'firebending' });
    expectNo('Fire Sages', 'ramp');
    expectLabel('Pygmy Hippo', { label: 'ritual' });
    expectNo('Pygmy Hippo', 'ramp');
  });
});

describe('sides, objects, and kinds from the strength and display tag checks', () => {
  it('reads a delayed destroy of your own creature as no removal', () => {
    // "Target creature you control with toughness less than this creature's power gains flying
    // until end of turn. Destroy that creature at the beginning of the next end step."
    expectNo('Stone Giant', 'removal');
    expectLabel('Stone Giant', { label: 'evasion-grant', side: 'yours', partial: false });
  });

  it("reads a card given to an opponent as it enters from that opponent's side", () => {
    // "When this creature enters, an opponent gains control of it. At the beginning of your
    // upkeep, each opponent creates a 1/1 white Soldier creature token."
    expectLabel('Akroan Horse', { label: 'token-maker', side: 'yours', repeatable: true });
    // "Xantcha enters under the control of an opponent of your choice. ... {3}: Xantcha's
    // controller loses 2 life and you draw a card. Any player may activate this ability."
    expectLabel('Xantcha, Sleeper Agent', { label: 'player-damage', side: 'opponents' });
    expectLabel('Xantcha, Sleeper Agent', { label: 'card-advantage', side: 'yours' });
  });

  it('gives what the owner of a taken permanent gets to that owner', () => {
    // "The owner of target nonenchantment permanent shuffles it into their library, then
    // exiles the top card of their library. If it's a land card, they put it onto the
    // battlefield."
    expectNo('Audacious Swap', 'ramp');
    expectLabel('Audacious Swap', { label: 'removal', side: 'opponents' });
    // "Whenever this creature becomes blocked by a creature, that creature's controller
    // sacrifices it at end of combat. If the player does, they create a 0/2 ... Wall".
    expectLabel('Basalt Golem', { label: 'token-maker', side: 'opponents' });
  });

  it("reads a search of another player's library as no tutor", () => {
    // "search that player's library for an artifact card and exile it ... you may play that card."
    expectNo('Thada Adel, Acquisitor', 'tutor');
    expectLabel('Thada Adel, Acquisitor', { label: 'card-advantage', side: 'yours' });
    // "Search target player's library for three cards and exile them."
    expectNo("Jester's Cap", 'tutor');
    // "Search target opponent's library for a creature card and put that card onto the
    // battlefield under your control."
    expectNo('Bribery', 'tutor');
    // "Search target player's library for up to three cards with flashback and put them into
    // that player's graveyard."
    expectNo('Quiet Speculation', 'tutor');
    // Another player's graveyard, hand, and library: "Search that player's graveyard, hand, and
    // library for all cards with the same name as the chosen card and exile them."
    expectNo('Lobotomy', 'tutor');
    expectNo('Crumble to Dust', 'tutor');
    // Your own: "search your graveyard, hand, and library for a card named The Spear of
    // Leonidas, put it onto the battlefield".
    expectLabel('Kassandra, Eagle Bearer', { label: 'tutor', side: 'yours' });
  });
  it('reads "exile it instead" after a harm that kills as removal of kind exile too', () => {
    // "Target creature gets -13/-13 until end of turn. If that creature would die this turn,
    // exile it instead."
    expectLabel('Bleed Dry', { label: 'removal', kind: 'shrink' });
    expectLabel('Bleed Dry', { label: 'removal', kind: 'exile', side: 'opponents' });
    // The dying is what the ability does, so it is no condition.
    const exiles = labelsOf('Bleed Dry').filter((l) => l.kind === 'exile');
    expect(exiles.map((l) => l.condition)).toEqual([undefined]);
    // "All creatures get -2/-2 until end of turn. If a creature would die this turn, exile it
    // instead."
    expectLabel('Flaying Tendrils', {
      label: 'sweeper',
      kind: 'exile',
      side: 'both',
      scope: 'all',
    });
    // "Lava Coil deals 4 damage to target creature. If that creature would die this turn,
    // exile it instead."
    expectLabel('Lava Coil', { label: 'removal', kind: 'exile' });
    expectLabel('Lava Coil', { label: 'removal', kind: 'burn', amount: 4 });
  });

  it('reads an exile whose cards go back to hand as a bounce', () => {
    // "Exile all creatures. ... Then put all cards exiled this way into their owners' hands."
    expectNo('Worlds Within Worlds', 'sweeper', 'removal', 'card-advantage');
    expectLabel('Worlds Within Worlds', { label: 'tempo', kind: 'bounce', scope: 'all' });
  });

  it("reads the permanent whose countered ability came from it as the source's types", () => {
    // "counter target activated or triggered ability from an artifact or enchantment source.
    // If a permanent's ability is countered this way, destroy that permanent."
    expectLabel('Green Slime', { label: 'removal', object: ['artifact', 'enchantment'] });
    expectNo('Green Slime', 'land-destruction');
    expectLabel('Green Slime', { label: 'counterspell', side: 'opponents' });
  });

  it('keeps a permanent put on top of its library tempo, as the guideline says', () => {
    expectLabel('Gone Missing', { label: 'tempo', kind: 'tuck-top' });
    expectLabel('Temporal Spring', { label: 'tempo', kind: 'tuck-top' });
    // "Put target permanent an opponent controls on top of its owner's library. That opponent
    // may put an artifact, creature, enchantment, or land card from their hand onto the
    // battlefield."
    expectLabel('Metamorphose', { label: 'tempo', kind: 'tuck-top', side: 'opponents' });
    expectNo('Metamorphose', 'ramp', 'removal');
  });

  it('reads an answer only to a creature attacking or blocking with that limit', () => {
    // "When enchanted creature blocks, destroy it."
    expectLabel('Dwindle', { label: 'removal', ability: 2, limits: ['blocking'] });
    // "Prevent all damage target attacking or blocking creature would deal this turn. If that
    // creature is black or red, destroy it."
    expectLabel("Inquisitor's Snare", {
      label: 'removal',
      limits: ['attacking|blocking', 'color:B|R'],
    });
    // "Destroy target permanent if it's red."
    expectLabel('Hydroblast', { label: 'removal', ability: 2, limits: ['color:R'] });
    expectNo('Hydroblast', 'land-destruction');
  });

  it('reads a sacrifice that waits on an event the holder brings about as no edict', () => {
    // "permanents your opponents control gain 'When this permanent deals damage to the player
    // who cast Hellish Rebuke, sacrifice this permanent. You lose 2 life.'"
    expectNo('Hellish Rebuke', 'edict');
    // "has 'When this creature becomes the target of a spell or ability, sacrifice it.'"
    expectNo('Dismiss into Dream', 'edict');
    // At the beginning of the upkeep it comes by itself.
    expectLabel('Pendrell Flux', { label: 'edict', side: 'opponents' });
  });

  it('reads two chosen creatures dealing damage to each other as a fight', () => {
    // "Choose target creature you control and target creature an opponent controls. Each of
    // those creatures deals damage equal to its toughness to the other."
    expectNo('Grim Contest', 'removal');
    expectLabel('Grim Contest', {
      label: 'fight',
      side: 'opponents',
      needs: ['creature-you-control'],
    });
  });
  it("reads the owner's choice of top or bottom of the library as tempo", () => {
    // "Target creature's owner puts it on their choice of the top or bottom of their library."
    expectLabel('Dire Downdraft', { label: 'tempo', kind: 'tuck-top', side: 'opponents' });
    expectNo('Dire Downdraft', 'removal');
  });

  it('reads counters of a spell or ability, and a spell taken off the stack, as counterspells', () => {
    // "Counter target spell, activated ability, or triggered ability."
    expectLabel('Deny the Witch', { label: 'counterspell', side: 'opponents' });
    // "Counter target spell or ability that targets a creature."
    expectLabel('Diplomatic Escort', { label: 'counterspell', repeatable: true });
    expectLabel('Not of This World', { label: 'counterspell', limits: ['targets-yours'] });
    // Channel: "Counter target spell or ability unless its controller pays {3}."
    expect(labelsOf('Mirrorshell Crab').find((l) => l.label === 'counterspell')!.unless?.mana).toBe(
      3,
    );
    // "For each spell and ability your opponents control, counter it unless its controller pays {4}."
    expectLabel('Whirlwind Denial', { label: 'counterspell', side: 'opponents' });
    // "Exile all other spells and counter all abilities."
    expectLabel('Summary Dismissal', { label: 'counterspell', object: ['spell'] });
    // "The owner of target spell or creature puts it on their choice of the top or bottom of
    // their library."
    expectLabel('Swat Away', { label: 'counterspell', side: 'opponents' });
    expectLabel('Swat Away', { label: 'tempo', kind: 'tuck-top' });
    expectLabel('Sudden Setback', { label: 'counterspell', side: 'opponents' });
    // "Counter target spell. If that spell is countered this way, put it on top of its
    // owner's library instead": one counter, with no condition of its own.
    const lapse = labelsOf('Memory Lapse').filter((l) => l.label === 'counterspell');
    expect(lapse.map((l) => l.condition)).toEqual([undefined]);
  });
  it('reads a card returning itself while it is in your graveyard as recursion', () => {
    // "Whenever one or more creatures you control deal combat damage to a player, if this card
    // is in your graveyard, you may pay {3}. If you do, return this card to your hand."
    expectLabel('Pyrewild Shaman', { label: 'recursion', side: 'yours', repeatable: true });
    expectLabel("Auntie's Snitch", { label: 'recursion', side: 'yours' });
    // "{3}{G}: Roll a d20. Activate only if this card is in your graveyard." Its rows return it.
    expectLabel('Loathsome Troll', { label: 'recursion', ability: 3 });
  });

  it('reads a card cast from a graveyard, or a land put from one, as using the graveyard', () => {
    // "you may cast target instant or sorcery card with mana value X from a graveyard without
    // paying its mana cost"
    expectLabel('Halo Forager', { label: 'card-advantage', kind: 'regrowth', side: 'yours' });
    // "Put target land card from a graveyard onto the battlefield under your control."
    expectLabel('Restore', { label: 'reanimation', side: 'yours', object: ['land'] });
  });

  it("reads a card put from another player's library into their graveyard as mill", () => {
    // "Look at the top card of target player's library. You may put that card into that
    // player's graveyard."
    expectLabel('Lurking Informant', { label: 'mill', side: 'opponents', repeatable: true });
  });

  it('reads where a search puts what it finds, not what it leaves', () => {
    // "Search your library and graveyard for five cards and exile the rest. Put the chosen
    // cards on top of your library in any order."
    expectLabel('Doomsday', { label: 'tutor', kind: 'library-top' });
    expectNo('Doomsday', 'removal');
  });

  it('reads an Aura that takes what it enchants as used up with it', () => {
    // "At the beginning of your upkeep, enchanted creature's controller sacrifices it and you
    // create a 1/1 colorless Phyrexian Myr artifact creature token."
    expectLabel('Parasitic Implant', { label: 'token-maker', repeatable: false });
    expectLabel('Parasitic Implant', { label: 'edict', repeatable: false });
  });
  it("gives a keyword that adds to a spell the spell's speed", () => {
    // "Awaken 4—{5}{U} (If you cast this spell for {5}{U}, also put four +1/+1 counters on
    // target land you control ...)" on a sorcery.
    expectLabel('Coastal Discovery', { label: 'counters', speed: 'sorcery', amount: 4 });
  });

  it('counts the draws of tokens an ability discards for with that discard', () => {
    // "When this creature enters, you may discard a card. If you do, investigate twice."
    expectLabel('Resonance Technician', { label: 'card-flow', cards: [2, 1] });
    expectNo('Resonance Technician', 'card-advantage');
    // "Draw a card. Investigate.": no discard, so the Clue counts alone, as before.
    expectNo('Deduce', 'card-advantage');
  });
});

describe('labels joined from several records', () => {
  const kindLabel = (name: string, label: string, kind: string): CardLabel =>
    labelsOf(name).find((l) => l.label === label && l.kind === kind)!;

  it('keep only the limits every record has, alternatives joined', () => {
    // "Exile up to one target Equipment attached to that creature. If that creature would die
    // this turn, exile it instead.": the creature's exile is not limited to Equipment.
    expect(kindLabel('Fiery Annihilation', 'removal', 'exile').limits).toEqual([]);
    // "Skeletons you control and other Zombies you control get +1/+1": either, not both.
    expect(kindLabel('Death Baron', 'pump', 'stats').limits).toEqual(['subtype:Skeleton|Zombie']);
    // "Saproling creatures and other Treefolk creatures get +1/+1": one object, two alternatives.
    expect(kindLabel('Verdeloth the Ancient', 'pump', 'stats').limits).toEqual([
      'subtype:Saproling|Treefolk',
    ]);
    // "2 damage to any target and 1 damage to any other target": the first may hit anything.
    expect(kindLabel('Arc Trail', 'removal', 'burn').limits).toEqual([]);
  });
});

describe('references that say whose they are', () => {
  it('take the last object on that side', () => {
    // "Choose target creature you control and target creature an opponent controls. Put a
    // +1/+1 counter on the creature you control if it has power 4 or greater."
    expectLabel('Hog-Monkey Rampage', { label: 'counters', side: 'yours', object: ['creature'] });
    // "The creature you control gets +2/+1 until end of turn if it's a Knight."
    expectLabel('Joust', { label: 'pump', side: 'yours', stats: '+2/+1' });
  });

  it('reads "other than ~ and the chosen creature" as one object', () => {
    // The chosen creature is spared, not shrunk.
    expectNo('Zenos yae Galvus // Shinryu, Transcendent Rival', 'removal');
    expectLabel('Zenos yae Galvus // Shinryu, Transcendent Rival', {
      label: 'sweeper',
      kind: 'shrink',
    });
  });
});

describe('drawbacks: harms the card does to you or itself', () => {
  it('reads an upkeep price, echo, cumulative upkeep, and phasing as upkeep', () => {
    // "At the beginning of your upkeep, sacrifice a creature other than this creature. If you
    // can't, this creature deals 7 damage to you."
    expectLabel('Lord of the Pit', { label: 'drawback', kind: 'upkeep', side: 'yours' });
    expectLabel('Force of Nature', {
      label: 'drawback',
      kind: 'upkeep',
      condition: /unless you pay/,
    });
    expectLabel('Avalanche Riders', { label: 'drawback', kind: 'upkeep', ability: 1 });
    expectLabel('Mystic Remora', { label: 'drawback', kind: 'upkeep', ability: 0 });
    expectLabel('Breezekeeper', { label: 'drawback', kind: 'upkeep', ability: 1 });
  });

  it('reads a card that sacrifices or loses itself on an event you do not choose', () => {
    expectLabel('Ball Lightning', { label: 'drawback', kind: 'sacrifice', trigger: /end step/ });
    expectLabel('Hidden Horror', {
      label: 'drawback',
      kind: 'sacrifice',
      condition: /unless you discard/,
    });
    expectLabel('Sea Serpent', { label: 'drawback', kind: 'sacrifice', ability: 1 });
    // "When this creature blocks, return it to its owner's hand": it leaves, no sacrifice.
    expectLabel('Zephyr Spirit', { label: 'drawback', kind: 'leaves' });
    // Fading and vanishing end with the card sacrificed.
    expectLabel('Blastoderm', { label: 'drawback', kind: 'sacrifice', ability: 1 });
    expectLabel('Aven Riftwatcher', { label: 'drawback', kind: 'sacrifice', ability: 1 });
    expectLabel('Mana Vortex', { label: 'drawback', kind: 'sacrifice', ability: 2 });
  });

  it('reads rules against attacking, blocking, and untapping', () => {
    expectLabel('Goblin Raider', { label: 'drawback', kind: 'cant-block', repeatable: true });
    expectLabel('Bloodrock Cyclops', { label: 'drawback', kind: 'must-attack' });
    expectLabel('Mogg Flunkies', { label: 'drawback', kind: 'cant-attack-block' });
    // The opponent's Island is a way out, not a condition: the drawback holds without one.
    expectLabel('Sea Serpent', { label: 'drawback', kind: 'cant-attack' });
    expect(
      labelsOf('Sea Serpent').find((l) => l.label === 'drawback' && l.kind === 'cant-attack'),
    ).toMatchObject({ unless: { text: 'unless defending player controls an Island' } });
    expectLabel('Colossus of Sardia', { label: 'drawback', kind: 'no-untap', ability: 1 });
  });

  it('reads damage, discard, a skipped step, and a lost game', () => {
    expectLabel('Foul Imp', { label: 'drawback', kind: 'damage', amount: 2 });
    expectLabel('Bloodrage Brawler', { label: 'drawback', kind: 'discard' });
    expectLabel('Necropotence', { label: 'drawback', kind: 'skip', ability: 0 });
    expectLabel('Lich', { label: 'drawback', kind: 'lose-game' });
  });

  it('reads what an opponent gets from the card', () => {
    expectLabel('Hunted Horror', { label: 'drawback', kind: 'opponent-gain', side: 'yours' });
    expectLabel('Ghazbán Ogre', { label: 'drawback', kind: 'opponent-gain', condition: /life/ });
    // "Put all creature cards exiled with Gisa onto the battlefield under your control."
    expectNo('Gisa, Glorious Resurrector', 'drawback');
  });

  it('reads a spell of yours the card counters as a drawback, not a counterspell', () => {
    expectLabel('Blood Funnel', { label: 'drawback', kind: 'counter', ability: 1 });
    expectNo('Blood Funnel', 'counterspell');
    expectLabel('Mana Vortex', { label: 'drawback', kind: 'counter', ability: 0 });
    // "Whenever you cast a noncreature spell, counter that spell. Create ... tokens": a trade.
    expectNo('Grandmother Goby', 'counterspell', 'drawback');
    // An opponent's spell stays a counterspell on the opponents' side.
    expectLabel('Invoke Prejudice', { label: 'counterspell', side: 'opponents' });
    expectNo('Invoke Prejudice', 'drawback');
    // A copy of an opponent's spell is yours.
    expectLabel('Wandering Archaic // Explore the Vastlands', { label: 'copy', side: 'yours' });
  });

  it('reads a harm on your own creature as destroy-own', () => {
    expectLabel('Hot Soup', { label: 'drawback', kind: 'destroy-own', ability: 1 });
    expectLabel("Captain's Hook", { label: 'drawback', kind: 'destroy-own', ability: 1 });
    expectLabel('Thirsting Axe', { label: 'drawback', kind: 'destroy-own', ability: 1 });
    expectLabel('Alpine Guide', { label: 'drawback', kind: 'destroy-own' });
    // A harm on what the same ability just helped, not on a card it put onto the battlefield
    // for the turn.
    expectNo('Shallow Grave', 'drawback');
    expectLabel('Stone Giant', { label: 'drawback', kind: 'destroy-own' });
    // Power alone keeps nothing alive: Blood Frenzy's delayed destroy is removal.
    expectNo('Blood Frenzy', 'drawback');
    expectLabel('War Barge', { label: 'drawback', kind: 'destroy-own', cost: ['mana'] });
    expectNo('Sneak Attack', 'drawback');
  });

  it('leaves out a price paid for a gain, a choice, and what is not on the battlefield', () => {
    // "You draw two cards and you lose 2 life": the life pays for the cards.
    expectNo("Night's Whisper", 'drawback');
    expectNo('Phyrexian Arena', 'drawback');
    // Its unread words may gain what the life loss pays for.
    expectNo('Agonizing Remorse', 'drawback');
    // An activated ability is a choice.
    expectNo('Phelddagrif', 'drawback');
    // A mode is chosen; "up to one" may be none.
    expectNo('Alley Evasion', 'drawback');
    expectNo('Exosuit Savior', 'drawback');
    // Tokens made for the turn are no loss.
    expectNo('Coastline Marauders', 'drawback');
    expectNo('Kiki-Jiki, Mirror Breaker', 'drawback');
    // A spell exiling itself, a card returning from a graveyard, one coming back to enter again.
    expectNo("Avatar's Wrath", 'drawback');
    expectNo('Gigapede', 'drawback');
    expectNo('Trial of Knowledge', 'drawback');
    // "Can't attack you" never binds your own creature.
    expectNo('Vow of Duty', 'drawback');
    // One row of a die roll whose other rows hit the opponent.
    expectNo('Iron Mastiff', 'drawback');
    // Defender and entering tapped are no drawbacks.
    expectNo('Wall of Wood', 'drawback');
    expectNo('Dread Wanderer', 'drawback');
  });
});

describe('Role tokens', () => {
  it('give the abilities of their reminder text', () => {
    // Young Hero Role: "Enchanted creature has 'Whenever this creature attacks, if its toughness
    // is 3 or less, put a +1/+1 counter on it.'"
    expectLabel('Cut In', { label: 'counters', granted: true, repeatable: true });
    // Sorcerer Role: "+1/+1 and has 'Whenever this creature attacks, scry 1.'"
    expectLabel('Spellbook Vendor', { label: 'card-flow', kind: 'scry', granted: true });
    // Monster Role: "+1/+1 and has trample."
    expectLabel('Become Brutes', { label: 'pump', keywords: ['trample'], granted: true });
  });
});

describe('a sentence that acts as the card enters', () => {
  it('works once beside other sentences', () => {
    // "You may cast this card from your graveyard by paying {W}{U}{B}{R}{G} rather than paying
    // its mana cost. If you do, it enters with two +1/+1 counters on it."
    expectLabel('Worldheart Phoenix', { label: 'counters', repeatable: false });
  });
});

describe('what target player controls', () => {
  it('goes to the side the label aims at', () => {
    // "Put a +1/+1 counter on each creature target player controls."
    expectLabel('Meadowboon', { label: 'counters', side: 'yours', limits: ['target-player'] });
    // "Creatures target player controls get -1/-1 ... those creatures get -2/-2 ... instead."
    expect(
      labelsOf('Marsh Casualties')
        .filter((l) => l.label === 'sweeper')
        .every((l) => l.side === 'opponents'),
    ).toBe(true);
  });
});

describe('card gains the strength check found wrong', () => {
  it('reads "Activate only if ... and only once" as once', () => {
    expectLabel('Thought Shucker', { label: 'card-flow', repeatable: false });
  });

  it('reads what a self-transform "if you ... this way" follows as once', () => {
    // "If it's an artifact or creature card, you may reveal it and put it into your hand. If you
    // put a card into your hand this way, create a Food token and transform this enchantment."
    expectLabel('Sidequest: Catch a Fish // Cooking Campsite', {
      label: 'card-flow',
      repeatable: false,
    });
    // "If you search your library this way, put this creature on the bottom of its owner's library."
    expectLabel('Unlucky Cabbage Merchant', { label: 'ramp', repeatable: false });
  });

  it('gains no card from replaying your own exiled permanent', () => {
    // "Whenever a creature you control becomes blocked, you may exile it. You may play that card
    // from exile this turn."
    expectNo('Norin, Swift Survivalist', 'card-advantage');
  });

  it('counts a skipped draw step as a card spent', () => {
    // "Search your library for a basic land card, ... put it into your hand ... If you do, you
    // skip your draw step this turn."
    expectLabel('Elfhame Sanctuary', { label: 'card-flow', cards: [1, 1] });
    expectNo('Elfhame Sanctuary', 'card-advantage');
  });
});

describe("a trigger on the card's own once-only events", () => {
  it('works once whatever its opening word', () => {
    // "Whenever this creature enters or dies, create a 1/1 green Saproling creature token."
    expectLabel('Undercellar Myconid', { label: 'token-maker', repeatable: false });
  });
});

describe('a land exiled and returned', () => {
  it('is a blink', () => {
    // "{W}, {T}: Exile target land you control, then return it to the battlefield under your control."
    expectLabel('Ruin Ghost', { label: 'blink', side: 'yours', repeatable: true });
  });
});

describe('what an ability does to the creature it returns', () => {
  it('is part of the return, also when a card grants it', () => {
    // Granted persist: "return it to the battlefield under its owner's control with a -1/-1 counter on it".
    expectNo('Antler Skulkin', 'removal');
    expectLabel('Antler Skulkin', { label: 'protection', kind: 'return' });
    // Granted unearth: "Exile it at the beginning of the next end step".
    expectNo('Solemn Doomguide', 'sweeper');
  });
});

describe('a back face that exiles and returns itself', () => {
  it('flips the card, no blink', () => {
    // III: "Exile this Saga, then return it to the battlefield (front face up)."
    expectNo('Sheoldred // The True Scriptures', 'blink');
  });
});

describe('token counts and opening-hand abilities', () => {
  it('adds the tokens one sentence makes', () => {
    // "Create a 1/1 red Dinosaur creature token with haste and a 1/1 white Human Soldier creature token."
    const l = labelsOf('Forbidden Friendship').find((x) => x.label === 'token-maker')!;
    expect(l.amount?.value).toBe(2);
  });

  it('reads an ability from the opening hand as once', () => {
    // "You may reveal this card from your opening hand. If you do, at the beginning of the first upkeep, create ..."
    expectLabel('Chancellor of the Forge', { label: 'token-maker', ability: 0, repeatable: false });
  });
});

describe('counters the +1/+1 counters check found wrong', () => {
  it('leaves a counter a condition names to the condition', () => {
    // "This spell costs {1} less to cast if you control a creature with a +1/+1 counter on it."
    expectNo('Prehistoric Turtlesaurus', 'counters');
  });

  it('reads "escapes with" counters as the card entering, once', () => {
    // "This creature escapes with three +1/+1 counters on it."
    expectLabel('Chainweb Aracnir', { label: 'counters', repeatable: false });
  });

  it('reads the attackers on your own attack as yours', () => {
    // "Whenever this creature attacks, put a +1/+1 counter on each attacking creature."
    expectLabel('Fangren Firstborn', { label: 'counters', side: 'yours', scope: 'all' });
  });
});

describe("a fight's limits", () => {
  it("are the fought creature's, not the fighter's", () => {
    // "target attacking creature you control fights up to one target creature you don't control"
    const g = labelsOf("Gimli's Reckless Might").find((x) => x.label === 'fight')!;
    expect(g.limits).not.toContain('attacking');
    // "choose up to one target creature you don't control with flying ... fight that creature"
    const k = labelsOf('Kraul Harpooner').find((x) => x.label === 'fight')!;
    expect(k.limits).toContain('keyword:flying');
  });
});

describe('card gains the repeatable card advantage check found wrong, second round', () => {
  it('reads a retrace draw as card flow: each recast discards a land', () => {
    // "Target player draws a card. Retrace"
    expectNo("Oona's Grace", 'card-advantage');
    expectLabel("Oona's Grace", { label: 'card-flow' });
  });

  it('gains no card from casting the card itself from exile', () => {
    // "You may cast this card from exile."
    expectNo('Misthollow Griffin', 'card-advantage');
    // Granted to the cards it exiles from the library, they are new cards.
    expectLabel('Lukka, Coppercoat Outcast', { label: 'card-advantage', kind: 'impulse' });
  });

  it('reads a planeswalker ultimate as once', () => {
    // "−8: ... You draw seven cards." on a planeswalker that starts with 5 loyalty.
    expectLabel('Jace, the Living Guildpact', { label: 'card-advantage', repeatable: false });
  });
});

describe('a "for each" count followed by a grant', () => {
  it('leaves the grant a clause of its own', () => {
    // "Equipped creature gets +1/+1 for each Aura and Equipment attached to it and has ward {2}."
    expectLabel('Thran Power Suit', { label: 'protection', side: 'yours' });
  });
});

describe('a self exile returned by name', () => {
  it('is a self blink', () => {
    // "exile this creature. Return this creature to the battlefield ... at the beginning of the next end step."
    expectLabel('Saltskitter', { label: 'blink', kind: 'self' });
    expectNo('Saltskitter', 'drawback');
  });
});

describe('more uses the strength checks found wrong', () => {
  it('reads "its controller sacrifices it" as the card spending itself', () => {
    // Granted: "{7}: Hold for Ransom's controller sacrifices it and draws a card."
    expectNo('Hold for Ransom', 'card-advantage');
  });

  it('reads an explore replaced by an explore as no explore of its own', () => {
    // "If a creature you control would explore, instead you scry 1, then that creature explores."
    const explores = labelsOf('Twists and Turns // Mycoid Maze').filter(
      (l) => l.label === 'counters',
    );
    expect(explores.map((l) => l.ability)).toEqual([1]);
  });
});

describe('an ability that gives the card to an opponent', () => {
  it('uses it up for you', () => {
    // "Search your library for a card, put it into your hand, then shuffle. An opponent gains control of this artifact."
    expectLabel('Wishclaw Talisman', { label: 'card-advantage', repeatable: false });
  });
});

describe('cards exiled with the card itself', () => {
  it('are used once when the exile that fills the pile happens once', () => {
    // "When this enchantment enters, exile the top seven cards of your library face down. ...
    // you may play lands and cast spells from among those cards": seven cards, once.
    expectLabel("Colfenor's Plans", {
      label: 'card-advantage',
      kind: 'impulse',
      repeatable: false,
      cards: [7, 0],
    });
    // "Exile up to one target creature card from your graveyard" fills a pile of one.
    expectLabel('Nyla, Shirshu Sleuth', { label: 'card-flow', kind: 'look', repeatable: false });
  });

  it('repeat when the pile is taken one card at a time', () => {
    // "Search your library for any number of Plains cards, exile them" then one each upkeep.
    expectLabel('Endless Horizons', { label: 'card-advantage', repeatable: true });
  });
});

describe('a cost that removes counters the card only enters with', () => {
  it('can be paid as often as it has them', () => {
    // "Enters with a javelin counter on it" and "Remove a javelin counter from this creature": one ping.
    expectLabel('Icatian Javelineers', { label: 'removal', repeatable: false });
    // "A +1/+1 counter on it for each creature card in your graveyard" is no fixed count.
    expectLabel('Golgari Grave-Troll', { label: 'protection', repeatable: true });
    // "Remove a counter from this creature" after "enters with a -1/-1 counter on it": once. Its
    // "Whenever a creature you control deals combat damage ... this turn, draw a card" draws
    // an open number of cards.
    expectLabel('Flitterwing Nuisance', {
      label: 'card-advantage',
      kind: 'draw',
      repeatable: false,
    });
  });

  it('repeats for +1/+1 counters, which the deck adds too', () => {
    // "{1}, Remove a +1/+1 counter from this creature: ... gains hexproof until end of turn."
    expectLabel('Barkhide Troll', { label: 'protection', repeatable: true });
    expectLabel('Monoskelion', { label: 'removal', kind: 'burn', repeatable: true });
  });
});

describe('"that player" after a condition that names a player', () => {
  it('is every player alike after "If a player would"', () => {
    // "If a player would draw a card except the first one ..., that player discards a card instead."
    expectLabel('Magus of the Chains', { label: 'card-advantage', side: 'both' });
    expectLabel('Magus of the Chains', { label: 'discard', side: 'both' });
  });

  it('is the player hit after "If a player is dealt damage this way"', () => {
    expectLabel('Sonic Shrieker', { label: 'discard', side: 'opponents' });
  });
});

describe('a static ability that acts as the card enters', () => {
  it('works once with the sentences that follow from it', () => {
    // "As Werewhat enters the battlefield, you may exile a creature card ... If you exiled a
    // card from your hand this way, draw a card."
    expectLabel('Werewhat', { label: 'card-flow', kind: 'draw', repeatable: false });
  });

  it('repeats when the card turns itself face down to be turned up again', () => {
    // "As this creature enters or is turned face up, ... 'you may turn this creature face down'".
    expectLabel('Vesuvan Shapeshifter', { label: 'copy', repeatable: true });
  });
});

describe("a token's facts", () => {
  const tokenOf = (name: string) => labelsOf(name).find((l) => l.label === 'token-maker')?.token;
  const amassOf = (name: string) =>
    labelsOf(name).find((l) => l.label === 'counters' && l.kind === 'amass')?.token;

  it('keeps the colors and keywords the text gives', () => {
    // "Create a 1/1 white Soldier creature token with lifelink."
    expect(tokenOf('Haazda Marshal')).toMatchObject({ colors: ['W'], keywords: ['lifelink'] });
    expect(tokenOf('Maskwood Nexus')).toMatchObject({ colors: ['U'], keywords: ['changeling'] });
  });

  it("gives a copy the copied object's type, or the card's own for a copy of itself", () => {
    // "a copy of target creature you control"; "a copy of target artifact you control".
    expect(tokenOf('Cackling Counterpart')).toMatchObject({ types: ['creature'], copy: true });
    expect(tokenOf('Cogwork Assembler')).toMatchObject({ types: ['artifact'], copy: true });
    expect(tokenOf('Council of Reeds')).toMatchObject({
      types: ['creature'],
      subtypes: ['Human', 'Scientist', 'Hero'],
    });
  });

  it('reads what the "except" says the copy is', () => {
    // "except it's a 1/1 green Frog": its creature types are Frog alone.
    expect(tokenOf('Croaking Counterpart')).toMatchObject({
      types: ['creature'],
      subtypes: ['Frog'],
    });
    // "except it's a Food artifact with ... and it loses all other card types".
    expect(tokenOf('Shelob, Child of Ungoliant')).toMatchObject({
      types: ['artifact'],
      subtypes: ['Food'],
    });
  });

  it('copies what receives a granted myriad, not the card that grants it', () => {
    // Duke Ulder Ravengard is a Human Noble Soldier; the copies are of another creature.
    expect(tokenOf('Duke Ulder Ravengard')).toMatchObject({ types: ['creature'], subtypes: [] });
  });

  it("gives amass its Army's creature type", () => {
    // "amass Zombies 1": a 0/0 black Zombie Army.
    expect(amassOf('Lazotep Reaver')).toMatchObject({
      types: ['creature'],
      subtypes: ['Zombie', 'Army'],
      colors: ['B'],
    });
  });

  it('reads a token maker whose trigger ends in a villainous choice', () => {
    // "... create a 3/3 black Dalek artifact creature token with menace if an opponent lost 3
    // or more life this turn. Then each opponent who lost 3 or more life this turn faces a
    // villainous choice — You draw a card, or that player discards a card."
    expectLabel('Davros, Dalek Creator', { label: 'token-maker', kind: 'creature', side: 'yours' });
    expect(tokenOf('Davros, Dalek Creator')).toMatchObject({
      types: ['artifact', 'creature'],
      subtypes: ['Dalek'],
      keywords: ['menace'],
    });
    expectLabel('Davros, Dalek Creator', { label: 'card-advantage', kind: 'draw', side: 'yours' });
    expectLabel('Davros, Dalek Creator', { label: 'discard', side: 'opponents' });
    // "Each opponent faces a villainous choice — You draw three cards, or that player discards
    // three cards": "you" is the caster.
    expectLabel("Great Intelligence's Plan", {
      label: 'card-advantage',
      side: 'yours',
      cards: [3, 0],
    });
    // "That opponent discards all the cards in their hand, then draws that many cards minus one".
    expectLabel('Sycorax Commander', { label: 'card-flow', kind: 'draw', side: 'opponents' });
  });
});

describe('lifelink from tokens, counters, and a stolen creature', () => {
  it('reads a token with lifelink as lifegain', () => {
    expectLabel('Haazda Marshal', { label: 'lifegain', kind: 'lifelink', side: 'yours' });
  });

  it('reads a lifelink counter on your creature as lifegain', () => {
    // "put a lifelink counter on up to one other target non-Human creature".
    expectLabel('Duskfang Mentor', { label: 'lifegain', kind: 'lifelink', side: 'yours' });
    expectLabel('Unbreakable Bond', { label: 'lifegain', kind: 'lifelink', side: 'yours' });
  });

  it('reads lifelink on a creature the same ability took for the turn as yours', () => {
    // "gain control of target creature an opponent controls until end of turn. Untap it. It
    // gains lifelink and haste until end of turn."
    expectLabel('Zidane, Tantalus Thief', {
      label: 'lifegain',
      kind: 'lifelink',
      side: 'yours',
      duration: 'end-of-turn',
    });
  });

  it('reads a draw replaced by a gain as lifegain, a gain made bigger as none', () => {
    // "The next time you would draw a card this turn, you gain 5 life instead."
    expectLabel('Words of Worship', { label: 'lifegain', side: 'yours', amount: 5 });
    // "If you would gain life, you gain that much life plus 1 instead."
    expectNo('Honor Troll', 'lifegain');
  });
});

describe('every creature type', () => {
  it('reads your creatures or the card being every creature type', () => {
    expectLabel('Maskwood Nexus', {
      label: 'creature-type',
      kind: 'every',
      scope: 'all',
      side: 'yours',
    });
    expectLabel('Amorphous Axe', { label: 'creature-type', kind: 'every', duration: 'while' });
    expectLabel('Mistform Ultimus', { label: 'creature-type', object: ['self'] });
  });

  it('reads a grant of all creature types', () => {
    expectLabel('Amoeboid Changeling', {
      label: 'creature-type',
      ability: 1,
      duration: 'end-of-turn',
    });
  });
});

describe('-1/-1 counters on your own creatures', () => {
  it('reads blight, in a cost or an effect', () => {
    // "{1}{R}, {T}, Blight 1: This creature deals 2 damage to each opponent."
    expectLabel('Sting-Slinger', {
      label: 'minus-counters',
      kind: 'blight',
      side: 'yours',
      amount: 1,
      repeatable: true,
    });
    // "When this creature enters, you may blight 1. If you do, each opponent discards a card."
    expectLabel('Dream Seizer', { label: 'minus-counters', kind: 'blight', optional: true });
  });

  it('reads a -1/-1 counter put on a creature you control as a cost', () => {
    // "Put a -1/-1 counter on this creature: Untap this creature."
    expectLabel('Devoted Druid', {
      label: 'minus-counters',
      kind: 'cost',
      object: ['self'],
      repeatable: true,
    });
    // Given to enchanted creature, which may be an opponent's: theirs to pay.
    expectNo('Sinking Feeling', 'minus-counters');
  });

  it('reads entering with them, counters on your own, and persist', () => {
    expectLabel('Flitterwing Nuisance', { label: 'minus-counters', kind: 'enters' });
    // "put three -1/-1 counters on target creature you control".
    expectLabel('Exemplar of Strength', { label: 'minus-counters', side: 'yours', amount: 3 });
    expectLabel('Aerie Ouphes', { label: 'minus-counters', keyword: 'persist', object: ['self'] });
  });

  it('keeps them off the +1/+1 counters label', () => {
    for (const name of ['Sting-Slinger', 'Flitterwing Nuisance', 'Exemplar of Strength'])
      expect(
        labelsOf(name).filter((l) => l.label === 'counters'),
        name,
      ).toEqual([]);
  });
});

describe('+1/+1 counters from megamorph and tribute', () => {
  it('reads megamorph as a +1/+1 counter as the card is turned face up', () => {
    expectLabel('Ainok Survivalist', {
      label: 'counters',
      keyword: 'megamorph',
      object: ['self'],
      amount: 1,
      repeatable: false,
    });
  });

  it('reads tribute as counters on the card, if the opponent pays it', () => {
    expectLabel('Ornitharch', {
      label: 'counters',
      keyword: 'tribute',
      side: 'yours',
      amount: 2,
      condition: /pays tribute/,
    });
  });
});

describe('a granted activated ability that harms its holder', () => {
  it("is the activator's own harm, no answer", () => {
    // "All Sliver creatures have '{T}: This creature deals 2 damage to any target and 3 damage
    // to itself.'"
    expectNo('Psionic Sliver', 'sweeper');
    expectLabel('Psionic Sliver', { label: 'removal', kind: 'burn', amount: 2 });
    // "All Slivers have 'Pay 2 life: Return this permanent to its owner's hand.'"
    expectNo('Hibernation Sliver', 'tempo');
    // "... That creature deals damage equal to its power to this creature.": a fight.
    expectNo('Predatory Urge', 'removal');
    expectLabel('Predatory Urge', { label: 'fight' });
  });
});

describe("a reference to another ability's object", () => {
  it('takes the object it points at', () => {
    // "Creatures you control gain indestructible ... Addendum — ... put a +1/+1 counter on each
    // of those creatures": all of them.
    expectLabel('Unbreakable Formation', { label: 'counters', ability: 1, scope: 'all' });
    // "Twinstrike deals 2 damage to each of two target creatures. Hellbent — Destroy those
    // creatures instead if you have no cards in hand": several.
    expectLabel('Twinstrike', { label: 'removal', kind: 'destroy', scope: 'several' });
  });

  it('keeps a granted fight whose fighter is the holder', () => {
    // "... gain '{T}: This creature fights another target creature.'"
    expectLabel('Setessan Tactics', { label: 'fight', side: 'opponents', granted: true });
  });
});

describe('sides a combat foe or a redirect gives', () => {
  it("reads a blocker's controller as an opponent", () => {
    // "Whenever this creature becomes blocked by a creature, that creature's controller draws a
    // card."
    expectLabel('Nessian Boar', { label: 'card-advantage', side: 'opponents' });
    expectNo('Nessian Boar', 'tempo');
  });

  it('reads damage to any creature you may have dealt to you instead as protection for yours', () => {
    // "Until end of turn, if damage would be dealt to any creature, you may have that damage
    // dealt to you instead": you choose each time, so you keep only your own creatures safe.
    expectLabel('Blood of the Martyr', {
      label: 'protection',
      kind: 'prevent',
      side: 'yours',
      scope: 'all',
    });
  });
});

describe('the parts of one ability on different conditions', () => {
  it('keeps a sure part apart from a conditional one', () => {
    // "Deals 1 damage to any target. If that land is a Mountain, this creature deals 2 damage
    // instead."
    expectLabel('Akoum Hellkite', { label: 'removal', kind: 'burn', amount: 1, condition: /^$/ });
    expectLabel('Akoum Hellkite', {
      label: 'removal',
      kind: 'burn',
      amount: 2,
      condition: /Mountain/,
    });
    // "Return target creature to its owner's hand. Then return another target creature to its
    // owner's hand unless its controller pays {1}."
    expectLabel('Withdraw', { label: 'tempo', kind: 'bounce', condition: /^$/ });
  });
});

describe('what rides along with a target', () => {
  it('keeps permanents with the same name or a shared color on the target label', () => {
    // "Return target nonland permanent and all other permanents with the same name ...".
    const bounce = labelsOf('Echoing Truth').filter((l) => l.label === 'tempo');
    expect(bounce.map((l) => l.scope)).toEqual(['one']);
    // "Until end of turn, target creature and each other creature that shares a color with it
    // gain 'This creature can't block.'": for a turn, no lock.
    expectLabel('Incite Hysteria', { label: 'tempo', kind: 'block', duration: 'end-of-turn' });
    expectNo('Incite Hysteria', 'lockdown', 'stax');
  });
});

describe('creatures that cannot block one of yours', () => {
  it('reads it as evasion for what they cannot block', () => {
    // "Creatures with power less than the number of Islands you control can't block this
    // creature."
    expectLabel('Kraken of the Straits', {
      label: 'evasion-grant',
      kind: 'partial',
      object: ['self'],
      scope: 'one',
    });
    expectNo('Kraken of the Straits', 'stax');
    // "... can't block creatures you control."
    expectLabel('Champion of Lambholt', { label: 'evasion-grant', kind: 'partial', scope: 'all' });
    expectNo('Champion of Lambholt', 'stax');
    // "Enchanted creature can't block creatures you control": one creature, an answer.
    expectLabel('Spectral Grasp', { label: 'lockdown', kind: 'block' });
    expectNo('Spectral Grasp', 'evasion-grant');
  });
});

describe('a type change that replaces the card types', () => {
  it('reads an opposing permanent made a Clue or Treasure as an answer', () => {
    // "Enchanted permanent is a colorless Clue artifact with '{2}, Sacrifice this artifact: Draw
    // a card' and loses all other abilities."
    expectLabel('In Too Deep', { label: 'lockdown', kind: 'attack-block', side: 'opponents' });
    expectLabel('In Too Deep', { label: 'card-flow', side: 'opponents' });
    // "... the chosen permanents become Treasure artifacts with '{T}, Sacrifice this artifact:
    // Add one mana of any color' and lose all other abilities."
    expectLabel('Kitesail Larcenist', { label: 'lockdown', kind: 'attack-block' });
    expectLabel('Kitesail Larcenist', { label: 'ritual', side: 'opponents' });
    expectNo('Kitesail Larcenist', 'sacrifice-outlet');
    // "Enchanted permanent is a colorless Forest land."
    expectLabel('Song of the Dryads', { label: 'lockdown', kind: 'attack-block' });
  });

  it('leaves a type added to the others alone', () => {
    // "Target permanent becomes an artifact in addition to its other types until end of turn."
    expectNo('Liquimetal Coating', 'lockdown', 'tempo');
  });
});

describe('how often a gain comes', () => {
  it('repeats a spell that always returns itself to hand, not one that may', () => {
    // "Hanabi Blast deals 2 damage to any target. Return Hanabi Blast to its owner's hand, then
    // discard a card at random."
    expectLabel('Hanabi Blast', { label: 'removal', kind: 'burn', repeatable: true });
    // "Then if an opponent has more life than you, return Pulse of the Fields to its owner's hand."
    expectLabel('Pulse of the Fields', { label: 'lifegain', repeatable: false });
  });

  it('reads a gain whose use transforms the card as once', () => {
    // "{T}: ... Exile the top card of your library. You may play that card this turn." and "When
    // you play a card exiled with this creature, transform this creature."
    expectLabel('Voltaic Visionary // Volt-Charged Berserker', {
      label: 'card-flow',
      kind: 'impulse',
      repeatable: false,
    });
  });
});

describe('keyword actions that count something other than tokens', () => {
  it('reads incubate as one token with its counters', () => {
    // "Incubate 3. (Create an Incubator token with three +1/+1 counters on it ...)"
    expectLabel('Eyes of Gitaxias', { label: 'token-maker', amount: 1, tokenCount: 1 });
    expectLabel('Eyes of Gitaxias', { label: 'counters', kind: 'incubate', amount: 3 });
  });

  it('reads support as one counter on each of several creatures', () => {
    // "Support 2. (Put a +1/+1 counter on each of up to two target creatures.)"
    expectLabel('Shoulder to Shoulder', {
      label: 'counters',
      kind: 'support',
      amount: 1,
      scope: 'several',
    });
  });
});

describe('rarer keywords from the table', () => {
  const keywordRecords = (name: string, keyword: string) =>
    cardEffects(card(name), GRAMMAR)
      .abilities.flatMap((a) => a.keywordAbilities ?? [])
      .filter((k) => k.keyword === keyword)
      .flatMap((k) => k.sentences.flatMap((s) => s.effects.map((r) => r.verb)));

  it('reads reconfigure and fortify as attaching the card', () => {
    expect(keywordRecords('Acquisition Octopus', 'reconfigure')).toEqual(['attach']);
    expect(keywordRecords('Darksteel Garrison', 'fortify')).toEqual(['attach']);
  });

  it('reads casualty as a sacrifice outlet that copies the spell', () => {
    // "Casualty 1 (As you cast this spell, you may sacrifice a creature with power 1 or greater.
    // When you do, copy this spell.)"
    expectLabel('A Little Chat', { label: 'sacrifice-outlet', keyword: 'casualty' });
    expectLabel('A Little Chat', { label: 'copy', kind: 'spell', keyword: 'casualty' });
  });

  it('reads afflict and extort as life the opponents lose', () => {
    // "Afflict 3 (Whenever this creature becomes blocked, defending player loses 3 life.)"
    expectLabel('Ammit Eternal', {
      label: 'player-damage',
      kind: 'life-loss',
      amount: 3,
      side: 'opponents',
      keyword: 'afflict',
    });
    // "Extort (Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1
    // life and you gain that much life.)"
    expectLabel('Crypt Ghast', { label: 'drain', repeatable: true, keyword: 'extort' });
  });

  it('repeats a paradigm spell', () => {
    // "Paradigm (... you may cast a copy of it from exile without paying its mana cost at the
    // beginning of each of your first main phases.)"
    expectLabel('Decorum Dissertation', { label: 'card-advantage', repeatable: true });
  });
});

describe('the label misreads still open', () => {
  it('reads detain as tempo until your next turn', () => {
    // "Detain target creature an opponent controls."
    expectLabel('Inaction Injunction', {
      label: 'tempo',
      kind: 'attack-block',
      side: 'opponents',
      duration: 'next-turn',
    });
  });

  it("reads an opponent's exile of their own as an edict and graveyard hate", () => {
    // "target opponent exiles a nontoken creature they control, then they exile a nonland card
    // from their graveyard."
    expectLabel('Azula, Cunning Usurper', { label: 'edict', kind: 'exile', side: 'opponents' });
    expectLabel('Azula, Cunning Usurper', { label: 'graveyard-hate', side: 'opponents' });
  });

  it('reads a keyword granted through a quoted ability on their creature as theirs', () => {
    // "Enchanted creature has 'Cumulative upkeep {1}.'"
    expectLabel('Mana Chains', {
      label: 'edict',
      side: 'opponents',
      keyword: 'cumulative upkeep',
      condition: /unless/,
    });
  });

  it('reads a granted cumulative upkeep paid in another way as theirs too', () => {
    // "Enchanted creature has 'Cumulative upkeep—Pay 1 life.'"
    expectLabel('Decomposition', {
      label: 'edict',
      side: 'opponents',
      keyword: 'cumulative upkeep',
      condition: /unless you pay 1 life/,
    });
    // "Cumulative upkeep—Sacrifice a land.": the land is the price that keeps it, an outlet as
    // Bog Elemental's.
    expectLabel('Polar Kraken', { label: 'sacrifice-outlet', object: ['land'] });
  });

  it('reads an Aura that destroys what blocks its creature as a help', () => {
    // "Enchanted creature gets +1/-1. Sacrifice this Aura: Destroy all non-Wall creatures
    // blocking enchanted creature.": the Aura fights for its creature.
    expectLabel('Coils of the Medusa', { label: 'pump', kind: 'stats' });
    expectNo('Coils of the Medusa', 'removal');
    // '"{1}: This creature deals 1 damage to target creature that's blocking it."'
    expectLabel('Arc Spitter', { label: 'removal', kind: 'burn', limits: ['in-combat-with-self'] });
    // "defending player sacrifices a creature of their choice that's blocking it."
    expectLabel('Labyrinth Raptor', { label: 'edict' });
  });

  it('reads a spell cast from a graveyard and exiled instead as no graveyard hate', () => {
    // "exile target instant or sorcery card from an opponent's graveyard. You may cast it this
    // turn, ... If that spell would be put into a graveyard, exile it instead.": the exile from
    // the graveyard is hate; the spell exiled instead of going to a graveyard is not.
    const hate = labelsOf('Dire Fleet Daredevil').filter((l) => l.label === 'graveyard-hate');
    expect(hate.length).toBe(1);
    expect(hate[0]!.condition).toBeUndefined();
  });

  it('reads an exile from your own graveyard as no graveyard hate', () => {
    // "Whenever you discard a card, exile that card from your graveyard."
    expectNo('Necropotence', 'graveyard-hate');
    // "... target instant or sorcery card from an opponent's graveyard."
    expectLabel('Spelltwine', { label: 'graveyard-hate', side: 'opponents' });
  });

  it('reads the top card of a library as one card', () => {
    // "Look at the top card of target player's library. You may put that card into their
    // graveyard."
    expectLabel('Eye Spy', { label: 'mill', scope: 'one' });
  });

  it('reads the sacrifice of what a trigger names, if you choose, as an outlet', () => {
    // "Whenever a Goblin or Orc you control deals combat damage to a player, you may sacrifice
    // it."
    expectLabel('Gorbag of Minas Morgul', {
      label: 'sacrifice-outlet',
      limits: ['subtype:Goblin|Orc'],
    });
    // "Whenever another Goblin you control becomes blocked, sacrifice it.": no choice.
    const forced = labelsOf('Ib Halfheart, Goblin Tactician').filter(
      (l) => l.label === 'sacrifice-outlet' && l.ability === 0,
    );
    expect(forced).toEqual([]);
  });

  it('reads "unless" on an untap as the condition of a drawback', () => {
    // "Bombur doesn't untap during your untap step unless you have an enduring story."
    expectLabel('Bombur, Gentle Dreamer', {
      label: 'drawback',
      kind: 'no-untap',
      condition: /enduring story/,
    });
  });

  it('repeats a prepared spell as often as the card becomes prepared', () => {
    // "At the beginning of your end step, if two or more creatures died this turn, this creature
    // becomes prepared."
    expectLabel('Emeritus of Woe // Demonic Tutor', { label: 'tutor', repeatable: true });
    // "This creature enters prepared."
    expectLabel('Landscape Painter // Vibrant Idea', {
      label: 'card-advantage',
      repeatable: false,
    });
  });

  it('reads a harm another player may choose for their own as no answer', () => {
    // "Choose another target creature. Its controller may exile it with an aegis counter on it."
    expectNo('Livio, Oathsworn Sentinel', 'removal');
    // "any player may exile a card from their graveyard."
    expectNo('Carrion Rats', 'graveyard-hate');
    // "defending player may draw a card": a gain they take is still your drawback.
    expectLabel('Harbor Guardian', { label: 'drawback', kind: 'opponent-gain' });
  });
});

describe('a player qualified by "who"', () => {
  it('keeps the side of the player and carries the qualifier as a condition', () => {
    // "Each player sacrifices a creature or planeswalker of their choice. Each player who can't
    // discards a card.": the edict as before, the discard a branch on it.
    expectLabel('Plaguecrafter', { label: 'edict', side: 'both', condition: /^$/ });
    expectLabel('Plaguecrafter', { label: 'discard', side: 'both', condition: /^who can't$/ });
    // "Each player who controls the most lands sacrifices two lands of their choice."
    expectLabel('Tectonic Hellion', {
      label: 'edict',
      side: 'both',
      object: ['land'],
      condition: /^who controls the most lands$/,
    });
  });
});

describe('a flip card', () => {
  it('uses up the face that flips only once it does', () => {
    // "{T}: This creature deals 1 damage to target creature that was dealt damage this turn. When
    // that creature dies this turn, flip this creature": the creature may not die, so the
    // ability stays to use again.
    expectLabel('Initiate of Blood // Goka the Unjust', {
      label: 'removal',
      ability: 0,
      repeatable: true,
    });
    // Goka's "{T}: Goka deals 4 damage to target creature that was dealt damage this turn."
    expectLabel('Initiate of Blood // Goka the Unjust', {
      label: 'removal',
      ability: 1,
      repeatable: true,
    });
  });
});
