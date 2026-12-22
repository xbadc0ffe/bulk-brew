import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import {
  cardEffects,
  type EffectRecord,
  type RefAt,
  type SentenceEffects,
} from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import type { EffectObject } from '../src/labeller/phrases.ts';
import type { CardRecord } from '../src/types.ts';
import { EFFECTS_CARD } from './effects-cards.ts';
import { REFERENCE_CARD } from './references-cards.ts';

const GRAMMAR = compileGrammar(
  labeller as unknown as LabellerConfig,
  cardNeeds as unknown as CardNeedsConfig,
);

function at(a: RefAt | undefined): string {
  if (!a) return '';
  return a.ability !== undefined
    ? `@${a.ability}:${a.sentence}.${a.effect}`
    : `@${a.sentence}.${a.effect}`;
}

function obj(o: EffectObject): string {
  let s = `${o.kind}/${o.select}/${o.whose}`;
  if (o.upTo) s += '/up-to';
  if (o.count) s += `/n=${o.count.value ?? 'text'}`;
  if (o.ref) s += ` ref=${o.ref.rule}${at(o.ref.at)}${o.ref.part ? `:${o.ref.part}` : ''}`;
  return s;
}

/** A record with what the reference step decides: objects, players, and amounts it points at. */
function summary(r: EffectRecord): string {
  const out = [r.verb];
  if (r.object) out.push(`o=${obj(r.object)}`);
  if (r.other) out.push(`other=${obj(r.other)}`);
  if (r.source?.ref) out.push(`src=${obj(r.source)}`);
  if (r.who)
    out.push(
      `who=${r.who}${r.whoRef ? `/${r.whoRef.whose} ref=${r.whoRef.rule}${at(r.whoRef.at)}` : ''}`,
    );
  if (r.amount?.of) out.push(`n=${r.amount.stat ?? '?'}(of ${obj(r.amount.of)})`);
  if (r.to) out.push(`to=${r.to}`);
  if (r.granted) out.push(`{${r.granted.flatMap((g) => g.sentences.map(sentence)).join(' | ')}}`);
  return out.join(' ');
}

function sentence(s: SentenceEffects): string {
  if (s.unread !== undefined) return 'UNREAD';
  return [...s.effects.map(summary), ...(s.notes ?? []).map((n) => `note:${n.kind}`)].join(' + ');
}

function card(name: string): CardRecord {
  const c = REFERENCE_CARD[name] ?? EFFECTS_CARD[name];
  if (!c) throw new Error(`no fixture "${name}"`);
  return c;
}

function read(name: string): string[] {
  return cardEffects(card(name), GRAMMAR).abilities.flatMap((a) => a.sentences.map(sentence));
}

