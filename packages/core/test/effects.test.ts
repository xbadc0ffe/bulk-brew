import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import {
  cardEffects,
  freeText,
  fullyRead,
  type CardEffects,
  type EffectRecord,
  type SentenceEffects,
} from '../src/labeller/effects.ts';
import { checkLabeller, compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { parseObject, parseObjects, type EffectObject } from '../src/labeller/phrases.ts';
import { ruleText } from '../src/theme-rules.ts';
import { EFFECTS_CARD, effectsCard } from './effects-cards.ts';
import { LABEL_CARD } from './label-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const GRAMMAR = compileGrammar(labeller as unknown as LabellerConfig, NEEDS);

function obj(o: EffectObject): string {
  let s = `${o.kind}/${o.select}/${o.whose}`;
  if (o.upTo) s += '/up-to';
  if (o.count) s += `/n=${o.count.value ?? 'text'}`;
  return s;
}

/** One record in a line: the fields a reader of the card would check first. */
function summary(r: EffectRecord): string {
  const out = [r.verb];
  if (r.object) out.push(`o=${obj(r.object)}`);
  if (r.other) out.push(`other=${obj(r.other)}`);
  if (r.source) out.push(`src=${r.source.kind}/${r.source.select}`);
  if (r.who) out.push(`who=${r.who}`);
  if (r.amount)
    out.push(
      `n=${r.amount.value ?? (r.amount.each ? 'each' : r.amount.text ? 'text' : '?')}${r.amount.value !== undefined && r.amount.stat ? `x${r.amount.stat}` : ''}`,
    );
  if (r.stats) out.push(`stats=${r.stats}`);
  if (r.keywords) out.push(`kw=${r.keywords.join(',')}`);
  if (r.counter) out.push(`c=${r.counter}`);
  if (r.token) {
    const t = r.token;
    const pt = t.power !== undefined ? `${t.power}/${t.toughness} ` : '';
    out.push(`tok=${t.count.value ?? 'text'}x${pt}${t.subtypes.join(' ')}`);
  }
  if (r.mana) out.push(`m=${r.mana.any ? 'any' : (r.mana.symbols ?? []).join('')}`);
  if (r.to) out.push(`to=${r.to}`);
  if (r.from) out.push(`from=${r.from}`);
  if (r.duration) out.push(`dur=${r.duration.kind}`);
  if (r.optional) out.push('opt');
  if (r.detail) out.push(`d=${r.detail}`);
  if (r.tapped) out.push('tapped');
  if (r.attacking) out.push('attacking');
  if (r.granted) out.push(`granted=${r.granted.length}`);
  return out.join(' ');
}

function sentence(s: SentenceEffects): string {
  if (s.unread !== undefined) return 'UNREAD';
  return [...s.effects.map(summary), ...(s.notes ?? []).map((n) => `note:${n.kind}`)].join(' + ');
}

function read(name: string): CardEffects {
  return cardEffects(effectsCard(name), GRAMMAR);
}

function sentences(name: string): string[] {
  return read(name).abilities.flatMap((a) => a.sentences.map(sentence));
}

// Written from each card's text before the reader was run on it. A line per
// effect sentence, in order; records in a sentence joined by " + ".
const EXPECTED: Record<string, string[]> = {
  'Lightning Bolt': ['damage o=any/target/any src=self/self n=3'],
  'Beast Within': [
    'destroy o=permanent/target/any',
    'create-token who=controller n=1 tok=1x3/3 Beast',
  ],
  'Swords to Plowshares': ['exile o=creature/target/any', 'gain-life who=controller n=text'],
  'Blasphemous Act': [
    'cost-change o=self/self/yours n=each m={1} dur=while d=less',
    'damage o=creature/each/any src=self/self n=13',
  ],
  Snap: ['bounce o=creature/target/any to=hand', 'untap o=land/chosen/any/up-to/n=2'],
  Brainstorm: ['draw who=you n=3 + tuck o=card-in-hand/chosen/yours/n=2 to=library-top'],
  Counterspell: ['counter o=spell/target/any'],
  'Phyrexian Arena': ['draw who=you n=1 + lose-life who=you n=1'],
  'Faithless Looting': ['draw who=you n=2 + discard who=you n=2'],
  "Stitcher's Supplier": ['mill who=you n=3'],
  'Evolving Wilds': [
    'search o=card-in-library/chosen/yours who=you + land-to-battlefield o=card-in-library/referenced/yours who=you to=battlefield tapped + shuffle who=you',
  ],
  Cultivate: [
    'search o=card-in-library/chosen/yours/up-to/n=2 who=you + reveal o=card-in-library/referenced/yours who=you + land-to-battlefield o=card-in-library/referenced/yours who=you to=battlefield tapped + put-into-hand o=card-in-library/referenced/yours to=hand + shuffle who=you',
  ],
  Ponder: [
    'look o=card-in-library/each/yours/n=3 who=you + arrange who=you to=library-top',
    'shuffle who=you opt',
    'draw who=you n=1',
  ],
  'Vampiric Tutor': [
    'search o=card-in-library/chosen/yours who=you + arrange o=card-in-library/referenced/yours who=you to=library-top + shuffle who=you',
    'lose-life who=you n=2',
  ],
  'Return of the Wildspeaker': [
    'draw who=you n=text',
    'pump o=creature/each/yours stats=+3/+3 dur=end-of-turn',
  ],
  'Massacre Wurm': [
    'shrink o=creature/each/opponent stats=-2/-2 dur=end-of-turn',
    'lose-life who=that-player n=2',
  ],
  'Psychosis Crawler': [
    'set-stats o=self/self/yours n=each dur=while',
    'lose-life who=each-opponent n=1',
  ],
  'Lightning Greaves': [
    'grant-keyword o=creature/attached/any kw=haste dur=while + protect o=creature/attached/any kw=shroud dur=while',
  ],
  'Cryptolith Rite': ['grant-ability o=creature/each/yours dur=while granted=1'],
  'Archetype of Imagination': [
    'grant-keyword o=creature/each/yours kw=flying dur=while',
    'lose-abilities o=creature/each/opponent kw=flying dur=while',
  ],
  'Zulaport Cutthroat': ['lose-life who=each-opponent n=1 + gain-life who=you n=1'],
  'Feed the Swarm': ['destroy o=permanent/target/opponent', 'lose-life who=you n=text'],
  'Sol Ring': ['add-mana who=you m={C}{C}'],
  'Command Tower': ['add-mana who=you n=1 m=any'],
  "Conjurer's Closet": [
    'exile o=creature/target/yours opt + put-onto-battlefield o=card-in-exile/referenced/yours to=battlefield opt',
  ],
  Entomb: [
    'search o=card-in-library/chosen/yours who=you + put-into-graveyard o=card-in-library/referenced/yours who=you to=graveyard + shuffle who=you',
  ],
  Explore: ['extra-land-drop who=you n=1 opt', 'draw who=you n=1'],
  'Walking Ballista': [
    'put-counters o=self/self/yours n=X c=+1/+1 d=as-enters',
    'put-counters o=self/self/yours who=you n=1 c=+1/+1',
    'damage o=any/target/any src=self/self n=1',
  ],
  'Heartless Act': [
    'destroy o=creature/target/any',
    'remove-counters o=creature/target/any who=you n=3 c=any',
  ],
  'Evolution Sage': ['proliferate who=you'],
  'Eternal Witness': ['return-from-graveyard o=card-in-graveyard/target/yours to=hand opt'],
  Reanimate: [
    'return-from-graveyard o=card-in-graveyard/target/any who=you to=battlefield',
    'lose-life who=you n=text',
  ],
  Dispatch: ['tap o=creature/target/any', 'exile o=creature/referenced/any'],
  'Seedborn Muse': ['untap o=permanent/each/yours d=each-untap-step'],
  'Basalt Monolith': [
    'freeze o=self/self/yours',
    'add-mana who=you m={C}{C}{C}',
    'untap o=self/self/yours',
  ],
  'Watery Grave': ['pay who=you n=2 opt d=life', 'enters-tapped o=self/self/yours'],
  'Jeering Homunculus': ['goad o=creature/target/any opt'],
  'Fleshbag Marauder': ['force-sacrifice o=creature/chosen/any who=each-player'],
  'Springbloom Druid': [
    'sacrifice o=land/chosen/yours who=you opt',
    'search o=card-in-library/chosen/yours/up-to/n=2 who=you + land-to-battlefield o=card-in-library/referenced/yours who=you to=battlefield tapped + shuffle who=you',
  ],
  'Humble Defector': [
    'draw who=you n=2',
    'gain-control o=self/self/yours who=target-opponent dur=lasting',
    'note:your-turn',
  ],
  'Dualcaster Mage': ['copy o=spell/target/any', 'note:new-targets'],
  'Ulvenwald Tracker': ['fight o=creature/target/yours other=creature/target/any'],
  Preordain: ['scry who=you n=2 + draw who=you n=1'],
  Consider: ['surveil who=you n=1', 'draw who=you n=1'],
  "Rogue's Passage": [
    'add-mana who=you m={C}',
    'restrict o=creature/target/any dur=end-of-turn d=be-blocked',
  ],
  'Foundry Inspector': ['cost-change o=spell/each/yours m={1} dur=while d=less'],
  'Ghostly Prison': ['tax o=creature/each/any dur=while d=attack'],
  Fog: ['prevent-damage dur=end-of-turn d=combat'],
  'Heroic Intervention': [
    'protect o=permanent/each/yours kw=hexproof,indestructible dur=end-of-turn',
  ],
  'Golgari Charm': [
    'shrink o=creature/each/any stats=-1/-1 dur=end-of-turn',
    'destroy o=enchantment/target/any',
    'regenerate o=creature/each/yours',
  ],
  'Time Warp': ['extra-turn who=target-player'],
  'Relentless Assault': ['untap o=creature/each/any', 'extra-combat'],
  'Laboratory Maniac': ['win-game who=you'],
  'Pact of Negation': [
    'counter o=spell/target/any',
    'pay who=you m={3}{U}{U} d=mana',
    'lose-game who=you',
  ],
  'Ulvenwald Oddity // Ulvenwald Behemoth': [
    'transform o=self/self/yours',
    'pump o=creature/each/yours stats=+1/+1 dur=while + grant-keyword o=creature/each/yours kw=trample,haste dur=while',
  ],
  'Mithril Coat': [
    'attach o=self/self/yours other=creature/target/yours',
    'protect o=creature/attached/any kw=indestructible dur=while',
  ],
  'Fierce Guardianship': ['cast-free o=self/self/yours who=you opt', 'counter o=spell/target/any'],
  'Ramunap Excavator': ['play-from-zone o=card-in-graveyard/each/yours who=you'],
  'Urborg, Tomb of Yawgmoth': ['become-type o=land/each/any dur=while d=add-types'],
  'Patchwork Banner': [
    'choose who=you',
    'pump o=creature/each/yours stats=+1/+1 dur=while',
    'add-mana who=you n=1 m=any',
  ],
  'Ballot Broker': ['vote who=you opt d=additional'],
  "Ixalli's Diviner": ['explore o=self/self/yours'],
  'Dungeon Map': ['add-mana who=you m={C}', 'venture who=you', 'note:sorcery-speed'],
  'Palace Jailer': ['monarch who=you', 'exile o=creature/target/opponent dur=while'],
  'Soul Summons': ['manifest o=card-in-library/each/yours who=you'],
  Eyetwitch: ['learn who=you'],
  'The Gold Saucer': [
    'add-mana who=you m={C}',
    'random who=you d=coin',
    'create-token who=you n=1 tok=1xTreasure granted=1',
    'draw who=you n=1',
  ],
  'Stonehorn Dignitary': ['skip who=target-opponent'],
  'Relentless Advance': ['amass who=you n=3'],
  'Kalonian Hydra': [
    'put-counters o=self/self/yours n=4 c=+1/+1 d=as-enters',
    'double o=creature/each/yours c=+1/+1',
  ],
  'Bolt Bend': [
    'cost-change o=self/self/yours m={3} dur=while d=less',
    'redirect o=object/target/any who=you d=change-target',
  ],
  'Into the Night': [
    'become-day-night',
    'discard o=card-in-hand/chosen/yours/up-to who=you + draw who=you d=plus-one',
  ],
  'Red Room Recruit': ['connive o=self/self/yours'],
  'Snuff Out': [
    'alternative-cost',
    'destroy o=creature/target/any',
    'restrict o=creature/referenced/any dur=lasting d=be-regenerated',
  ],
  'Jin-Gitaxias, Core Augur': ['draw who=you n=7', 'change-rule n=7 d=hand-size'],
  'Magister Sphinx': ['set-life n=10'],
  'Claim the Precious': ['destroy o=creature/target/any', 'ring-tempts who=you'],
  'Ob Nixilis Reignited': [
    'draw who=you n=1 + lose-life who=you n=1',
    'destroy o=creature/target/any',
    'emblem who=target-opponent granted=1',
  ],
  'Toxic Deluge': ['shrink o=creature/each/any stats=-X/-X dur=end-of-turn'],
  'Khalni Ambush // Khalni Territory': [
    'fight o=creature/target/yours other=creature/target/opponent',
    'enters-tapped o=self/self/yours',
    'add-mana who=you m={G}',
  ],
  'Elite Interceptor // Rejoinder': [
    'prepare o=self/self/yours',
    'tap o=creature/target/any opt d=tap-or-untap + untap o=creature/target/any opt d=tap-or-untap',
    'draw who=you n=1',
  ],
  'Bonecrusher Giant // Stomp': [
    'damage o=player/referenced/any src=self/self n=2',
    'restrict dur=end-of-turn d=prevent',
    'damage o=any/target/any src=self/self n=2',
  ],
  'Summon: G.F. Ifrit': ['discard who=you n=1 opt', 'draw who=you n=1', 'add-mana who=you m={R}'],
  'Null Champion': ['regenerate o=self/self/yours'],
  'Pinnacle Kill-Ship': [
    'damage o=creature/target/any/up-to src=self/self n=10',
    'grant-keyword o=self/self/yours kw=flying dur=while',
  ],
  Windfall: ['discard o=card-in-hand/each/any who=each-player + draw who=each-player n=text'],
  'Altar of Mogis': ['UNREAD', 'UNREAD', 'UNREAD'],
  'Pithing Needle': ['choose who=you', 'restrict o=source/each/any dur=while d=activate'],
  'Sleight of Mind': ['UNREAD'],
  'Arcane Adaptation': [
    'choose who=you',
    'become-type o=creature/each/yours dur=while d=add-types',
    'become-type o=spell/each/yours dur=while d=add-types + become-type o=card/each/yours dur=while d=add-types',
  ],
  'Swan Song': ['counter o=spell/target/any', 'create-token who=controller n=1 tok=1x2/2 Bird'],
  'Raise the Alarm': ['create-token who=you n=2 tok=2x1/1 Soldier'],
  Ultima: ['destroy o=permanent/each/any', 'end-turn who=you'],
  'Fact or Fiction': [
    'reveal o=card-in-library/each/yours/n=5 who=you',
    'choose o=card-in-library/referenced/yours who=opponent d=piles',
    'put-into-hand o=card-in-library/chosen/yours who=you to=hand + put-into-graveyard o=card-in-library/referenced/yours to=graveyard',
  ],
  'Prize Wall': [
    'put-counters who=you n=1 c=ticket',
    'sticker o=permanent/chosen/yours who=you opt',
    'note:sorcery-speed',
  ],
  // Durations: "this turn" after a count belongs to the count; a modal after "and" is its own effect.
  'Knollspine Dragon': ['discard o=card-in-hand/each/yours who=you opt + draw who=you n=text opt'],
  'Blind with Anger': [
    'untap o=creature/target/any + gain-control o=creature/referenced/any who=you dur=end-of-turn',
    'grant-keyword o=creature/referenced/any kw=haste dur=end-of-turn',
  ],
  'Seafloor Stalker': [
    'pump o=self/self/yours stats=+1/+0 dur=end-of-turn + restrict o=self/self/yours dur=end-of-turn d=be-blocked',
    'cost-change o=ability/referenced/any n=text m={1} dur=while d=less',
  ],
  'Awe Strike': ['prevent-damage dur=end-of-turn', 'gain-life who=you n=text'],
  'Pouncing Wurm': [
    'put-counters o=self/self/yours n=3 c=+1/+1 + grant-keyword o=self/self/yours kw=haste dur=while',
  ],
  'Marsh Flitter': [
    'create-token who=you n=2 tok=2x1/1 Goblin Rogue',
    'set-stats o=self/self/yours stats=3/3 dur=end-of-turn',
  ],
  Thumbscrews: ['damage o=any/target/any src=self/self n=1'],
  'Furnace of Rath': ['double src=source/referenced n=2 d=damage'],
  'Doubling Season': ['double n=2 d=tokens', 'double o=permanent/referenced/yours n=2 d=counters'],
  'Burn from Within': [
    'damage o=any/target/any src=self/self n=X',
    'lose-abilities o=creature/referenced/any kw=indestructible dur=end-of-turn',
    'exile o=creature/referenced/any',
  ],
  "Gerrard's Hourglass Pendant": ['skip who=that-player', 'UNREAD'],
  'Soul-Scar Mage': ['put-counters o=creature/referenced/opponent who=you n=text c=-1/-1'],
  'Aegis of Honor': ['redirect other=player/referenced/any src=spell/referenced'],
  'Ali from Cairo': ['prevent-damage dur=while d=life-floor'],
  'Efreet Flamepainter': [
    'cast-free o=card-in-graveyard/target/yours who=you opt',
    'exile o=spell/referenced/yours',
  ],
  'Torbran, Thane of Red Fell': ['damage src=source/referenced n=2 d=plus'],
  // The copy's condition would name first strike, which no printed words say: not copied.
  'Concerted Effort': [
    'grant-keyword o=creature/each/yours kw=flying dur=end-of-turn',
    [
      'grant-keyword o=creature/each/yours kw=fear dur=end-of-turn',
      'grant-keyword o=creature/each/yours kw=first strike dur=end-of-turn',
      'grant-keyword o=creature/each/yours kw=double strike dur=end-of-turn',
      'grant-keyword o=creature/each/yours kw=landwalk dur=end-of-turn',
      'protect o=creature/each/yours kw=protection dur=end-of-turn',
      'grant-keyword o=creature/each/yours kw=trample dur=end-of-turn',
      'grant-keyword o=creature/each/yours kw=vigilance dur=end-of-turn',
    ].join(' + '),
  ],
  'Curse of Opulence': [
    'create-token who=you n=1 tok=1xGold granted=1',
    'create-token who=each-attacking-opponent n=1 tok=1xGold granted=1',
  ],
  Conspiracy: [
    'choose who=you',
    'become-type o=creature/each/yours dur=while',
    'become-type o=spell/each/yours dur=while + become-type o=card/each/yours dur=while',
  ],
  'Primal Surge': [
    'exile o=card-in-library/each/yours',
    'put-onto-battlefield o=card-in-exile/referenced/yours who=you to=battlefield opt',
    'repeat who=you',
  ],
  'Another Round': [
    'exile o=creature/chosen/yours/up-to + put-onto-battlefield o=card-in-exile/referenced/yours to=battlefield',
    'repeat who=you n=X',
  ],
  // A copy whose condition names what it replaces ("who controls more creatures than you") is
  // unread: no printed words say the copy's own condition.
  'Ward of Bones': [
    'restrict o=spell/each/any who=each-opponent dur=while d=cast',
    'UNREAD',
    'restrict who=each-opponent dur=while d=play-lands',
  ],
  "Council's Judgment": [
    'vote o=permanent/chosen/opponent who=each-player',
    'exile o=permanent/each/any',
  ],
  "Fortune's Favor": [
    'look o=card-in-library/each/yours/n=4 who=target-opponent + choose o=card-in-library/referenced/yours who=target-opponent d=piles',
    'put-into-hand o=card-in-library/chosen/yours who=you to=hand + put-into-graveyard o=card-in-library/referenced/yours to=graveyard',
  ],
  'Liliana of the Veil': [
    'discard who=each-player n=1',
    'force-sacrifice o=creature/chosen/any who=target-player',
    'choose o=permanent/each/any who=you d=piles',
    'force-sacrifice o=permanent/each/any who=that-player',
  ],
  'Chittering Witch': [
    'create-token who=you n=text tok=textx1/1 Rat',
    'shrink o=creature/target/any stats=-2/-2 dur=end-of-turn',
  ],
  'Battle Squadron': ['set-stats o=self/self/yours n=each dur=while'],
  'Ribtruss Roaster': [
    'create-token who=you n=text tok=textx1/1 Pest',
    'grant-ability o=creature/referenced/yours dur=lasting granted=1',
  ],
  Groffskithur: ['return-from-graveyard o=card-in-graveyard/target/yours to=hand opt'],
  Traumatize: ['mill who=target-player n=text'],
  'House Cartographer': [
    'reveal o=card-in-library/chosen/yours who=you',
    'put-into-hand o=card-in-library/referenced/yours who=you to=hand + arrange o=card-in-library/referenced/yours to=library-bottom',
  ],
  // ", and creatures you control gain flying": a clause of its own, not part of the condition.
  'Invert the Skies': [
    'lose-abilities o=creature/each/opponent kw=flying dur=end-of-turn + grant-keyword o=creature/each/yours kw=flying dur=end-of-turn',
  ],
  // "If it's a land card, put it onto the battlefield": it is a land card.
  'Fecund Greenshell': [
    'pump o=creature/each/yours stats=+2/+2 dur=while',
    'look o=card-in-library/each/yours who=you',
    'land-to-battlefield o=card-in-library/referenced/yours who=you to=battlefield opt tapped',
    'put-into-hand o=card-in-library/referenced/yours who=you to=hand',
  ],
  // A permanent phased out phases in during its controller's next untap step.
  'Brokers Confluence': [
    'note:choose-modes',
    'proliferate who=you',
    'protect o=creature/target/any dur=next-untap d=phasing',
    'counter o=ability/target/any',
  ],
  'Knight Rampager': [
    'choose o=player/chosen/opponent who=you',
    'restrict o=self/self/yours who=that-player dur=combat d=must-attack',
    'damage o=player/target/opponent src=self/self n=4',
  ],
  // Protective keywords are `protect`, the others `grant-keyword`: one record each.
  'Ollenbock Escort': [
    'grant-keyword o=creature/target/yours kw=lifelink dur=end-of-turn + protect o=creature/target/yours kw=indestructible dur=end-of-turn',
  ],
  "Gollum's Bite": [
    'shrink o=creature/target/any stats=-2/-2 dur=end-of-turn',
    'ring-tempts who=you',
    'note:sorcery-speed',
  ],
  // A sacrificed permanent is the sacrificing player's own.
  'Serendib Djinn': [
    'sacrifice o=land/chosen/yours who=you',
    'damage o=player/you/yours src=self/self n=3',
    'sacrifice o=self/self/yours who=you',
  ],
  'Agrus Kos, Spirit of Justice': [
    'choose o=creature/target/any/up-to who=you',
    'exile o=creature/referenced/any',
    'suspect o=creature/referenced/any who=you',
  ],
  'Preeminent Captain': [
    'put-onto-battlefield o=card-in-hand/chosen/yours who=you to=battlefield opt tapped attacking',
  ],
  "Thassa's Ire": [
    'tap o=creature/target/any opt d=tap-or-untap + untap o=creature/target/any opt d=tap-or-untap',
  ],
  // The counters an exiled card gets are a record of their own, on the card in exile.
  'Inspiring Refrain': [
    'draw who=you n=2',
    'exile o=self/self/yours + put-counters o=card-in-exile/self/yours n=3 c=time',
  ],
  'Marath, Will of the Wild': [
    'put-counters o=self/self/yours n=text c=+1/+1 d=as-enters',
    'note:choose-modes',
    'put-counters o=creature/target/any who=you n=X c=+1/+1',
    'note:x-not-zero',
    'damage o=any/target/any src=self/self n=X',
    'note:x-not-zero',
    'create-token who=you n=1 tok=1xX/X Elemental',
    'note:x-not-zero',
  ],
  'Nekusar, the Mindrazer': [
    'draw who=that-player n=1',
    'damage o=player/referenced/opponent src=self/self n=1',
  ],
  Anthroplasm: [
    'put-counters o=self/self/yours n=2 c=+1/+1 d=as-enters',
    'remove-counters o=self/self/yours who=you n=text c=+1/+1 + put-counters o=self/self/yours who=you n=X c=+1/+1',
  ],
  'Dusk Urchins': [
    'put-counters o=self/self/yours who=you n=1 c=-1/-1',
    'draw who=you n=1x-1/-1 counters',
  ],
  // The prevented damage's source is the source, not the object.
  Defang: ['prevent-damage src=creature/attached dur=while d=all'],
  // "The rest" after choosing some creatures: every other creature.
  Duneblast: ['choose o=creature/chosen/any/up-to who=you', 'destroy o=creature/each/any'],
  Bioshift: [
    'move-counters o=creature/target/any other=creature/target/any who=you n=text c=+1/+1',
  ],
  'Cold Snap': ['damage o=player/referenced/any src=self/self n=each'],
  // The unless condition is an act, read into the condition (checked below).
  'Bog Elemental': ['sacrifice o=self/self/yours who=you'],
  // Two acts joined by "or": one record each.
  'Contract Hero': [
    'create-token who=you n=1 tok=1xTreasure granted=1',
    'sacrifice o=artifact/chosen/yours who=you opt d=sacrifice-or-discard + discard who=you n=1 opt d=sacrifice-or-discard',
    'pump o=self/self/yours stats=+2/+0 dur=end-of-turn',
  ],
  // The copy's haste is a keyword of the token; the quoted ability is granted.
  'Kindle the Inner Flame': ['create-token who=you n=1 tok=1x granted=1'],
  // Tokens created under your control: you create the Angels.
  'Divine Visitation': ['create-token who=you n=text tok=textx4/4 Angel'],
  // Removing from combat has no verb, so the sentence is not half read.
  'Gustcloak Runner': ['UNREAD'],
  'Falconer Adept': ['create-token who=you n=1 tok=1x1/1 Bird'],
  'Kaalia of the Vast': [
    'put-onto-battlefield o=card-in-hand/chosen/yours who=you to=battlefield opt tapped attacking',
  ],
  // The base power and toughness belong to the set-stats record.
  'Ascendant Spirit': [
    'become-type o=self/self/yours dur=lasting + set-stats o=self/self/yours stats=2/3 dur=lasting',
    'put-counters o=self/self/yours who=you n=1 c=flying + become-type o=self/self/yours dur=lasting + set-stats o=self/self/yours stats=4/4 dur=lasting',
    'put-counters o=self/self/yours who=you n=2 c=+1/+1 + grant-ability o=self/self/yours dur=lasting granted=1',
  ],
  // A list of grants, each with its own "as long as", is beyond one record.
  'Tribal Golem': ['UNREAD'],
  'Flamerush Rider': ['create-token who=you n=1 tok=1x', 'exile o=creature/referenced/yours'],
  'Maestros Diabolist': ['create-token who=you n=1 tok=1x1/1 Devil granted=1'],
  // Keyword lines are not sentences: their records are under keywordAbilities (checked below).
  'Vampire Nighthawk': [],
  'Arcbound Bruiser': [],
  Acridian: [],
  'Agonasaur Rex': [
    'put-counters o=permanent/target/any/up-to who=you n=2 c=+1/+1',
    'grant-keyword o=permanent/referenced/any kw=trample dur=end-of-turn + protect o=permanent/referenced/any kw=indestructible dur=end-of-turn',
  ],
  'Banshee of the Dread Choir': ['discard who=that-player n=1'],
  // A stat compared with an amount: a count, a stat of an object, or words the vocabulary knows.
  'Lay Down Arms': ['exile o=creature/target/any', 'gain-life who=controller n=3'],
  'Beseech the Queen': [
    'search o=card-in-library/chosen/yours who=you + reveal o=card-in-library/referenced/yours who=you + put-into-hand o=card-in-library/referenced/yours who=you to=hand + shuffle who=you',
  ],
  'Gurgling Anointer': [
    'put-counters o=self/self/yours who=you n=1 c=+1/+1',
    'return-from-graveyard o=card-in-graveyard/target/yours to=battlefield',
  ],
  'Kraken of the Straits': ['restrict o=creature/each/any other=self/self/yours dur=while d=block'],
  'Blazing Hope': ['exile o=creature/target/any'],
  'Aether Vial': [
    'put-counters o=self/self/yours who=you n=1 c=charge opt',
    'put-onto-battlefield o=card-in-hand/chosen/yours who=you to=battlefield opt',
  ],
  // Compared with a count of what is no object, a sum, or a stat of a card the cost or an earlier
  // clause named.
  'Drown in the Loch': ['counter o=spell/target/any', 'destroy o=creature/target/any'],
  'Sundering Archaic': [
    'exile o=permanent/target/opponent',
    'tuck o=card-in-graveyard/target/any to=library-bottom',
  ],
  Neoform: [
    'search o=card-in-library/chosen/yours who=you + put-onto-battlefield o=card-in-library/referenced/yours who=you to=battlefield + put-counters o=creature/referenced/yours n=1 c=+1/+1 + shuffle who=you',
  ],
  'Rumbling Ruin': ['UNREAD', 'restrict o=creature/each/opponent dur=end-of-turn d=block'],
  'Zar Ojanen, Scion of Efrava': ['put-counters o=creature/each/yours who=you n=1 c=+1/+1'],
  'Grishnákh, Brash Instigator': [
    'amass who=you n=2',
    'gain-control o=creature/target/opponent who=you dur=end-of-turn',
    'untap o=creature/referenced/opponent',
    'grant-keyword o=creature/referenced/opponent kw=haste dur=end-of-turn',
  ],
  Pyromancy: ['damage o=any/target/any src=self/self n=text'],
  // Prevention: a creature it's blocking, a chosen color's sources, all but some or half of the
  // damage, "this combat", "during your turn", and damage that can't be prevented.
  'Wall of Vapor': ['prevent-damage o=self/self/yours src=creature/each dur=while'],
  'Goblin Snowman': [
    'prevent-damage o=self/self/yours dur=end-of-turn d=combat + prevent-damage src=self/self dur=end-of-turn d=combat',
    'damage o=creature/target/any src=self/self n=1',
  ],
  'Prismatic Strands': ['prevent-damage src=source/each dur=end-of-turn d=all'],
  "Urza's Rage": [
    'restrict o=self/self/yours dur=while d=be-countered',
    'damage o=any/target/any src=self/self n=3',
    'damage o=any/referenced/any src=self/self n=10',
  ],
  'Temple Altisaur': ['prevent-damage n=1 dur=while d=all-but'],
  'Dark Sphere': ['prevent-damage dur=end-of-turn d=half'],
  'Flummoxed Cyclops': ['restrict o=self/self/yours dur=combat d=block'],
  'Nightscape Familiar': [
    'cost-change o=spell/each/yours m={1} dur=while d=less',
    'regenerate o=self/self/yours',
  ],
  'Mental Modulation': [
    'cost-change o=self/self/yours m={1} dur=while d=less',
    'tap o=permanent/target/any',
    'draw who=you n=1',
  ],
  Luminesce: ['prevent-damage src=source/each dur=end-of-turn d=all'],
  // A search of another player's library, or of their graveyard, hand, and library.
  'Ancient Vendetta': [
    'choose who=you',
    'search o=card-in-library/chosen/any/up-to/n=4 who=you + exile o=card-in-library/referenced/any',
    'shuffle who=that-player',
  ],
  // "In addition to its other colors (and types)", and a named object's base power and toughness.
  'Indigo Faerie': ['become-type o=permanent/target/any dur=end-of-turn'],
  'Mirkwood Meditator': ['set-stats o=self/self/yours stats=4/2 dur=end-of-turn opt'],
  'Sensei Golden-Tail': [
    'put-counters o=creature/target/any who=you n=1 c=training',
    'grant-keyword o=creature/referenced/any kw=bushido 1 dur=lasting granted=1 + become-type o=creature/referenced/any dur=lasting d=add-types',
    'note:sorcery-speed',
  ],
  // "Each of up to two other target creatures", "each of one or two target creatures".
  'Angelic Quartermaster': ['put-counters o=creature/target/any/up-to/n=2 who=you n=1 c=+1/+1'],
  'Predictive Preparations': ['put-counters o=creature/target/any/up-to/n=2 who=you n=1 c=+1/+1'],
  // "Any number of target players each ...": the player word; a later verb whose form marks no
  // person is still theirs ("each lose 2 life and sacrifice", "can't ... and can't ...").
  "Hunters' Feast": ['gain-life who=target-player n=6'],
  'Priest of Forgotten Gods': [
    'lose-life who=target-player n=2 + force-sacrifice o=creature/chosen/any who=target-player',
    'add-mana who=you m={B}{B} + draw who=you n=1',
  ],
  'Thraben Charm': [
    'damage o=creature/target/any src=self/self n=2',
    'destroy o=enchantment/target/any',
    'exile o=card-in-graveyard/each/any',
  ],
  Moonhold: [
    'restrict who=target-player dur=end-of-turn d=play-lands + restrict o=spell/each/any who=target-player dur=end-of-turn d=cast',
  ],
  // As an object, "any number of target players" keeps its count.
  'Officious Interrogation': [
    'cost-change o=self/self/yours n=text m={W}{U} dur=while d=more',
    'choose o=player/target/any/up-to who=you',
    'create-token who=you n=X tok=1xClue granted=1',
  ],
  // "Any creature on the battlefield": one the player picks.
  Clone: ['copy o=creature/chosen/any who=you opt d=clone'],
  'Body Double': ['copy o=card-in-graveyard/chosen/any who=you opt d=clone'],
  // A card named with a comma is one card, not a card and a Minotaur Pirate.
  "Angrath's Fury": [
    'destroy o=creature/target/any',
    'damage o=any/target/any src=self/self n=3',
    'search o=card-in-library/chosen/yours who=you opt + reveal o=card-in-library/referenced/yours who=you opt + put-into-hand o=card-in-library/referenced/yours who=you to=hand opt',
    'shuffle who=you',
  ],
  // A comma just inside a quoted ability's closing quote belongs to the list around it.
  "Thief's Knife": [
    'pump o=creature/attached/any stats=+1/+1 dur=while + grant-ability o=creature/attached/any dur=while granted=1 + become-type o=creature/attached/any dur=while d=add-types',
  ],
  'Tend the Pests': ['create-token who=you n=Xxpower tok=Xx1/1 Pest granted=1'],
  // Spells cast from among the cards exiled with the card, free this turn.
  'Kaho, Minamo Historian': [
    'search o=card-in-library/chosen/yours/up-to/n=3 who=you + exile o=card-in-library/referenced/yours + shuffle who=you',
    'cast-free o=spell/chosen/yours who=you opt',
  ],
  'Dauthi Voidwalker': [
    'exile o=card/referenced/any',
    'choose o=card-in-exile/chosen/opponent who=you',
    'cast-free o=card-in-exile/referenced/opponent who=you dur=end-of-turn opt',
  ],
  // A list's last zone ("from the top of your library") is also the earlier spells'.
  'Madame Web, Clairvoyant': [
    'look o=card-in-library/each/yours who=you opt',
    'play-from-zone o=spell/each/yours who=you',
    'mill who=you n=1 opt',
  ],
  // "Twice", "X times": the act that many times, as its amount.
  'Full Flowering': ['create-token who=you n=X tok=1x d=populate'],
  'Contagion Engine': [
    'put-counters o=creature/each/any who=you n=1 c=-1/-1',
    'proliferate who=you n=2',
  ],
  'Jadelight Spelunker': ['explore o=self/self/yours n=X'],
  'Increasing Vengeance': [
    'copy o=spell/target/yours',
    'copy o=spell/referenced/yours n=2',
    'note:new-targets',
  ],
  'Echo Mage': [
    'copy o=spell/target/any',
    'note:new-targets',
    'copy o=spell/target/any n=2',
    'note:new-targets',
  ],
  // A replacement the first time an event happens each turn.
  'Esix, Fractal Bloom': [
    'choose o=creature/chosen/any who=you opt + create-token who=you n=text tok=textx opt',
  ],
  'Mirrormind Crown': ['create-token who=you n=text tok=textx opt'],
  // An act with an amount of its own done twice would need two amounts: unread.
  'Glissa, Herald of Predation': [
    'note:choose-modes',
    'create-token who=you n=2 tok=2xIncubator d=incubate',
    'transform o=artifact/each/yours',
    'grant-keyword o=creature/each/yours kw=first strike,deathtouch dur=end-of-turn',
  ],
  // A triggered ability that triggers an additional time: double, detail triggers.
  Panharmonicon: ['double o=permanent/chosen/yours d=triggers'],
  'Twinflame Travelers': ['double o=creature/chosen/yours d=triggers'],
  // "The rest of the revealed cards".
  'Sibylline Soothsayer': [
    'reveal o=card-in-library/chosen/yours who=you',
    'exile o=card-in-library/referenced/yours + put-counters o=card-in-exile/referenced/yours n=3 c=time',
    'grant-keyword o=card-in-exile/referenced/yours kw=suspend dur=lasting',
    'arrange o=card-in-library/referenced/yours to=library-bottom',
  ],
  // "Both creatures": the two named before.
  Wingcrafter: ['grant-keyword o=creature/referenced/yours kw=flying dur=while'],
  'Alaborn Zealot': ['destroy o=creature/referenced/any'],
  // A clone's "except" keeps its words, as a "becomes a copy" does.
  'Phyrexian Metamorph': ['copy o=permanent/chosen/any who=you opt d=clone'],
  "Dack's Duplicate": ['copy o=creature/chosen/any who=you opt d=clone'],
  // Two targets joined by "and", the second a list of kinds: two objects, not five.
  'Thwart the Grave': [
    'cost-change o=self/self/yours n=text m={1} dur=while d=less',
    'return-from-graveyard o=card-in-graveyard/target/yours to=battlefield + return-from-graveyard o=card-in-graveyard/target/yours/up-to to=battlefield',
  ],
  // A flip card's "flip it" is a flip, not a transform.
  'Budoka Pupil // Ichiga, Who Topples Oaks': [
    'put-counters o=self/self/yours who=you n=1 c=ki opt',
    'flip o=self/self/yours who=you opt',
    'pump o=creature/target/any stats=+2/+2 dur=end-of-turn',
  ],
  // Cleave: the words in brackets read, as the spell cast for its mana cost.
  'Fierce Retribution': ['destroy o=creature/target/any'],
  'Dread Fugue': [
    'reveal o=card-in-hand/each/any who=target-player',
    'choose o=card-in-hand/chosen/any who=you',
    'discard o=card-in-hand/referenced/any who=that-player',
  ],
  'Lantern Flare': [
    'damage o=permanent/target/any src=self/self n=X + gain-life who=you n=X',
    'note:x-is',
  ],
  "Jester's Cap": [
    'search o=card-in-library/chosen/any/n=3 who=you + exile o=card-in-library/referenced/any',
    'shuffle who=that-player',
  ],
  // "Your choice of" one keyword or counter kind: one record, with the rider `choice`.
  "Alchemist's Gift": [
    'pump o=creature/target/any stats=+1/+1 dur=end-of-turn + grant-keyword o=creature/target/any kw=deathtouch,lifelink dur=end-of-turn',
  ],
  'Boot Nipper': ['put-counters o=self/self/yours n=1 d=as-enters'],
  'Orcish Medicine': [
    'grant-keyword o=creature/target/any kw=lifelink dur=end-of-turn + protect o=creature/target/any kw=indestructible dur=end-of-turn',
    'amass who=you n=1',
  ],
  'Lunar Avenger': ['grant-keyword o=self/self/yours kw=flying,first strike,haste dur=end-of-turn'],
  'Owen Grady, Raptor Trainer': [
    'UNREAD',
    'put-counters o=creature/target/any who=you n=1',
    'note:sorcery-speed',
  ],
  // A static "is a ..." type change, with what the words make it ("with flying", base 1/1).
  'Wind Zendikon': [
    'become-type o=land/attached/any kw=flying dur=while',
    'note:still-land',
    'return-from-graveyard o=card-in-graveyard/referenced/any to=hand',
  ],
  Frogify: [
    'lose-abilities o=creature/attached/any dur=while + become-type o=creature/attached/any dur=while + set-stats o=creature/attached/any stats=1/1 dur=while',
  ],
  'Ensoul Artifact': [
    'become-type o=artifact/attached/any dur=while d=add-types + set-stats o=artifact/attached/any stats=5/5 dur=while',
  ],
  Lignify: [
    'become-type o=creature/attached/any dur=while + set-stats o=creature/attached/any stats=0/4 dur=while + lose-abilities o=creature/attached/any dur=while',
  ],
  // A name the type change gives ("named Humble Merchant") is beyond the type reader.
  'Honest Work': [
    'tap o=creature/attached/any + remove-counters o=creature/referenced/any who=you n=text c=any',
    'UNREAD',
  ],
  // "That shares a color with it": a limit naming what is shared, not with what.
  'Cleansing Beam': [
    'damage o=creature/target/any src=self/self n=2 + damage o=creature/each/any src=self/self n=2',
  ],
  // A reference and a group joined by "and" are two recipients; the qualifier is the group's.
  'Crown of Vigor': [
    'pump o=creature/attached/any stats=+1/+1 dur=while',
    'pump o=creature/attached/any stats=+1/+1 dur=end-of-turn + pump o=creature/each/any stats=+1/+1 dur=end-of-turn',
  ],
  "Martyr's Bond": ['force-sacrifice o=permanent/chosen/opponent who=each-opponent'],
  'Mistform Warchief': [
    'cost-change o=spell/each/yours m={1} dur=while d=less',
    'become-type o=self/self/yours dur=end-of-turn',
  ],
  // "Deals 4 damage instead": a copy of the damage before with the new amount.
  'Burst Lightning': [
    'damage o=any/target/any src=self/self n=2',
    'damage o=any/target/any src=self/self n=4',
  ],
  'Fiery Impulse': [
    'damage o=creature/target/any src=self/self n=2',
    'damage o=creature/target/any src=self/self n=3',
  ],
  'Brimstone Volley': [
    'damage o=any/target/any src=self/self n=3',
    'damage o=any/target/any src=self/self n=5',
  ],
  // "Commander creatures you own": creatures with the limit commander.
  'Candlekeep Sage': ['grant-ability o=creature/each/yours dur=while granted=1'],
  'Raised by Giants': [
    'set-stats o=creature/each/yours stats=10/10 dur=while + become-type o=creature/each/yours dur=while d=add-types',
  ],
  // Damage prevented: from a source, to an object, or both, all of it or the next N.
  'Auriok Replica': ['prevent-damage o=player/you/yours src=source/chosen dur=end-of-turn d=all'],
  'Chameleon Blur': ['prevent-damage o=player/each/any src=creature/each dur=end-of-turn d=all'],
  'Goblin Furrier': ['prevent-damage o=creature/each/any src=self/self dur=while d=all'],
  'Samite Alchemist': [
    'prevent-damage o=creature/target/yours n=4 dur=end-of-turn',
    'tap o=creature/referenced/yours',
    'freeze o=creature/referenced/yours dur=next-untap',
  ],
  'Heart of Light': [
    'prevent-damage o=creature/attached/any dur=while d=all + prevent-damage src=creature/attached dur=while d=all',
  ],
  'Healing Grace': [
    'prevent-damage o=any/target/any src=source/chosen n=3 dur=end-of-turn',
    'gain-life who=you n=3',
  ],
  'Barbed Wire': [
    'damage o=player/referenced/any src=self/self n=1',
    'prevent-damage src=self/self n=1 dur=end-of-turn',
  ],
  'Decorated Griffin': ['prevent-damage o=player/you/yours n=1 dur=end-of-turn d=combat'],
  // "With the same name as that permanent": the limit same-name. A search of another player's
  // graveyard, hand, and library is one search (see config/README.md).
  Splinter: [
    'exile o=artifact/target/any',
    'search o=card-in-library/each/any who=you + exile o=card-in-library/referenced/any',
    'shuffle who=that-player',
  ],
  'Echoing Truth': ['bounce o=permanent/target/any to=hand + bounce o=permanent/each/any to=hand'],
  // The last item's graveyard is also the first card's.
  'Echoing Return': [
    'return-from-graveyard o=card-in-graveyard/target/yours to=hand + return-from-graveyard o=card-in-graveyard/each/yours to=hand',
  ],
  'Exclusion Ritual': [
    'exile o=permanent/target/any',
    'restrict o=spell/each/any who=each-player dur=while d=cast',
  ],
  'Walking Sponge': [
    'lose-abilities o=creature/target/any kw=flying,first strike,trample dur=end-of-turn',
  ],
  // A player qualified by "who" or "whose" is the player, the words a condition (test below).
  Plaguecrafter: [
    'force-sacrifice o=permanent/chosen/any who=each-player',
    'discard who=each-player n=1',
  ],
  Desolation: [
    'force-sacrifice o=land/chosen/any who=each-player',
    'damage o=player/each/any src=self/self n=2',
  ],
  Disorder: [
    'damage o=creature/each/any src=self/self n=2 + damage o=player/each/any src=self/self n=2',
  ],
  'Goblin Assassin': [
    'random who=each-player d=coin',
    'force-sacrifice o=creature/chosen/any who=each-player',
  ],
  'Borderland Explorer': [
    'discard who=each-player n=1 opt',
    'search o=card-in-library/chosen/any who=each-player opt + reveal o=card-in-library/referenced/any who=each-player opt + put-into-hand o=card-in-library/referenced/any who=each-player to=hand opt + shuffle who=each-player opt',
  ],
  'Wheel of Misfortune': [
    'UNREAD',
    'damage o=player/each/any src=self/self n=text',
    'discard o=card-in-hand/each/any who=each-player + draw who=each-player n=7',
  ],
  // The choice of a qualified player gates the draw after it: unread.
  'Keeper of the Mind': ['UNREAD', 'draw who=you n=1'],
};

// The ability shapes of a few cards, every shape at least once.
const SHAPES: Record<string, string[]> = {
  'Lightning Greaves': ['static', 'keyword'],
  'Sol Ring': ['activated'],
  'Phyrexian Arena': ['triggered'],
  Counterspell: ['spell'],
  'Golgari Charm': ['modal', 'mode', 'mode', 'mode'],
  'Summon: G.F. Ifrit': ['chapter', 'chapter'],
  'Toxic Deluge': ['additionalCost', 'spell'],
  'Khalni Ambush // Khalni Territory': ['spell', 'static', 'activated'],
};

describe('effects layer', () => {
  it('has a fixture for every expectation and an expectation for every fixture', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(Object.keys(EFFECTS_CARD).sort());
    expect(Object.keys(EXPECTED).length).toBeGreaterThanOrEqual(80);
  });

  for (const [name, want] of Object.entries(EXPECTED))
    it(`reads ${name}`, () => {
      expect(sentences(name)).toEqual(want);
    });

  it('reads the ability shapes', () => {
    for (const [name, want] of Object.entries(SHAPES))
      expect(
        read(name).abilities.map((a) => a.shape),
        name,
      ).toEqual(want);
    const levels = read('Null Champion').abilities.filter((a) => a.level !== undefined);
    expect(levels.length).toBeGreaterThan(0);
    const station = read('Pinnacle Kill-Ship').abilities.find((a) => a.station !== undefined);
    expect(station?.station).toBe(7);
    expect(station?.sentences.map(sentence)).toEqual([
      'grant-keyword o=self/self/yours kw=flying dur=while',
    ]);
  });

  it('reads both faces of two-faced cards', () => {
    const faces = read('Khalni Ambush // Khalni Territory').abilities.map((a) => a.face);
    expect(faces).toEqual([0, 1, 1]);
    const back = read('Ulvenwald Oddity // Ulvenwald Behemoth').abilities.filter(
      (a) => a.face === 1,
    );
    expect(back.some((a) => a.sentences.length > 0)).toBe(true);
  });

  it('reads a granted quote as an ability of its own', () => {
    const r = read('Cryptolith Rite').abilities[0]!.sentences[0]!.effects[0]!;
    const ga = r.granted![0]!;
    expect(ga.shape).toBe('activated');
    expect(ga.cost?.text).toBe('{T}');
    expect(ga.sentences.map(sentence)).toEqual(['add-mana who=you n=1 m=any']);
    const emblem = read('Ob Nixilis Reignited').abilities[2]!.sentences[0]!.effects[0]!;
    expect(emblem.granted![0]!.shape).toBe('triggered');
    expect(emblem.granted![0]!.sentences.map(sentence)).toEqual(['lose-life who=you n=2']);
  });

  it('points every record, sentence, and ability at its printed text', () => {
    for (const card of Object.values(EFFECTS_CARD)) {
      const text = ruleText(card);
      const e = cardEffects(card, GRAMMAR);
      expect(e.text).toBe(text);
      const check = (s: { text: string; start: number; end: number }) =>
        expect(text.slice(s.start, s.end), card.name).toBe(s.text);
      for (const a of e.abilities) {
        check(a);
        for (const s of a.sentences) {
          check(s);
          for (const r of s.effects) {
            check(r);
            expect(r.start).toBeGreaterThanOrEqual(s.start);
            expect(r.end).toBeLessThanOrEqual(s.end);
            for (const x of [...(r.conditions ?? []), ...(r.riders ?? [])]) check(x);
          }
        }
      }
    }
  });

  it('keeps rider and condition words out of the effect they qualify', () => {
    const s = read('Palace Jailer').abilities[1]!.sentences[0]!;
    const r = s.effects[0]!;
    expect(r.conditions?.map((x) => x.text)).toEqual(['an opponent becomes the monarch']);
    const l = read('Laboratory Maniac').abilities[0]!.sentences[0]!.effects[0]!;
    expect(l.conditions?.[0]?.text).toBe(
      'you would draw a card while your library has no cards in it',
    );
  });

  it('marks a card fully read only when every sentence is read', () => {
    expect(fullyRead(read('Lightning Bolt'))).toBe(true);
    expect(fullyRead(read('Pithing Needle'))).toBe(true);
    expect(fullyRead(read('Sleight of Mind'))).toBe(false);
    expect(read('Sleight of Mind').abilities[0]!.sentences[0]!.unread).toBe(
      'Change the text of target spell or permanent by replacing all instances of N color word with another.',
    );
  });

  it('is deterministic', () => {
    const fresh = compileGrammar(
      JSON.parse(JSON.stringify(labeller)) as LabellerConfig,
      JSON.parse(JSON.stringify(cardNeeds)) as CardNeedsConfig,
    );
    for (const card of Object.values(EFFECTS_CARD))
      expect(JSON.stringify(cardEffects({ ...card }, fresh))).toBe(
        JSON.stringify(cardEffects(card, GRAMMAR)),
      );
  });
});

