// How the label layer (labeller/labels.ts) reads the effect layer's output.
// Every read of an effect record, object, or ability goes through these
// helpers, so a change to the record shape (labeller/effects.ts,
// labeller/phrases.ts) is adapted here and nowhere else. Pure: no DOM, Node,
// or network.

import type { AbilityShape } from './structure.ts';
import type {
  AbilityEffects,
  CardEffects,
  EffectCondition,
  EffectRecord,
  GrantedAbility,
  KeywordAbility,
  ReplacedEvent,
  SentenceEffects,
} from './effects.ts';
import type { Amount, EffectObject, ObjectRef, RefAt, TokenSpec } from './phrases.ts';

export type { Amount, EffectObject, RefAt, TokenSpec };

/** A number the text leaves open (X, "that many", "for each ...") counts as this many. */
export const VARIABLE_COUNT = 2;

// ---------------------------------------------------------------- abilities

export const abilitiesOf = (e: CardEffects): AbilityEffects[] => e.abilities;
export const cardText = (e: CardEffects): string => e.text;
export const shapeOf = (a: AbilityEffects): AbilityShape => a.shape;
export const parentOf = (a: AbilityEffects): number | undefined => a.parent;
export const faceOf = (a: AbilityEffects): number => a.face;
export const sentencesOf = (a: AbilityEffects | GrantedAbility): SentenceEffects[] => a.sentences;
export const recordsIn = (s: SentenceEffects): EffectRecord[] => s.effects;
export const sentenceText = (s: SentenceEffects): string => s.text;
export const isUnread = (s: SentenceEffects): boolean => s.unread !== undefined;
export const noteKinds = (s: SentenceEffects): string[] => (s.notes ?? []).map((n) => n.kind);
export const chaptersOf = (a: AbilityEffects): number[] | undefined => a.chapters;
/** A Class's or leveler's level the ability belongs to; absent for one at no level. */
export const levelOf = (a: AbilityEffects): number | undefined => a.level;
/** The keywords of a keyword line, as read ("Overload {1}{R}", "Enchant creature you control"). */
export const keywordLineTexts = (a: AbilityEffects): string[] =>
  (a.keywords ?? []).map((k) => k.normalized);
export const abilityWordOf = (a: AbilityEffects): string | undefined => a.abilityWord;

/** A printed part of an ability (cost, trigger, condition): as printed, and as read ("~" for the card). */
export interface PartText {
  text: string;
  normalized: string;
}

function part(p: { text: string; normalized?: string } | undefined): PartText | undefined {
  return p ? { text: p.text, normalized: p.normalized ?? p.text } : undefined;
}

export const costOf = (a: AbilityEffects | GrantedAbility): PartText | undefined => part(a.cost);
export const triggerOf = (a: AbilityEffects | GrantedAbility): PartText | undefined =>
  part(a.trigger);
export const conditionOf = (a: AbilityEffects | GrantedAbility): PartText | undefined =>
  part(a.condition);

/** The word that opens a printed triggered ability: When, Whenever, or At. */
export function triggerWord(e: CardEffects, a: AbilityEffects): string | undefined {
  if (!a.trigger) return undefined;
  const before = e.text.slice(a.start, a.trigger.start);
  return /\b(When|Whenever|At)\s*$/i.exec(before)?.[1]?.toLowerCase();
}

/** The same for a quoted ability, whose text holds its own opening word. */
export function grantedTriggerWord(g: GrantedAbility): string | undefined {
  if (!g.trigger) return undefined;
  return /^"?\s*(When|Whenever|At)\b/i.exec(g.text)?.[1]?.toLowerCase();
}

export const grantedShape = (g: GrantedAbility): AbilityShape => g.shape;
export const keywordAbilitiesOf = (a: AbilityEffects): KeywordAbility[] => a.keywordAbilities ?? [];
export const keywordOf = (k: KeywordAbility): string => k.keyword;

// ---------------------------------------------------------------- records

export const verbOf = (r: EffectRecord): string => r.verb;
export const objectOf = (r: EffectRecord): EffectObject | undefined => r.object;
export const sourceOf = (r: EffectRecord): EffectObject | undefined => r.source;
export const otherOf = (r: EffectRecord): EffectObject | undefined => r.other;
/**
 * The "dealt by" half of "prevent all combat damage that would be dealt to and dealt by that
 * creature": `recs` holds the "dealt to" half, the same words with the source as its object.
 */
