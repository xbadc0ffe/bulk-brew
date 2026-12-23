// The card labeller's reference step. Once every ability of a card is read
// into effect records (labeller/effects.ts), each reference in them is
// resolved here, apart from reading: a pronoun ("it", "them", "itself"), a
// demonstrative ("that card", "those creatures", "the token", "the copy"), a
// part of a group ("one of them", "a card from among them", "one pile", "the
// rest", "the other"), a set another record made ("cards milled this way",
// "the exiled card"), the object of a stat ("its power"), and a player named
// by reference ("that player", "they", "its controller", "its owner"), as the
// player who acts or as an object ("deals 2 damage to that player").
//
// Each reference is resolved by the first of these rules that applies with
// confidence, in this order:
//
//   1. condition: the record's own leading condition or delayed trigger names
//      it ("If a creature dealt damage by ~ this turn would die, exile it
//      instead"; "If an opponent would gain life, that player loses that much
//      life"; "Whenever a creature you control enters this turn, put a +1/+1
//      counter on it"; "As long as ~ is paired with another creature, each of
//      those creatures"). An object a player acts on in the condition ("If you
//      cast a creature spell this way, it gains haste") is named in passing:
//      only a demonstrative may take it. A condition after its clause names
//      nothing the clause points at. A "would" condition read into an event
//      names its source and object; when the event's object is a reference
//      resolved itself ("If that creature would die, exile it"), the
//      reference shares its answer. The event's own references are resolved
//      by the rules after this one.
//   2. clause: a pronoun names what its own clause named before it: the
//      possessor of the subject ("that creature's controller sacrifices it",
//      "Its controller gains life equal to its power"), the source for a
//      stat or "itself" ("Each creature deals damage to itself"), the source
//      for a possessor ("Each creature deals 1 damage to its controller"),
//      the object for a stat. What a leading "for each" counts is named by
//      "it" or by a demonstrative ("For each Spirit, return it"; "For each
//      of them, create a token that's a copy of that creature"). A controller
//      or owner whose object is named outright ("enchanted creature's
//      controller") is read by this rule too.
//   3. previous: the nearest earlier record of the ability with something that
//      fits the reference's noun, number, and side: an object it acted on
//      (where that record moved it), a token, copy, or face-down creature it
//      made, cards it milled, discarded, or drew, the card an "until" found
//      and the cards revealed on the way; for a player, a player it named
//      other than you, outright or in passing ("target player's library").
//      Objects named together in one record ("an Island card and a Swamp
//      card") are also one group, which a set or a plural takes first. A
//      spell's paragraphs, a mode's header, and the roll before a die table
//      are earlier records of the same ability. Two fitting objects in one
//      record (the card itself aside), or an unread sentence on the way back,
//      leave the reference unresolved. "They" and "them" are a group of
//      objects or a player, whichever is nearer, and always objects for a
//      verb that acts only on objects ("put them onto the battlefield",
//      "separates them into two piles"); a tie leaves them unresolved.
//      "Each of those Vampires" is plural, and a record that picks one for
//      each of several ("choose a nonland card from it for each card
//      discarded this way") fits a plural too.
//   3b. cost: what the ability's cost (or a spell's additional cost)
//      sacrificed, exiled, tapped, or discarded ("Sacrifice a creature: ...
//      the sacrificed creature's power"), named under rule "cost".
//   4. trigger: what the trigger event names, its subject first; a
//      demonstrative never means the card itself. Then the subject of the
//      ability's intervening "if" (rule name "condition"). A mode reads the
//      trigger, condition, and cost of the header it hangs from. When the
//      trigger or condition names the card itself and nothing else fits, a
//      bare "it" is the card. "The first creature" is read by this rule
//      alone: what the trigger named first, its subject (Infinite Authority).
//   5. linked: "the exiled card", "cards exiled with ~", "the chosen
//      creature", "the chosen player" in one ability point at the one other
//      ability of the card that exiles or chooses (Comprehensive Rules 607);
//      "the token" at the one other ability that creates a token; "that
//      player" at the one other ability that targets a player.
//   6. self: a bare "it" or "itself" in an activated or static ability (a
//      granted one included, where it is the object that has the ability)
//      with nothing else to point at.
//
// Otherwise the reference is left "unresolved": it keeps its own words'
// reading and says so; it is never given a guessed referent. A reference to
// something unresolved is unresolved too.
//
// A part takes from a whole group: "one of them" and "a card from among them"
// from the nearest earlier group, "the rest" and "the other" from the nearest
// group that is not itself a part ("Put the chosen cards into your hand and
// the rest on the bottom": the rest of the revealed cards). A set with words
// of its own ("all land cards revealed this way") and the cards an "until"
// found are parts too.
//
// A resolved object takes its referent's kind, types, side, and limits, in
// the zone the referent is in by then: "Exile target creature, then return
// it" returns a card in exile; "When ~ dies, return it" returns a card in a
// graveyard. A destroyed or sacrificed permanent is a card in a graveyard only
// to "that card"; "it" still names the permanent ("It can't be regenerated").
// A stat, a source, a count, or a possessor reads a permanent that left as it
// last existed ("When ~ dies, it deals damage equal to its power"); what acts
// on it next reads it where it is ("its owner may cast it": the exiled card).
// An Aura goes to the graveyard with its creature ("When enchanted creature
// dies, return this card"). In a spell, "defending player" may be the caster.
// A record that replaces another ("instead", "otherwise", "if you don't")
// sees the referent as it was before the record it replaces. A player's side
// follows its referent: an opponent's creature's controller is an opponent.
// Pure and deterministic: no DOM, Node, or network.

import type {
  AbilityEffects,
  EffectCondition,
  EffectRecord,
  GrantedAbility,
  SentenceEffects,
} from './effects.ts';
import type { Grammar, Whose } from './grammar.ts';
import {
  parseObject,
  parseObjects,
  parsePlayer,
  possessor,
  type EffectObject,
  type ObjectRef,
  type PlayerRef,
  type RefAt,
  type RefRule,
  type TokenSpec,
} from './phrases.ts';
import type { AbilityShape, TextPart } from './structure.ts';

/** `who` values that name a player by reference. */
export const REFERENCE_WHO = new Set(['that-player', 'controller', 'owner', 'chosen-player']);

/** Card-in-zone objects whose side is the acting player's, when that player is a reference. */
export const ACTOR_ZONED = new WeakSet<EffectObject>();

/**
 * Records whose `who` is named in their own clause, not carried over from the
 * clause before: as the clause's subject ("Its controller sacrifices it") or
 * elsewhere in it ("into its owner's hand").
 */
export const WHO_HERE = new WeakMap<EffectRecord, 'subject' | 'other'>();

// ---------------------------------------------------------------- mentions

type Part = 'one' | 'some' | 'rest';

/** Something a later reference may point at. */
interface Mention {
  at?: RefAt;
  rule: RefRule;
  /** As named, and where it is after the record that named it. */
  named: EffectObject;
  now: EffectObject;
  /** Destroyed, sacrificed, or countered: a card in a graveyard if it went there. */
  dies?: boolean;
  /** Made by the record rather than acted on. */
  made?: 'token' | 'copy' | 'cards' | 'permanent';
  subject?: boolean;
  /** A part of a group: "the rest" skips it. */
  part?: Part;
  /** The record's verb, for "milled this way" and "the chosen card". */
  verb?: string;
  /** One for each of several ("Each opponent chooses a card", "for each Spirit"): either number fits. */
  many?: boolean;
  /** Resolved itself ("if that creature would die, exile it"): the pronoun shares its answer. */
  coref?: boolean;
  /** Chosen over the record's other fitting mentions: the card an "until" found. */
  prefer?: boolean;
  /** The card a clone record makes of itself: what its "except" clauses name (Imposter Mech). */
  clone?: boolean;
  /** Several objects named together, as one: a set or a plural reference takes it over its members. */
  group?: boolean;
  /** Named only in passing ("as long as you control exactly one creature"): a demonstrative may point at it, not a pronoun. */
  weak?: boolean;
  /** A spell the condition says you cast ("if you cast a creature spell this way"): "it" is that spell. */
  cast?: boolean;
  /** One card the condition says you moved "this way" ("when you put a creature card onto the battlefield this way, it fights ~"): "it" is that card. */
  moved?: boolean;
}

interface PlayerMention {
  at?: RefAt;
  rule: RefRule;
  whose: Whose;
  /** Two mentions with the same key are the same player. */
  key: string;
  subject?: boolean;
}

/** One record's mentions, or an unread sentence (a barrier no reference crosses). */
interface Step {
  objects: Mention[];
  players: PlayerMention[];
  barrier?: true;
}

interface Ctx {
  g: Grammar;
  /** Printed text as read: the card's names as "~". */
  norm: (t: string) => string;
  shape: AbilityShape;
  /** The ability's index, or -1 inside a granted ability. */
  ability: number;
  steps: Step[];
  trigger: Step;
  /** The subject of the ability's intervening "if". */
  iff: Step;
  /** The card itself as it stands in this ability (a card in a graveyard after "When ~ dies"). */
  self: EffectObject;
  /**
   * The card itself where the last record that moved it found it: a record that replaces that one
   * ("If you do, return ~ ... to your hand. Otherwise, exile ~") finds it there too.
   */
  selfBefore?: EffectObject;
  /** What the ability's cost (or the spell's additional cost) names: "Sacrifice a creature". */
  cost: Step;
  /** The trigger or intervening "if" names the card ("When ~'s power is 7 or greater, sacrifice it"). */
  selfNamed?: 'trigger' | 'condition';
  all: AbilityEffects[];
  /** Per sentence: an object read once and repeated by a later clause ("it gets +1/+1 and gains flying"). */
  seen: Map<EffectObject, EffectObject>;
}

/** Resolved objects that name a part of a group, directly or through another reference. */
const SUBSET = new WeakSet<EffectObject>();

const SELF: EffectObject = { kind: 'self', whose: 'yours', select: 'self', limits: [], text: '~' };
const CARD_TYPES = new Set([
  'creature',
  'artifact',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
  'instant',
  'sorcery',
  'kindred',
]);
const PERMANENT = new Set([
  'creature',
  'artifact',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
  'permanent',
]);
const NUMBER = 'one|two|three|four|five|six|seven|eight|nine|ten|x|\\d+';
const NUMBER_WORDS = new RegExp(`^(?:${NUMBER})$`, 'i');
const SOME_OF = new RegExp(
  `^(?:${NUMBER}|any number|up to (?:${NUMBER})) of (?:them|those|the)\\b`,
  'i',
);
const PLURAL_NOUN =
  /\b(?:cards|creatures|permanents|lands|artifacts|enchantments|planeswalkers|battles|spells|tokens|instants|sorceries|piles|copies)\b/i;

const isCardish = (o: EffectObject) => o.kind === 'card' || o.kind.startsWith('card-in-');