// Object phrases with alternatives, written from the words: limits shared by
// every alternative stay on the object; an alternative's own limits stay with it.
const PHRASES: Record<
  string,
  { kind: string; types?: string[]; limits: string[]; alts?: unknown }
> = {
  'target creature': { kind: 'creature', limits: [] },
  'target artifact creature': { kind: 'creature', limits: ['type:artifact'] },
  'target red or white creature': { kind: 'creature', limits: ['color:R|W'] },
  'target creature or Vehicle': {
    kind: 'permanent',
    types: ['creature', 'artifact'],
    limits: [],
    alts: [
      { type: 'creature', limits: [] },
      { type: 'artifact', limits: ['subtype:Vehicle'] },
    ],
  },
  'target red creature or red planeswalker': {
    kind: 'permanent',
    types: ['creature', 'planeswalker'],
    limits: ['color:R'],
  },
  'target red creature or white planeswalker': {
    kind: 'permanent',
    types: ['creature', 'planeswalker'],
    limits: [],
    alts: [
      { type: 'creature', limits: ['color:R'] },
      { type: 'planeswalker', limits: ['color:W'] },
    ],
  },
  'target artifact, creature, or enchantment with mana value 3 or less': {
    kind: 'permanent',
    types: ['artifact', 'creature', 'enchantment'],
    limits: ['mv<=3'],
  },
  'an untapped artifact or creature you control': {
    kind: 'permanent',
    types: ['artifact', 'creature'],
    limits: ['untapped'],
  },
  'a Mountain or Plains card': {
    kind: 'card',
    types: ['land'],
    limits: ['subtype:Mountain|Plains'],
  },
  'a basic land card or Gate card': {
    kind: 'card',
    types: ['land'],
    limits: [],
    alts: [
      { type: 'land', limits: ['supertype:basic'] },
      { type: 'land', limits: ['subtype:Gate'] },
    ],
  },
  'another nontoken artifact creature or Vehicle': {
    kind: 'permanent',
    types: ['creature', 'artifact'],
    limits: ['another', 'nontoken'],
    alts: [
      { type: 'creature', limits: ['type:artifact'] },
      { type: 'artifact', limits: ['subtype:Vehicle'] },
    ],
  },
  'target land or nonblack creature': {
    kind: 'permanent',
    types: ['land', 'creature'],
    limits: [],
    alts: [
      { type: 'land', limits: [] },
      { type: 'creature', limits: ['not-color:B'] },
    ],
  },
  'a creature card or land card': { kind: 'card', types: ['creature', 'land'], limits: [] },
  // The side belongs to the opponent alone: any planeswalker may be the target.
  'target opponent or planeswalker': {
    kind: 'any',
    types: ['player', 'planeswalker'],
    limits: [],
    alts: [
      { type: 'player', limits: [], whose: 'opponent' },
      { type: 'planeswalker', limits: [] },
    ],
  },
  'target player or planeswalker': { kind: 'any', types: ['player', 'planeswalker'], limits: [] },
  // Whole noun phrases joined by "or", each with its own words.
  'an opponent or a permanent an opponent controls': {
    kind: 'any',
    types: ['player', 'permanent'],
    limits: [],
  },
  'you, a planeswalker you control, or a creature you control': {
    kind: 'any',
    types: ['player', 'planeswalker', 'creature'],
    limits: [],
  },
  'an opponent or a red creature': {
    kind: 'any',
    types: ['player', 'creature'],
    limits: [],
    alts: [
      { type: 'player', limits: [], whose: 'opponent' },
      { type: 'creature', limits: ['color:R'] },
    ],
  },
  // "Target" covers every alternative after it (All Will Be One), not "each creature".
  'target opponent, creature an opponent controls, or planeswalker an opponent controls': {
    kind: 'any',
    types: ['player', 'creature', 'planeswalker'],
    limits: [],
  },
  'each of up to two other target creatures': { kind: 'creature', limits: ['another'] },
  'a spell from among cards exiled with ~': { kind: 'spell', limits: ['exiled-with-self'] },
  // Each noun said again is an alternative of its own (Gandalf the White, Liberator): an
  // alternative that is the noun alone is any type of it.
  'legendary spells and artifact spells': {
    kind: 'spell',
    limits: [],
    alts: [
      { type: 'spell', limits: ['supertype:legendary'] },
      { type: 'artifact', limits: [] },
    ],
  },
  'artifact spells and colorless spells': {
    kind: 'spell',
    limits: [],
    alts: [
      { type: 'artifact', limits: [] },
      { type: 'spell', limits: ['color:C'] },
    ],
  },
  // Colors alone, each with its noun, are either color (the Familiars).
  'blue spells and red spells': { kind: 'spell', limits: ['color:U|R'] },
  // The last noun's own words are its own (Icy Reception, Royal Decree).
  'target creature or legendary spell': {
    kind: 'spell',
    limits: [],
    alts: [
      { type: 'creature', limits: [] },
      { type: 'spell', limits: ['supertype:legendary'] },
    ],
  },
  'a Swamp, Mountain, black permanent, or red permanent': {
    kind: 'permanent',
    limits: [],
    alts: [
      { type: 'land', limits: ['subtype:Swamp'] },
      { type: 'land', limits: ['subtype:Mountain'] },
      { type: 'permanent', limits: ['color:B'] },
      { type: 'permanent', limits: ['color:R'] },
    ],
  },
  // A spell is never a land, so "nonland" is said of both.
  'target spell or nonland permanent': {
    kind: 'permanent',
    types: ['spell', 'permanent'],
    limits: ['not-type:land'],
  },
  // A name runs over a comma to a capitalized word.
  'a card named Ajani, Valiant Protector': {
    kind: 'card',
    limits: ['named:Ajani, Valiant Protector'],
  },
};