export const mutualPrevention = (r: EffectRecord, recs: EffectRecord[]): boolean =>
  r.verb === 'prevent-damage' &&
  !r.object &&
  !!r.source &&
  recs.some(
    (x) =>
      x !== r &&
      x.verb === 'prevent-damage' &&
      x.text === r.text &&
      x.object?.text === r.source!.text,
  );
export const whoOf = (r: EffectRecord): string | undefined => r.who;
export const amountOf = (r: EffectRecord): Amount | undefined => r.amount;
export const durationOf = (r: EffectRecord): string | undefined => r.duration?.kind;
export const statsOf = (r: EffectRecord): string | undefined => r.stats;
/** The keywords a record gives, also those of what it makes a permanent become ("a 4/4 creature with flying"). */
export const keywordsOf = (r: EffectRecord): string[] =>
  r.becomes?.keywords?.length ? [...(r.keywords ?? []), ...r.becomes.keywords] : (r.keywords ?? []);
/** The card types a type change gives ("is a colorless Clue artifact": artifact). */
export const becomesTypesOf = (r: EffectRecord): string[] => r.becomes?.types ?? [];
export const counterOf = (r: EffectRecord): string | undefined => r.counter;
export const tokenOf = (r: EffectRecord): TokenSpec | undefined => r.token;
export const toOf = (r: EffectRecord): string | undefined => r.to;
export const fromOf = (r: EffectRecord): string | undefined => r.from;
export const detailOf = (r: EffectRecord): string | undefined => r.detail;
export const isOptional = (r: EffectRecord): boolean => !!r.optional;
export const grantedOf = (r: EffectRecord): GrantedAbility[] => r.granted ?? [];
export const hasRider = (r: EffectRecord, kind: string): boolean =>
  (r.riders ?? []).some((x) => x.kind === kind);

/** The record's conditions as "kind text" ("if it's red", "unless its controller pays {3}"). */
export function conditionTexts(r: EffectRecord): string[] {
  return (r.conditions ?? []).map((c) =>
    `${c.kind.replace(/-/g, ' ')} ${c.reads ?? c.text}`.trim(),
  );
}

/** The record's conditions as read: kind, words, and an "unless" condition's act. */
export const recordConditions = (r: EffectRecord): readonly EffectCondition[] => r.conditions ?? [];

/** The events the record's "would" conditions watch for ("the next time target creature would deal damage"). */
export function conditionEvents(r: EffectRecord): ReplacedEvent[] {
  return (r.conditions ?? []).flatMap((c) => (c.event ? [c.event] : []));
}

/** For a "controller" or "owner" `who`: the object the player controls or owns, as the text names it. */
export const whoRefObject = (r: EffectRecord): EffectObject | undefined => r.whoRef?.of;

/** The record's printed words. */
export const recordText = (r: EffectRecord): string => r.text;

export function riderTexts(r: EffectRecord, kind: string): string[] {
  return (r.riders ?? []).filter((x) => x.kind === kind).map((x) => x.text);
}

/** Mana a record adds, counted: the largest of its alternatives ("{W} or {U}" is one). */
export function manaAdded(r: EffectRecord): number | undefined {
  const m = r.mana;
  if (!m) return undefined;
  if (m.symbols?.length)
    return Math.max(...m.symbols.map((s) => manaSymbols(s).reduce((n, x) => n + x, 0)));
  if (m.any) {
    const v = amountValue(r.amount);
    return typeof v === 'number' ? v : v === undefined ? 1 : VARIABLE_COUNT;
  }
  return undefined;
}

/** Each mana symbol in a text as an amount: {2} is 2, {W} and {W/U} are 1; {T}, {Q}, {E}, {X} are 0. */
export function manaSymbols(text: string): number[] {
  return (text.match(/\{[^}]+\}/g) ?? []).map((s) => {
    const b = s.slice(1, -1).toUpperCase();
    if (/^\d+$/.test(b)) return Number(b);
    if (/^(?:T|Q|E|X|Y|Z|TK|CHAOS|A)$/.test(b)) return 0;
    return 1;
  });
}

// ---------------------------------------------------------------- objects