export function plural(o: EffectObject): boolean {
  const c = o.count;
  if (c)
    return (
      c.value === 'X' ||
      c.text !== undefined ||
      c.each !== undefined ||
      (typeof c.value === 'number' && c.value > 1)
    );
  if (/^(?:them|they|themselves|those|these|each of them|both of them|all of them)\b/i.test(o.text))
    return true;
  // "Either of those creatures" is one of them.
  if (/^either of\b/i.test(o.text)) return false;
  if (/\band\/or\b| and (?:a|an|target|up to|another)\b/i.test(o.text)) return true;
  if (/\beach (?:player|opponent)'s\b/i.test(o.text)) return true;
  // "The top creature card of your graveyard" is one card too.
  if (o.select === 'each') return !/^the (?:top|bottom) (?:[\w-]+ )?card\b/i.test(o.text);
  // "A card with mana value less than the number of lands you control" is one card.
  const own = (o.compare ?? []).reduce((t, c) => t.replace(c.text, ''), o.text);
  return PLURAL_NOUN.test(own);
}

/** An object in a zone: a card there, or a permanent when it is the battlefield. */
/** `control`: whose the object is once it enters ("under your control", "under their control"). */
function inZone(o: EffectObject, zone: string, control: Whose | false): EffectObject {
  // "The top two cards of your library" are not on top of anything once they leave it.
  if (zone !== 'library' && o.limits.some((l) => l === 'top' || l === 'bottom'))
    o = { ...o, limits: o.limits.filter((l) => l !== 'top' && l !== 'bottom') };
  if (zone === 'battlefield') {
    const side = control ? { whose: control } : {};
    if (o.select === 'self' || o.kind === 'self') return { ...o, kind: 'self', ...side };
    if (!isCardish(o)) return { ...o, ...side };
    const { types, ...rest } = o;
    return types?.length === 1
      ? { ...rest, kind: types[0]!, ...side }
      : { ...o, kind: 'permanent', ...side };
  }
  const kind = `card-in-${zone}`;
  if (o.kind === kind) return o;
  if (o.select === 'self' || o.kind === 'self') return { ...o, kind };
  const types = CARD_TYPES.has(o.kind) ? [o.kind] : o.types;
  return { ...o, kind, ...(types?.length ? { types } : {}) };
}

/** Where a record leaves the object it acts on: a zone, "dies" (a graveyard if it went), or nowhere new. */
function zoneAfter(r: EffectRecord): string | undefined {
  if (r.verb === 'exile') return 'exile';
  if (r.to) return r.to.startsWith('library') ? 'library' : r.to;
  if (r.verb === 'discard' || r.verb === 'mill') return 'graveyard';
  if (['destroy', 'sacrifice', 'force-sacrifice', 'counter'].includes(r.verb)) return 'dies';
  return undefined;
}

/** A record that stands in for an earlier one: it sees the referent as it was before that one. */
function replaces(r: EffectRecord): boolean {
  return !!r.riders?.some((x) =>
    ['instead', 'otherwise', 'if-you-dont', 'if-they-dont'].includes(x.kind),
  );
}

function sideOfWho(r: EffectRecord): Whose {
  if (r.whoRef) return r.whoRef.whose;
  const w = r.who ?? '';
  if (w === 'you') return 'yours';
  return /opponent|defending/.test(w) ? 'opponent' : 'any';
}

function tokenObject(tk: TokenSpec, whose: Whose): EffectObject {
  const types = tk.types.filter((x) => x !== 'token');
  const kind = tk.copyOf
    ? PERMANENT.has(tk.copyOf.kind)
      ? tk.copyOf.kind
      : (tk.copyOf.types?.length === 1 && tk.copyOf.types[0]) || 'permanent'
    : types.includes('creature')
      ? 'creature'
      : (types[0] ?? 'permanent');
  return {
    kind,
    whose,
    select: 'referenced',
    ...(tk.count ? { count: tk.count } : {}),
    limits: ['token'],
    text: 'the token',
  };
}

// ---------------------------------------------------------------- reference forms

interface Form {
  kind: 'pronoun' | 'demonstrative' | 'part' | 'set';
  plural?: boolean;
  part?: Part;
  reflexive?: boolean;
  /** Number does not decide: a possessive or a stat's object ("its" may follow a plural), "the chosen cards". */
  loose?: boolean;
  /** A set another record made: "milled this way" (the participle). */
  way?: string;
  /** Another ability's set: "the exiled card", "cards exiled with ~", "the chosen creature". */
  linked?: 'exile' | 'choose';
  /** "The first creature": what the trigger named first, not the nearest. */
  first?: boolean;
}

/** What kind of reference an object is, or undefined when it names its own object. */
function formOf(o: EffectObject, loose: boolean): Form | undefined {
  const t = o.text.toLowerCase();
  const lim = new Set(o.limits);
  if (/^this\b/.test(t) || o.select === 'attached' || lim.has('enchanted') || lim.has('equipped'))
    return undefined;
  // "The cards from their hand" describes a zone's cards; it points at nothing earlier.
  if (
    /^the\b/.test(t) &&
    / (?:from|in) (?:your|their|its owner's|that player's|target player's|an opponent's|a) (?:hand|graveyard|library)\b/.test(
      t,
    )
  )
    return undefined;
  if (/^(?:it|him|her|he|she)$/.test(t)) return { kind: 'pronoun', plural: false, loose };
  if (t === 'itself') return { kind: 'pronoun', plural: false, reflexive: true };
  if (/^(?:them|they)$/.test(t)) return { kind: 'pronoun', plural: true, loose };
  if (t === 'themselves') return { kind: 'pronoun', plural: true, reflexive: true };
  if (/^(?:each|both|all) of them$/.test(t)) return { kind: 'pronoun', plural: true };
  if (/^(?:one|either) of (?:them|those|the)\b/.test(t)) return { kind: 'part', part: 'one' };
  if (SOME_OF.test(t)) return { kind: 'part', part: 'some' };
  if (
    /^the (?:rest|others?|other one)$|^the (?:other|remaining) cards?$/.test(t) ||
    /^the rest of (?:them|those cards|the cards|the revealed cards|the cards revealed this way)$/.test(
      t,
    )
  )
    return { kind: 'part', part: 'rest' };
  if (o.select === 'referenced' && o.kind === 'card' && NUMBER_WORDS.test(t))
    return { kind: 'part', part: t === 'one' ? 'one' : 'some' };
  const way = /\b(put into (?:a|your|their) graveyard|\w+) this way\b/
    .exec(t)?.[1]
    ?.replace(/^put into .*/, 'graveyard');
  if (lim.has('among') || lim.has('pile'))
    return { kind: 'part', part: 'some', ...(way ? { way } : {}) };
  if (lim.has('this-way') && way) return { kind: 'set', way };
  if (lim.has('exiled-with-self')) return { kind: 'set', linked: 'exile' };
  if (o.select !== 'referenced') return undefined;
  if (lim.has('first')) return { kind: 'demonstrative', plural: false, first: true };
  // "Each of those Vampires" is as plural as "those Vampires".
  const pl = /^(?:(?:each|both|all) of )?(?:those|these)\b/.test(t) || plural(o);
  if (lim.has('exiled')) return { kind: 'demonstrative', plural: pl, linked: 'exile' };
  if (lim.has('chosen'))
    return { kind: 'demonstrative', plural: pl, loose: true, linked: 'choose' };
  return { kind: 'demonstrative', plural: pl };
}

/** Whether a demonstrative's noun fits a mention ("that creature" a creature, "that card" a card). */
const castBy = (m: Mention) => m.verb === 'cast-free' || m.verb === 'play-from-zone';

function nounFits(o: EffectObject, m: Mention, f: Form): boolean {
  const t = o.text.toLowerCase();
  if (/\bcop(?:y|ies)\b/.test(t)) return m.made === 'copy';
  if (m.made === 'copy') return false;
  // "The chosen card" names what a choice picked.
  if (f.linked === 'choose' && m.verb !== 'choose' && m.part !== 'some' && m.part !== 'one')
    return false;
  if (o.whose !== 'any' && m.now.whose !== 'any' && o.whose !== m.now.whose) return false;
  if (o.limits.includes('token')) return m.made === 'token' || m.named.limits.includes('token');
  const card = isCardish(o);
  // The card names itself "~"; a demonstrative names something else, or the card once it is a card elsewhere.
  if (m.named.select === 'self' && !(card && isCardish(m.now))) return false;
  if (card) return isCardish(m.named) || isCardish(m.now) || !!m.dies || m.made === 'cards';
  if (m.made === 'cards') return false;
  const kinds = new Set([
    m.named.kind,
    ...(m.named.types ?? []),
    m.now.kind,
    ...(m.now.types ?? []),
  ]);
  // "That spell or ability" names a spell or an ability, not a player or a permanent.
  if (o.kind === 'object')
    return (
      !/\b(?:spell|ability)\b/.test(t) || ['spell', 'ability', 'object'].some((k) => kinds.has(k))
    );
  // "That permanent or player" after "any target".
  // "That player or planeswalker" is not the creature named beside it.
  if (o.kind === 'any')
    return (
      kinds.has('any') ||
      [...kinds].some(
        (k) =>
          PERMANENT.has(k) &&
          (!o.types?.length || o.types.includes(k) || o.types.includes('permanent')),
      )
    );
  // "Cast target instant card ... If that spell would ...": the card cast is the spell.
  if (o.kind === 'spell')
    return kinds.has('spell') || kinds.has('object') || (castBy(m) && isCardish(m.named));
  if (o.kind === 'permanent') return [...kinds].some((k) => PERMANENT.has(k));
  // A card put onto the battlefield whose type the text does not give: "that creature" may name it.
  if (m.now.kind === 'permanent' && !m.now.types?.length && PERMANENT.has(o.kind)) return true;
  if (o.types?.length) return o.types.some((x) => kinds.has(x));
  return kinds.has(o.kind);
}

function fits(f: Form, o: EffectObject, m: Mention): boolean {
  if (m.named.kind === 'player') return false;
  // "If you cast a creature spell this way, it gains haste": the one spell cast, or card moved.
  if ((m.cast || m.moved) && f.kind === 'pronoun' && !f.plural) return m.made !== 'copy';
  // "Cards milled this way", "a creature destroyed this way": what that record acted on, one or more.
  if (m.weak && f.kind !== 'demonstrative') return false;
  // Another ability's set ("cards exiled with ~") is found only by the linked rule.
  if (f.kind === 'set') return f.way ? wayFits(f.way, m) : false;
  if (f.kind === 'part') {
    // "The rest" is the rest of a whole group; "one of them" may take from a part ("exile two of them; choose one of them").
    if (f.part === 'rest' && (m.part === 'one' || m.part === 'some')) return false;
    // "Put all creature cards revealed this way onto the battlefield, then shuffle the rest":
    // a set picked out "this way" is itself a part, and the rest is of the group before it.
    if (f.part === 'rest' && m.named.limits.includes('this-way')) return false;
    if (f.part === 'rest' && restOfChoice(m)) return true;
    if (m.part === 'one' || !(plural(m.named) || m.many)) return false;
    return f.way ? wayFits(f.way, m) : true;
  }
  if (!f.loose && !m.many && f.plural !== undefined && plural(m.named) !== f.plural) return false;
  if (f.kind === 'pronoun') return m.made !== 'copy' && !m.weak;
  return nounFits(o, m, f);
}

/** "Milled this way": the record's verb matches the participle. */
const WAY_VERBS: Record<string, string[]> = {
  milled: ['mill'],
  exiled: ['exile'],
  revealed: ['reveal'],
  discarded: ['discard'],
  sacrificed: ['sacrifice', 'force-sacrifice'],
  destroyed: ['destroy'],
  drawn: ['draw'],
  cast: ['cast-free', 'play-from-zone'],
  // "A creature dealt damage this way".
  damage: ['damage'],
  returned: ['bounce', 'return-from-graveyard', 'put-onto-battlefield', 'put-into-hand'],
  put: ['put-into-graveyard', 'put-onto-battlefield', 'put-into-hand', 'mill'],
  graveyard: [
    'destroy',
    'sacrifice',
    'force-sacrifice',
    'mill',
    'discard',
    'put-into-graveyard',
    'counter',
  ],
};
const wayFits = (way: string, m: Mention) => !!m.verb && (WAY_VERBS[way] ?? []).includes(m.verb);

/** "Choose up to one creature. Destroy the rest.": a choice among permanents leaves every other one. */
const restOfChoice = (m: Mention) =>
  m.verb === 'choose' && !m.part && !isCardish(m.named) && m.named.kind !== 'player';

// ---------------------------------------------------------------- binding

function bind(o: EffectObject, f: Form, state: EffectObject, ref: ObjectRef): EffectObject {
  let out: EffectObject;
  // A selection from a group ("a land card from among them") keeps its own words and takes the group's zone and side.
  if ((f.kind === 'part' && f.part === 'some' && o.select !== 'referenced') || f.kind === 'set') {
    const kind = isCardish(o) && isCardish(state) ? state.kind : o.kind;
    const whose = o.whose === 'any' ? state.whose : o.whose;
    const { ref: _r, ...own } = o;
    out = { ...own, kind, whose, ref };
  } else {
    const { count: _c, upTo: _u, ref: _r, ...rest } = state;
    // "That creature" names a permanent of unknown type: it is a creature.
    const kind =
      ((state.kind === 'permanent' || state.kind === 'object') &&
        PERMANENT.has(o.kind) &&
        !state.types?.length) ||
      (o.kind === 'spell' && isCardish(state))
        ? o.kind
        : state.kind;
    out = {
      ...rest,
      kind,
      ...(o.count && f.kind === 'part' ? { count: o.count } : {}),
      select: state.select === 'self' ? 'self' : 'referenced',
      text: o.text,
      ref,
    };
  }
  // "All land cards revealed this way", "cards of the chosen type revealed this way": a set with its own words is a part of the group.
  const narrower =
    f.kind === 'set' &&
    o.text
      .toLowerCase()
      .replace(/\b\w+ this way$|\bput into (?:a|your|their) graveyard this way$/, '')
      .split(/\s+/)
      .some(
        (w) =>
          w && !/^(?:all|each|the|other|cards?|creatures?|permanents?|tokens?|spells?)$/.test(w),
      );
  if (
    (f.kind === 'part' && f.part !== 'rest') ||
    (f.kind !== 'part' && SUBSET.has(state)) ||
    narrower
  )
    SUBSET.add(out);
  return out;
}

function unresolved(o: EffectObject): EffectObject {
  const { ref: _r, ...own } = o;
  return { ...own, ref: { rule: 'unresolved' } };
}

function localAt(at: RefAt | undefined, ability: number): RefAt | undefined {
  if (!at) return undefined;
  if (at.ability === undefined || at.ability === ability)
    return { sentence: at.sentence, effect: at.effect };
  return at;
}

function refFor(m: Mention, rule: RefRule, f: Form, ctx: Ctx): ObjectRef {
  // Pointing at something unresolved resolves nothing.
  if (m.named.ref?.rule === 'unresolved') return { rule: 'unresolved' };
  const at = localAt(m.at, ctx.ability);
  return { rule, ...(at ? { at } : {}), ...(f.part ? { part: f.part } : {}) };
}

/** Roles that read a permanent as it last existed after it left: its power, its controller, the damage it deals. */
const LAST_KNOWN = new Set<Role>(['amount', 'compared', 'each', 'source', 'possessor']);
/** A referent read as it last existed, to the same referent where it is now (for what acts on it next). */
const CURRENT = new WeakMap<EffectObject, EffectObject>();

/** The referent as this record sees it: before a move it replaces, or as a card in a graveyard after it died. */
function stateOf(o: EffectObject, m: Mention, alt: boolean, role: Role): EffectObject {
  if (alt) return m.named;
  // "When ~ dies, it deals damage equal to its power": the creature as it last was, not the card.
  if (LAST_KNOWN.has(role) && !isCardish(o) && !isCardish(m.named) && isCardish(m.now))
    return m.named;
  if (isCardish(o) && m.dies && !isCardish(m.now)) return inZone(m.now, 'graveyard', false);
  return m.now;
}

// ---------------------------------------------------------------- conditions and triggers

const EVENT_VERB =
  /\b(?:enters|enter|dies|die|attacks|attack|blocks|block|becomes|become|is|are|deals|deal|leaves|leave|casts|cast|draws|draw|gains|gain|loses|lose|discards|discard|sacrifices|sacrifice|activates|activate|plays|play|mills|mill|creates|create|puts|put|cycles|cycle|transforms|transform|explores|explore|crews|crew|exploits|exploit|searches|search|returns|return|taps|tap|untaps|untap|targets|target|would|was|were|has|have|had|pays|pay|died|didn't|doesn't|don't|isn't|wasn't|hasn't|haven't|can't)\b/g;

/** Verbs whose event names what they act on right after them. */
const ACTS_ON =
  /^(?:attacks|attack|blocks|block|casts|cast|discards|discard|sacrifices|sacrifice|activates|activate|plays|play|crews|crew|exploits|exploit|taps|tap|untaps|untap|targets|target)$/;

/** "this creature" in a granted ability is the object that has it. */
const holder = (t: string) =>
  t.replace(
    /\bthis (?:creature|permanent|artifact|land|enchantment|token|Equipment|Aura|Vehicle|spell)\b/gi,
    '~',
  );

/** An event split at its verb: the first verb whose words before it read as a player or an object. */
function splitEvent(
  t: string,
  g: Grammar,
): { subj: string; verb: string; rest: string } | undefined {
  for (const m of t.matchAll(EVENT_VERB)) {
    const subj = t.slice(0, m.index).trim();
    if (!subj) continue;
    if (
      subj === '~' ||
      parsePlayer(subj, g) ||
      objectsIn(subj.replace(/^one or more /, ''), g, 'any').length
    )
      return { subj, verb: m[0], rest: t.slice(m.index + m[0].length) };
  }
  // A verb the list does not know, last: "a creature you control connives".
  const last = /^(.+) (\w+s)$/.exec(t);
  if (last && (parsePlayer(last[1]!, g) || objectsIn(last[1]!, g, 'any').length))
    return { subj: last[1]!, verb: last[2]!, rest: '' };
  return undefined;
}

/** Several objects named together, as one group: "those cards" after "an Island card, a Swamp card, and a Mountain card". */
function union(objs: EffectObject[], or = false): EffectObject {
  const kinds = new Set(objs.map((o) => (o.kind === 'self' ? 'permanent' : o.kind)));
  const whose = new Set(objs.map((o) => o.whose));
  const kind =
    kinds.size === 1
      ? [...kinds][0]!
      : objs.every(isCardish)
        ? 'card'
        : objs.every((o) => PERMANENT.has(o.kind) || o.kind === 'self')
          ? 'permanent'
          : 'object';
  return {
    kind,
    whose: whose.size === 1 ? [...whose][0]! : 'any',
    // "A snow permanent card, a legendary card, or a Saga card" is one card.
    select: or ? 'chosen' : 'each',
    limits: [],
    text: objs.map((o) => o.text).join(or ? ' or ' : ' and '),
  };
}

const NOUN =
  '(?:spell|creature|card|permanent|land|artifact|enchantment|planeswalker|token|battle|ability)';
/** The first run of head nouns; the last of them is the head ("permanent spell" is a spell). */
const HEAD = new RegExp(
  `^(?:a|an|another|one|each|target|the|your|their|its)?\\s*(?:[\\w'/-]+ ){0,5}?((?:${NOUN}s? )*${NOUN})s?\\b`,
  'i',
);

/** An object phrase the parser cannot read whole, by its head noun ("a Faerie or Wizard permanent spell"). */
function byHead(t: string, whose: Whose): EffectObject | undefined {
  const head = HEAD.exec(t);
  if (!head) return undefined;
  const noun = head[1]!.toLowerCase().split(' ').pop()!.replace(/s$/, '');
  const kind = noun === 'token' ? 'permanent' : noun;
  const side: Whose = /\byou (?:control|cast|own)\b/.test(t)
    ? 'yours'
    : /\b(?:an opponent|opponents|you don't)\b/.test(t)
      ? 'opponent'
      : whose;
  return {
    kind,
    whose: side,
    select: 'chosen',
    limits: noun === 'token' ? ['token'] : [],
    text: t,
  };
}

function objectsIn(t: string, g: Grammar, whose: Whose): EffectObject[] {
  const s = t.replace(
    / (?:this turn|during (?:your|each|an opponent's) turn|from anywhere|for mana)$/,
    '',
  );
  const list = parseObjects(s, g);
  if (list) return list;
  const alts = s.split(/,? or (?=a |an |another |target )/);
  if (alts.length > 1) {
    const out = alts.map((a) => parseObject(a, g) ?? byHead(a, whose));
    if (out.every((x) => !!x)) return out as EffectObject[];
  }
  const one = byHead(s, whose);
  return one ? [one] : [];
}

function playerSide(t: string, g: Grammar): { whose: Whose; who: string } | undefined {
  // Players the vocabulary names only as objects' owners: the enchanted player of a Curse.
  if (/^enchanted (?:player|opponent)$/i.test(t))
    return { who: 'enchanted-player', whose: /opponent/.test(t) ? 'opponent' : 'any' };
  if (/^another (?:player|opponent)$/i.test(t))
    return { who: 'player', whose: /opponent/.test(t) ? 'opponent' : 'any' };
  const p = parsePlayer(t, g);
  if (!p) return undefined;
  const whose: Whose =
    p.who === 'you' ? 'yours' : p.of ? (p.of.select === 'self' ? 'yours' : p.of.whose) : p.whose;
  return { whose, who: p.who };
}

const PLAYER_WORDS =
  'an opponent|target opponent|target player|that player|each opponent|enchanted player|a player|defending player';
/** Players named in passing: "target player's library", "creatures target player controls", "under an opponent's control". */
const NAMED_PLAYER = new RegExp(
  `\\b(${PLAYER_WORDS})(?:'s (?:graveyard|hand|library|control)|s' graveyards| controls?\\b)`,
  'gi',
);
function playersNamed(t: string): { who: string; whose: Whose }[] {
  return [...t.matchAll(NAMED_PLAYER)].map((m) => {
    const w = m[1]!.toLowerCase();
    return {
      who: w.replace(/ /g, '-'),
      whose: /opponent|defending/.test(w) ? ('opponent' as const) : ('any' as const),
    };
  });
}

/** What a trigger event names: objects (where the event leaves them), players, and the card itself. */
function readTrigger(
  trigger: string | undefined,
  g: Grammar,
  rule: RefRule = 'trigger',
): { step: Step; self: EffectObject } {
  const step: Step = { objects: [], players: [] };
  let self = SELF;
  if (!trigger) return { step, self };
  const t = holder(trigger.replace(/^(?:when|whenever|at)\s+/i, '')).replace(
    /^you next cast\b/,
    'you cast',
  );
  const addPlayer = (p: { whose: Whose; who: string } | undefined, subject: boolean) => {
    if (p && p.who !== 'you' && !step.players.some((x) => x.key === `t:${p.who}`))
      step.players.push({ rule, whose: p.whose, key: `t:${p.who}`, subject });
  };
  const add = (o: EffectObject, now: EffectObject, subject: boolean) =>
    step.objects.push({ rule, named: o, now, subject });
  // "At the beginning of each player's upkeep", "the upkeep of enchanted creature's controller".
  const begin =
    /^the beginning of (?:the )?(?:next )?(?:upkeep|end step|draw step|combat|precombat main phase|postcombat main phase|main phase|cleanup step)(?: on your turn)? of (?<p>.+)$/i.exec(
      t,
    ) ??
    /^the beginning of (?<p>.+?)(?:'s|s') (?:next |first |second )?(?:\w+ )?(?:upkeep|end step|draw step|turn|combat|main phase)/i.exec(
      t,
    );
  const onTurn =
    /^the beginning of (?:combat|the end step|the upkeep|the draw step|the main phase) on (?<p>.+?)(?:'s|s') turn$/i.exec(
      t,
    );
  if (begin ?? onTurn) {
    const who = (begin ?? onTurn)!.groups!.p!;
    addPlayer(playerSide(who, g), true);
    if (onTurn) return { step, self };
    // "The upkeep of enchanted creature's controller": the creature is named too.
    const of = parsePlayer(who, g)?.of;
    if (of && of.select !== 'self') add(of, of, false);
    return { step, self };
  }
  // "A land enters under an opponent's control", "into an opponent's graveyard": that player is named.
  for (const p of playersNamed(t)) addPlayer(p, false);
  if (/^the beginning of /i.test(t)) return { step, self };
  if (/^you cast ~(?![^\s,])/.test(t)) {
    // "When you cast this spell, copy it": the card is a spell on the stack.
    add(SELF, { ...SELF, kind: 'spell' }, true);
    return { step, self };
  }
  // "One or more +1/+1 counters are put on a creature you control": the creature.
  const counters = /^(?:one or more |an? )?(?:\S+ )?counters? (?:is|are) put on (?<x>.+)$/.exec(t);
  if (counters) {
    for (const o of objectsIn(counters.groups!.x!, g, 'any')) add(o, o, true);
    return { step, self };
  }
  const m = splitEvent(t, g);
  if (!m) return { step, self };
  const { subj, verb, rest } = m;
  // Where the event leaves its subject.
  const zone = /^(?:dies|die|died)$/.test(verb)
    ? 'graveyard'
    : /^(?:is|are) put into (?:a|an|your|their|its owner's|an opponent's) graveyard/.test(
          `${verb}${rest}`,
        )
      ? 'graveyard'
      : /^(?:is|are) (?:exiled\b|put into exile)/.test(`${verb}${rest}`)
        ? 'exile'
        : undefined;
  const player = playerSide(subj, g);
  let caster: Whose = 'any';
  if (player) {
    addPlayer(player, true);
    caster = player.whose;
  } else if (subj === '~') {
    const now = zone ? inZone(SELF, zone, false) : SELF;
    self = now;
    add(SELF, now, true);
  } else {
    // "When enchanted creature dies, return this card": the Aura goes to the graveyard with it.
    if (zone === 'graveyard' && /^enchanted (?!player)/.test(subj))
      self = inZone(SELF, zone, false);
    const objs = objectsIn(subj.replace(/^one or more /, ''), g, 'any');
    for (const o of objs) {
      // Several subjects ("creatures you control and/or creature cards in your graveyard") are one group.
      add(o, zone ? inZone(o, zone, false) : o, objs.length === 1);
    }
    if (objs.length > 1) {
      // "~ or another creature you control enters": one of them; "and/or": all of them.
      const or = / or /.test(subj) && !/\band\b/.test(subj);
      const all = union(
        objs.map((o) => (zone ? inZone(o, zone, false) : o)),
        or,
      );
      step.objects.push({ rule, named: all, now: all, subject: true, group: true });
    }
  }
  // What the event acts on, after its verb.
  const obj =
    /^ (?:combat )?damage to (?<x>.+?)(?:,.*)?$/.exec(rest) ??
    /^(?: or becomes)? blocked by (?<x>.+)$/.exec(rest) ??
    /^ the target of (?<x>.+)$/.exec(rest) ??
    /^ (?:attached to|dealt damage by|enchanted by|equipped by|exiled with|returned to [\w' ]+ by) (?<x>.+)$/.exec(
      rest,
    ) ??
    (ACTS_ON.test(verb) ? /^ (?<x>.+)$/.exec(rest) : null);
  const x = obj?.groups?.x;
  // "Whenever a creature you control deals combat damage to a player", "whenever this creature
  // attacks a player": the player attacked, an opponent (Grenzo, Havoc Raiser's "that player's
  // library").
  const yourHit =
    (/^ combat damage to /.test(rest) || /^attacks?$/.test(verb)) &&
    (subj === '~' || /\byou control\b/.test(subj) || /^(?:equipped|this) creature\b/.test(subj));
  if (x) {
    for (const part of x.split(/,? or (?=you\b|a player\b|an opponent\b|target)/)) {
      const p = playerSide(part, g);
      if (p) addPlayer(yourHit && p.whose === 'any' ? { ...p, whose: 'opponent' } : p, false);
      else
        for (const o of objectsIn(part, g, /^cast/.test(verb) ? caster : 'any')) {
          const named = o.kind === 'card' && /^cast/.test(verb) ? { ...o, kind: 'spell' } : o;
          // "An opponent sacrifices a permanent": the card is in a graveyard now.
          const moved = /^(?:sacrifices?|discards?)$/.test(verb);
          add(named, moved ? inZone(o, 'graveyard', false) : named, false);
        }
    }
  }
  return { step, self };
}

/** What the record's own condition and delayed trigger name ("if a creature would die", "whenever a creature enters this turn"). */
function ownStep(
  conds: (EffectCondition | { text: string; kind: string })[],
  riders: { kind: string; text: string }[],
  g: Grammar,
  norm: (t: string) => string,
): Step {
  const step: Step = { objects: [], players: [] };
  for (const c of conds) {
    if (!['if', 'unless', 'as-long-as'].includes(c.kind)) continue;
    // A condition after its clause ("It gets +0/+2 as long as an Equipment ... is attached") names nothing the clause points at.
    if ('trailing' in c && c.trailing) continue;
    const text = holder(norm(c.text));
    // Soulbond: "as long as ~ is paired with another creature, each of those creatures ...".
    if (/^~ is paired with another creature$/.test(text)) {
      const other: EffectObject = {
        kind: 'creature',
        whose: 'yours',
        select: 'chosen',
        limits: ['another'],
        text: 'another creature',
      };
      const both: EffectObject = {
        kind: 'creature',
        whose: 'yours',
        select: 'each',
        limits: [],
        text: '~ and another creature',
      };
      step.objects.push(
        { rule: 'condition', named: other, now: other },
        { rule: 'condition', named: both, now: both, subject: true },
      );
      continue;
    }
    // "As long as you control exactly one creature, that creature ...".
    const ctl =
      /^(?:you|an opponent|that player|each opponent|another player|a player) controls? (.+)$/.exec(
        text,
      );
    if (ctl) {
      // "As long as another player controls enchanted creature, it can't attack": one object
      // the card names outright, which a pronoun may take.
      const named = /^(?:enchanted|equipped|fortified) /.test(ctl[1]!);
      for (const o of objectsIn(ctl[1]!, g, 'any'))
        step.objects.push({
          rule: 'condition',
          named: o,
          now: o,
          ...(named ? {} : { weak: true }),
        });
      continue;
    }
    // "If that mana is spent on a creature spell, it gains haste": the spell cast with it.
    const spent = /^(?:any of )?(?:this|that) mana is spent (?:to cast|on) (.+)$/.exec(text);
    if (spent) {
      for (const o of objectsIn(spent[1]!, g, 'yours'))
        if (o.kind === 'spell' && o.select !== 'referenced')
          step.objects.push({
            rule: 'condition',
            named: { ...o, whose: 'yours' },
            now: { ...o, whose: 'yours' },
            weak: true,
            cast: true,
          });
      continue;
    }
    // "If damage would be dealt to a player", "If a creature would deal damage to an opponent".
    const to = /\bto (a player|an opponent|target player|each opponent|enchanted player)\b/.exec(
      text,
    );
    const toP = to && playerSide(to[1]!, g);
    if (toP) step.players.push({ rule: 'condition', whose: toP.whose, key: `c:${toP.who}` });
    const m = splitEvent(text, g);
    if (!m) continue;
    const subj = m.subj;
    const p = playerSide(subj, g);
    if (p) {
      if (p.who !== 'you' && !REFERENCE_WHO.has(p.who))
        step.players.push({ rule: 'condition', whose: p.whose, key: `c:${p.who}`, subject: true });
      // "If you cast a creature spell this way, it gains haste": what the player acted on.
      const x =
        /^ (?<x>.+?)(?: (?:into|onto|to|from|with|this way|this turn|from anywhere)\b.*)?$/.exec(
          m.rest,
        )?.groups?.x;
      if (
        x &&
        /^(?:cast|casts|put|puts|discard|discards|sacrifice|sacrifices|exile|exiles|reveal|reveals|mill|mills|return|returns)$/.test(
          m.verb,
        )
      )
        for (const found of objectsIn(x, g, p.whose)) {
          const cast = /^cast/.test(m.verb);
          // The caster's spell: "if you cast a creature spell this way".
          const o =
            cast && found.whose === 'any' && p.whose !== 'any'
              ? { ...found, whose: p.whose }
              : found;
          // "When you put a creature card onto the battlefield this way": that one card, there.
          const moved = !cast && /\bthis way\b/.test(m.rest) && !plural(o);
          const onto = /\bonto the battlefield\b/.test(m.rest);
          if (o.select !== 'referenced')
            step.objects.push({
              rule: 'condition',
              named: cast && o.kind === 'card' ? { ...o, kind: 'spell' } : o,
              now: moved && onto ? inZone(o, 'battlefield', p.whose === 'yours' && 'yours') : o,
              weak: true,
              ...(cast ? { cast: true } : {}),
              ...(moved ? { moved: true } : {}),
            });
        }
      continue;
    }
    const parsed = subj === '~' ? SELF : parseObject(subj, g);
    // A subject read only by its head noun is named in passing.
    const o = parsed ?? byHead(subj, 'any');
    if (!o || o.kind === 'player' || o.select === 'referenced') continue;
    // "If a nontoken creature would die, exile that card instead": the card it would become.
    const dies =
      /^(?:dies|die|died)$/.test(m.verb) || (m.verb === 'would' && /^ die\b/.test(m.rest));
    step.objects.push({
      rule: 'condition',
      named: o,
      now: o,
      subject: true,
      ...(parsed ? {} : { weak: true }),
      ...(dies ? { dies } : {}),
    });
  }
  for (const r of riders) {
    if (r.kind !== 'delayed' || ('trailing' in r && r.trailing)) continue;
    const tr = readTrigger(norm(r.text).replace(/ this turn$/, ''), g, 'condition').step;
    // The card itself is not a delayed trigger's referent: "that creature" names what the event names.
    step.objects.push(...tr.objects.filter((m) => m.named.select !== 'self'));
    step.players.push(...tr.players);
  }
  return step;
}

const COST =
  /^(sacrifice|exile|discard|tap|untap|return|reveal|behold) (.+?)(?: (?:to its owner's hand|to your hand|face down))?$/i;

/** What a cost names, each part where paying it leaves it: "{T}, Sacrifice a creature", "behold a Merfolk and exile it". */
function costStep(cost: string | undefined, g: Grammar): Step {
  const step: Step = { objects: [], players: [] };
  if (!cost) return step;
  let last: EffectObject | undefined;
  const parts = cost.split(
    /,\s*(?:and |then )?| and (?=[a-z]+ )| or (?=pay|discard|sacrifice|exile|tap|return|reveal|behold|remove)/i,
  );
  for (const part of parts) {
    const m = COST.exec(part.trim());
    if (!m) continue;
    const verb = m[1]!.toLowerCase();
    const said = /^(?:it|them)$/i.test(m[2]!)
      ? last
      : (parseObjects(m[2]!, g)?.[0] ?? byHead(m[2]!, 'yours'));
    if (!said || said.kind === 'player' || said.select === 'self') continue;
    // You pay a cost with what is yours.
    const o: EffectObject = said.whose === 'any' ? { ...said, whose: 'yours' } : said;
    last = o;
    const zone =
      verb === 'sacrifice'
        ? 'dies'
        : verb === 'exile'
          ? 'exile'
          : verb === 'discard'
            ? 'graveyard'
            : verb === 'return'
              ? 'hand'
              : undefined;
    step.objects.push({
      rule: 'cost',
      named: o,
      now: zone && zone !== 'dies' ? inZone(o, zone, false) : o,
      ...(zone === 'dies' ? { dies: true } : {}),
      verb,
      subject: true,
    });
  }
  return step;
}

/** A record's conditions or riders, marked when they come after the clause begins. */
function leading<T extends { start: number }>(
  r: EffectRecord,
  list: T[] | undefined,
): (T & { trailing?: boolean })[] {
  return (list ?? []).map((c) => (c.start > r.start ? { ...c, trailing: true } : c));
}

/** The record's own condition names the card: "if there are no cards exiled with ~, sacrifice it". */
const selfIn = (r: EffectRecord, norm: (t: string) => string) =>
  !!r.conditions?.some((c) => /~/.test(norm(c.text)));

// ---------------------------------------------------------------- resolving

/** Pick from fitting mentions: one, or the subject among several, else none. */
function pick<T extends { subject?: boolean }>(hits: T[]): T | undefined {
  if (hits.length === 1) return hits[0];
  const subj = hits.filter((h) => h.subject);
  return subj.length === 1 ? subj[0] : undefined;
}

/**
 * The nearest earlier record with a fitting mention, its index, and the
 * mention; "stop" when that record has two that differ or an unread sentence
 * comes first.
 */
function nearest<T>(
  steps: Step[],
  list: (s: Step) => T[],
  same: (a: T, b: T) => boolean,
  dropSelf: (hits: T[]) => T[],
): { hit?: T; i: number } | undefined {
  for (let i = steps.length - 1; i >= 0; i--) {
    const st = steps[i]!;
    if (st.barrier) return { i };
    let hits = list(st);
    if (!hits.length) continue;
    if (hits.length > 1) hits = dropSelf(hits);
    const first = hits[0]!;
    return hits.every((h) => same(h, first)) ? { hit: first, i } : { i };
  }
  return undefined;
}

/**
 * Among several fitting mentions in one record: not the card itself, unless a clone makes it, and
 * what an "until" found before the cards revealed.
 */
const dropSelf = (hits: Mention[]) => {
  const clone = hits.filter((h) => h.clone);
  if (clone.length) return clone;
  const others = hits.filter((h) => h.named.select !== 'self');
  const left = others.length ? others : hits;
  const found = left.filter((h) => h.prefer);
  return found.length ? found : left;
};

function nearestObject(f: Form, o: EffectObject, ctx: Ctx) {
  return nearest(
    ctx.steps,
    (s) => {
      const hits = s.objects.filter((m) => fits(f, o, m));
      return (f.kind === 'set' || f.plural) && hits.some((h) => h.group)
        ? hits.filter((h) => h.group)
        : hits;
    },
    (a, b) => a.at === b.at && a.named === b.named,
    dropSelf,
  );
}

function nearestPlayer(ctx: Ctx) {
  return nearest(
    ctx.steps,
    (s) => s.players,
    (a, b) => a.key === b.key,
    (hits) => hits,
  );
}

// "compared": the amount an object is compared with ("power less than that creature's power"),
// never the object itself.
type Role =
  'object' | 'other' | 'source' | 'amount' | 'compared' | 'possessor' | 'copy' | 'each' | 'event';

/** Verbs that never act on a player: "put them onto the battlefield" names objects. */
const OBJECT_VERBS = new Set([
  'put-onto-battlefield',
  'put-into-hand',
  'put-into-graveyard',
  'land-to-battlefield',
  'return-from-graveyard',
  'bounce',
  'exile',
  'destroy',
  'sacrifice',
  'force-sacrifice',
  'tap',
  'untap',
  'pump',
  'shrink',
  'set-stats',
  'attach',
  'copy',
  'tuck',
  'arrange',
  'reveal',
  'transform',
  'flip',
  'fight',
  'regenerate',
  'goad',
  'become-type',
  'grant-keyword',
  'put-counters',
  'remove-counters',
  'counter',
  'cast-free',
  'play-from-zone',
]);

function resolveObject(o: EffectObject, r: EffectRecord, ctx: Ctx, role: Role): EffectObject {
  const pronoun = /^(?:they|them|themselves)$/i.test(o.text);
  // "Separates them into two piles": piles are made of objects.
  const objectOnly =
    (OBJECT_VERBS.has(r.verb) || (r.verb === 'choose' && r.detail === 'piles')) &&
    role === 'object';
  if (objectOnly && pronoun) return resolveThing({ ...o, kind: 'object' }, r, ctx, role);
  if (o.kind === 'player' || (pronoun && (role === 'object' || role === 'other')))
    return resolvePlayerObject(o, r, ctx, role);
  return resolveThing(o, r, ctx, role);
}

/** An object reference, by the rules above. */
function resolveThing(o: EffectObject, r: EffectRecord, ctx: Ctx, role: Role): EffectObject {
  const loose = role === 'amount' || role === 'compared' || role === 'possessor';
  const f = formOf(o, loose);
  const lastKnown = LAST_KNOWN.has(role);
  if (!f) {
    // The card itself, where this ability has moved it; as it last was for a stat or a source.
    const here = replaces(r) && ctx.selfBefore ? ctx.selfBefore : ctx.self;
    if (o.select === 'self' && o.kind === 'self' && here.kind !== 'self') {
      const now = { ...o, kind: here.kind };
      if (!lastKnown) return now;
      const out = { ...o };
      CURRENT.set(out, now);
      return out;
    }
    return o;
  }
  const at = (state: EffectObject, now: EffectObject, ref: ObjectRef): EffectObject => {
    const out = bind(o, f, state, ref);
    if (state !== now) CURRENT.set(out, bind(o, f, now, ref));
    return out;
  };
  // "If you haven't cast the card, return it to its owner's hand": the card not cast.
  const uncast = (m: Mention) =>
    castBy(m) &&
    !!r.conditions?.some((c) =>
      /\b(?:don't|didn't|haven't|hasn't|doesn't|wasn't|weren't) (?:been )?cast\b/i.test(c.text),
    );
  const stated = (m: Mention, alt: boolean, ref: ObjectRef) =>
    at(stateOf(o, m, alt || uncast(m), role), stateOf(o, m, alt || uncast(m), 'object'), ref);
  const self = lastKnown ? SELF : ctx.self;
  const alt = replaces(r);
  // 1. condition (not for the condition's own event: "if it would die" names nothing new).
  // "The first creature" skips to the trigger, which names it first.
  if (f.kind !== 'part' && f.kind !== 'set' && role !== 'event' && !f.first) {
    // A "would" condition read into its event names its objects itself: who would do it first.
    const conds = leading(r, r.conditions);
    const events: Mention[] = conds.flatMap((c) => {
      if (!c.event || c.trailing) return [];
      const { by, object, event } = c.event;
      // "If a creature would die, exile that card instead": the card it would be.
      const dies = event === 'dies' || event === 'destroy';
      return [by, object].flatMap((x, i) =>
        x && x.kind !== 'player'
          ? [
              {
                rule: 'condition' as const,
                named: x,
                now: x,
                subject: i === 0 || !by,
                ...(dies && i === 1 ? { dies } : {}),
                ...(x.ref && x.ref.rule !== 'unresolved' ? { coref: true } : {}),
              },
            ]
          : [],
      );
    });
    // A shield's "the next time ..." is both a rider and the event's condition: read it once.
    const text = ownStep(
      conds.filter((c) => !c.event),
      leading(r, r.riders).filter((x) => !conds.some((c) => c.event && c.start === x.start)),
      ctx.g,
      ctx.norm,
    ).objects;
    const m = pick([...events, ...text].filter((x) => fits(f, o, x)));
    if (m?.coref) return bind(o, f, m.now, m.now.ref!);
    if (m) return bind(o, f, m.now, { rule: 'condition' });
  }
  // 2. clause. "Each creature deals damage to itself": each one in turn, so either number fits.
  const cands: { c: EffectObject; many?: boolean }[] = [];
  const nearFirst = !f.first;
  const each = (c: EffectObject) => ({ c, many: c.select === 'each' });
  if (f.kind === 'pronoun') {
    // "That creature's controller sacrifices it": the subject's possessor comes first.
    if (role !== 'possessor' && r.whoRef?.of && WHO_HERE.get(r) === 'subject')
      cands.push({ c: r.whoRef.of });
    if ((role === 'amount' || f.reflexive) && r.source) cands.push(each(r.source));
    // "Each creature deals 1 damage to its controller".
    if (role === 'possessor' && r.source?.select === 'each') cands.push(each(r.source));
  }
  // "Equal to its power", "equal to that creature's toughness": the record's own object.
  if (role === 'amount' && r.object && r.object.kind !== 'player')
    if (f.kind === 'pronoun' || r.object.select === 'each') cands.push(each(r.object));
  // "For each Spirit, return it": each one in turn.
  if (
    (f.kind === 'pronoun' || f.kind === 'demonstrative') &&
    role !== 'each' &&
    r.riders?.some((x) => x.kind === 'for-each') &&
    r.amount?.each
  ) {
    const { count: _c, ...one } = r.amount.each;
    cands.push({ c: { ...one, select: 'chosen' }, many: true });
  }
  for (const cand of nearFirst ? cands : []) {
    // "Its controller may cast it": the possessor read as it last was, the object where it is now.
    const c = lastKnown ? cand.c : (CURRENT.get(cand.c) ?? cand.c);
    const m: Mention = { rule: 'clause', named: c, now: c, ...(cand.many ? { many: true } : {}) };
    if (fits(f, o, m))
      return c.ref?.rule === 'unresolved' ? unresolved(o) : bind(o, f, c, { rule: 'clause' });
  }
  // 3. previous ("cards exiled with ~" is another ability's set, never an earlier record's)
  const near = (f.linked && f.kind === 'set') || !nearFirst ? undefined : nearestObject(f, o, ctx);
  if (near && !near.hit) return unresolved(o);
  if (near?.hit && f.kind === 'part' && f.part === 'rest' && restOfChoice(near.hit)) {
    const { count: _c, upTo: _u, ref: _r, ...rest } = near.hit.named;
    const limits = [...rest.limits.filter((l) => l !== 'another'), 'not-chosen'];
    return {
      ...rest,
      select: 'each',
      limits,
      text: o.text,
      ref: refFor(near.hit, 'previous', f, ctx),
    };
  }
  if (near?.hit) return stated(near.hit, alt, refFor(near.hit, 'previous', f, ctx));
  // 3b. cost: "Sacrifice a creature: ... the sacrificed creature's power"
  const paid = nearFirst ? pick(ctx.cost.objects.filter((x) => fits(f, o, x))) : undefined;
  if (paid) return stated(paid, alt, { rule: 'cost' });
  // 4. trigger, then the intervening "if"; an "if" whose subject is the card names it last
  // ("When an opponent casts an enchantment spell, if ~ is an enchantment, it becomes a 5/5").
  const iffSelf =
    f.kind === 'pronoun' &&
    !f.plural &&
    ctx.iff.objects.some((x) => x.subject && x.named.select === 'self');
  for (const st of iffSelf ? [ctx.iff, ctx.trigger] : [ctx.trigger, ctx.iff]) {
    const m = pick(st.objects.filter((x) => fits(f, o, x)));
    if (m) return stated(m, alt, { rule: m.rule, ...(f.part ? { part: f.part } : {}) });
  }
  // A bare "it" where the trigger, the intervening "if", or the record's own condition names the card:
  // Oracle text calls the card "it" after naming it once.
  const named = ctx.selfNamed ?? (selfIn(r, ctx.norm) ? 'condition' : undefined);
  if (named && f.kind === 'pronoun' && !f.plural && /^(?:it|itself|he|she|him|her)$/i.test(o.text))
    return at(self, ctx.self, { rule: named });
  // 5. linked
  if (f.linked && ctx.ability >= 0) {
    const m = linked(ctx, f.linked, false);
    if (m) return bind(o, f, m.now, refFor(m, 'linked', f, ctx));
  }
  // "When ~ leaves the battlefield, exile the token": the token the card's other ability made.
  if (f.kind === 'demonstrative' && o.limits.includes('token') && ctx.ability >= 0) {
    const m = linked(ctx, 'create-token', false);
    if (m) return bind(o, f, m.now, refFor(m, 'linked', f, ctx));
  }
  // 6. self
  if (
    f.kind === 'pronoun' &&
    !f.plural &&
    /^(?:it|itself|he|she|him|her)$/i.test(o.text) &&
    ['activated', 'static', 'level'].includes(ctx.shape)
  )
    return at(self, ctx.self, { rule: 'self' });
  return unresolved(o);
}

/**
 * "They", "them", "that player", "its controller" where an object goes.
 * "They" and "them" are a group of objects when one is nearer than a player.
 */
function resolvePlayerObject(o: EffectObject, r: EffectRecord, ctx: Ctx, role: Role): EffectObject {
  const t = o.text.toLowerCase();
  const pronoun = /^(?:they|them|themselves)$/.test(t);
  if (!pronoun && o.select !== 'referenced') return o;
  if (pronoun) {
    // "They" and "them": a group of objects or a player, whichever is named nearer.
    const asObject: EffectObject = { ...o, kind: 'object' };
    const f = formOf(asObject, false)!;
    const own = ownStep(leading(r, r.conditions), leading(r, r.riders), ctx.g, ctx.norm);
    const sides = (st: Step) => [
      st.objects.some((x) => fits(f, asObject, x)),
      st.players.length > 0,
    ];
    let side: 'object' | 'player' | 'none' | 'both';
    const decide = ([obj, pl]: boolean[]) =>
      obj && pl ? 'both' : obj ? 'object' : pl ? 'player' : 'none';
    side = decide(sides(own));
    if (side === 'none') {
      const no = nearestObject(f, asObject, ctx);
      const np = nearestPlayer(ctx);
      const oi = no?.i ?? -1;
      const pi = np?.i ?? -1;
      side = oi > pi ? 'object' : pi > oi ? 'player' : oi >= 0 ? 'both' : 'none';
    }
    if (side === 'none') side = decide(sides(ctx.trigger));
    if (side === 'none') side = decide(sides(ctx.iff));
    if (side === 'object') return resolveThing(asObject, r, ctx, role);
    if (side === 'both') return unresolved(o);
  }
  const who = o.who ?? (pronoun ? 'that-player' : '');
  if (!REFERENCE_WHO.has(who)) return o;
  const m = /^(.+?) (?:owner|controller)s?$/i.exec(o.text);
  const of = m && (who === 'controller' || who === 'owner') ? possessor(m[1]!, ctx.g) : undefined;
  const ref = resolveWho(who, of, r, ctx);
  const { ref: _r, ...own } = o;
  return {
    ...own,
    kind: 'player',
    whose: ref.whose === 'any' ? o.whose : ref.whose,
    ref: { rule: ref.rule, ...(ref.at ? { at: ref.at } : {}) },
  };
}

/** The records of the one other ability of the card that exiles (or chooses): its first such record, or its cost. */
function linked(
  ctx: Ctx,
  verb: 'exile' | 'choose' | 'create-token',
  player: boolean,
): Mention | undefined {
  const found = new Map<number, Mention>();
  ctx.all.forEach((a, ai) => {
    if (ai === ctx.ability) return;
    if (verb === 'exile') {
      const paid = costStep(a.cost?.normalized, ctx.g).objects.find((m) => m.verb === 'exile');
      if (paid) found.set(ai, { ...paid, rule: 'linked' });
    }
    a.sentences.forEach((s, si) =>
      s.effects.forEach((r, ei) => {
        if (r.verb !== verb || found.has(ai)) return;
        if (verb === 'create-token') {
          if (r.token)
            found.set(ai, {
              at: { ability: ai, sentence: si, effect: ei },
              rule: 'linked',
              named: tokenObject(r.token, sideOfWho(r)),
              now: tokenObject(r.token, sideOfWho(r)),
              made: 'token',
            });
          return;
        }
        if (!r.object) return;
        if (verb === 'choose' && (r.object.kind === 'player') !== player) return;
        const now = verb === 'exile' ? inZone(r.object, 'exile', false) : r.object;
        found.set(ai, {
          at: { ability: ai, sentence: si, effect: ei },
          rule: 'linked',
          named: r.object,
          now,
        });
      }),
    );
  });
  return found.size === 1 ? [...found.values()][0] : undefined;
}

/** Who a player reference is: "its controller" by its object, "that player" by the rules above. */
function resolveWho(
  who: string,
  of: EffectObject | undefined,
  r: EffectRecord,
  ctx: Ctx,
): PlayerRef {
  if (who === 'controller' || who === 'owner') {
    if (!of) return { rule: 'unresolved', whose: 'any' };
    const res = resolveObject(of, r, ctx, 'possessor');
    const rule: RefRule = res.ref ? res.ref.rule : 'clause';
    const whose: Whose =
      rule === 'unresolved' ? 'any' : res.select === 'self' ? 'yours' : res.whose;
    return { rule, ...(res.ref?.at ? { at: res.ref.at } : {}), whose, of: res };
  }
  // "that player", "they", "the chosen player"
  // "For each player, ... that player": each one in turn.
  if (r.riders?.some((x) => x.kind === 'each-player')) return { rule: 'clause', whose: 'any' };
  const each = r.amount?.each;
  if (each?.kind === 'player' && r.riders?.some((x) => x.kind === 'for-each'))
    return { rule: 'clause', whose: each.whose };
  const own = pick(
    ownStep(leading(r, r.conditions), leading(r, r.riders), ctx.g, ctx.norm).players,
  );
  if (own) return { rule: 'condition', whose: own.whose };
  const near = nearestPlayer(ctx);
  if (near && !near.hit) return { rule: 'unresolved', whose: 'any' };
  if (near?.hit) {
    const at = localAt(near.hit.at, ctx.ability);
    return { rule: 'previous', ...(at ? { at } : {}), whose: near.hit.whose };
  }
  for (const st of [ctx.trigger, ctx.iff]) {
    const p = pick(st.players);
    if (p) return { rule: p.rule, whose: p.whose };
  }
  if (who === 'chosen-player' && ctx.ability >= 0) {
    const m = linked(ctx, 'choose', true);
    if (m) {
      const at = localAt(m.at, ctx.ability);
      return { rule: 'linked', ...(at ? { at } : {}), whose: m.named.whose };
    }
  }
  // "When ~ enters, target player loses 6 life. When ~ leaves the battlefield, that player gains 6 life."
  if (who === 'that-player' && ctx.ability >= 0) {
    const found: { at: RefAt; whose: Whose }[] = [];
    ctx.all.forEach((a, ai) => {
      if (ai === ctx.ability) return;
      let first: { at: RefAt; whose: Whose } | undefined;
      a.sentences.forEach((s, si) =>
        s.effects.forEach((x, ei) => {
          const target =
            /^target-(?:player|opponent)$/.test(x.who ?? '') ||
            (x.object?.kind === 'player' && x.object.select === 'target');
          if (target && !first)
            first = {
              at: { ability: ai, sentence: si, effect: ei },
              whose: /opponent/.test(x.who ?? '') ? 'opponent' : (x.object?.whose ?? 'any'),
            };
        }),
      );
      if (first) found.push(first);
    });
    if (found.length === 1) return { rule: 'linked', at: found[0]!.at, whose: found[0]!.whose };
  }
  return { rule: 'unresolved', whose: 'any' };
}

/** Resolve one record's references, then add what it names to the context. */
function resolveRecord(
  r: EffectRecord,
  ctx: Ctx,
  at: RefAt,
  prevWho: Map<string, PlayerRef>,
): void {
  const once = (o: EffectObject, role: Role) => {
    const seen = ctx.seen.get(o);
    if (seen) return seen;
    // In a spell the defending player may be the caster: Blaze of Glory is cast on a blocker.
    const sided =
      ctx.shape === 'spell' && o.whose === 'opponent' && /\bdefending player\b/i.test(o.text)
        ? { ...o, whose: 'any' as const }
        : o;
    const out = resolveObject(sided, r, ctx, role);
    ctx.seen.set(o, out);
    return out;
  };
  // "If that creature would die": what the replaced event happens to, by the same rules.
  if (r.conditions?.some((x) => x.event))
    r.conditions = r.conditions.map((x) =>
      x.event
        ? {
            ...x,
            event: {
              ...x.event,
              ...(x.event.by ? { by: once(x.event.by, 'event') } : {}),
              ...(x.event.object ? { object: once(x.event.object, 'event') } : {}),
            },
          }
        : x,
    );
  if (r.amount?.each) r.amount = { ...r.amount, each: once(r.amount.each, 'each') };
  if (r.whoRef) {
    const carried = WHO_HERE.has(r) ? undefined : prevWho.get(r.who ?? '');
    r.whoRef = carried ?? resolveWho(r.who ?? '', r.whoRef.of, r, ctx);
    prevWho.set(r.who ?? '', r.whoRef);
  }
  if (r.source) r.source = once(r.source, 'source');
  if (r.object) r.object = once(r.object, 'object');
  // "When ~ dies, put its counters on target creature": the counters it had as it last existed.
  if (r.other) r.other = once(r.other, r.verb === 'move-counters' ? 'possessor' : 'other');
  if (r.amount?.of) r.amount = { ...r.amount, of: once(r.amount.of, 'amount') };
  // "With mana value less than that creature's power": the amount an object is compared with.
  const compared = (o: EffectObject): EffectObject =>
    o.compare && o.select !== 'referenced'
      ? {
          ...o,
          compare: o.compare.map((c) => ({
            ...c,
            amount: {
              ...c.amount,
              ...(c.amount.of ? { of: once(c.amount.of, 'compared') } : {}),
              ...(c.amount.each ? { each: once(c.amount.each, 'compared') } : {}),
            },
          })),
        }
      : o;
  if (r.object) r.object = compared(r.object);
  if (r.other) r.other = compared(r.other);
  if (r.token?.copyOf) r.token = { ...r.token, copyOf: once(r.token.copyOf, 'copy') };
  // A card in the acting player's zone takes that player's side ("Its controller searches their library").
  if (r.whoRef && r.whoRef.whose !== 'any' && r.object && ACTOR_ZONED.has(r.object))
    r.object = { ...r.object, whose: r.whoRef.whose };
  if (r.object) r.object = ownedBy(r.object, r, ctx, true);
  if (r.other) r.other = ownedBy(r.other, r, ctx, false);
  if (r.amount?.each) r.amount = { ...r.amount, each: countOwnedBy(r.amount.each, r, ctx) };
  ctx.steps.push(mentions(r, at, ctx));
  // The card itself moves with what this ability does to it.
  if (r.object?.select === 'self') {
    const zone = zoneAfter(r);
    if (zone && zone !== 'dies') {
      // Only a move that hangs on a choice has an "otherwise" that leaves the card where it was.
      const chosen = r.riders?.some((x) => x.kind === 'if-you-do' || x.kind === 'if-they-do');
      if (!chosen) delete ctx.selfBefore;
      else
        ctx.selfBefore = r.object.kind === 'self' ? ctx.self : { ...ctx.self, kind: r.object.kind };
      ctx.self = inZone(ctx.self, zone, false);
    }
  }
}

/** "Creatures they control", "lands that player controls": the qualifier that names a player. */
const THEY_CONTROL = /\b(they|that player|that opponent) (?:controls?|owns?)$/i;
/** "The top card of their library" when you act: a zone of a player named before. */
const THEIR_ZONE = /\b(?:their|that player's|that opponent's) (?:library|hand|graveyard)\b/i;

/**
 * Whose an object is when the clause says so by a player: "sacrifice a land" is the sacrificing
 * player's own; "a creature they control" is the subject's, unless the subject is you, when
 * "they", like "that player", is a player named before.
 */
function ownedBy(o: EffectObject, r: EffectRecord, ctx: Ctx, object: boolean): EffectObject {
  if (o.whose !== 'any' || o.select === 'self') return o;
  const actor = sideOfWho(r);
  // "Then sacrifice it", "that player sacrifices it": what a player sacrifices is theirs by
  // then, whoever had it before.
  if (o.select === 'referenced')
    return object &&
      (r.verb === 'sacrifice' || r.verb === 'force-sacrifice') &&
      actor !== 'any' &&
      !isCardish(o) &&
      o.kind !== 'player'
      ? { ...o, whose: actor }
      : o;
  if (object && r.verb === 'sacrifice' && !isCardish(o) && o.kind !== 'player' && o.kind !== 'self')
    return actor === 'any' ? o : { ...o, whose: actor };
  // "Exile the top card of that player's library": an order with no subject is yours too.
  if ((r.who === 'you' || r.who === undefined) && isCardish(o) && THEIR_ZONE.test(o.text)) {
    const whose = resolveWho('that-player', undefined, r, ctx).whose;
    return whose === 'any' ? o : { ...o, whose };
  }
  const m = THEY_CONTROL.exec(o.text);
  if (!m) return o;
  const whose =
    m[1]!.toLowerCase() === 'they' && r.who && r.who !== 'you'
      ? actor
      : resolveWho('that-player', undefined, r, ctx).whose;
  return whose === 'any' ? o : { ...o, whose };
}

/**
 * A count over what a player controls, where that player is the one the record names: "deals
 * damage to that player equal to the number of snow lands they control", "that player loses 1
 * life for each artifact they control". The count is that player's own, in turn for each player
 * the record reaches: the limit `named-player`, with that player's side. "They" there is the
 * record's player (the one who acts, or the player object), not one named before.
 */
function countOwnedBy(o: EffectObject, r: EffectRecord, ctx: Ctx): EffectObject {
  const m = o.whose === 'any' && o.select !== 'self' ? THEY_CONTROL.exec(o.text) : null;
  if (!m) return ownedBy(o, r, ctx, false);
  // The player the record hits; never you, whose things are "you control".
  const player =
    r.object?.kind === 'player' && !r.who && r.object.select !== 'you' && r.object.who !== 'you'
      ? r.object
      : undefined;
  const they = m[1]!.toLowerCase() === 'they';
  // "That player loses 1 life for each artifact they control": the player who acts.
  const acts =
    !!r.who && r.who !== 'you' && (they || /^(?:that|target)-(?:player|opponent)$/.test(r.who));
  // "Deals damage to target player equal to the number of lands that player controls": the
  // player hit, "that player" being the one just named.
  const hit = !!player;
  if (!acts && !hit) return ownedBy(o, r, ctx, false);
  const whose = acts ? sideOfWho(r) : player!.whose;
  return {
    ...o,
    whose,
    limits: o.limits.includes('named-player') ? o.limits : [...o.limits, 'named-player'],
  };
}

function mentions(r: EffectRecord, at: RefAt, ctx: Ctx): Step {
  const g = ctx.g;
  const step: Step = { objects: [], players: [] };
  // "Each opponent chooses a creature card": one each, so "those cards" fits; so does "choose a
  // nonland card from it for each card discarded this way".
  const many =
    /^each-/.test(r.who ?? '') ||
    !!r.riders?.some((x) => x.kind === 'for-each') ||
    (!!r.amount?.each && !!r.object && r.object.kind !== 'player');
  if (r.who && r.who !== 'you')
    step.players.push({
      at,
      rule: 'previous',
      whose: sideOfWho(r),
      key: `${r.who}:${r.whoRef?.of?.text ?? ''}`,
    });
  for (const o of [r.object, r.other])
    if (o && (o.kind === 'player' || o.kind === 'any') && o.who !== 'you' && o.select !== 'you')
      step.players.push({ at, rule: 'previous', whose: o.whose, key: `o:${o.text}` });
  // "Exile all cards from target player's library", "creatures target player controls": that player is named.
  for (const o of [r.object, r.other])
    if (o && o.kind !== 'player')
      for (const p of playersNamed(o.text))
        step.players.push({ at, rule: 'previous', whose: p.whose, key: `n:${p.who}` });
  // "Return target permanent to its owner's hand": the owner is named too.
  if (
    r.object &&
    r.object.kind !== 'player' &&
    /\b(?:its|their) (?:owner|controller)(?:'s|s')/i.test(r.text)
  )
    step.players.push({
      at,
      rule: 'previous',
      whose: r.object.select === 'self' ? 'yours' : r.object.whose,
      key: `p:${r.object.text}`,
    });
  const zone = zoneAfter(r);
  // "Target opponent puts target creature card from your graveyard onto the battlefield under
  // their control": theirs from then on.
  const theirs =
    r.who && r.who !== 'you' && /\bunder (?:their|that player's) control\b/i.test(r.text)
      ? sideOfWho(r)
      : 'any';
  const control: Whose | false = /\bunder your control\b/i.test(r.text)
    ? 'yours'
    : theirs !== 'any' && theirs;
  const add = (o: EffectObject, moves: boolean, extra: Partial<Mention> = {}) =>
    step.objects.push({
      at,
      rule: 'previous',
      named: o,
      now: moves && zone && zone !== 'dies' ? inZone(o, zone, control) : o,
      ...(moves && zone === 'dies' ? { dies: true } : {}),
      ...(o.ref?.part === 'one' || o.ref?.part === 'some'
        ? { part: o.ref.part }
        : SUBSET.has(o)
          ? { part: 'some' as const }
          : {}),
      ...(many && !plural(o) ? { many: true } : {}),
      ...extra,
    });
  if (r.source && r.source.kind !== 'player') add(CURRENT.get(r.source) ?? r.source, false);
  // "Manifest the top card of your library": the card becomes a face-down creature.
  const manifest = /^(?:manifest|cloak)/.test(r.verb);
  const faceDown: EffectObject = {
    kind: 'creature',
    whose: 'yours',
    select: 'referenced',
    limits: ['face-down'],
    text: 'it',
  };
  if (r.object && r.object.kind !== 'player') {
    if (manifest)
      step.objects.push({
        at,
        rule: 'previous',
        named: r.object,
        now: faceDown,
        made: 'permanent',
        // "Manifest one of those cards, then put the other ...": the other is not this one.
        ...(r.object.ref?.part === 'one' || r.object.ref?.part === 'some'
          ? { part: r.object.ref.part }
          : {}),
      });
    else if ((r.verb === 'cast-free' || r.verb === 'play-from-zone') && r.who === 'you')
      // What you cast is yours, whoever owned the card (Strago and Relm's haste).
      add(r.object, false, { verb: r.verb, now: { ...r.object, whose: 'yours' } });
    else add(r.object, true, { verb: r.verb });
  }
  if (r.other && r.other.kind !== 'player') add(r.other, false);
  // "You may have this creature enter as a copy of a creature an opponent controls, except it's a
  // Vehicle artifact ... and it loses all other card types": after a clone, "it" is the card itself.
  if (r.verb === 'copy' && r.detail === 'clone') add(SELF, false, { clone: true });
  // "You gain life equal to target creature's power. The next time that creature would deal
  // damage": a target named only in the amount is named too.
  const of = r.amount?.of;
  if (of && of.kind !== 'player' && of.select === 'target' && !r.object) add(of, false);
  // "Reveal cards until you reveal a land card": the card found is named too, where the cards went.
  const until = r.conditions?.find((c) => c.kind === 'until');
  const found =
    until &&
    /\b(?:reveals?|mills?|exiles?) (an? .+?)(?: (?:that|with|whose) .*)?$/.exec(
      ctx.norm(until.text),
    );
  if (found && r.object && isCardish(r.object)) {
    const o = parseObject(found[1]!, g) ?? byHead(found[1]!, r.object.whose);
    if (o && o.kind !== 'player') {
      const z =
        zone && zone !== 'dies'
          ? zone
          : r.object.kind.startsWith('card-in-')
            ? r.object.kind.slice(8)
            : undefined;
      const side = { ...o, whose: o.whose === 'any' ? r.object.whose : o.whose };
      const card = z ? inZone(side, z, control) : side;
      step.objects.push({ at, rule: 'previous', named: card, now: card, prefer: true });
    }
  }
  // "Reveal cards from the top of your library until you reveal a creature card", read as the card
  // found: the cards revealed are named too ("the rest", "those cards").
  if (
    !until &&
    r.object &&
    isCardish(r.object) &&
    ['reveal', 'exile', 'mill'].includes(r.verb) &&
    (plural(r.object)
      ? /\buntil (?:you|they|that player) (?:reveal|exile|mill)/i.test(r.text)
      : /\buntil\b/i.test(r.text))
  ) {
    const z = r.verb === 'reveal' ? 'library' : r.verb === 'exile' ? 'exile' : 'graveyard';
    const side: Whose = /\byour library\b/i.test(r.text) ? 'yours' : sideOfWho(r);
    const found = step.objects.find((m) => m.named === r.object);
    if (found && r.verb === 'reveal')
      found.now = inZone(
        { ...found.now, whose: found.now.whose === 'any' ? side : found.now.whose },
        z,
        false,
      );
    // "Until you reveal X creature cards": those are a part of the cards revealed.
    if (found) {
      found.part = 'some';
      found.prefer = true;
      SUBSET.add(found.now);
    }
    const cards: EffectObject = {
      kind: `card-in-${z}`,
      whose: side,
      select: 'each',
      limits: [],
      text: 'cards',
    };
    step.objects.push({
      at,
      rule: 'previous',
      named: cards,
      now: cards,
      made: 'cards',
      verb: r.verb,
    });
  }
  const whose = sideOfWho(r);
  if (r.verb === 'create-token' && r.token)
    add(tokenObject(r.token, whose), false, { made: 'token' });
  if (r.verb === 'copy' && r.object)
    add({ ...r.object, ref: { rule: 'previous', at } }, false, { made: 'copy' });
  if (manifest && !r.object) add(faceDown, false, { made: 'permanent' });
  // Milled, discarded, or drawn cards with no object named: the cards the record moved.
  const zoneOf =
    r.verb === 'draw' ? 'hand' : r.verb === 'mill' || r.verb === 'discard' ? 'graveyard' : '';
  if (zoneOf && !r.object && r.amount) {
    const cards: EffectObject = {
      kind: `card-in-${zoneOf}`,
      whose: whose === 'yours' || whose === 'opponent' ? whose : 'any',
      select: 'each',
      ...(r.amount.value !== undefined
        ? { count: { value: r.amount.value } }
        : r.amount.text !== undefined
          ? { count: { text: r.amount.text } }
          : {}),
      limits: [],
      text: 'cards',
    };
    step.objects.push({
      at,
      rule: 'previous',
      named: cards,
      now: cards,
      made: 'cards',
      verb: r.verb,
      ...(many && !plural(cards) ? { many: true } : {}),
    });
  }
  return step;
}

function walk(sentences: SentenceEffects[], ctx: Ctx, ability: number): void {
  sentences.forEach((s, si) => {
    if (s.unread !== undefined) {
      ctx.steps.push({ objects: [], players: [], barrier: true });
      return;
    }
    ctx.seen = new Map();
    const prevWho = new Map<string, PlayerRef>();
    let list: { r: EffectRecord; step: Step }[] = [];
    s.effects.forEach((r, ei) => {
      resolveRecord(r, ctx, { ability, sentence: si, effect: ei }, prevWho);
      // "It enters with a flying counter on it if ... The same is true for first strike": the
      // copy's "it" is the one its record names, which its own words ("The same is true") don't.
      const orig = r.copyOf
        ? ctx.all[r.copyOf.ability ?? ability]?.sentences[r.copyOf.sentence]?.effects[
            r.copyOf.effect
          ]
        : undefined;
      if (orig?.object?.ref && r.object?.ref && orig.object.text === r.object.text)
        r.object = orig.object;
      for (const ga of r.granted ?? []) resolveGranted(ga, ctx.g, ctx.norm, ctx.all);
      // "Search for an Island card, a Swamp card, and a Mountain card" is read as one record per
      // object: the last of them names all of them, and the group ("those cards").
      const step = ctx.steps[ctx.steps.length - 1]!;
      const prev = list[list.length - 1]?.r;
      if (
        prev &&
        prev.verb === r.verb &&
        prev.start === r.start &&
        prev.end === r.end &&
        prev.object &&
        r.object &&
        // Not one object with several counter kinds ("a +1/+1 counter and a reach counter on target creature").
        prev.object.text !== r.object.text
      )
        list.push({ r, step });
      else list = [{ r, step }];
      if (list.length > 1) {
        const objs = list.map((x) => x.r.object!);
        const named = list.flatMap((x) => x.step.objects.filter((m) => objs.includes(m.named)));
        const first = objs[0]!.text;
        const last = objs[objs.length - 1]!.text;
        const between = r.text.slice(
          r.text.indexOf(first) + first.length,
          r.text.lastIndexOf(last),
        );
        const or = /\bor\b/.test(between) && !/\band\b/.test(between);
        const group = union(
          named.map((m) => m.now),
          or,
        );
        const at = { ability, sentence: si, effect: ei };
        // "A creature card and/or an enchantment card from among them" is still a part of "them".
        const part = named.some((m) => m.part === 'one' || m.part === 'some') ? 'some' : undefined;
        step.objects = [
          ...(or ? [] : named),
          ...step.objects.filter((m) => !named.includes(m)),
          {
            at,
            rule: 'previous',
            named: group,
            now: group,
            group: true,
            ...(part ? { part } : {}),
          },
        ];
      }
    });
  });
}

/**
 * A granted ability is an ability of its own; its "~" and bare "it" are the object that has it.
 * A keyword's ability is read the same way, the card itself having it.
 */
function resolveGranted(
  ga: GrantedAbility,
  g: Grammar,
  norm: (t: string) => string,
  all: AbilityEffects[],
): void {
  const tr = readTrigger(ga.trigger?.text.replace(/,$/, ''), g);
  const ctx: Ctx = {
    g,
    shape: ga.shape,
    ability: -1,
    steps: [],
    trigger: tr.step,
    iff: ownStep(ga.condition ? [{ kind: 'if', text: ga.condition.text }] : [], [], g, norm),
    cost: costStep(ga.cost ? norm(ga.cost.text) : undefined, g),
    norm,
    self: tr.self,
    all,
    seen: new Map(),
  };
  walk(ga.sentences, ctx, -1);
}

const DIE_ROW = /^\d+(?:[—-]\d+|\+)? \| /;

/** The abilities an ability continues: a spell's paragraphs before it, a mode's header, a die table's roll. */
function predecessors(all: AbilityEffects[], i: number): number[] {
  const a = all[i]!;
  if (a.shape === 'mode')
    return a.parent !== undefined ? [...predecessors(all, a.parent), a.parent] : [];
  if (DIE_ROW.test(a.text)) {
    for (let j = i - 1; j >= 0; j--) {
      const b = all[j]!;
      if (b.face !== a.face) break;
      if (DIE_ROW.test(b.text)) continue;
      return [...predecessors(all, j), j];
    }
    return [];
  }
  const spellish = (b: AbilityEffects) => b.shape === 'spell' || b.shape === 'modal';
  if (!spellish(a) || i === 0) return [];
  const b = all[i - 1]!;
  return b.face === a.face && spellish(b) ? [...predecessors(all, i - 1), i - 1] : [];
}

/**
 * Resolve every reference in a card's abilities, in place, by the rules
 * above. Abilities are taken in order, so an ability's predecessors are
 * resolved before it.
 */
export function resolveReferences(
  all: AbilityEffects[],
  g: Grammar,
  norm: (t: string) => string,
): void {
  const stepsOf: Step[][] = [];
  // A spell's additional cost, by face.
  const extra = new Map<number, TextPart>();
  for (const a of all) if (a.shape === 'additionalCost' && a.cost) extra.set(a.face, a.cost);
  all.forEach((a, ai) => {
    // A mode is read under its header: "Whenever ~ deals combat damage to a player, choose one — • That player ...".
    const head = a.shape === 'mode' && a.parent !== undefined ? all[a.parent]! : a;
    const trigger = a.trigger ?? head.trigger;
    const condition = a.condition ?? head.condition;
    const tr = readTrigger(trigger?.normalized, g);
    const ctx: Ctx = {
      g,
      shape: a.shape,
      ability: ai,
      steps: predecessors(all, ai).flatMap((p) => stepsOf[p] ?? []),
      trigger: tr.step,
      iff: ownStep(condition ? [{ kind: 'if', text: condition.normalized }] : [], [], g, norm),
      cost: costStep(
        (['spell', 'modal', 'mode'].includes(head.shape) ? extra.get(a.face) : head.cost)
          ?.normalized,
        g,
      ),
      ...(/~/.test(trigger?.normalized ?? '')
        ? { selfNamed: 'trigger' as const }
        : /~/.test(condition?.normalized ?? '')
          ? { selfNamed: 'condition' as const }
          : {}),
      norm,
      self: tr.self,
      all,
      seen: new Map(),
    };
    const own = ctx.steps.length;
    walk(a.sentences, ctx, ai);
    stepsOf[ai] = ctx.steps.slice(own);
  });
  for (const a of all) for (const ka of a.keywordAbilities ?? []) resolveGranted(ka, g, norm, all);
}