describe('a target shared by a list of alternatives', () => {
  it('targets each alternative', () => {
    const o = parseObject('target Spirit, creature with disturb, or enchantment', GRAMMAR);
    expect(o?.select).toBe('target');
    expect(o?.types).toEqual(['creature', 'enchantment']);
  });
  it('leaves a list that belongs to an inner noun unread', () => {
    // Bounty Agent: the list qualifies the legendary permanent.
    const t = "target legendary permanent that's an artifact, creature, or enchantment";
    expect(parseObject(t, GRAMMAR)).toBeUndefined();
    expect(parseObjects(t, GRAMMAR)).toBeUndefined();
  });
});

describe('object phrases', () => {
  for (const [t, want] of Object.entries(PHRASES))
    it(`reads "${t}"`, () => {
      const o = parseObject(t, GRAMMAR);
      expect(o && { kind: o.kind, types: o.types, limits: o.limits, alts: o.alts }).toEqual({
        types: undefined,
        alts: undefined,
        ...want,
      });
    });
  // Not one creature that is no creature: a Hero spell, or a spell that is no creature.
  it('reads "a Hero or noncreature spell" as two alternatives', () => {
    expect(parseObject('a Hero or noncreature spell', GRAMMAR)?.alts).toEqual([
      { type: 'creature', limits: ['subtype:Hero'] },
      { type: 'spell', limits: ['not-type:creature'] },
    ]);
  });
});