export const objectKind = (o: EffectObject): string => o.kind;
/** The card types an object may be, or its kind when it names none. */
export const objectTypes = (o: EffectObject): string[] => (o.types?.length ? o.types : [o.kind]);
export const objectWhose = (o: EffectObject): string => o.whose;
export const objectSelect = (o: EffectObject): string => o.select;
export const objectLimits = (o: EffectObject): string[] => o.limits;
export const objectWho = (o: EffectObject): string | undefined => o.who;
export const isPlayerObject = (o: EffectObject): boolean => o.kind === 'player';
export const isSelf = (o: EffectObject): boolean => o.select === 'self' || o.kind === 'self';
/** How the reference step resolved a reference ("it", "that creature"); undefined for none. */
export const objectRef = (o: EffectObject): ObjectRef | undefined => o.ref;

/** How many objects: a number, or VARIABLE_COUNT for "up to X", "any number". */
export function objectCount(o: EffectObject): number {
  const v = amountValue(o.count);
  if (typeof v === 'number') return v;
  if (v !== undefined) return VARIABLE_COUNT;
  // "Up to one" carries no count; "up to" alone may be any number.
  return o.upTo && !o.count && !/\bup to (?:one|an?)\b/i.test(o.text) ? VARIABLE_COUNT : 1;
}

/** A reference to one object ("it", "the other", "that card") rather than to a group. */
const singular = (text: string): boolean =>
  !/\b(?:them|they|those|these|rest|each|all)\b|s$/i.test(text.trim());

/**
 * The object a reference stands for. The effect layer reads "those creatures"
 * and "that card" as referenced objects and does not carry over how the object
 * it points at was chosen, so read its selection, count, owner, and limits from
 * the last of `earlier` it can mean. The label layer passes the objects of the
 * record the reference step points at (`ref.at`), and looks back through the
 * ability's earlier objects only for a reference with no such record.
 */
export function resolvedObject(o: EffectObject, earlier: EffectObject[]): EffectObject {
  if (o.select !== 'referenced') return o;
  // "The rest" are the cards not picked: not a pick drawn from them ("a creature card from
  // among them", "all creature cards revealed this way").
  const rest = o.ref?.part === 'rest';
  for (let i = earlier.length - 1; i >= 0; i--) {
    const a = earlier[i]!;
    if (a.select === 'referenced' || a.kind === 'player') continue;
    if (rest && a.ref) continue;
    const fits =
      a.kind === o.kind ||
      // A referenced card has moved: "those cards" in exile are the cards exiled from a library.
      (/^card/.test(a.kind) && /^card/.test(o.kind)) ||
      o.kind === 'object' ||
      o.kind === 'card' ||
      o.kind === 'permanent' ||
      (a.types ?? []).some((t) => objectTypes(o).includes(t));
    if (!fits) continue;
    const { count: _c, upTo: _u, ...one } = a;
    // "You may cast it. If that spell would be put into a graveyard, exile it instead": the card
    // cast is a spell now, wherever it was cast from (Dire Fleet Daredevil).
    const cast = o.kind === 'spell' && /^card-in-/.test(a.kind) ? { kind: 'spell' } : {};
    return {
      ...(singular(o.text) ? one : a),
      ...cast,
      ...(a.whose === 'any' && o.whose !== 'any' ? { whose: o.whose } : {}),
      limits: [...new Set([...a.limits, ...o.limits])],
      text: o.text,
    };
  }
  return o;
}

// ---------------------------------------------------------------- amounts

/** A plain number, X, a variable amount ("that many", "for each ..."), or undefined for none. */
export function amountValue(a: Amount | undefined): number | 'X' | 'variable' | undefined {
  if (!a) return undefined;
  // "A card for each -1/-1 counter on it": `value` is per thing counted.
  if (a.each || a.stat !== undefined || /^for each\b/i.test(a.text ?? '')) return 'variable';
  if (typeof a.value === 'number' || a.value === 'X') return a.value;
  if (a.text !== undefined) return /^an? (?:additional|extra)$/i.test(a.text) ? 1 : 'variable';
  return undefined;
}

/** An amount as a count: a number as it is, an open one as VARIABLE_COUNT, none as `fallback`. */
export function countValue(a: Amount | undefined, fallback = 1): number {
  const v = amountValue(a);
  if (typeof v === 'number') return v;
  return v === undefined ? fallback : VARIABLE_COUNT;
}