// Written from each card's text and the rules in labeller/references.ts before
// the reference step was run on them. "@s.e" is a record in the same ability
// (sentence and effect index), "@a:s.e" one in another ability.
const EXPECTED: Record<string, string[]> = {
  // previous: the nearest earlier object in the ability, a zone move kept.
  'Swords to Plowshares': [
    'exile o=creature/target/any',
    'gain-life who=controller/any ref=previous@0.0 n=power(of card-in-exile/referenced/any ref=clause)',
  ],
  'Beast Within': [
    'destroy o=permanent/target/any',
    'create-token who=controller/any ref=previous@0.0',
  ],
  'Swan Song': ['counter o=spell/target/any', 'create-token who=controller/any ref=previous@0.0'],
  'Path to Exile': [
    'exile o=creature/target/any',
    'search o=card-in-library/chosen/any who=controller/any ref=previous@0.0 + land-to-battlefield o=card-in-library/referenced/any ref=previous@1.0 who=controller/any ref=previous@0.0 to=battlefield + shuffle who=controller/any ref=previous@0.0',
  ],
  "Assassin's Trophy": [
    'destroy o=permanent/target/opponent',
    'search o=card-in-library/chosen/opponent who=controller/opponent ref=previous@0.0 + land-to-battlefield o=card-in-library/referenced/opponent ref=previous@1.0 who=controller/opponent ref=previous@0.0 to=battlefield + shuffle who=controller/opponent ref=previous@0.0',
  ],
  Ephemerate: [
    'exile o=creature/target/yours + put-onto-battlefield o=card-in-exile/referenced/yours ref=previous@0.0 to=battlefield',
  ],
  "Conjurer's Closet": [
    'exile o=creature/target/yours + put-onto-battlefield o=card-in-exile/referenced/yours ref=previous@0.0 to=battlefield',
  ],
  'Vampiric Tutor': [
    'search o=card-in-library/chosen/yours who=you + arrange o=card-in-library/referenced/yours ref=previous@0.0 + shuffle',
    'lose-life who=you',
  ],
  Reanimate: [
    'return-from-graveyard o=card-in-graveyard/target/any who=you to=battlefield',
    'lose-life who=you n=mana value(of creature/referenced/yours ref=previous@0.0)',
  ],
  'Admiral Brass, Unsinkable': [
    'mill who=you',
    'return-from-graveyard o=card-in-graveyard/target/yours to=battlefield',
    'set-stats o=creature/referenced/yours ref=previous@0.0',
    'grant-keyword o=creature/referenced/yours ref=previous@1.0',
  ],
  "Can't Stay Away": [
    'return-from-graveyard o=card-in-graveyard/target/yours to=battlefield',
    'grant-ability o=creature/referenced/yours ref=previous@0.0 {exile o=self/self/yours ref=condition}',
  ],
  'Carrier Thrall': [
    'create-token who=you',
    'grant-ability o=creature/referenced/yours ref=previous@0.0 {add-mana who=you}',
  ],
  'Cabaretti Confluence': [
    'note:choose-modes',
    'create-token who=you',
    'grant-keyword o=creature/referenced/yours ref=previous@0.0',
    'sacrifice o=creature/referenced/yours ref=previous@1.0 who=you',
    'exile o=permanent/target/any',
    'pump o=creature/each/any + grant-keyword o=creature/each/any',
  ],
  'Conductive Machete': [
    'manifest who=you + attach o=self/self/yours other=creature/referenced/yours ref=previous@0.0',
    'pump o=creature/attached/any',
  ],
  'Decision Paralysis': [
    'tap o=creature/target/any/up-to/n=2',
    'freeze o=creature/referenced/any ref=previous@0.0',
  ],
  'Dead Ringers': [
    'destroy o=creature/target/any/n=2',
    'restrict o=creature/referenced/any ref=previous@0.0',
  ],
  'Snuff Out': [
    'alternative-cost',
    'destroy o=creature/target/any',
    'restrict o=creature/referenced/any ref=previous@0.0',
  ],
  'Dripping Dead': [
    'restrict o=self/self/yours',
    'destroy o=creature/referenced/any ref=trigger',
    'restrict o=creature/referenced/any ref=previous@0.0',
  ],
  "Nature's Panoply": [
    'cost-change o=self/self/yours',
    'choose o=creature/target/any/up-to who=you',
    'put-counters o=creature/referenced/any ref=previous@0.0 who=you',
  ],
  'Out Cold': [
    'restrict o=self/self/yours',
    'tap o=creature/target/any/up-to/n=2 + put-counters o=creature/referenced/any ref=previous@0.0 who=you',
    'create-token who=you',
  ],
  'Cosmium Confluence': [
    'note:choose-modes',
    'search o=card-in-library/chosen/yours who=you + land-to-battlefield o=card-in-library/referenced/yours ref=previous@0.0 who=you to=battlefield + shuffle who=you',
    'put-counters o=land/chosen/yours who=you',
    'become-type o=land/referenced/yours ref=previous@0.0',
    'note:still-land',
    'destroy o=enchantment/target/any',
  ],
  // previous, "that player": the nearest earlier player other than you.
  Thoughtseize: [
    'reveal o=card-in-hand/each/any who=target-player',
    'choose o=card-in-hand/chosen/any ref=previous@0.0:some who=you',
    'discard o=card-in-hand/referenced/any ref=previous@1.0 who=that-player/any ref=previous@0.0',
    'lose-life who=you',
  ],
  'Immersturm Skullcairn': [
    'enters-tapped o=self/self/yours',
    'add-mana who=you',
    'damage o=player/target/any src=self/self/yours ref=self',
    'discard who=that-player/any ref=previous@0.0',
    'note:sorcery-speed',
  ],
  "Ozai's Cruelty": ['damage o=player/target/any', 'discard who=that-player/any ref=previous@0.0'],
  'Compelling Deterrence': [
    'bounce o=permanent/target/any to=hand',
    'discard who=that-player/any ref=previous@0.0',
  ],
  // previous, owners: "its owner" keeps the referent's side.
  'Funeral Pyre': [
    'exile o=card-in-graveyard/target/any',
    'create-token who=owner/any ref=previous@0.0',
  ],
  'Living Library': [
    'choose o=permanent/target/opponent who=you',
    'tuck o=permanent/referenced/opponent ref=previous@0.0 who=owner/opponent ref=previous@0.0',
  ],
  Deglamer: [
    'choose o=permanent/target/any who=you',
    'tuck o=permanent/referenced/any ref=previous@0.0 who=owner/any ref=previous@0.0',
  ],
  // previous, parts of a group: "one of them", "from among them", "the rest", "the other".
  Cultivate: [
    'search o=card-in-library/chosen/yours/up-to/n=2 who=you + reveal o=card-in-library/referenced/yours ref=previous@0.0 who=you + land-to-battlefield o=card-in-library/referenced/yours ref=previous@0.1:one who=you to=battlefield + put-into-hand o=card-in-library/referenced/yours ref=previous@0.1:rest to=hand + shuffle who=you',
  ],
  'Fact or Fiction': [
    'reveal o=card-in-library/each/yours/n=5 who=you',
    'choose o=card-in-library/referenced/yours ref=previous@0.0 who=opponent',
    'put-into-hand o=card-in-library/chosen/yours ref=previous@1.0:some who=you to=hand + put-into-graveyard o=card-in-library/referenced/yours ref=previous@1.0:rest to=graveyard',
  ],
  Impulse: [
    'look o=card-in-library/each/yours/n=4 who=you',
    'put-into-hand o=card-in-library/referenced/yours ref=previous@0.0:one who=you to=hand + arrange o=card-in-library/referenced/yours ref=previous@0.0:rest to=library-bottom',
  ],
  'Ancient Stirrings': [
    'look o=card-in-library/each/yours/n=5 who=you',
    'reveal o=card-in-library/chosen/yours ref=previous@0.0:some who=you + put-into-hand o=card-in-library/referenced/yours ref=previous@1.0 who=you to=hand',
    'arrange o=card-in-library/referenced/yours ref=previous@0.0:rest to=library-bottom',
  ],
  'Blanchwood Prowler': [
    'mill who=you',
    'return-from-graveyard o=card-in-graveyard/chosen/yours ref=previous@0.0:some who=you to=hand',
    'put-counters o=self/self/yours who=you',
  ],
  'Wild Magic Surge': [
    'destroy o=permanent/target/opponent',
    'reveal o=card-in-library/chosen/opponent who=controller/opponent ref=previous@0.0',
    'put-onto-battlefield o=card-in-library/referenced/opponent ref=previous@1.0 who=that-player/opponent ref=previous@1.0 to=battlefield + arrange o=card-in-library/referenced/opponent ref=previous@1.0:rest to=library-bottom',
  ],
  // previous, across an ability's continuation: spell paragraphs, modes, die rows.
  Dispatch: ['tap o=creature/target/any', 'exile o=creature/referenced/any ref=previous@0:0.0'],
  'Caravan Vigil': [
    'search o=card-in-library/chosen/yours who=you + reveal o=card-in-library/referenced/yours ref=previous@0.0 who=you + put-into-hand o=card-in-library/referenced/yours ref=previous@0.1 who=you to=hand + shuffle who=you',
    'land-to-battlefield o=card-in-library/referenced/yours ref=previous@0:0.2 who=you to=battlefield',
  ],
  'Common Black Removal': [
    'destroy o=creature/target/any',
    'create-token who=you',
    'create-token who=you',
    'put-counters o=creature/chosen/yours who=you',
    'mill who=controller/any ref=previous@0:0.0 n=power(of creature/referenced/any ref=clause)',
  ],
  'Aberrant Mind Sorcerer': [
    'choose o=card-in-graveyard/target/yours who=you + random who=you',
    'tuck o=card-in-graveyard/referenced/yours ref=previous@0:0.0 to=library-top',
    'return-from-graveyard o=card-in-graveyard/referenced/yours ref=previous@0:0.0 to=hand',
  ],
  // condition: the record's own condition names the object or player.
  Frostwielder: ['exile o=creature/referenced/any ref=condition', 'damage o=any/target/any'],
  'Plague Drone': ['lose-life who=that-player/opponent ref=condition'],
  // clause: named earlier in the same clause.
  'Basalt Golem': [
    'restrict o=self/self/yours other=creature/each/any',
    'force-sacrifice o=creature/referenced/any ref=clause who=controller/any ref=trigger',
    'create-token who=that-player/any ref=previous@0.0',
  ],
  'Cut the Tethers': ['bounce o=creature/referenced/any ref=clause to=hand'],
  // trigger: what the trigger event names, its subject first; zones the event moved.
  Rancor: [
    'pump o=creature/attached/any + grant-keyword o=creature/attached/any',
    'return-from-graveyard o=card-in-graveyard/self/yours ref=trigger to=hand',
  ],
  'Demonic Vigor': [
    'pump o=creature/attached/any',
    'return-from-graveyard o=card-in-graveyard/referenced/any ref=trigger to=hand',
  ],
  'Promise of Tomorrow': [
    'exile o=card-in-graveyard/referenced/yours ref=trigger',
    'sacrifice o=self/self/yours who=you + put-onto-battlefield o=card-in-exile/each/yours ref=linked@0:0.0 to=battlefield',
  ],
  'Good-Fortune Unicorn': ['put-counters o=creature/referenced/yours ref=trigger who=you'],
  'Juniper Order Ranger': [
    'put-counters o=creature/referenced/yours ref=trigger who=you + put-counters o=self/self/yours',
  ],
  'Archmage of Echoes': ['copy o=spell/referenced/yours ref=trigger'],
  'Spider-Slayer, Hatred Honed': [
    'destroy o=creature/referenced/any ref=trigger',
    'create-token who=you',
  ],
  'Acolyte of the Inferno': [
    'damage o=creature/referenced/any ref=trigger src=self/self/yours ref=trigger',
  ],
  "Mangara's Equity": [
    'choose who=you',
    'sacrifice o=self/self/yours who=you',
    'damage o=creature/referenced/any ref=trigger',
  ],
  'Hypnotic Specter': ['discard who=that-player/opponent ref=trigger'],
  'Forced Fruition': ['draw who=that-player/opponent ref=trigger'],
  'Massacre Wurm': [
    'shrink o=creature/each/opponent',
    'lose-life who=that-player/opponent ref=trigger',
  ],
  'Blood Clock': ['bounce o=permanent/chosen/any who=that-player/any ref=trigger to=hand'],
  'Power Taint': ['lose-life who=that-player/any ref=trigger'],
  'Death Charmer': ['lose-life who=controller/any ref=trigger'],
  // linked: "the exiled card" points at the ability of the same card that exiles (rule 607).
  'Isochron Scepter': [
    'exile o=card-in-hand/chosen/yours',
    'copy o=card-in-exile/referenced/yours ref=linked@0:0.0',
    'cast-free o=card-in-exile/referenced/yours ref=previous@0.0 who=you',
  ],
  'Oblivion Ring': [
    'exile o=permanent/target/any',
    'put-onto-battlefield o=card-in-exile/referenced/any ref=linked@0:0.0 to=battlefield',
  ],
  // self: a bare "it" in an activated or static ability with nothing else to point at.
  'Barbarian Lunatic': ['damage o=creature/target/any src=self/self/yours ref=self'],
  // unresolved: no rule applies with confidence.
  'Archivist of Gondor': ['monarch who=you', 'draw who=that-player/any ref=unresolved'],
};

describe('reference step', () => {
  it('has at least 40 cards and a fixture for each', () => {
    expect(Object.keys(EXPECTED).length).toBeGreaterThanOrEqual(40);
    for (const name of Object.keys(EXPECTED)) expect(() => card(name), name).not.toThrow();
    for (const name of Object.keys(REFERENCE_CARD)) expect(EXPECTED[name], name).toBeDefined();
  });

  for (const [name, want] of Object.entries(EXPECTED))
    it(`resolves ${name}`, () => {
      expect(read(name)).toEqual(want);
    });
});