// Words kept as text hold one clause at most, written from the words.
const KEPT: [string, boolean][] = [
  ['the number of creatures you control', true],
  ["it's your turn and you control a Wizard", true],
  ['they sacrifice a nonland permanent of their choice or discard a card', true],
  ['to cast creature spells or activate abilities of creatures', true],
  ["pay {1} and return a basic land you control to its owner's hand", true],
  ['you control a God, a Demigod, or a legendary enchantment', true],
  ['Stand and Fight', true],
  ['you do, search your library for a card', false],
  ['end of turn and attacks this combat', false],
  ['its mana value and it becomes plotted', false],
  [
    'it remains exiled, and you may spend colorless mana as though it were mana of any color',
    false,
  ],
  ['you pay {R}, whenever this creature blocks', false],
  ['there are three or more soul counters on it, remove those counters', false],
  ["to cast a creature spell, and that spell can't be countered", false],
  ['you control an artifact; draw a card', false],
  ["able and can't attack its owner", false],
  ["its controller's untap step and can't be beamed up", false],
  ["you don't or can't make an exchange", true],
  ['3/3 until end of turn', false],
  // Mockingbird: "except" opens the copy's exception, no part of the amount.
  ["the amount of mana spent to cast ~, except it's a Bird in addition to its other types", false],
];

