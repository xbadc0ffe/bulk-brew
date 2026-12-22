// The wants reader: expectations written from each card's printed text (the
// guideline is docs/guides/wants.md), before the reader was run on the card,
// never from its output.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects } from '../src/labeller/effects.ts';
import { checkLabeller, compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import type { EffectObject } from '../src/labeller/phrases.ts';
import type { EffectRecord, SentenceEffects } from '../src/labeller/effects.ts';
import {
  cardMakes,
  cardWants,
  readWants,
  recordMakes,
  type CardWant,
} from '../src/labeller/wants.ts';
import { checkWants } from '../src/labeller/wants-grammar.ts';
import type { CardRecord } from '../src/types.ts';
import { WANT_CARD } from './wants-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);

function card(name: string): CardRecord {
  const c = WANT_CARD[name];
  if (!c) throw new Error(`no fixture record for ${name}`);
  return c;
}

function wantsOf(name: string): CardWant[] {
  const c = card(name);
  return cardWants(c, cardEffects(c, GRAMMAR), GRAMMAR);
}

/** An object in a few words: "~" for the card itself, else its kind, card types, and subtypes. */
function obj(o: EffectObject): string {
  if (o.select === 'self' || o.kind === 'self') return '~';
  const types = o.types?.length ? `(${o.types.join('/')})` : '';
  const subs = o.limits.filter((l) => l.startsWith('subtype:')).map((l) => l.slice(8));
  return `${o.kind}${types}${subs.length ? `[${subs.join(',')}]` : ''}`;
}

/** A want in one line: place, event or state, strength, who, object, count, self, opponents. */
function brief(w: CardWant): string {
  if (w.unread !== undefined) return `${w.from} unread`;
  const parts: string[] = [w.from, w.event ?? w.state ?? '?', w.strength];
  if (w.who) parts.push(w.who);
  if (w.object) parts.push(obj(w.object));
  if (w.threshold === 'each') parts.push('each');
  else if (w.threshold !== undefined) parts.push(`${w.atMost ? '<=' : '>='}${w.threshold}`);
  if (w.spends) parts.push(`spends:${w.spends}`);
  if (w.self) parts.push(w.madeBy ? `self(${w.madeBy.join(',')})` : 'self');
  if (w.opponents) parts.push('opp');
  return parts.join(' ');
}

const briefs = (name: string) => wantsOf(name).map(brief).sort();

describe('spells of two kinds', () => {
  it('want either kind cast', () => {
    const cast = (name: string) => wantsOf(name).find((w) => w.event === 'cast')!.object!.alts;
    expect(cast('Gandalf the White')).toEqual([
      { type: 'spell', limits: ['supertype:legendary'] },
      { type: 'artifact', limits: [] },
    ]);
    expect(cast('Sokka, Bold Boomeranger')).toEqual([
      { type: 'artifact', limits: [] },
      { type: 'spell', limits: ['subtype:Lesson'] },
    ]);
  });
});

/** Each card's wants, written from its printed text. */
const EXPECTED: Record<string, string[]> = {
  // Trigger events.
  'Archmage Emeritus': [
    'trigger cast needs you spell(instant/sorcery)',
    'trigger copy needs you spell(instant/sorcery)',
  ],
  'Nadir Kraken': ['trigger draw needs you'],
  'Blood Artist': ['trigger dies needs you ~ self', 'trigger dies scales any creature'],
  'Soul Warden': ['trigger enters needs any creature'],
  'Prosperous Innkeeper': ['trigger enters needs you ~ self', 'trigger enters needs you creature'],
  Guttersnipe: ['trigger cast needs you spell(instant/sorcery)'],
  Megrim: ['trigger discard needs opponent card-in-hand opp'],
  'Eidolon of Blossoms': [
    'trigger enters needs you ~ self',
    'trigger enters scales you enchantment',
  ],
  'Steppe Lynx': ['trigger enters needs you land'],
  'Sheoldred, the Apocalypse': ['trigger draw needs you', 'trigger draw needs opponent opp'],
  'Pitiless Plunderer': ['trigger dies needs you creature'],
  'Sanguine Bond': ['trigger gain-life needs you'],
  'Sigil of the Empty Throne': ['trigger cast needs you spell(enchantment)'],
  'Young Pyromancer': ['trigger cast needs you spell(instant/sorcery)'],
  'Beastmaster Ascension': [
    'trigger attack needs you creature',
    'condition counters needs you ~ >=7 self(0)',
    'effect control scales you creature each',
  ],
  // Exploit may sacrifice the card itself, which sets off its own trigger.
  "Sidisi's Faithful": [
    'effect control bonus you creature spends:sacrifice self',
    'trigger sacrifice needs you creature self(0)',
  ],
  'Smothering Tithe': ['trigger draw needs opponent opp'],
  'Mentor of the Meek': ['trigger enters needs you creature'],
  // Its Clues sacrifice themselves: the landfall ability (0) makes the sacrifice.
  'Tireless Tracker': [
    'trigger enters needs you land',
    'trigger sacrifice needs you artifact[Clue] self(0)',
  ],
  'Dictate of Erebos': ['trigger dies needs you creature'],
  'Mayhem Devil': ['trigger sacrifice needs any permanent'],
  'Zulaport Cutthroat': ['trigger dies needs you ~ self', 'trigger dies scales you creature'],
  'Intruder Alarm': ['trigger enters needs any creature'],
  "Cathars' Crusade": [
    'effect control scales you creature each',
    'trigger enters needs you creature',
  ],
  'Aetherworks Marvel': [
    'cost counters needs you >=6 self(0)',
    'trigger put-into-graveyard needs you permanent',
  ],
  // You face a dilemma as you choose modes; exert is a choice as a creature attacks.
  'Elim Garak, Simple Tailor': ['trigger choose-modes needs you'],
  // It exerts itself (ability 0), and may discard a card to draw one.
  'Battlefield Scavenger': [
    'effect hand needs you card-in-hand spends:discard',
    'trigger exert needs you creature self(0)',
  ],
  // Pieces no template reads: unread, never guessed.
  'Rebellion of the Flamekin': ['trigger unread'],
  // Near misses: what the card does is not what it wants.
  'Goblin Guide': ['trigger attack needs you ~ self'],
  'Phyrexian Arena': [],
  Divination: [],
  'Mind Rot': [],
  Mulldrifter: ['trigger enters needs you ~ self'],
  'Llanowar Elves': [],
  'Doom Blade': [],
  'Wall of Omens': ['trigger enters needs you ~ self'],
  'Fleshbag Marauder': ['trigger enters needs you ~ self'],
  'Thought Scour': [],
  'Lightning Bolt': [],
  Bitterblossom: [],
  // A cost paid with the card itself wants nothing of the deck: the card, held, is the state.
  'Sakura-Tribe Elder': ['cost control needs you ~ spends:sacrifice self'],
  // Conditions, ability words among them.
  Werebear: ['condition graveyard needs you card-in-graveyard >=7'],
  'Carapace Forger': ['condition control needs you artifact >=3'],
  'Traverse the Ulvenwald': ['condition graveyard bonus you card-in-graveyard >=4'],
  'Gibbering Fiend': [
    'condition graveyard needs you card-in-graveyard >=4',
    'trigger enters needs you ~ self',
  ],
  'Savage Punch': ['condition control bonus you creature', 'effect control needs you creature'],
  'Storm Fleet Arsonist': [
    'condition attack needs you creature',
    'trigger enters needs you ~ self',
  ],
  'Narnam Renegade': ['condition leaves needs you permanent'],
  'Tragic Slip': ['condition dies bonus any creature'],
  'Fiery Impulse': ['condition graveyard bonus you card-in-graveyard(instant/sorcery) >=2'],
  'Candlegrove Witch': ['condition control needs you creature >=3'],
  'Erebos, God of the Dead': ['condition devotion drawback you >=5', 'cost life needs you >=2'],
  'Felidar Sovereign': ['condition life needs you >=40 self(1)'],
  'Serra Ascendant': ['condition life needs you >=30 self(0)'],
  'Guul Draz Vampire': ['condition life needs opponent <=10 opp'],
  "Jace's Phantasm": ['condition graveyard needs opponent card-in-graveyard >=10 opp'],
  'Sea Serpent': [
    'condition control drawback opponent land[Island] opp',
    'trigger control needs you land[Island]',
  ],
  'Blooming Marsh': ['condition control drawback you land <=2'],
  'Hardened Scales': ['condition put-counters needs you creature'],
  'Rhox Faithmender': ['condition gain-life needs you self(0)'],
  'Barbarian Ring': [
    'condition graveyard needs you card-in-graveyard >=7',
    'cost control needs you ~ spends:sacrifice self',
  ],
  'Lord of the Pit': ['effect control drawback you creature spends:sacrifice'],
  "Arguel's Blood Fast // Temple of Aclazotz": [
    'condition life needs you <=5',
    // The back face gains life: another ability of the card makes what the cost spends.
    'cost life needs you >=2 self(3)',
    'cost control needs you creature spends:sacrifice',
  ],
  'Kird Ape': ['condition control needs you land[Forest]'],
  'Rest for the Weary': ['condition enters bonus you land'],
  // Costs.
  'Viscera Seer': ['cost control needs you creature spends:sacrifice'],
  'Bone Splinters': ['cost control needs you creature spends:sacrifice'],
  'Tormenting Voice': ['cost hand needs you card-in-hand spends:discard'],
  'Lightning Axe': ['cost hand bonus you card-in-hand spends:discard'],
  'Costly Plunder': ['cost control needs you permanent(artifact/creature) spends:sacrifice'],
  'Springleaf Drum': ['cost control needs you creature'],
  // Its counter goes on a creature of yours, itself included.
  'Spike Feeder': [
    'cost counters needs you ~ self(0)',
    'cost counters needs you ~ self(0)',
    'effect control needs you creature self',
  ],
  'Treasure Cruise': ['cost graveyard scales you card-in-graveyard each spends:exile'],
  Frogmite: ['cost control scales you artifact each'],
  'Stoke the Flames': ['cost control scales you creature each'],
  'Monastery Swiftspear': ['trigger cast needs you spell'],
  'Undercity Scavenger': [
    'effect control needs you creature spends:sacrifice',
    'trigger enters needs you ~ self',
  ],
  'Seasoned Pyromancer': [
    'cost graveyard needs you ~ spends:exile self',
    'trigger enters needs you ~ self',
  ],
  'Ghirapur Aether Grid': ['cost control needs you artifact >=2'],
  // What effects count or act on of your own.
  Gravedigger: [
    'effect graveyard needs you card-in-graveyard(creature)',
    'trigger enters needs you ~ self',
  ],
  'Raise Dead': ['effect graveyard needs you card-in-graveyard(creature)'],
  'Goblin Matron': [
    // The effect layer reads "a Goblin card" as a creature card.
    'effect library needs you card-in-library(creature)[Goblin]',
    'trigger enters needs you ~ self',
  ],
  Bonesplitter: ['effect control needs you creature'],
  'Goblin King': ['effect control scales you creature[Goblin] each'],
  'Glorious Anthem': ['effect control scales you creature each'],
  'Gray Merchant of Asphodel': [
    'effect devotion scales you each',
    'trigger enters needs you ~ self',
  ],
  'Exotic Disease': ['effect control scales you land each'],
  // "For each basic land type among lands you control" counts what "the number of ..." counts.
  'Drag Down': ['effect control scales you land each'],
  'Emrakul, the Promised End': [
    'effect graveyard scales you card-in-graveyard each',
    'trigger cast needs you ~ self',
  ],
  // "Add {R} for each creature in your party": the party, each member adding.
  'Ardent Electromancer': [
    'effect party scales you creature[Cleric|Rogue|Warrior|Wizard] each',
    'trigger enters needs you ~ self',
  ],
  'Collective Unconscious': ['effect control scales you creature each'],
  // A creature: its counters land on itself too.
  'Archangel of Thune': [
    'effect control scales you creature each self',
    'trigger gain-life needs you self(1)',
  ],
  // Cases the precision sample turned up.
  // Madness wants another card to make you discard it.
  'Broken Concentration': ['trigger discard bonus you ~'],
  // A shield against an opponent's damage gains nothing from more damage.
  'Protection of the Hekma': [],
  // Exiling itself first is not the point: the return needs creature cards.
  'Moldgraf Monstrosity': [
    'effect graveyard needs you card-in-graveyard(creature) >=2',
    'trigger dies needs you ~ self',
  ],
  // Storm counts every player's spells; the exile is to cast the card, not to pay.
  'Storm of Memories': [
    'effect cast scales any spell each',
    'effect graveyard needs you card-in-graveyard(instant/sorcery)',
  ],
  'Vizier of the True': ['trigger exert needs you creature self(0)'],
  // "Your graveyard": yours; its own mill makes it.
  'Crawling Sensation': ['trigger put-into-graveyard needs you card(land) self(0)'],
  // A Rat itself, and its copies are Rats.
  'Pack Rat': [
    'cost hand needs you card-in-hand spends:discard',
    'effect control scales you creature[Rat] each self(1)',
  ],
  'Conversion Apparatus': ['cost counters needs you >=3 self(1)'],
  // The front exiles two as fuel or dies; the back's mill never meets the front (one face only).
  'Egon, God of Death // Throne of Death': [
    'cost graveyard needs you card-in-graveyard(creature) spends:exile self(2)',
    'effect graveyard drawback you card-in-graveyard >=2 spends:exile',
  ],
  // Counting the target player's hand is not a want of your own.
  'Tibalt, the Fiend-Blooded': [],
  // The creatures it pumps deal the damage, so "up to two" are still needed.
  'Tandem Takedown': ['effect control needs you creature'],
  // Proliferate is what "If you do" pays for.
  'Tainted Observer': ['effect counters needs you', 'trigger enters needs you creature'],
  // A help to a target is meant for a creature of yours; a harm wants nothing.
  'Giant Growth': ['effect control needs you creature'],
  'Anointer of Champions': ['effect control needs you creature'],
  // A helping Aura wants a creature of yours to enchant; a harming one wants nothing of yours,
  // and what its creature does is an opponent's.
  Rancor: ['effect control needs you creature', 'trigger dies needs you ~ self'],
  // An Aura that enchants only a kind of yours needs one to be cast; one that animates, frees, or
  // adds mana to what it enchants helps it. "Enchant creature an opponent controls" harms it.
  "Giant's Grasp": ['effect control needs you creature[Giant]', 'trigger enters needs you ~ self'],
  'Chained to the Rocks': [
    'effect control needs you land[Mountain]',
    'trigger enters needs you ~ self',
  ],
  'Hardlight Containment': ['effect control needs you artifact', 'trigger enters needs you ~ self'],
  'Utopia Sprawl': ['effect control needs you land[Forest]', 'trigger tap needs you land[Forest]'],
  'Awaken the Ancient': ['effect control needs you land[Mountain]'],
  'Animate Wall': ['effect control needs you creature[Wall]'],
  // What an Aura enchants leaving takes the Aura too: its own event.
  'Genju of the Cedars': [
    'effect control needs you land[Forest]',
    'trigger put-into-graveyard needs you land[Forest] self',
  ],
  'Spreading Algae': [
    'trigger dies needs you ~ self',
    'trigger tap needs opponent land[Swamp] opp',
  ],
  Betrayal: ['trigger tap needs opponent creature opp'],
  // An upkeep sacrifice it gives harms what it enchants; an Aura never enchants itself; one that
  // takes what it enchants wants none of yours.
  'Coral Net': [],
  "Curator's Ward": [
    'condition unread',
    'effect control needs you permanent',
    'trigger leaves needs you permanent self',
  ],
  'Frenzied Fugue': ['trigger enters needs you ~ self'],
  Pacifism: [],
  // "If you do, the first creature assigns no combat damage this turn": the price of the
  // controller's own choice, so the Aura is not put on an opponent's creature.
  'Laccolith Rig': ['trigger blocked needs any creature'],
  'Nettling Curse': [
    'trigger attack needs opponent creature opp',
    'trigger block needs opponent creature opp',
  ],
  // Keywords read like printed abilities: undying wants nothing beyond the card, ninjutsu an
  // unblocked attacker of yours, modular an artifact creature for its counters (after it died,
  // so not itself).
  "Geralf's Messenger": ['trigger dies needs you ~ self', 'trigger enters needs you ~ self'],
  'Ninja of the Deep Hours': ['cost control needs you creature', 'trigger damage needs you ~ self'],
  'Arcbound Ravager': [
    'cost control needs you artifact spends:sacrifice',
    'effect control needs you creature',
    'trigger dies needs you ~ self',
  ],
  // Fixed keyword wants: cascade, battle cry, an offering.
  'Bloodbraid Elf': ['effect library bonus you card-in-library'],
  'Accorder Paladin': ['effect control scales you creature each'],
  // Its attack trigger makes attacking Soldiers.
  'Hero of Bladehold': [
    'effect control scales you creature each self(1)',
    'trigger attack needs you ~ self',
  ],
  // Its own attack sets off "whenever a creature attacks".
  'Patron of the Kitsune': [
    'cost control bonus you creature[Fox] spends:sacrifice',
    'trigger attack needs any creature self',
  ],
  // An instant that pumps attackers works on either side's attack: no want.
  'Army of Allah': [],
  // Counts in an object's limits; its own cost (or another ability) puts the counters. Yisan's
  // search wants creature cards to find.
  'Yisan, the Wanderer Bard': [
    'effect counters scales you ~ each self(0)',
    'effect library needs you card-in-library(creature)',
  ],
  'Ratchet Bomb': [
    'cost control needs you ~ spends:sacrifice self',
    'effect counters scales you ~ each self(0)',
  ],
  'Lucid Dreams': ['effect graveyard scales you card-in-graveyard each'],
  // One mill of four cards does not keep creature cards coming: the deck supplies them.
  'Carrion Grub': [
    'effect graveyard scales you card-in-graveyard(creature) each',
    'trigger enters needs you ~ self',
  ],
  'Jasmine Seer': ['effect hand scales you card-in-hand each'],
  // An alternative cost is an upside; a replacement that sacrifices lands needs them.
  Gush: ['cost control bonus you land[Island] >=2'],
  'Lotus Vale': ['effect control needs you land >=2 spends:sacrifice'],
  // "That player" is the one the ability aims at: not your library, an opponent's lands.
  'Thada Adel, Acquisitor': ['trigger damage needs you ~ self'],
  Anathemancer: ['effect control scales opponent land each opp', 'trigger enters needs you ~ self'],
  // Not revealing the land harms the card: a drawback the deck's Islands and Mountains avoid.
  'Frostboil Snarl': ['effect hand drawback you card-in-hand(land)[Island|Mountain]'],
  // Digs want the kind they take.
  'Commune with Nature': ['effect library needs you card-in-library(creature)'],
  'Lead the Stampede': ['effect library needs you card-in-library(creature)'],
  // Arcane is a spell's subtype, so "a Spirit or Arcane spell" names no card type.
  'Cunning Bandit // Azamuki, Treachery Incarnate': [
    'condition counters needs you ~ >=2 self(0)',
    'cost counters needs you ~ self(0)',
    'trigger cast needs you spell[Spirit|Arcane]',
  ],
  // Its maker needs an equipped creature first: not met by the card alone.
  'Infested Fleshcutter': [
    'effect control needs you creature',
    'trigger attack needs you creature',
  ],
  // A kind of what the ability refers back to: the sacrificed creature, the target of yours.
  'Falkenrath Aristocrat': [
    'condition control bonus you creature[Human]',
    'cost control needs you creature spends:sacrifice',
  ],
  // It has died when its trigger resolves, so it is neither the target nor the Human.
  'Elder Cathar': [
    'condition control bonus you creature[Human]',
    'effect control needs you creature',
    'trigger dies needs you ~ self',
  ],
  // What a search is for is needed, even "up to three" copies by name.
  'Nesting Wurm': ['effect library needs you card-in-library', 'trigger enters needs you ~ self'],
  // An optional chain after a sure draw only adds; "up to two" sets no threshold.
  "Sphinx's Approach": [
    'effect graveyard bonus you card-in-graveyard >=4 spends:exile',
    'effect library bonus you card-in-library(creature)[Sphinx]',
  ],
  'Another Chance': ['effect graveyard bonus you card-in-graveyard(creature)'],
  // Becoming blocked comes from an opponent's blocker, not the card; a blocker or attacker of a
  // kind is the opponents'.
  "Takeno's Cavalry": ['trigger block needs you ~ self', 'trigger blocked needs you ~'],
  'Ghost Hounds': [
    'trigger attack needs opponent creature opp',
    'trigger block needs opponent creature opp',
  ],
  // An event or target that takes in the card: its own attack meets it.
  'Battlesong Berserker': [
    'effect control needs you creature self',
    'trigger attack needs you self',
  ],
  'Most Valuable Slayer': [
    'effect control needs you creature self',
    'trigger attack needs you self',
  ],
  // The card is neither a creature nor a Vehicle.
  'Perilous Snare': [
    'effect control needs you permanent(creature/artifact)',
    'trigger enters needs you ~ self',
  ],
  // Cast from the graveyard: the card is not on the battlefield to be the Zombie.
  Gravecrawler: ['condition control needs you creature[Zombie]'],
  // Its damage to that spell's controller makes only an opponent's spell worth it.
  'Bonecrusher Giant // Stomp': ['trigger target needs opponent ~ opp'],
  // +3/-3 lowers toughness: a harm.
  'Nameless Inversion': [],
  // Damage your own red sources deal, not what they deal it to.
  'Jaya, Venerated Firemage': ['condition damage needs you source'],
  // Skipping a draw from an empty library is a shield.
  'Living Conundrum': ['condition library needs you card-in-library <=0'],
  'Dead Drop': ['cost graveyard scales you card-in-graveyard each spends:exile'],
  // Ability 0 needs an artifact before it can put counters on one; the card is not one.
  'Donatello, Mutant Mechanic': [
    'condition counters needs you artifact',
    'effect control needs you artifact',
    'trigger dies needs you artifact',
  ],
  // Discover takes a nonland card from your library.
  'Hidden Cataract': [
    'cost control needs you ~ spends:sacrifice self',
    'effect library needs you card-in-library',
  ],
  // A kind of card from your hand: imprint exiles it, a cheat puts it onto the battlefield.
  'Prototype Portal': [
    'effect hand needs you card-in-hand(artifact) spends:exile',
    'trigger enters needs you ~ self',
  ],
  'Hunting Grounds': [
    'condition graveyard needs you card-in-graveyard >=7',
    'effect hand needs you card-in-hand(creature)',
    'trigger cast needs opponent spell opp',
  ],
  // Energy an effect pays, made by its own enters trigger.
  'Aether Poisoner': [
    'effect counters needs you >=2 self(1)',
    'trigger attack needs you ~ self',
    'trigger enters needs you ~ self',
  ],
  // Its own creatures to return, two of them.
  'Stormfront Riders': [
    'effect control needs you creature >=2',
    'trigger enters needs you ~ self',
    'trigger unread',
  ],
  // "Modified" (counters, Equipment, Auras) is supplied by the deck, but no one state says it.
  'Ian the Reckless': ['condition unread', 'trigger attack needs you ~ self'],
  // Spells of a kind that cost less scale with each one cast.
  'Goblin Warchief': [
    'effect cast scales you spell(creature)[Goblin] each',
    'effect control scales you creature[Goblin] each self',
  ],
  // A target the ability must choose is needed; an "up to one" the rest works without is a bonus.
  // Its own sacrifice cost (ability 1) sets off its sacrifice trigger.
  'Dina, Essence Brewer': [
    'trigger sacrifice needs you creature self(1)',
    'cost control needs you creature spends:sacrifice',
    'effect control needs you creature self',
  ],
  'Winterthorn Blessing': ['effect control bonus you creature'],
  // A kind of the enchanted or equipped creature: yours for a helping Aura or Equipment, nothing
  // for a curse.
  'Steel of the Godhead': [
    'condition control needs you creature',
    'condition control needs you creature',
  ],
  'Ray of Frost': ['trigger enters needs you ~ self'],
  // The condition governs the trigger's whole effect.
  'Ring of Valkas': [
    'condition control needs you creature',
    'effect control needs you creature',
    'effect control needs you creature',
  ],
  // Counters on the card itself come from elsewhere.
  'Ainok Artillerist': ['condition counters needs you ~'],
  // Abilities given in quotes: their wants are the holder's, marked granted.
  'Nurturing Presence': [
    'effect control needs you creature self(2)',
    'trigger enters needs you creature self(2)',
    'trigger enters needs you ~ self',
  ],
  // Partner with names the card it fetches from your library.
  'Virtus the Veiled': [
    'effect library bonus you card-in-library',
    'trigger damage needs you ~ self',
  ],
  'Gemhide Sliver': ['effect control scales you creature[Sliver] each self'],
  'Relic Vial': [
    'condition control needs you creature[Cleric]',
    'cost control needs you creature spends:sacrifice',
    'trigger dies needs you creature',
  ],
  // Exploit may sacrifice the card itself, so its own keyword sets off "exploits a creature".
  'Fell Stinger': [
    'effect control bonus you creature spends:sacrifice self',
    'trigger sacrifice needs you creature self(1)',
  ],
  // "Sacrifice it" after "from ~" in a cost spends the card itself.
  'Quest for Ancient Secrets': [
    'cost control needs you ~ spends:sacrifice self',
    'cost counters needs you ~ >=5 self(0)',
    'trigger put-into-graveyard needs you card',
  ],
  // A discard payoff whose own cost or effect discards: any card, so any kind it asks for.
  'Mishra, Excavation Prodigy': [
    'cost hand needs you card-in-hand spends:discard',
    'trigger discard needs you card-in-hand(artifact) self(1)',
  ],
  'Anje Falkenrath': [
    'condition unread',
    'cost hand needs you card-in-hand spends:discard',
    'trigger discard needs you card-in-hand self(1)',
  ],
  'Urza, Powerstone Prodigy': ['trigger discard needs you card-in-hand(artifact) self(1)'],
  // Two discards of any cards once cannot fill the graveyard with instants and sorceries.
  'Kinetic Augur': [
    'effect graveyard scales you card-in-graveyard(instant/sorcery) each',
    'trigger enters needs you ~ self',
  ],
  // The next noncreature spell gets cascade: a spell from the deck, never the card itself.
  'Dark Apostle': ['effect cast needs you spell'],
  // Recursion the rest of the spell only pays for, or only chooses for, is the point.
  'Macabre Waltz': ['effect graveyard needs you card-in-graveyard(creature)'],
  'Haunting Voyage': ['effect graveyard needs you card-in-graveyard(creature)'],
  // Graft puts +1/+1 counters on the card, so it is a creature with one.
  'Simic Basilisk': ['effect control needs you creature self', 'trigger damage needs you ~ self'],
  // A counter the ability puts on the card itself before it counts them.
  'Red Hulk': ['effect counters scales you ~ each self(1)', 'trigger dealt-damage needs you ~'],
  // The exile a later ability returns from is no harm: the dies trigger is the engine.
  'Promise of Tomorrow': [
    'condition control needs you creature <=0',
    'trigger dies needs you creature',
  ],
  // Populate and copying a token want a creature token of yours; a doubler wants tokens made.
  'Song of the Worldsoul': ['effect control needs you creature', 'trigger cast needs you spell'],
  'Wayfaring Temple': [
    'effect control needs you creature',
    'effect control scales you creature each self(1)',
    'trigger damage needs you ~ self',
  ],
  'Anointed Procession': ['condition create-token needs you'],
  // The kind of tokens a replacement watches for, whatever it makes instead; one that only doubles
  // them; any player's; an opponent's wants nothing of yours.
  Xorn: ['condition create-token needs you artifact[Treasure]'],
  'Divine Visitation': ['condition create-token needs you creature'],
  'Adrix and Nev, Twincasters': ['condition create-token needs you'],
  'Primal Vigor': ['condition create-token needs any', 'condition put-counters needs any creature'],
  'Halving Season': [],
  // An opponent countering your spells.
  "Multani's Presence": ['trigger countered needs opponent spell opp'],
  // Metalcraft that stops the opponent's blockers is a bonus, not a drawback.
  'Concussive Bolt': ['condition control bonus you artifact >=3'],
  // Which opponent to attack is a choice: only the attack is wanted.
  'Undercover Butler': ['trigger attack needs you ~ self'],
  'Guild Artisan': ['effect control scales you creature each', 'trigger attack needs you ~ self'],
  // A granted cumulative upkeep is paid with mana.
  'Balduvian Shaman': [],
  // "If you would create a Clue, Food, or Treasure token": the piece cut at the comma names only
  // a Clue, narrower than the card, so it stays unread.
  'Academy Manufactor': ['condition unread'],
  'Ghired, Mirror of the Wilds': [
    'effect control needs you permanent',
    'effect control scales you creature each self',
  ],
  'Leyline of the Meek': ['effect control scales you creature each'],
  // Copying a target spell, mana spent only on spells, and the next spell cast want spells.
  Twincast: ['effect cast needs you spell(instant/sorcery)'],
  'Guidelight Optimizer': ['effect cast bonus you spell(artifact)'],
  'Automated Artificer': ['effect cast bonus you spell(artifact)'],
  // Flash for spells of a kind, like a cost reduction for them, wants each of yours cast; flash
  // for every spell names no kind.
  'Quick Sliver': ['effect cast scales you spell(creature)[Sliver] each'],
  'Shimmer Myr': ['effect cast scales you spell(artifact) each'],
  "Yeva, Nature's Herald": ['effect cast scales you spell(creature) each'],
  'Tidal Barracuda': [],
  // Two kinds of spells joined by "and" are either kind, as two colors are (color:G|U).
  // Gandalf's extra-trigger line is read, and no want rule reads it.
  'Gandalf the White': ['effect cast scales you spell each'],
  // "Proliferate X times, where X is the number of planeswalker types among planeswalkers you
  // control": each planeswalker of yours adds.
  'Tam, the Possibility': [
    'effect cast scales you spell(planeswalker) each',
    'effect control scales you planeswalker each',
    'effect counters needs you',
  ],
  "Liberator, Urza's Battlethopter": [
    'condition unread',
    'effect cast scales you spell each',
    'trigger cast needs you spell',
  ],
  // "An artifact spell or Lesson spell": a Lesson is no artifact.
  'Sokka, Bold Boomeranger': ['trigger cast needs you spell', 'trigger enters needs you ~ self'],
  'Sunscape Familiar': ['effect cast scales you spell each'],
  // Mana for spells or abilities of one kind does nothing without that kind: the spells are
  // needed, the sources' abilities a bonus; mana only for a kind's abilities needs its sources.
  Smokebraider: [
    'effect cast needs you spell(creature)[Elemental]',
    'effect control bonus you creature[Elemental]',
  ],
  'Woodland Weavemaster': [
    'effect cast needs you spell(creature)[Elf]',
    'effect control bonus you creature[Elf]',
    'trigger enters needs you creature[Elf]',
  ],
  'Freya Crescent': [
    'effect cast needs you spell(artifact)[Equipment]',
    'effect control bonus you artifact[Equipment]',
  ],
  'Soldevi Machinist': ['effect control needs you artifact'],
  // Mana that may also foretell, or go to spells the reader cannot name, makes the rest a bonus.
  'Karfell Harbinger': ['effect cast bonus you spell(instant/sorcery)'],
  'Brotherhood Headquarters': ['effect control bonus you creature[Assassin]'],
  'Sunken Citadel': ['effect control needs you land'],
  'Cormela, Glamour Thief': [
    'effect cast needs you spell(instant/sorcery)',
    'effect graveyard needs you card-in-graveyard(instant/sorcery)',
    'trigger dies needs you ~ self',
  ],
  Ether: [
    'cost control needs you ~ spends:exile self',
    'effect cast needs you spell(instant/sorcery)',
  ],
  'Najal, the Storm Runner': [
    'effect cast needs you spell(instant/sorcery)',
    'effect cast scales you spell(sorcery) each',
    'trigger attack needs you ~ self',
  ],
  // A discard paid for a payoff, or as a keyword's cost, wants cards in hand to discard.
  'Furyblade Vampire': ['effect hand needs you card-in-hand spends:discard'],
  'Rank Officer': [
    'cost graveyard needs you card-in-graveyard(creature) spends:exile self(0)',
    'effect hand needs you card-in-hand spends:discard',
    'trigger enters needs you ~ self',
  ],
  "Murderer's Axe": [
    'cost hand needs you card-in-hand spends:discard',
    'effect control needs you creature',
  ],
  'Gathan Raiders': [
    'condition hand needs you card-in-hand <=0',
    'cost hand bonus you card-in-hand spends:discard',
  ],
  // "A kicked spell" keeps its limit.
  'Verazol, the Split Current': ['trigger cast needs you spell'],
  'Rumbling Aftershocks': ['trigger cast needs you spell'],
  // A harm turned off by what you control wants it: nothing is spent.
  "Witch's Cottage": [
    'condition control needs you land[Swamp] >=3',
    'effect graveyard needs you card-in-graveyard(creature)',
    'trigger enters needs you ~ self',
  ],
  'Gutwrencher Oni': ['condition control needs you creature[Ogre]'],
  // A count of what happened this turn wants each happening; the card's sweeper on its own death
  // comes too late for its enters ability.
  'Nevinyrral, Urborg Tyrant': [
    'effect dies scales any creature each',
    'trigger dies needs you ~ self',
    'trigger enters needs you ~ self',
  ],
  'Duelist of the Mind': ['effect draw scales you each self(2)', 'trigger crime needs you'],
  'Pyre-Sledge Arsonist': ['effect sacrifice scales you permanent each'],
  'Fresh Meat': ['effect leaves scales you creature each'],
  'Storm Entity': ['effect cast scales any spell each'],
  'Galvanizing Tenor': [
    'effect attack scales you creature each',
    'trigger attack needs you ~ self',
  ],
  // The second target of an attach is wanted too.
  'Brass Squire': [
    'effect control needs you artifact[Equipment]',
    'effect control needs you creature self',
  ],
  'Barbed Bloodletter': [
    'effect control needs you creature',
    'effect control needs you creature',
    'trigger enters needs you ~ self',
  ],
  // "That land" is the landfall land, not the damage's target.
  'Akoum Hellkite': ['condition control bonus you land[Mountain]', 'trigger enters needs you land'],
  // A stat greater than a count wants the count low, which nothing supplies; "less than" scales.
  'Ensnaring Bridge': [],
  'Nightmare Unmaking': ['effect hand scales you card-in-hand each'],
};

describe('cardWants', () => {
  it('has at least seventy cards with expectations', () => {
    expect(Object.keys(EXPECTED).length).toBeGreaterThanOrEqual(70);
  });

  for (const [name, expected] of Object.entries(EXPECTED))
    it(name, () => {
      expect(briefs(name)).toEqual([...expected].sort());
    });

  it('reads the object a trigger names', () => {
    const [cast] = wantsOf('Archmage Emeritus');
    expect(cast!.object?.types).toEqual(['instant', 'sorcery']);
    const sram = wantsOf('Sram, Senior Edificer');
    expect(sram.map((w) => [w.from, w.event, w.strength, w.who])).toEqual([
      ['trigger', 'cast', 'needs', 'you'],
    ]);
    const tracker = wantsOf('Tireless Tracker').find((w) => w.event === 'sacrifice');
    expect(tracker?.object?.limits).toContain('subtype:Clue');
  });

  it('marks the wants of an ability given in quotes as granted', () => {
    const presence = wantsOf('Nurturing Presence');
    const given = presence.filter((w) => w.granted);
    expect(given.map((w) => [w.from, w.event, w.ability])).toEqual([['trigger', 'enters', 1]]);
    expect(presence.filter((w) => !w.granted)).toHaveLength(2);
    const c = card('Nurturing Presence');
    const { pieces } = readWants(c, cardEffects(c, GRAMMAR), GRAMMAR);
    expect(pieces.filter((p) => p.granted).map((p) => p.normalized)).toEqual([
      'a creature you control enters',
    ]);
  });

  it('reads an alternative cost, a named partner, and a spell subtype', () => {
    const c = card('Gush');
    const { pieces } = readWants(c, cardEffects(c, GRAMMAR), GRAMMAR);
    expect(pieces.map((p) => [p.place, p.normalized])).toEqual([
      ['alternative-cost', "return two Islands you control to their owner's hand"],
    ]);
    const partner = wantsOf('Virtus the Veiled').find((w) => w.state === 'library');
    expect(partner?.object?.limits).toEqual(['named:Gorm the Great']);
    const bandit = wantsOf('Cunning Bandit // Azamuki, Treachery Incarnate').find(
      (w) => w.event === 'cast',
    );
    expect(bandit?.object?.types).toBeUndefined();
    const modular = wantsOf('Arcbound Ravager').find((w) => w.from === 'effect');
    expect(modular?.object?.limits).toContain('type:artifact');
    expect(modular?.text).toBe('Modular 1');
  });

  it('reads a trigger that returns the card to hand as a want', () => {
    const cartouche = wantsOf('Trial of Strength').find((w) => !w.self);
    expect(cartouche?.event).toBe('enters');
    expect(cartouche?.who).toBe('you');
    expect(cartouche?.strength).toBe('needs');
    expect(cartouche?.object?.limits).toContain('subtype:Cartouche');
  });

  it('reads a kicker cost as an upside', () => {
    expect(wantsOf('Goblin Barrage').map((w) => [w.from, w.state, w.spends, w.strength])).toEqual([
      ['cost', 'control', 'sacrifice', 'bonus'],
    ]);
  });

  it('keeps the printed words of each want', () => {
    expect(wantsOf('Kird Ape')[0]!.text).toBe('you control a Forest');
    const lynx = wantsOf('Steppe Lynx')[0]!;
    const c = card('Steppe Lynx');
    expect(lynx.text).toBe('a land you control enters');
    expect(cardEffects(c, GRAMMAR).text.slice(lynx.start, lynx.end)).toBe(lynx.text);
    expect(wantsOf('Viscera Seer')[0]!.text).toBe('Sacrifice a creature');
  });

  it('says which ability an ability word condition belongs to', () => {
    const [w] = wantsOf('Werebear');
    expect(w!.ability).toBe(1);
    expect(w!.text).toBe('there are seven or more cards in your graveyard');
  });

  it('names the counter kind and the color', () => {
    const quest = wantsOf('Beastmaster Ascension').find((w) => w.state === 'counters');
    expect(quest?.counter).toBe('quest');
    const energy = wantsOf('Aetherworks Marvel').find((w) => w.state === 'counters');
    expect(energy?.counter).toBe('energy');
    const devotion = wantsOf('Erebos, God of the Dead').find((w) => w.state === 'devotion');
    expect(devotion?.color).toBe('B');
    expect(wantsOf('Gray Merchant of Asphodel').find((w) => w.state === 'devotion')?.color).toBe(
      'B',
    );
  });

  it('lists every trigger, condition, and cost part as a piece', () => {
    const c = card('Barbarian Ring');
    const { pieces } = readWants(c, cardEffects(c, GRAMMAR), GRAMMAR);
    expect(pieces.map((p) => [p.place, p.normalized, p.wants, p.unread])).toEqual([
      ['activated-cost', '{T}', 0, undefined],
      ['activation-condition', 'there are seven or more cards in your graveyard', 1, undefined],
      ['activated-cost', '{R}', 0, undefined],
      ['activated-cost', '{T}', 0, undefined],
      ['activated-cost', 'Sacrifice ~', 1, undefined],
    ]);
    // "Whenever you clash": no template reads it; "if you won" wants nothing ("if you do" is a
    // rider of the effect layer, not a condition).
    const rebellion = card('Rebellion of the Flamekin');
    const read = readWants(rebellion, cardEffects(rebellion, GRAMMAR), GRAMMAR);
    expect(read.pieces.map((p) => [p.from, p.wants, p.unread])).toEqual([
      ['trigger', 0, 'you clash'],
      ['condition', 0, undefined],
    ]);
  });

  it('never reads the tags', () => {
    for (const name of ['Blood Artist', 'Werebear', 'Viscera Seer', 'Goblin King']) {
      const c = card(name);
      const bare = { ...c, tags: [] };
      expect(cardWants(bare, cardEffects(bare, GRAMMAR), GRAMMAR).map(brief)).toEqual(
        wantsOf(name).map(brief),
      );
    }
  });
});

describe('checkWants', () => {
  it('accepts the shipped grammar', () => {
    expect(checkWants(labeller)).toEqual([]);
    expect(checkLabeller(labeller, NEEDS)).toEqual([]);
  });

  it('reports a missing key, an unknown event, and a bad placeholder', () => {
    expect(checkWants({ verbs: {} })).toEqual(['"wants" must be an object']);
    const broken = JSON.parse(JSON.stringify(labeller)) as { wants: { triggers: unknown[] } };
    broken.wants.triggers.push({ re: '{object} glows', event: 'glow' });
    broken.wants.triggers.push({ re: '{thing} glows', none: true });
    const problems = checkWants(broken);
    expect(problems.some((p) => p.includes('"glow" is not an event'))).toBe(true);
    expect(problems.some((p) => p.includes('unknown placeholder {thing}'))).toBe(true);
  });
});

describe('wants: helpful rules, casting costs, attached objects, and counter kinds', () => {
  const one = (name: string, test: (w: CardWant) => boolean) => {
    const ws = wantsOf(name).filter(test);
    expect(ws).toHaveLength(1);
    return ws[0]!;
  };

  it('reads spell mastery as an upside, never a drawback', () => {
    // "This spell can't be countered" and "as though it had flash" help the spell.
    for (const name of ['Exquisite Firecraft', 'Swift Reckoning']) {
      const w = one(name, (x) => x.state === 'graveyard');
      expect(w.strength).toBe('bonus');
      expect(w.threshold).toBe(2);
      expect(w.atMost).toBeUndefined();
    }
  });

  it('reads "can\'t be blocked as long as" as wanting the condition', () => {
    const w = one('Bubbling Beebles', (x) => x.from === 'condition');
    expect(w.strength).toBe('needs');
    expect(w.atMost).toBeUndefined();
    // A trigger whose only effect is "can't be blocked this turn" still wants its event.
    expect(briefs('Gateway Sneak')).toContain('trigger enters needs you land[Gate]');
  });

  it('never lets the card make what a casting cost spends', () => {
    // Bargain sacrifices another permanent as the Witch is cast.
    const bargain = one('Diminisher Witch', (x) => x.from === 'cost');
    expect(bargain.self).toBeUndefined();
    expect(bargain.madeBy).toBeUndefined();
    // Delve pays before Tasigur's mill.
    expect(one('Tasigur, the Golden Fang', (x) => x.from === 'cost').self).toBeUndefined();
    // Crew is paid on the battlefield, so Esika's Chariot's Cat tokens can pay it.
    expect(one("Esika's Chariot", (x) => x.from === 'cost').madeBy).toEqual([0]);
  });

  it('marks wants on what an Aura or Equipment is attached to', () => {
    for (const name of ['Skullclamp', 'Angelic Destiny']) {
      const dies = one(name, (x) => x.event === 'dies' && x.object?.select === 'attached');
      expect(dies.object!.limits).toContain('attached');
    }
    // Rancor's "When Rancor is put into a graveyard" is the card's own event.
    const own = one('Rancor', (x) => x.event === 'dies');
    expect(own.object!.limits).not.toContain('attached');
    // What the Aura enchants is of the enchant line's kind, and on its side.
    expect(one('Wurmweaver Coil', (x) => x.from === 'effect').object!.limits).toContain('color:G');
    const plague = one('Krovikan Plague', (x) => x.from === 'cost' && !x.self);
    expect([plague.who, plague.object!.whose, plague.opponents]).toEqual([
      'you',
      'yours',
      undefined,
    ]);
    expect(plague.object!.limits).toContain('not-subtype:Wall');
  });

  it('keeps the token and kicked limits of what it wants', () => {
    for (const name of ['Song of the Worldsoul', 'Wayfaring Temple', 'Leyline of the Meek'])
      expect(one(name, (x) => x.state === 'control' && !x.self).object!.limits, name).toContain(
        'token',
      );
    expect(one('Ghired, Mirror of the Wilds', (x) => !!x.granted).object!.limits).toContain(
      'token',
    );
    for (const name of ['Verazol, the Split Current', 'Rumbling Aftershocks'])
      expect(one(name, (x) => x.event === 'cast').object!.limits, name).toContain('kicked');
    // "The next noncreature spell": not a creature spell.
    expect(one('Dark Apostle', (x) => x.event === 'cast').object!.limits).toContain(
      'not-type:creature',
    );
  });

  it('tells "~ or another creature" from "another creature" alone', () => {
    const or = one('Zulaport Cutthroat', (x) => x.event === 'dies' && !x.self);
    expect(or.orSelf).toBe(true);
    expect(or.object!.limits).toContain('another');
    const alone = one('Pitiless Plunderer', (x) => x.event === 'dies');
    expect(alone.orSelf).toBeUndefined();
    expect(alone.object!.limits).toContain('another');
  });

  it('carries the counter kind a replacement names', () => {
    for (const name of ['Hardened Scales', 'Corpsejack Menace'])
      expect(one(name, (x) => x.event === 'put-counters').counter).toBe('+1/+1');
    expect(one('Optimization Annex', (x) => x.event === 'put-counters').counter).toBe('charge');
  });
});

describe('wants: makers by limit, token kind, and keyword ability', () => {
  const one = (name: string, test: (w: CardWant) => boolean) => {
    const ws = wantsOf(name).filter(test);
    expect(ws).toHaveLength(1);
    return ws[0]!;
  };
  /** Every record of a card, granted and keyword abilities' records included. */
  const records = (name: string): EffectRecord[] => {
    const out: EffectRecord[] = [];
    const walk = (ss: SentenceEffects[]) => {
      for (const s of ss)
        for (const r of s.effects) {
          out.push(r);
          for (const ga of r.granted ?? []) walk(ga.sentences);
        }
    };
    for (const a of cardEffects(card(name), GRAMMAR).abilities) {
      walk(a.sentences);
      for (const k of a.keywordAbilities ?? []) walk(k.sentences);
    }
    return out;
  };
  const makes = (name: string, want: CardWant) =>
    records(name).some((r) => recordMakes(r, want, GRAMMAR, true)) ||
    cardMakes(card(name), want, GRAMMAR);
  const trader = () => wantsOf('Savvy Trader').find((w) => w.event === 'cast')!;

  it('reads spells cast from anywhere other than your hand', () => {
    const w = trader();
    expect(w.object!.limits).toContain('not-from-hand');
    expect([w.strength, w.who, w.threshold]).toEqual(['scales', 'you', 'each']);
  });

  it('counts only makers that cast or play from another zone', () => {
    const w = trader();
    // Cards played from exile, spells cast from the top of the library, flashback, madness.
    for (const name of [
      'Light Up the Stage',
      'Future Sight',
      'Faithless Looting',
      'Grave Scrabbler',
    ])
      expect(makes(name, w), name).toBe(true);
    // Spells from your hand, lands from a graveyard, and a spell card being itself do not.
    for (const name of ['Omniscience', 'Crucible of Worlds', 'Nadir Kraken'])
      expect(makes(name, w), name).toBe(false);
    // A plain cast want is still made by any spell card.
    const plain = { ...w, object: { ...w.object!, limits: [] } };
    expect(cardMakes(card('Nadir Kraken'), plain, GRAMMAR)).toBe(true);
    // Flashback makes only the limit: a sorcery with flashback casts no Aura or Equipment spell.
    expect(
      cardMakes(card('Faithless Looting'), wantsOf('Sram, Senior Edificer')[0]!, GRAMMAR),
    ).toBe(false);
  });

  it('counts only makers of the kind of token a replacement watches for', () => {
    const treasure = wantsOf('Xorn')[0]!;
    expect(
      records('Prosperous Innkeeper').some((r) => recordMakes(r, treasure, GRAMMAR, true)),
    ).toBe(true);
    expect(records('Thraben Inspector').some((r) => recordMakes(r, treasure, GRAMMAR, true))).toBe(
      false,
    );
  });

  it("reads a keyword's own abilities as makers, each with its own timing", () => {
    // Fading puts the fade counters these use; living weapon's Germ is what the Equipment equips.
    expect(one('Parallax Wave', (x) => x.from === 'cost').madeBy).toEqual([0]);
    expect(one('Rusting Golem', (x) => x.state === 'counters').madeBy).toEqual([0]);
    expect(one('Batterskull', (x) => x.state === 'control').madeBy).toEqual([0]);
    // Unearth returns the card to the battlefield: no card in hand, and not "another" permanent.
    expect(one('Scrapwork Mutt', (x) => x.state === 'hand').self).toBeUndefined();
    expect(one('Fatestitcher', (x) => x.state === 'control').self).toBeUndefined();
    // Counters it enters with are on itself, not on another creature.
    expect(one('Grakmaw, Skyclave Ravager', (x) => x.state === 'counters').self).toBeUndefined();
  });

  it('marks the want made where another ability plays a card from exile', () => {
    // Savvy Trader exiles a permanent card from your graveyard and lets you play it.
    expect(trader().madeBy).toEqual([0]);
    // Foretelling Sage of the Beyond casts it before its cost reduction works; a foretold
    // Impending Flux counts itself among the spells cast from anywhere other than your hand.
    expect(wantsOf('Sage of the Beyond').find((w) => w.event === 'cast')!.self).toBeUndefined();
    expect(wantsOf('Impending Flux').find((w) => w.event === 'cast')!.madeBy).toEqual([1]);
  });
});