describe('free text', () => {
  for (const [t, keep] of KEPT)
    it(`${keep ? 'keeps' : 'does not keep'} "${t}"`, () => {
      expect(freeText(t, GRAMMAR) !== undefined).toBe(keep);
    });

  it('flags what a record keeps as text', () => {
    // "Equal to its power" is read as a stat; "the greatest number of cards ..." is kept.
    const stat = read('Swords to Plowshares').abilities[0]!.sentences[1]!.effects[0]!;
    expect(stat.kept).toBeUndefined();
    const draw = read('Windfall').abilities[0]!.sentences[0]!.effects[1]!;
    expect(draw.kept).toEqual(['amount']);
  });
});

describe('a player qualified by "who" or "whose"', () => {
  /** Each record's verb and its conditions, as "verb[kind text; ...]". */
  const conds = (name: string) =>
    read(name).abilities.flatMap((a) =>
      a.sentences.flatMap((s) =>
        s.effects.map(
          (r) => `${r.verb}[${(r.conditions ?? []).map((c) => `${c.kind} ${c.text}`).join('; ')}]`,
        ),
      ),
    );

  it('puts the qualifier on what that player does or gets, as a condition kept as text', () => {
    // "Each player sacrifices a creature or planeswalker of their choice. Each player who can't
    // discards a card."
    expect(conds('Plaguecrafter')).toEqual(['force-sacrifice[]', "discard[who can't]"]);
    // "... each player who tapped a land for mana this turn sacrifices a land of their choice.
    // This enchantment deals 2 damage to each player who sacrificed a Plains this way."
    expect(conds('Desolation')).toEqual([
      'force-sacrifice[who tapped a land for mana this turn]',
      'damage[who sacrificed a Plains this way]',
    ]);
    // "Each player whose coin comes up tails sacrifices a creature of their choice."
    expect(conds('Goblin Assassin')).toEqual([
      'random[]',
      'force-sacrifice[whose coin comes up tails]',
    ]);
    const d = read('Desolation').abilities[0]!.sentences[0]!.effects[0]!;
    expect(d.kept).toEqual(['condition']);
  });

  it('qualifies only the player in a list, and every later clause the player does', () => {
    // "Deals 2 damage to each white creature and each player who controls a white creature."
    expect(conds('Disorder')).toEqual(['damage[]', 'damage[who controls a white creature]']);
    // "Each player who discarded a card this way may search their library for a basic land
    // card, reveal it, put it into their hand, then shuffle."
    expect(conds('Borderland Explorer').slice(1)).toEqual(
      ['search', 'reveal', 'put-into-hand', 'shuffle'].map(
        (v) => `${v}[who discarded a card this way]`,
      ),
    );
    // "Each player who didn't choose the lowest number discards their hand, then draws seven cards."
    expect(conds('Wheel of Misfortune')).toEqual([
      'damage[who chose that number]',
      "discard[who didn't choose the lowest number]",
      "draw[who didn't choose the lowest number]",
    ]);
  });
});

// Durations, written from the card text: only what can last takes one, and "this turn"
// at the end of a count belongs to the count.
const DURATIONS: Record<string, string[]> = {
  'Knollspine Dragon': ['discard', 'draw'],
  'Blind with Anger': ['untap', 'gain-control:end-of-turn', 'grant-keyword:end-of-turn'],
  'Seafloor Stalker': ['pump:end-of-turn', 'restrict:end-of-turn', 'cost-change:while'],
  'Awe Strike': ['prevent-damage:end-of-turn', 'gain-life'],
  'Marsh Flitter': ['create-token', 'set-stats:end-of-turn'],
};

describe('prevention and combat words', () => {
  const records = (name: string) =>
    read(name).abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects));

  it('reads what a creature is blocking, and the sources of a chosen color', () => {
    const [wall] = records('Wall of Vapor');
    expect(wall!.source?.limits).toEqual(['in-combat-with-self']);
    const snowball = records('Goblin Snowman').find((r) => r.verb === 'damage');
    expect(snowball!.object?.limits).toEqual(['in-combat-with-self']);
    // "Damage that sources of ... would deal": "that" is not the sources' determiner.
    const [strands] = records('Prismatic Strands');
    expect(strands!.source).toMatchObject({ select: 'each', limits: ['chosen-color'] });
  });

  it('joins colors with "and" only when one color word follows another', () => {
    // "Black sources and red sources": either; "black and red creatures": both.
    expect(records('Luminesce')[0]!.source?.limits).toEqual(['color:B|R']);
    expect(records('Nightscape Familiar')[0]!.object?.limits).toEqual(['color:U|R']);
    expect(parseObject('black and red creatures', GRAMMAR)?.limits).toEqual(['color:B&R']);
  });

  it('puts "the damage can\'t be prevented" on the damage before it, and on nothing else', () => {
    const kicked = records("Urza's Rage").at(-1)!;
    expect(kicked.riders?.map((r) => r.kind)).toEqual(['unpreventable', 'instead']);
    const card = {
      ...effectsCard('Lightning Bolt'),
      name: 'Rule Test',
      keywords: [],
      text: "Rule Test deals X damage to any target. If X is 5 or more, this spell can't be countered and the damage can't be prevented.",
    };
    expect(cardEffects(card, GRAMMAR).abilities[0]!.sentences[1]!.effects).toEqual([]);
  });

  // "The first time you would create one or more tokens each turn, ... instead": a replacement
  // on that event, once a turn.
  it('reads "the first time ... would" as a replacement once a turn', () => {
    const esix = records('Esix, Fractal Bloom');
    expect(esix.map((r) => r.verb)).toEqual(['choose', 'create-token']);
    expect(esix[1]!.riders?.map((r) => r.kind)).toEqual(['instead', 'first-time']);
    expect(esix[1]!.conditions?.map((c) => [c.kind, c.event?.event])).toEqual([
      ['if', 'create-token'],
    ]);
    // The "as long as" no longer runs over the replacement's own words.
    const crown = records('Mirrormind Crown')[0]!;
    expect(crown.conditions?.map((c) => [c.kind, c.text])).toEqual([
      ['if', 'you would create one or more tokens each turn'],
      ['as-long-as', 'this Equipment is attached to a creature'],
    ]);
  });

  it('reads "this combat" as a duration and a trailing "during your turn" as a condition', () => {
    expect(records('Flummoxed Cyclops')[0]!.duration).toEqual({ kind: 'combat' });
    const [cost] = records('Mental Modulation');
    expect(cost!.conditions?.map((c) => [c.kind, c.text])).toEqual([
      ['during', 'during your turn'],
    ]);
  });
});

describe('a player subject whose verb marks no person', () => {
  const records = (text: string) =>
    cardEffects({ ...effectsCard('Lightning Bolt'), name: 'Rule Test', text }, GRAMMAR)
      .abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects))
      .map((r) => `${r.verb} ${r.who ?? ''}`.trim());

  it('keeps the subject for a later verb in the same form', () => {
    expect(records('Your opponents each mill a card and lose 1 life.')).toEqual([
      'mill each-opponent',
      'lose-life each-opponent',
    ]);
  });

  it('reads a player who puts cards on the bottom of their library', () => {
    const text =
      'Target player reveals the top three cards of their library. That player puts the rest on the bottom of their library in a random order.';
    expect(records(text)).toEqual(['reveal target-player', 'arrange that-player']);
  });

  it('gives "you may" its own subject', () => {
    const text =
      "Until end of turn, target player can't cast spells, you may look at the top card of your library any time, and you may play the top card of your library.";
    expect(records(text)).toEqual(['restrict target-player', 'look you', 'play-from-zone you']);
  });
});

describe("a clone's exception", () => {
  it('keeps the words after "except"', () => {
    const [copy] = read("Dack's Duplicate").abilities.flatMap((a) =>
      a.sentences.flatMap((s) => s.effects),
    );
    expect(copy!.words).toBe('it has haste and dethrone');
  });
});

describe('a zone at the end of spells joined by "and"', () => {
  it('is the zone of each alternative', () => {
    const plays = read('Madame Web, Clairvoyant')
      .abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects))
      .filter((r) => r.verb === 'play-from-zone');
    expect(plays.map((r) => [r.object!.limits, r.object!.alts])).toEqual([
      [
        ['top'],
        [
          { type: 'creature', limits: ['subtype:Spider'] },
          { type: 'spell', limits: ['not-type:creature'] },
        ],
      ],
    ]);
  });
});

describe('cleave', () => {
  const records = (name: string) =>
    read(name).abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects));

  it('reads the words in square brackets, and points at the printed words with them', () => {
    const [destroy] = records('Fierce Retribution');
    expect(destroy!.object?.limits).toEqual(['attacking']);
    expect(destroy!.text).toBe('Destroy target [attacking] creature');
    const choose = records('Dread Fugue').find((r) => r.verb === 'choose');
    expect(choose!.object?.limits).toContain('mv<=2');
  });

  it('keeps square brackets that are no cleave words', () => {
    // Without the keyword, brackets are other text (a loyalty cost in a quote): left as printed.
    const card = {
      ...effectsCard('Lightning Bolt'),
      name: 'Rule Test',
      keywords: [],
      text: 'Destroy target [attacking] creature.',
    };
    expect(cardEffects(card, GRAMMAR).abilities[0]!.sentences[0]!.effects).toEqual([]);
  });
});

describe('durations', () => {
  const records = (name: string) =>
    read(name).abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects));
  for (const [name, want] of Object.entries(DURATIONS))
    it(`reads ${name}`, () => {
      expect(
        records(name).map((r) => (r.duration ? `${r.verb}:${r.duration.kind}` : r.verb)),
      ).toEqual(want);
    });

  it('keeps the words each field holds', () => {
    expect(records('Knollspine Dragon')[1]!.amount?.text).toBe(
      'the damage dealt to target opponent this turn',
    );
    expect(records('Marsh Flitter')[1]!.stats).toBe('3/3');
    // "Enters with three +1/+1 counters on it and with haste": the haste is granted.
    const [counters, haste] = records('Pouncing Wurm');
    expect(counters!.keywords).toBeUndefined();
    expect(haste!.keywords).toEqual(['haste']);
  });

  it('reads an unless condition that is an act', () => {
    const [bog] = records('Bog Elemental');
    expect(bog!.conditions?.[0]).toMatchObject({
      kind: 'unless',
      action: { verb: 'sacrifice', who: 'you', object: { kind: 'land', whose: 'yours' } },
    });
    expect(bog!.kept).toBeUndefined();
  });

  it('reads what a token copy and an attacking token have', () => {
    const [copy] = records('Kindle the Inner Flame');
    expect(copy!.token).toMatchObject({ keywords: ['haste'] });
    const [bird] = records('Falconer Adept');
    expect(bird!.token).toMatchObject({ keywords: ['flying'], tapped: true, attacking: true });
    const [devil] = records('Maestros Diabolist');
    expect(devil!.token).toMatchObject({ tapped: true, attacking: true });
    const [rider] = records('Flamerush Rider');
    expect(rider!.token).toMatchObject({ tapped: true, attacking: true });
    expect(records('Divine Visitation')[0]!.replacement).toBe(true);
  });
});

// Replacement effects, written from the card text: the event each one watches for.
describe('counts', () => {
  const records = (name: string) =>
    read(name).abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects));

  it('reads "the number of" what it counts', () => {
    const [squadron] = records('Battle Squadron');
    expect(squadron!.amount?.each).toMatchObject({
      kind: 'creature',
      whose: 'yours',
      select: 'each',
    });
    expect(squadron!.kept).toBeUndefined();
    // Counters on an object are a stat of it.
    const [roaster] = records('Ribtruss Roaster');
    expect(roaster!.amount).toMatchObject({ stat: '+1/+1 counters', of: { kind: 'self' } });
    // "Opponents you have" is not an object phrase: kept as text.
    const [witch] = records('Chittering Witch');
    expect(witch!.amount?.text).toBe('the number of opponents you have');
    expect(witch!.kept).toEqual(['amount']);
  });

  it('marks a choice of one keyword or counter kind with the rider "choice"', () => {
    const kinds = (name: string) =>
      records(name).map((r) => [r.verb, r.riders?.map((x) => x.kind) ?? []]);
    expect(kinds("Alchemist's Gift")).toEqual([
      ['pump', []],
      ['grant-keyword', ['choice']],
    ]);
    expect(kinds('Boot Nipper')).toEqual([['put-counters', ['choice']]]);
    // The counter kinds differ, so the record names none.
    expect(records('Boot Nipper')[0]!.counter).toBeUndefined();
    expect(kinds('Owen Grady, Raptor Trainer')[0]).toEqual(['put-counters', ['choice']]);
  });

  it("copies the damage before for a new amount, across a spell's paragraphs", () => {
    const [, burst] = records('Burst Lightning');
    expect(burst!.copyOf).toEqual({ sentence: 0, effect: 0 });
    expect(burst!.riders?.map((x) => x.kind)).toEqual(['instead']);
    expect(burst!.conditions?.map((x) => x.text)).toEqual(['this spell was kicked']);
    const [, mastery] = records('Fiery Impulse');
    expect(mastery!.copyOf).toEqual({ ability: 0, sentence: 0, effect: 0 });
    expect([mastery!.ability, mastery!.sentence]).toEqual([1, 0]);
  });

  it('orders only the cards put into a library', () => {
    const [, hand, rest] = records('House Cartographer');
    expect(hand!.riders).toBeUndefined();
    expect(rest!.riders?.map((x) => x.kind)).toEqual(['random-order']);
  });

  it('ends a card name before the zone after it', () => {
    const [groff] = records('Groffskithur');
    expect(groff!.object?.limits).toEqual(['named:~']);
  });

  it('reads a stat compared with an amount into a limit and the amount beside it', () => {
    const plains = parseObject(
      'target creature with mana value less than or equal to the number of Plains you control',
      GRAMMAR,
    );
    expect(plains?.limits).toEqual(['mv<=amount']);
    expect(plains?.compare?.[0]?.limit).toBe('mv<=amount');
    expect(plains?.compare?.[0]?.amount.each).toMatchObject({
      kind: 'land',
      whose: 'yours',
      limits: ['subtype:Plains'],
    });
    // A stat of the card itself, and the zone after the amount.
    const power = parseObject(
      "another target creature card with mana value less than or equal to ~'s power from your graveyard",
      GRAMMAR,
    );
    expect(power).toMatchObject({ kind: 'card-in-graveyard', whose: 'yours' });
    expect(power?.limits).toEqual(['another', 'mv<=amount']);
    expect(power?.compare?.[0]?.amount).toMatchObject({ stat: 'power', of: { kind: 'self' } });
    // Counters on the card are a stat of it; "equal to" is "=".
    const vial = parseObject(
      'a creature card with mana value equal to the number of charge counters on ~ from your hand',
      GRAMMAR,
    );
    expect(vial).toMatchObject({ kind: 'card-in-hand', limits: ['mv=amount'] });
    expect(vial?.compare?.[0]?.amount).toMatchObject({ stat: 'charge counters' });
    // Amounts the vocabulary holds as words.
    expect(
      parseObject('target creature with power greater than or equal to your life total', GRAMMAR)
        ?.compare?.[0],
    ).toEqual({
      limit: 'power>=amount',
      amount: { text: 'your life total' },
      text: 'with power greater than or equal to your life total',
    });
    expect(
      parseObject('creatures with power less than the number of Islands you control', GRAMMAR)
        ?.limits,
    ).toEqual(['power<amount']);
    // An item of a list that reads whole keeps its qualifier over both its nouns.
    const list = parseObjects(
      '~, all creatures and planeswalkers with mana value 3 or less, and all creature cards in graveyards',
      GRAMMAR,
    );
    expect(list?.map((o) => [o.kind, o.limits])).toEqual([
      ['self', []],
      ['permanent', ['mv<=3']],
      ['card-in-graveyard', []],
    ]);
    // What an object shares with another: a color, a creature type, or a card type.
    expect(parseObject('each other creature that shares a color with it', GRAMMAR)?.limits).toEqual(
      ['another', 'shares-color'],
    );
    expect(
      parseObject('creatures that share a creature type with the sacrificed creature', GRAMMAR)
        ?.limits,
    ).toEqual(['shares-type']);
    expect(
      parseObject('a permanent that shares a card type with the chosen card', GRAMMAR)?.limits,
    ).toEqual(['shares-card-type']);
    expect(parseObject('Commander creatures you own', GRAMMAR)?.limits).toEqual(['commander']);
    expect(
      parseObject('all other permanents with the same name as that permanent', GRAMMAR)?.limits,
    ).toEqual(['another', 'same-name']);
    // Two items joined by "and", the second a list of kinds: its kinds stay one limit.
    expect(
      parseObjects(
        'target creature card and up to one target Cleric, Rogue, Warrior, or Wizard creature card from your graveyard',
        GRAMMAR,
      )?.map((o) => [o.kind, o.limits]),
    ).toEqual([
      ['card-in-graveyard', []],
      ['card-in-graveyard', ['subtype:Cleric|Rogue|Warrior|Wizard']],
    ]);
    // An amount no reader reads leaves the object unread.
    expect(
      parseObject('target creature with power less than or equal to the moon', GRAMMAR),
    ).toBeUndefined();
  });

  it('keeps as words an amount that counts no object, or adds a number to one', () => {
    const amount = (t: string) => parseObject(t, GRAMMAR)?.compare?.[0]?.amount;
    // Drown in the Loch: a count of cards in a graveyard named by its controller.
    expect(
      amount(
        "target spell with mana value less than or equal to the number of cards in its controller's graveyard",
      )?.each,
    ).toMatchObject({ kind: 'card-in-graveyard' });
    // Sundering Archaic, Zar Ojanen: what is counted is no object, so the words stay.
    expect(
      amount(
        'target nonland permanent an opponent controls with mana value less than or equal to the number of colors of mana spent to cast this creature',
      ),
    ).toEqual({
      text: 'the number of colors of mana spent to cast this creature',
    });
    expect(
      amount(
        'each creature you control with toughness less than the number of basic land types among lands you control',
      ),
    ).toEqual({ text: 'the number of basic land types among lands you control' });
    // Neoform: a number plus a stat is a sum no amount adds up.
    expect(
      amount(
        "a creature card with mana value equal to 1 plus the sacrificed creature's mana value",
      ),
    ).toEqual({ text: "1 plus the sacrificed creature's mana value" });
    // Rumbling Ruin: "that number" and "X" as the vocabulary and the number reader know them.
    expect(
      amount('creatures your opponents control with power less than or equal to that number'),
    ).toEqual({ text: 'that number' });
    expect(amount('target creature with mana value less than X')).toEqual({ value: 'X' });
    // A count must still be words a clause can hold.
    expect(
      parseObject(
        'target creature with power less than the number of cards, then draw a card',
        GRAMMAR,
      ),
    ).toBeUndefined();
  });

  it('reads the stat of a card the cost or an earlier clause named by what was done to it', () => {
    // Pyromancy's cost discards the card; Grishnákh's Army is the one amass made.
    const [pyro] = records('Pyromancy');
    expect(pyro!.amount).toMatchObject({
      stat: 'mana value',
      of: { text: 'the discarded card', ref: { rule: 'cost' } },
    });
    const army = records('Grishnákh, Brash Instigator').find((r) => r.verb === 'gain-control');
    expect(army!.object?.compare?.[0]?.amount).toMatchObject({
      stat: 'power',
      of: { limits: ['amassed', 'subtype:Army'] },
    });
  });
});

describe('replacements', () => {
  const records = (name: string) =>
    read(name).abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects));
  const event = (r: EffectRecord | undefined) => r?.conditions?.find((c) => c.event)?.event;
  const side = (o: EffectObject | undefined) =>
    o && `${o.kind}/${o.select}/${o.whose}${o.types ? `[${o.types.join(',')}]` : ''}`;

  it('reads the event, who would do it, and what it would happen to', () => {
    const [furnace] = records('Furnace of Rath');
    expect(furnace!.replacement).toBe(true);
    expect(event(furnace)?.event).toBe('damage');
    expect(side(event(furnace)?.by)).toBe('source/chosen/any');
    expect(side(event(furnace)?.object)).toBe('any/chosen/any[permanent,player]');
    // "It deals double that damage": the source the condition names.
    expect(furnace!.source?.ref?.rule).toBe('condition');

    const [torbran] = records('Torbran, Thane of Red Fell');
    expect(side(event(torbran)?.by)).toBe('source/chosen/yours');
    expect(event(torbran)?.by?.limits).toEqual(['color:R']);
    expect(side(event(torbran)?.object)).toBe('any/chosen/opponent[player,permanent]');
    expect(torbran!.kept).toBeUndefined();

    const [pendant] = records("Gerrard's Hourglass Pendant");
    expect(event(pendant)).toMatchObject({ event: 'begin', words: 'an extra turn' });
    expect(pendant!.whoRef?.rule).toBe('condition');
    expect(pendant!.kept).toEqual(['event']);
  });

  it('keeps what the event creates or puts as words', () => {
    const [tokens, counters] = records('Doubling Season');
    expect(event(tokens)).toEqual({
      event: 'create-token',
      words: 'one or more tokens under your control',
    });
    expect(event(counters)?.event).toBe('put-counters');
    expect(event(counters)?.words).toBe('one or more counters');
    expect(side(event(counters)?.object)).toBe('permanent/chosen/yours');
    // "On that permanent": the one the event names.
    expect(counters!.object?.ref?.rule).toBe('condition');
  });

  it('resolves a referenced event like any other reference', () => {
    // "If that creature would die this turn, exile it": the creature dealt damage two sentences back.
    const exile = records('Burn from Within')[2]!;
    expect(event(exile)?.event).toBe('dies');
    expect(event(exile)?.object?.ref).toEqual({
      rule: 'previous',
      at: { sentence: 1, effect: 0 },
    });
    expect(exile.object?.ref).toEqual(event(exile)?.object?.ref);
    // "If that spell would be put into your graveyard": the card cast is the spell.
    const flame = records('Efreet Flamepainter')[1]!;
    expect(event(flame)?.event).toBe('put-into-graveyard');
    expect(flame.object?.kind).toBe('spell');
    expect(flame.object?.ref?.rule).toBe('previous');
  });

  it('reads a shield by its "the next time" event', () => {
    const [aegis] = records('Aegis of Honor');
    const cond = aegis!.conditions?.find((c) => c.event);
    expect(cond?.kind).toBe('next-time');
    expect(side(cond?.event?.by)).toBe('spell/chosen/any[instant,sorcery]');
    expect(side(cond?.event?.object)).toBe('player/you/yours');
    expect(aegis!.kept).toBeUndefined();
  });

  it('marks a copy with the record it repeats', () => {
    const copies = read('Conspiracy').abilities[1]!.sentences[1]!.effects;
    expect(copies.map((r) => r.copyOf)).toEqual([
      { sentence: 0, effect: 0 },
      { sentence: 0, effect: 0 },
    ]);
    expect(copies.map((r) => r.text)).toEqual([
      "The same is true for creature spells you control and creature cards you own that aren't on the battlefield",
      "The same is true for creature spells you control and creature cards you own that aren't on the battlefield",
    ]);
    // The copy keeps the condition of the record it repeats, as written; where that condition
    // names the keyword the copy replaces, the copy reads it with its own keyword.
    const [flying, effort] = read('Concerted Effort').abilities[0]!.sentences;
    const trample = effort!.effects.find((r) => r.keywords?.[0] === 'trample')!;
    expect(trample.conditions?.[0]?.text).toBe(flying!.effects[0]!.conditions?.[0]?.text);
    expect(trample.conditions?.[0]?.reads).toBe('a creature you control has trample');
  });

  it('marks a replacement without a condition', () => {
    const [ali] = records('Ali from Cairo');
    expect(ali!.replacement).toBe(true);
    expect(ali!.conditions).toBeUndefined();
  });
});

describe('keyword lines', () => {
  const keywordsOf = (name: string) =>
    cardEffects(effectsCard(name), GRAMMAR).abilities.flatMap((a) => a.keywordAbilities ?? []);

  it('reads an evergreen keyword as the card having it', () => {
    const [flying, deathtouch, lifelink] = keywordsOf('Vampire Nighthawk');
    expect(deathtouch!.keyword).toBe('deathtouch');
    expect(flying!.keyword).toBe('flying');
    expect(flying!.sentences[0]!.effects.map(summary)).toEqual([
      'has-keyword o=self/self/yours kw=flying dur=while',
    ]);
    expect(flying!.sentences[0]!.effects[0]!.keyword).toBe('flying');
    expect(lifelink!.sentences[0]!.effects[0]!.keywords).toEqual(['lifelink']);
  });

  it('reads cycling as its reminder text, the cost from the keyword line', () => {
    const [cycling] = keywordsOf('Agonasaur Rex').filter((k) => k.keyword === 'cycling');
    expect(cycling!.parameter).toBe('{2}{G}');
    expect(cycling!.shape).toBe('activated');
    expect(cycling!.cost!.text).toBe('{2}{G}, Discard ~');
    expect(cycling!.sentences.map(sentence)).toEqual(['draw who=you n=1']);
  });

  it('fills in the number: modular 3 enters with three counters and moves them on death', () => {
    const [modular] = keywordsOf('Arcbound Bruiser');
    expect(modular!.sentences.map(sentence)).toEqual([
      'put-counters o=self/self/yours n=3 c=+1/+1 d=as-enters',
    ]);
    const [, dies] = cardEffects(effectsCard('Arcbound Bruiser'), GRAMMAR).abilities[0]!
      .keywordAbilities!;
    expect(dies!.trigger!.text).toBe('~ dies');
    expect(dies!.sentences.map(sentence)).toEqual([
      'move-counters o=creature/target/any other=self/self/yours who=you c=+1/+1 opt',
    ]);
  });

  it('reads echo as a sacrifice of the card itself unless its cost is paid', () => {
    const [echo] = keywordsOf('Acridian');
    expect(echo!.sentences.map(sentence)).toEqual(['sacrifice o=self/self/yours who=you']);
  });

  it('keeps keyword records out of the sentences and the fully read count', () => {
    const e = cardEffects(effectsCard('Arcbound Bruiser'), GRAMMAR);
    expect(e.abilities.every((a) => a.sentences.length === 0)).toBe(true);
    expect(fullyRead(e)).toBe(true);
  });

  // Every entry with words, on a made-up card that prints just the keyword: all its sentences read.
  const table = (labeller as unknown as LabellerConfig).keywordAbilities;
  const PARAM = {
    none: '',
    number: ' 2',
    cost: ' {2}',
    words: ' from red',
    'number-cost': ' 2—{2}',
  } as const;
  for (const entry of table.filter((k) => k.text)) {
    it(`reads the ${entry.keyword} entry whole`, () => {
      const printed = entry.keyword.replace(/^./, (c) => c.toUpperCase());
      const line = `${printed}${entry.param === 'words' ? ' Kavu' : PARAM[entry.param]}`;
      const card = {
        ...effectsCard('Arcbound Bruiser'),
        name: 'Keyword Test',
        text: line,
        keywords: [printed],
      };
      const found = cardEffects(card, GRAMMAR).abilities.flatMap((a) => a.keywordAbilities ?? []);
      const texts = typeof entry.text === 'string' ? [entry.text] : entry.text!;
      expect(found.length).toBe(texts.length);
      for (const k of found) {
        expect(k.keyword).toBe(entry.keyword);
        for (const s of k.sentences) {
          expect(s.unread, s.normalized).toBeUndefined();
          for (const r of s.effects)
            expect(r.object?.ref?.rule, s.normalized).not.toBe('unresolved');
        }
      }
    });
  }
});

describe('token table', () => {
  // Every entry, on a made-up card that creates the token: its ability reads whole.
  const table = (labeller as unknown as LabellerConfig).tokenAbilities;
  for (const entry of table)
    it(`gives a ${entry.token} token its ability`, () => {
      const card = {
        ...effectsCard('Lightning Bolt'),
        name: 'Token Test',
        text: `Create a ${entry.token} token.`,
      };
      const [rec] = cardEffects(card, GRAMMAR).abilities[0]!.sentences[0]!.effects;
      expect(rec!.verb).toBe('create-token');
      const [ga] = rec!.granted ?? [];
      expect(ga?.token).toBe(entry.token);
      for (const s of ga!.sentences) expect(s.unread, s.normalized).toBeUndefined();
      expect(ga!.sentences.flatMap((s) => s.effects).length).toBeGreaterThan(0);
    });

  it('leaves a token whose text says what it is alone', () => {
    const card = {
      ...effectsCard('Lightning Bolt'),
      name: 'Token Test',
      text: 'Create a 1/1 colorless Food Golem artifact creature token.',
    };
    const [rec] = cardEffects(card, GRAMMAR).abilities[0]!.sentences[0]!.effects;
    expect(rec!.granted).toBeUndefined();
  });
});

// Rules the seed 9003 precision sample found, each on a made-up card.
describe('precision sample rules', () => {
  const lines = (text: string, base = 'Lightning Bolt') =>
    cardEffects({ ...effectsCard(base), name: 'Rule Test', text, keywords: [] }, GRAMMAR)
      .abilities.flatMap((a) => a.sentences)
      .map(sentence);
  const records = (text: string, base = 'Lightning Bolt') =>
    cardEffects({ ...effectsCard(base), name: 'Rule Test', text, keywords: [] }, GRAMMAR)
      .abilities.flatMap((a) => a.sentences)
      .flatMap((s) => s.effects);

  it('pays energy as energy, not mana', () => {
    expect(lines('You may pay {E}{E}. If you do, draw a card.')[0]).toBe(
      'pay who=you n=2 opt d=energy',
    );
  });

  it("reads a Role's whole name, a creature type in it too", () => {
    const [r] = records('Create a Young Hero Role token attached to target creature you control.');
    expect(r!.token).toMatchObject({
      types: ['enchantment'],
      subtypes: ['Role'],
      name: 'Young Hero',
    });
  });

  it('carries "may" to the later verbs a named player does', () => {
    const rs = records(
      'Target player may search their library for a basic land card, reveal it, put it into their hand, then shuffle.',
    );
    expect(rs.map((r) => `${r.verb}${r.optional ? ' opt' : ''}`)).toEqual([
      'search opt',
      'reveal opt',
      'put-into-hand opt',
      'shuffle opt',
    ]);
  });

  it('stops a leading "may" at a later clause with a subject of its own', () => {
    // Arlinn, the Pack's Hope: the counters are not the caster's choice.
    const rs = records(
      'Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it.',
    );
    expect(rs.map((r) => `${r.verb}${r.optional ? ' opt' : ''}`)).toEqual([
      'restrict opt',
      'put-counters',
    ]);
    // A clause with no subject of its own shares the "may".
    expect(
      records('You may sacrifice a creature, draw a card, and each opponent loses 1 life.').map(
        (r) => `${r.verb}${r.optional ? ' opt' : ''}`,
      ),
    ).toEqual(['sacrifice opt', 'draw opt', 'lose-life']);
  });

  it('gives a static permission no "may", and a library position no life after the library', () => {
    expect(lines('You may cast this card from your graveyard.', 'Arcbound Bruiser')).toEqual([
      'play-from-zone o=card-in-graveyard/self/yours who=you',
    ]);
    const [, play] = records(
      'Exile the top two cards of your library. You may play those cards this turn.',
    );
    expect(play!.optional).toBe(true);
    expect(play!.object!.kind).toBe('card-in-exile');
    expect(play!.object!.limits).not.toContain('top');
  });

  it('keeps a trailing "if" out of what does not untap', () => {
    const [r] = records(
      "This creature doesn't untap during your untap step if it has a +1/+1 counter on it.",
      'Arcbound Bruiser',
    );
    expect(r!.verb).toBe('freeze');
    expect(r!.conditions?.map((c) => c.kind)).toEqual(['if']);
  });

  it('reveals or exiles until in the library of the player who does it', () => {
    const [mine] = records(
      'Reveal cards from the top of your library until you reveal a land card.',
    );
    expect(obj(mine!.object!)).toBe('card-in-library/chosen/yours');
    const [theirs] = records(
      'Target opponent exiles cards from the top of their library until they exile a nonland card.',
    );
    expect(obj(theirs!.object!)).toBe('card-in-library/chosen/opponent');
    const [other] = records(
      'For each opponent, exile cards from the top of their library until you exile a nonland card.',
    );
    expect(other!.object!.whose).not.toBe('yours');
  });
});

describe('labeller grammar', () => {
  it('validates config/labeller.json', () => {
    expect(checkLabeller(labeller, NEEDS)).toEqual([]);
  });

  it('reports a broken grammar', () => {
    const broken = JSON.parse(JSON.stringify(labeller)) as LabellerConfig;
    broken.templates.push({ verb: 'no-such-verb', re: 'frobnicate {object}' });
    broken.templates.push({ verb: 'draw', re: 'draw {amount}|draws {amount} cards' });
    broken.templates.push({ verb: 'draw', re: '{object}{amount}' });
    broken.templates.push({ verb: 'tap', re: 'tap {object}', object: 'it' });
    broken.templates.push({ verb: 'move-counters', re: 'move {object2} to {object}', other: 'it' });
    broken.riders.trail.push({ re: '{rest} thrice', rider: 'times', amount: 0.5 });
    const problems = checkLabeller(broken, NEEDS);
    expect(problems.some((p) => p.includes('"amount" must be a whole number'))).toBe(true);
    expect(problems.some((p) => p.includes('no-such-verb'))).toBe(true);
    expect(problems.some((p) => p.includes('"object" is a phrase'))).toBe(true);
    expect(problems.some((p) => p.includes('"other" is a phrase'))).toBe(true);
    expect(problems.some((p) => p.includes('inside a group'))).toBe(true);
    expect(problems.some((p) => p.includes('need words between'))).toBe(true);
    expect(checkLabeller({ version: 1 })).not.toEqual([]);
  });

  it('reports a broken keyword or token table', () => {
    const broken = JSON.parse(JSON.stringify(labeller)) as LabellerConfig;
    broken.keywordAbilities.push({ keyword: 'Flying', param: 'none', has: true, source: 'X' });
    broken.keywordAbilities.push({
      keyword: 'frobnicate',
      param: 'none',
      text: 'Draw {param} cards.',
      source: 'X',
    });
    broken.keywordAbilities.push({ keyword: 'frob', param: 'cost', source: 'X' } as never);
    broken.tokenAbilities.push({ token: 'treasure', text: 'Draw a card.', source: 'X' });
    const problems = checkLabeller(broken, NEEDS);
    const n = broken.keywordAbilities.length;
    expect(problems).toEqual([
      `keywordAbilities[${n - 3}]: "keyword" must be the keyword in lower case`,
      `keywordAbilities[${n - 2}]: "{param}" needs a "param"`,
      `keywordAbilities[${n - 1}]: give exactly one of "text", "has", and "none"`,
      `tokenAbilities[${broken.tokenAbilities.length - 1}]: "token" must be the token's name, capitalized`,
    ]);
  });
});

describe('keywords from the table and the ways of milling: records', () => {
  const readFixture = (name: string) => cardEffects(LABEL_CARD[name]!, GRAMMAR);
  const keywordLines = (name: string) =>
    readFixture(name).abilities.flatMap((a) => a.keywordAbilities ?? []);
  const lines = (name: string) =>
    readFixture(name).abilities.flatMap((a) => a.sentences.map(sentence));
  const madeUp = (text: string) =>
    cardEffects(
      { ...effectsCard('Arcbound Bruiser'), name: 'Mill Test', text, keywords: [] },
      GRAMMAR,
    ).abilities.flatMap((a) => a.sentences.map(sentence));

  it('reads legendary, nonbasic, and desert landwalk as keywords the card has', () => {
    // "Legendary landwalk", "Nonbasic landwalk", "Desertwalk": can't be blocked as long as
    // defending player controls such a land.
    for (const [name, kw] of [
      ['Ayumi, the Last Visitor', 'legendary landwalk'],
      ['Dryad Sophisticate', 'nonbasic landwalk'],
      ['Hazezon, Shaper of Sand', 'desertwalk'],
    ] as const) {
      const [k] = keywordLines(name);
      expect(k!.keyword).toBe(kw);
      expect(k!.sentences.map(sentence)).toEqual([
        `has-keyword o=self/self/yours kw=${kw} dur=while`,
      ]);
    }
  });

  it('reads a reinforce X line as the keyword, X counters on a creature', () => {
    // "Reinforce X—{X}{W}{W} ({X}{W}{W}, Discard this card: Put X +1/+1 counters on target
    // creature.)"
    const e = readFixture('Swell of Courage');
    const [k] = e.abilities.flatMap((a) => a.keywordAbilities ?? []);
    expect(k!.keyword).toBe('reinforce');
    expect(k!.cost!.text).toBe('{X}{W}{W}, Discard ~');
    expect(k!.sentences.map(sentence)).toEqual([
      'put-counters o=creature/target/any who=you n=X c=+1/+1',
    ]);
    expect(fullyRead(e)).toBe(true);
  });

  it('exiles a recover card from the graveyard, where the trigger finds it', () => {
    // "If you do, return this card from your graveyard to your hand. Otherwise, exile this card."
    const [k] = keywordLines('Grim Harvest');
    expect(k!.sentences.map(sentence)).toEqual([
      'pay who=you m={2}{B} opt d=mana',
      'return-from-graveyard o=card-in-graveyard/self/yours to=hand',
      'exile o=card-in-graveyard/self/yours',
    ]);
    // "Return this card from your graveyard to the battlefield. You may put an Aura card ... If you
    // don't, exile this creature.": the "if you don't" is the Aura's, so the creature is exiled.
    expect(lines('Evershrike').at(-1)).toBe('exile o=self/self/yours');
  });

  it('reads cards revealed until a land turns up and put into the graveyard as mill', () => {
    // "target player reveals cards from the top of their library until they reveal a land card,
    // then puts those cards into their graveyard."
    expect(lines('Balustrade Spy')).toEqual([
      'reveal o=card-in-library/chosen/any who=target-player + mill o=card-in-library/referenced/any who=target-player',
    ]);
    // "That player puts all cards revealed this way into their graveyard.": the target opponent.
    expect(lines('Mind Funeral')[1]).toBe(
      'mill o=card-in-library/each/opponent who=target-opponent',
    );
  });

  it('reads the older wording of mill', () => {
    expect(
      madeUp(
        "Put the top five cards of target player's library into that player's graveyard.\nTarget player puts the top card of their library into their graveyard.\nPut the top two cards of your library into your graveyard.",
      ),
    ).toEqual(['mill who=target-player n=5', 'mill who=target-player n=1', 'mill who=you n=2']);
  });

  it('reads rad counters as counters a player gets', () => {
    // "When this creature dies, each opponent gets a number of rad counters equal to its power."
    expect(lines('Feral Ghoul').at(-1)).toBe('put-counters who=each-opponent n=text c=rad');
  });
});

describe('reader gaps: back references, possessives, and keyword actions', () => {
  const all = (name: string) => {
    const e = cardEffects(LABEL_CARD[name]!, GRAMMAR);
    return e.abilities.flatMap((a) => [
      ...a.sentences,
      ...(a.keywordAbilities ?? []).flatMap((k) => k.sentences),
    ]);
  };
  const recs = (name: string) => all(name).flatMap((s) => s.effects);

  it('reads "the first creature" as what the trigger named first', () => {
    // "Whenever enchanted creature blocks or becomes blocked by a creature with toughness 3 or
    // less, ... put a +1/+1 counter on the first creature."
    const put = recs('Infinite Authority').find((r) => r.verb === 'put-counters')!;
    expect(put.object).toMatchObject({ kind: 'creature', select: 'referenced', limits: [] });
    expect(put.object!.ref?.rule).toBe('trigger');
    // "If you do, the first creature assigns no combat damage this turn.": enchanted creature.
    const no = recs('Laccolith Rig').find((r) => r.verb === 'restrict')!;
    expect(no.object!.ref?.rule).toBe('trigger');
  });

  it('names where moved counters come from by the possessive, as it last existed', () => {
    // Modular: "When it dies, you may put its +1/+1 counters on target artifact creature."
    const mod = recs('Arcbound Worker').find((r) => r.verb === 'move-counters')!;
    expect(mod.other).toMatchObject({ kind: 'self', select: 'self' });
    expect(mod.object).toMatchObject({ kind: 'creature', select: 'target' });
    // "When this creature leaves the battlefield, put its counters on target creature you control."
    expect(recs('Broodguard Elite').find((r) => r.verb === 'move-counters')!.other).toMatchObject({
      kind: 'self',
    });
    // "Whenever another creature you control dies, if it had counters on it, put its counters on
    // this creature.": the creature that died, onto the card.
    const wasp = recs('Buzzard-Wasp Colony').find((r) => r.verb === 'move-counters')!;
    expect(wasp.other).toMatchObject({ kind: 'creature', select: 'referenced', whose: 'yours' });
    expect(wasp.object).toMatchObject({ kind: 'self' });
  });

  it('reads a type or color of your choice as what the permanent becomes', () => {
    // "{1}: This creature becomes the creature type of your choice until end of turn."
    const mist = recs('Mistform Dreamer').find((r) => r.verb === 'become-type')!;
    expect(mist.becomes).toMatchObject({ types: [], subtypes: ['chosen'] });
    // "{T}: Target land becomes the basic land type of your choice until end of turn."
    expect(recs('Dream Thrush').find((r) => r.verb === 'become-type')!.becomes).toMatchObject({
      types: [],
      subtypes: ['chosen'],
    });
    // "This creature is the chosen type in addition to its other types."
    const mimic = recs('Metallic Mimic').find((r) => r.verb === 'become-type')!;
    expect(mimic.becomes?.subtypes).toEqual(['chosen']);
    expect(mimic.detail).toBe('add-types');
    // "This creature is the chosen color.": the color chosen, as "the color of your choice".
    expect(recs('Alloy Golem').find((r) => r.verb === 'become-type')!.colors).toEqual(['chosen']);
  });

  it("reads echo's and cumulative upkeep's price as the act that keeps the card", () => {
    const unless = (name: string) =>
      recs(name).find((r) => r.verb === 'sacrifice' && r.keyword)!.conditions![0]!;
    // "Echo {1}{G}": sacrifice it unless you pay {1}{G}.
    expect(unless('Acridian').action).toMatchObject({ verb: 'pay', who: 'you' });
    expect(unless('Acridian').action!.mana?.symbols).toEqual(['{1}{G}']);
    // "Cumulative upkeep—Put a -1/-1 counter on this creature."
    expect(unless('Aboroth').action).toMatchObject({ verb: 'put-counters', who: 'you' });
    // "Cumulative upkeep—Sacrifice a land."
    expect(unless('Polar Kraken').action).toMatchObject({ verb: 'sacrifice', who: 'you' });
    // "Cumulative upkeep—An opponent gains 1 life.": still your price.
    expect(unless('Wall of Shards').text).toBe(
      'you have an opponent gain 1 life for each age counter on it',
    );
  });

  it('reads restricted mana and a spell paid for only one way', () => {
    // "{T}: Add {U}. Spend this mana only to cast an enchantment spell, unlock a door, or turn a
    // permanent face up.": the restriction rides on the mana.
    const peeper = all('Creeping Peeper');
    expect(peeper.every((s) => s.unread === undefined)).toBe(true);
    expect(recs('Creeping Peeper')[0]!.riders?.map((x) => x.kind)).toEqual(['spend-only']);
    // "Spend only mana produced by basic lands to cast this spell.": a rule of its cost.
    expect(all('Imperiosaur').map((s) => s.notes?.map((n) => n.kind))).toEqual([['cost-rule']]);
    // "Spend only colored mana on X. No more than one mana of each color may be spent this way."
    expect(all('Emblazoned Golem').flatMap((s) => s.notes?.map((n) => n.kind) ?? [])).toEqual([
      'cost-rule',
      'cost-rule',
    ]);
    // "You may cast it this turn, and mana of any type can be spent to cast that spell."
    const daredevil = recs('Dire Fleet Daredevil');
    expect(daredevil.find((r) => r.detail === 'any-mana')).toMatchObject({ verb: 'restrict' });
    // "Mana of any type can be spent to cast a spell this way."
    expect(recs('Gonti, Night Minister').some((r) => r.detail === 'any-mana')).toBe(true);
  });

  it('follows a card you cast to your side, and a card not cast stays where it was', () => {
    // "Exile ... from target opponent's library. You may cast that card ... If you cast a
    // creature spell this way, it gains haste": the spell is yours.
    const haste = recs('Strago and Relm').find((r) => r.verb === 'grant-keyword');
    expect(haste?.object).toMatchObject({ select: 'referenced', whose: 'yours' });
    // "if you haven't cast the card, return it to its owner's hand": the card still in exile.
    const back = recs('Psychic Theft').find((r) => r.verb === 'put-into-hand');
    expect(back?.object?.whose).toBe('any');
    // "If you don't cast it this way, you may cast it this turn": the opponent's card.
    const later = recs('Rashmi and Ragavan').find((r) => r.verb === 'play-from-zone');
    expect(later?.object?.whose).toBe('opponent');
    // "each opponent exiles a card from their hand and may play that card": "may" keeps the subject.
    const play = recs('Lightstall Inquisitor').find((r) => r.verb === 'play-from-zone');
    expect(play?.who).toBe('each-opponent');
  });

  it('reads "the same" and a bare granted keyword inside a granted ability', () => {
    // 'Equipped creature has "{T}: This creature deals 1 damage to target player or
    // planeswalker. If this creature is a Wizard, it deals 2 damage instead."'
    const wand = recs("Sorcerer's Wand")[0]!.granted![0]!.sentences.flatMap((s) => s.effects);
    expect(wand.map((r) => `${r.verb} ${r.amount?.value}`)).toEqual(['damage 1', 'damage 2']);
    // "Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana
    // cost.": the ability is the keyword's, its mana said by the cost rule.
    const scavenge = recs('Varolz, the Scar-Striped')[0]!.granted?.[0];
    expect(scavenge?.shape).toBe('activated');
    expect(scavenge?.cost?.text).toBe('Exile ~ from your graveyard');
    expect(scavenge?.sentences[0]!.effects[0]).toMatchObject({
      verb: 'put-counters',
      counter: '+1/+1',
    });
  });

  it('reads a delayed trigger for this combat and "either of" one of a group', () => {
    // "Whenever that creature deals combat damage to a player this combat, this creature
    // becomes prepared."
    const prepared = recs('Stensian Sanguinist // Exsanguinate').find((r) => r.verb === 'prepare');
    expect(prepared?.riders?.map((x) => x.kind)).toEqual(['delayed']);
    // "Whenever either of those creatures deals combat damage to a player this combat, put a
    // +1/+1 counter on it.": "it" is the one that dealt it, not the card drawn before.
    const love = recs('Love on the Battlefield').find((r) => r.verb === 'put-counters');
    expect(love?.object).toMatchObject({ kind: 'creature', select: 'referenced' });
    // "Tap up to two target creatures. Put a stun counter on either of them."
    const stun = recs('Wicked Slumber').filter((r) => r.verb === 'put-counters');
    expect(stun.map((r) => r.object?.kind)).toEqual(['creature', 'creature']);
  });

  it("reads an Aura's enchant line as a keyword line, however it names what it enchants", () => {
    // "Enchant Giant you control", "Enchant creature, land, or planeswalker", "Enchant opponent".
    for (const name of ["Giant's Grasp", 'Imprisoned in the Moon', 'Overencumbered']) {
      const first = cardEffects(LABEL_CARD[name]!, GRAMMAR).abilities[0]!;
      expect(first.shape).toBe('keyword');
      expect(first.sentences).toEqual([]);
    }
  });

  it('reads damage prevented to and by one object as two records', () => {
    // "Prevent all combat damage that would be dealt to and dealt by that creature this turn."
    const maze = recs('Maze of Ith').filter((r) => r.verb === 'prevent-damage');
    expect(maze.map((r) => [r.object?.text, r.source?.text])).toEqual([
      ['that creature', undefined],
      [undefined, 'that creature'],
    ]);
  });
});
