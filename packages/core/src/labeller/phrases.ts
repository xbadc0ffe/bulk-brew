// The phrases inside an effect: the objects it acts on, players, amounts,
// tokens, mana, keywords, and counters. Each reader takes the whole phrase and
// either reads every word of it or returns undefined: nothing is skipped. The
// words come from the grammar (config/labeller.json and the card needs
// subtypes). Pure: no DOM, Node, or network.

import type { CompiledWord, DeterminerEntry, Grammar, Select, Whose } from './grammar.ts';
import { freeText } from './kept.ts';
import { splitTop } from './text.ts';

// ---------------------------------------------------------------- the model

/** How much: a number, X, a count of objects, a stat of an object, or words kept as text. */
export interface Amount {
  value?: number | 'X';
  /** "For each artifact you control": what is counted. */
  each?: EffectObject;
  /** A quantity kept as text ("that many", "equal to its power", what X is). */
  text?: string;
  /** "Its power": the stat ("power", "toughness", "mana value") and the object it is read from. */
  stat?: string;
  of?: EffectObject;
}

/**
 * How the reference step (labeller/references.ts) resolved a reference, in
 * its priority order; "unresolved" when no rule applied with confidence.
 */
export type RefRule =
  'condition' | 'clause' | 'previous' | 'cost' | 'trigger' | 'linked' | 'self' | 'unresolved';

/** A record a reference points at: its sentence and effect index, and its ability when another one. */
export interface RefAt {
  ability?: number;
  sentence: number;
  effect: number;
}

/** A reference's resolution: the rule, the record it points at, and the part of a group it takes. */
export interface ObjectRef {
  rule: RefRule;
  at?: RefAt;
  /** "One of them" (one), "a card from among them" (some), "the rest" or "the other" (rest). */
  part?: 'one' | 'some' | 'rest';
}

/** A player named by reference ("that player", "its controller"): who it turned out to be. */
export interface PlayerRef {
  rule: RefRule;
  at?: RefAt;
  /** The player's side as far as the text tells: you, an opponent, or any player. */
  whose: Whose;
  /** For a controller or owner: the object controlled or owned. */
  of?: EffectObject;
}

/** What an effect acts on. */
export interface EffectObject {
  /**
   * creature, artifact, enchantment, land, planeswalker, battle, permanent
   * (several types or none), player, spell, ability, source, any (any target),
   * card-in-graveyard, card-in-hand, card-in-library, card-in-exile, card
   * (zone not said), self (the card itself), or object (a pronoun: "it").
   */
  kind: string;
  /** The card types it may be, when the phrase names several or heads a card, spell, or permanent. */
  types?: string[];
  whose: Whose;
  select: Select;
  /** For a player: who it is ("each-opponent", "controller"). */
  who?: string;
  /** "Two target creatures": how many. */
  count?: Amount;
  upTo?: true;
  /** Color, type, stat, state, and keyword limits ("color:R", "power<=2", "attacking", "another"); with `alts`, those all alternatives share. */
  limits: string[];
  /**
   * Alternatives with limits of their own ("creature or Vehicle", "basic land card or Gate card"):
   * the object is any one of them, and must also meet `limits`. Absent when the alternatives
   * differ only in type ("artifact, creature, or enchantment with mana value 3 or less"), which `types` says.
   */
  alts?: Alternative[];
  /**
   * Limits that compare a stat with an amount ("with mana value less than or equal to the number
   * of lands you control"): each limit as it stands in `limits` ("mv<=amount") and the amount.
   */
  compare?: Comparison[];
  /** The words read, normalized. */
  text: string;
  /** A reference ("it", "that card", "the rest"): how the reference step resolved it. */
  ref?: ObjectRef;
}

/** A limit comparing a stat with an amount, and the amount: a count, a stat, or words. */
export interface Comparison {
  limit: string;
  amount: Amount;
  /** The qualifier's words, amount included: they say nothing of the object's own number. */
  text: string;
}

/** One alternative of an object: its type and the limits only it has ("subtype:Vehicle"). */
export interface Alternative {
  type: string;
  limits: string[];
  /** This alternative's own side, when the alternatives differ in it. */
  whose?: Whose;
}

export interface TokenSpec {
  count: Amount;
  power?: string;
  toughness?: string;
  /** Color letters; "C" for colorless. */
  colors?: string[];
  types: string[];
  subtypes: string[];
  supertypes?: string[];
  keywords?: string[];
  name?: string;
  tapped?: true;
  attacking?: true;
  copyOf?: EffectObject;
  /** "Except it's ...": how a copy differs, as text. */
  except?: string;
  text: string;
}

export interface ManaSpec {
  /** Plain symbols, or the alternatives of a choice ("{R} or {G}" is two). */
  symbols?: string[];
  /** Any color, or any combination. */
  any?: true;
  text: string;
}

// ---------------------------------------------------------------- helpers

/** The longest entry matching at `pos`. */
function longest<T>(
  list: CompiledWord<T>[],
  s: string,
  pos: number,
): { e: T; m: RegExpExecArray } | undefined {
  let best: { e: T; m: RegExpExecArray } | undefined;
  for (const w of list) {
    // A qualifier ending in an amount is read by `compared`, its amount whole.
    if (w.amount) continue;
    w.re.lastIndex = pos;
    const m = w.re.exec(s);
    if (m && (!best || m[0].length > best.m[0].length)) best = { e: w.e, m };
  }
  return best;
}

/** The first entry matching the whole text. */
function whole<T>(list: CompiledWord<T>[], s: string): { e: T; m: RegExpExecArray } | undefined {
  for (const w of list) {
    w.re.lastIndex = 0;
    const m = w.re.exec(s);
    if (m && m[0].length === s.length) return { e: w.e, m };
  }
  return undefined;
}

export function numberOf(word: string, g: Grammar): number | 'X' | undefined {
  const w = word.toLowerCase();
  if (/^\d+$/.test(w)) return Number(w);
  if (w === 'x') return 'X';
  return g.numbers.get(w);
}

/** A limit with "{n}", "{kw}", "{color}", "{type}", "{counter}", "{name}", "{subs}" filled from the match. */
function fill(limit: string, m: RegExpExecArray, g: Grammar): string {
  const gr = m.groups ?? {};
  // "that's a Wolf or a Werewolf": each subtype, as alternatives; words that are not all
  // subtypes stay as printed.
  if (limit.includes('{subs}')) {
    const words = (gr.text ?? '').split(/ or (?:an? )?/);
    const subs = words.map((w) => g.subtypes.get(w)?.subtype);
    return subs.every((x) => x !== undefined)
      ? limit.replace('{subs}', [...new Set(subs)].join('|'))
      : `is:${gr.text ?? ''}`;
  }
  return (
    limit
      .replace('{n}', () => String(gr.n !== undefined ? (numberOf(gr.n, g) ?? gr.n) : ''))
      .replace('{kw}', (gr.kw ?? '').toLowerCase())
      .replace('{color}', g.colors.get((gr.color ?? '').toLowerCase()) ?? gr.color ?? '')
      .replace('{type}', (gr.type ?? '').toLowerCase())
      .replace('{counter}', gr.counter ?? '')
      .replace('{name}', gr.name ?? '')
      .replace('{text}', gr.text ?? '')
      // "with flying or reach": each keyword, as alternatives.
      .replace(
        '{kws}',
        (gr.text ?? '')
          .toLowerCase()
          .split(/ or | and |, /)
          .join('|'),
      )
  );
}

// ---------------------------------------------------------------- amounts

export function parseAmount(t: string, g: Grammar): Amount | undefined {
  const n = numberOf(t, g);
  if (n !== undefined) return { value: n };
  // "Draws an additional card": one more.
  if (/^an additional$/i.test(t)) return { value: 1 };
  if (g.amounts.test(t)) return { text: t };
  return undefined;
}

const STATS = 'power|toughness|mana value|loyalty';

/** The object a possessive names: "its" is "it", "their" is "them", "that creature's" is "that creature". */
export function possessor(t: string, g: Grammar): EffectObject | undefined {
  const w = t.toLowerCase();
  if (w === 'its' || w === 'his or her' || w === 'his' || w === 'her') return parseObject('it', g);
  if (w === 'their') return parseObject('them', g);
  const m = /^(.+?)(?:'s|s')$/.exec(t);
  return m ? parseObject(m[1]!, g) : undefined;
}

/** A stat of an object: "its power", "that card's mana value", "the power of target creature". */
export function parseStat(t: string, g: Grammar): Amount | undefined {
  const m =
    new RegExp(`^(?<of>.+?) (?<stat>${STATS})$`).exec(t) ??
    new RegExp(`^the (?<stat>${STATS}) of (?<obj>.+)$`).exec(t);
  if (!m) return undefined;
  const of = m.groups!.obj ? parseObject(m.groups!.obj, g) : possessor(m.groups!.of!, g);
  if (!of || of.kind === 'player') return undefined;
  return { text: t, stat: m.groups!.stat!, of };
}

/**
 * A count: "the number of creatures you control" counts each of them (`each`); "twice the
 * number of ..." counts two for each; "the number of +1/+1 counters on it" is a stat of the
 * object, the counters of that kind on it.
 */
export function parseCountOf(t: string, g: Grammar): Amount | undefined {
  // "3 plus the number of artifacts you control": the count, its base kept in the words.
  const plus = /^(?:\d+|one|two|three|four|five) plus (the number of .+)$/i.exec(t);
  if (plus) {
    const c = parseCountOf(plus[1]!, g);
    return c && c.value === undefined ? { ...c, text: t } : undefined;
  }
  // "The number of creatures you control plus the number of Foods you control": either one,
  // as alternatives of one object ("creatures and Foods you control").
  const sum = /^the number of (.+?) plus the number of (.+)$/i.exec(t);
  if (sum) {
    const [a, b] = [sum[1]!, sum[2]!];
    const side = / (?:you control|on the battlefield)$/;
    const qa = side.exec(a);
    const qb = side.exec(b);
    const both = qa && qb && qa[0] === qb[0] ? `${a.slice(0, qa.index)} and ${b}` : `${a} and ${b}`;
    const each = parseObject(both, g);
    return each && each.select !== 'referenced' ? { text: t, each } : undefined;
  }
  const m = /^(?:(?<n>twice|\w+ times) )?the number of (?<what>.+)$/i.exec(t);
  if (!m) return undefined;
  const n = m.groups!.n;
  const times =
    n === undefined ? undefined : n.toLowerCase() === 'twice' ? 2 : numberOf(n.split(' ')[0]!, g);
  if (n !== undefined && times === undefined) return undefined;
  const what = m.groups!.what!;
  const counters = /^(?:(?<kind>[+-]\d+\/[+-]\d+|[a-z]+) )?counters on (?<of>.+)$/.exec(what);
  if (counters) {
    const of = parseObject(counters.groups!.of!, g);
    if (!of || of.kind === 'player' || times !== undefined) return undefined;
    const kind = counters.groups!.kind;
    return { text: t, stat: kind ? `${kind} counters` : 'counters', of };
  }
  const each = parseObject(what, g);
  if (!each || each.select === 'referenced') return undefined;
  return { text: t, each, ...(times !== undefined ? { value: times } : {}) };
}

export function parseStats(t: string): string | undefined {
  // A change ("+2/+2") or a base ("4/4"), never a mix.
  return /^[+-](?:\d+|X|\*)\/[+-](?:\d+|X|\*)$|^(?:\d+|X|\*)\/(?:\d+|X|\*)$/.test(t)
    ? t
    : undefined;
}

// ---------------------------------------------------------------- players

export interface PlayerReading {
  who: string;
  whose: Whose;
  select: Select;
  /** For a controller or owner: the object it controls or owns ("its" is "it"). */
  of?: EffectObject;
}

export function parsePlayer(t: string, g: Grammar): PlayerReading | undefined {
  const p = whole(g.players, t);
  if (p) {
    const out: PlayerReading = { who: p.e.who, whose: p.e.whose, select: p.e.select };
    // "Its controller", "that creature's owner": the object is read for the reference step.
    const m = /^(.+?) (?:owner|controller)s?$/i.exec(t);
    const of = (p.e.who === 'controller' || p.e.who === 'owner') && m && possessor(m[1]!, g);
    if (of && of.kind !== 'player') out.of = of;
    return out;
  }
  // "Target creature's owner", "the controller of target spell".
  const m =
    /^(?<of>.+?)(?:'s|s') (?<who>owner|controller)s?$/.exec(t) ??
    /^the (?<who>owner|controller)s? of (?<of>.+)$/i.exec(t);
  if (!m) return undefined;
  const o = parseObject(m.groups!.of!, g);
  if (!o || o.kind === 'player') return undefined;
  return { who: m.groups!.who!, whose: 'any', select: o.select, of: o };
}

// ---------------------------------------------------------------- objects

interface Word {
  cls: 'color' | 'type' | 'super' | 'sub' | 'group' | 'noun' | 'adj';
  value: string;
  neg: boolean;
  len: number;
  /** The separator before it: "or", "and", ",", or "" for none. */
  sep: string;
  limit?: string;
  kind?: string;
  whose?: Whose;
}

const subtypeReCache = new WeakMap<Grammar, RegExp>();
function subtypeRe(g: Grammar): RegExp {
  let re = subtypeReCache.get(g);
  if (!re) {
    const words = [...g.subtypes.keys()].sort((a, b) => b.length - a.length);
    re = new RegExp(
      `(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w'-])`,
      'y',
    );
    subtypeReCache.set(g, re);
  }
  return re;
}

/** One word before an object's noun, at `pos`. */
function wordAt(s: string, pos: number, g: Grammar): Omit<Word, 'sep'> | undefined {
  const rest = s.slice(pos);
  const neg = /^non-?/i.exec(rest);
  const at = neg ? pos + neg[0].length : pos;
  const w = /^[a-z]+/i.exec(s.slice(at))?.[0] ?? '';
  const lower = w.toLowerCase();
  const end = (n: number) => at + n - pos;
  if (w) {
    if (g.colors.has(lower) || lower === 'colorless')
      return { cls: 'color', value: g.colors.get(lower) ?? 'C', neg: !!neg, len: end(w.length) };
    if (g.cardTypes.has(lower))
      return { cls: 'type', value: g.cardTypes.get(lower)!, neg: !!neg, len: end(w.length) };
    if (g.supertypes.has(lower))
      return { cls: 'super', value: lower, neg: !!neg, len: end(w.length) };
    const grp = /^(\w+?)s?$/.exec(lower)?.[1];
    if (grp && g.groups.has(grp))
      return { cls: 'group', value: grp, neg: !!neg, len: end(w.length) };
  }
  const sub = subtypeRe(g);
  sub.lastIndex = at;
  const m = sub.exec(s);
  if (m)
    return { cls: 'sub', value: g.subtypes.get(m[0])!.subtype, neg: !!neg, len: end(m[0].length) };
  // "nontoken" and the like: a whole word, not "non-" before a type.
  const noun = longest(g.nouns, s, pos);
  if (noun)
    return {
      cls: 'noun',
      value: noun.m[0].toLowerCase(),
      kind: noun.e.kind,
      neg: false,
      len: noun.m[0].length,
      ...(noun.e.whose ? { whose: noun.e.whose } : {}),
      ...(noun.e.limit ? { limit: noun.e.limit } : {}),
    };
  const adj = longest(g.adjectives, s, pos);
  if (adj)
    return {
      cls: 'adj',
      value: adj.m[0],
      neg: false,
      len: adj.m[0].length,
      ...(adj.e.limit ? { limit: fill(adj.e.limit, adj.m, g) } : {}),
    };
  return undefined;
}

const SEP = /^(?:, or |, and\/or |, and | and\/or | or | and |, )/;
const HEADS = new Set(['type', 'sub', 'group', 'noun']);

/** One object phrase: a reference, a player, or determiner, words, noun, and qualifiers. */
export function parseObject(t: string, g: Grammar, zone?: string): EffectObject | undefined {
  if (!t || t !== t.trim()) return undefined;
  const ref = reference(t, g);
  if (ref) return ref;
  // "Enchanted creature and other creatures that share a creature type with it": a reference
  // and another noun phrase are two recipients, which `parseObjects` reads apart.
  const and = / and /.exec(t);
  if (and && reference(t.slice(0, and.index), g)) return undefined;
  const p = parsePlayer(t, g);
  if (p) {
    // "Choose two target players": as an object the count is kept, which the player word drops.
    const q = quantified(t, g, zone);
    if (q?.kind === 'player' && (q.count || q.upTo)) return q;
    return { kind: 'player', whose: p.whose, select: p.select, who: p.who, limits: [], text: t };
  }
  const o = quantified(t, g, zone) ?? either(t, g, zone);
  // An object of a type that its own limits rule out (a creature that is no creature) is a
  // misread joining of alternatives; such words are left unread.
  if (o && !o.alts && o.types?.some((x) => o.limits.includes(`not-type:${x}`))) return undefined;
  return o && attachedOne(o, g) ? attached(o) : o;
}

/** "Enchanted Wall", "enchanted creature card": with no determiner and one of it, the one attached. */
function attachedOne(o: EffectObject, g: Grammar): boolean {
  const m = /^(enchanted|equipped) (?:.* )?(\S+)$/i.exec(o.text);
  if (!m || o.select !== 'each' || o.count || !o.limits.includes(m[1]!.toLowerCase())) return false;
  if (/\b(?:controls?|with|without|in|from|that|of)\b/i.test(o.text)) return false;
  const head = m[2]!;
  return !/s$/i.test(head) || g.subtypes.get(head)?.subtype === head;
}

function attached(o: EffectObject): EffectObject {
  return {
    ...o,
    select: 'attached',
    limits: o.limits.filter((l) => l !== 'enchanted' && l !== 'equipped'),
  };
}

const PERMANENT_KINDS = new Set([
  'creature',
  'artifact',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
  'permanent',
]);

/**
 * "An opponent or a permanent an opponent controls", "you, a planeswalker you control, or a
 * creature you control": whole noun phrases joined by "or", one object with an alternative each.
 */
function either(t: string, g: Grammar, zone: string | undefined): EffectObject | undefined {
  if (!/ or /.test(t) || / and /.test(t)) return undefined;
  const parts = splitTop(t, ', ').flatMap((x, i, all) =>
    splitTop(i === all.length - 1 && all.length > 1 ? x.replace(/^or /, '') : x, ' or '),
  );
  const shared = parts.length < 2 ? undefined : sharedTarget(parts);
  if (!shared) return undefined;
  const objs: EffectObject[] = [];
  for (const x of shared) {
    const o = parseObject(x, g, zone);
    // An alternative's own amount comparison has no place in one object's limits.
    if (!o || o.alts || o.count || o.compare || (o.types?.length ?? 0) > 1) return undefined;
    objs.push(o);
  }
  const first = objs[0]!;
  const same = <K extends keyof EffectObject>(k: K) => objs.every((o) => o[k] === first[k]);
  // "Destroy all lands or all creatures", "exile ~ or up to one target creature": a choice
  // between two things to do, not one object.
  if (
    objs.some((o) => o.select === 'each') ||
    (!same('select') && objs.some((o) => o.select === 'target' || o.select === 'self'))
  )
    return undefined;
  // "A red creature card or an artifact creature card from your hand": the zone may be either's.
  if (!same('kind') && objs.some((o) => o.kind === 'card' || o.kind.startsWith('card-in-')))
    return undefined;
  const whose = same('whose') ? first.whose : 'any';
  const typeOf = (o: EffectObject) => o.types?.[0] ?? o.kind;
  // "A Plains or a white permanent": permanents of either type; "a basic land card or a Desert card": any card.
  const permanents = objs.every((o) => PERMANENT_KINDS.has(o.kind));
  const kind = same('kind') ? first.kind : permanents ? 'permanent' : 'any';
  const open = objs.some((o) => o.kind === kind && !o.types?.length);
  const types = open ? [] : [...new Set(objs.map(typeOf))];
  const alts = objs.map((o) => ({
    type: typeOf(o),
    limits: o.limits,
    ...(whose === 'any' && o.whose !== 'any' ? { whose: o.whose } : {}),
  }));
  return {
    kind,
    ...(types.length ? { types } : {}),
    whose,
    select: same('select') ? first.select : 'chosen',
    limits: [],
    ...(alts.some((x) => x.limits.length || x.whose) ? { alts } : {}),
    text: t,
  };
}

interface Qualified {
  limits: string[];
  whose?: Whose;
  zone?: string;
  compare?: Comparison[];
}

/** The qualifiers from `pos` to the end, or undefined when one is not known. */
function qualifiers(t: string, pos: number, g: Grammar): Qualified | undefined {
  const out: Qualified = { limits: [] };
  while (pos < t.length) {
    if (t[pos] !== ' ') return undefined;
    const q = longest(g.qualifiers, t, pos + 1);
    if (!q) return compared(t, pos + 1, g, out);
    if (q.e.limit) out.limits.push(fill(q.e.limit, q.m, g));
    if (q.e.whose) out.whose = q.e.whose;
    if (q.e.zone) out.zone = q.e.zone;
    pos += 1 + q.m[0].length;
  }
  return out;
}

/**
 * An amount a stat is compared with: a number or X, a count, a stat of an object, or words the
 * vocabulary holds. Kept as text: a count of what is no object ("the number of colors of mana
 * spent to cast this spell", "the amount of life you gained this turn"), the greatest stat among
 * a group, and a sum ("1 plus the sacrificed creature's mana value"), which no amount adds up.
 */
function amountOf(t: string, g: Grammar): Amount | undefined {
  const n = numberOf(t, g);
  if (n !== undefined) return { value: n };
  const sum = /^(\w+) plus (.+)$/i.exec(t);
  if (sum && numberOf(sum[1]!, g) !== undefined && amountOf(sum[2]!, g)) return { text: t };
  return (
    parseStat(t, g) ??
    parseCountOf(t, g) ??
    (g.amounts.test(t) || (COUNTED.test(t) && freeText(t, g)) ? { text: t } : undefined)
  );
}

const COUNTED = new RegExp(`^the (?:(?:number|amount) of|greatest (?:${STATS}) among) `, 'i');

/**
 * "With mana value less than or equal to the number of lands you control from your hand": a
 * qualifier ending in an amount. The amount runs to the longest end where it reads whole and the
 * qualifiers after it read too; its limit ("mv<=amount") goes with the others, and the amount
 * beside it in `compare`.
 */
function compared(t: string, pos: number, g: Grammar, before: Qualified): Qualified | undefined {
  for (const w of g.qualifiers) {
    if (!w.amount || !w.e.limit) continue;
    w.re.lastIndex = pos;
    const m = w.re.exec(t);
    if (!m) continue;
    const from = pos + m[0].length;
    for (let end = t.length; end > from; end = t.lastIndexOf(' ', end - 1)) {
      const words = t.slice(from, end);
      // A count names its zone with "in" ("cards in your graveyard"); "from your hand" says where
      // the object itself comes from.
      if (/\bfrom\b/i.test(words)) continue;
      const amount = amountOf(words, g);
      if (!amount) continue;
      const rest = qualifiers(t, end, g);
      if (!rest) continue;
      const limit = fill(w.e.limit, m, g);
      const whose = rest.whose ?? before.whose;
      const zone = rest.zone ?? before.zone;
      return {
        limits: [...before.limits, limit, ...rest.limits],
        ...(whose ? { whose } : {}),
        ...(zone ? { zone } : {}),
        compare: [
          ...(before.compare ?? []),
          { limit, amount, text: t.slice(pos, end) },
          ...(rest.compare ?? []),
        ],
      };
    }
  }
  return undefined;
}

/** A reference ("it", "~", "enchanted creature") and any qualifiers after it ("~ from your graveyard"). */
function reference(t: string, g: Grammar): EffectObject | undefined {
  for (const w of g.references) {
    w.re.lastIndex = 0;
    const m = w.re.exec(t);
    if (!m) continue;
    const q = qualifiers(t, m[0].length, g);
    if (!q) continue;
    const e = w.e;
    const n = m.groups?.n !== undefined ? numberOf(m.groups.n, g) : undefined;
    // A card named by itself or a pronoun, in a zone, is a card in that zone.
    const kind =
      q.zone && (e.kind === 'self' || e.kind === 'object' || e.kind === 'card')
        ? `card-in-${q.zone}`
        : e.kind;
    const limits = [...(e.limit ? [fill(e.limit, m, g)] : []), ...q.limits];
    return {
      kind,
      whose: q.whose ?? e.whose ?? 'any',
      select: e.select,
      ...(n !== undefined && n !== 1 ? { count: { value: n } } : {}),
      ...(e.upTo ? { upTo: true as const } : {}),
      limits: [...new Set(limits)],
      ...(q.compare ? { compare: q.compare } : {}),
      text: t,
    };
  }
  return undefined;
}

function quantified(t: string, g: Grammar, zone: string | undefined): EffectObject | undefined {
  let pos = 0;
  const limits: string[] = [];
  let select: Select = 'each';
  let upTo = false;
  let count: Amount | undefined;
  const det: { e: DeterminerEntry; m: RegExpExecArray } | undefined = longest(g.determiners, t, 0);
  if (det && t[det.m[0].length] === ' ') {
    select = det.e.select;
    if (det.e.upTo) upTo = true;
    if (det.e.limit) limits.push(det.e.limit);
    const n = det.m.groups?.n;
    if (n !== undefined) {
      const v = numberOf(n, g);
      if (v !== undefined && v !== 1) count = { value: v };
    }
    pos = det.m[0].length + 1;
  }
  // The words before the qualifiers; a card type or noun ends them unless a type or noun follows.
  const ws: Word[] = [];
  let sep = '';
  for (;;) {
    const w = wordAt(t, pos, g);
    if (!w) break;
    const prev = ws[ws.length - 1];
    if (prev && HEADS.has(prev.cls) && !HEADS.has(w.cls) && sep === '') break;
    if (prev?.cls === 'noun' && sep === '') break;
    ws.push({ ...w, sep });
    pos += w.len;
    const sm = SEP.exec(t.slice(pos));
    if (sm && wordAt(t, pos + sm[0].length, g)) {
      sep = sm[0].includes('or') ? 'or' : sm[0].includes('and') ? 'and' : ',';
      pos += sm[0].length;
      continue;
    }
    if (t[pos] === ' ') {
      const next = wordAt(t, pos + 1, g);
      const last = ws[ws.length - 1]!;
      if (next && (!HEADS.has(last.cls) || HEADS.has(next.cls)) && last.cls !== 'noun') {
        sep = '';
        pos += 1;
        continue;
      }
    }
    break;
  }
  if (!ws.length) return undefined;
  // The qualifiers after the noun.
  const q = qualifiers(t, pos, g);
  if (!q) return undefined;
  limits.push(...q.limits);
  // "The exiled card" is a card in exile, whatever exiled it.
  const exiled = ws.some((w) => w.cls === 'adj' && w.limit === 'exiled') ? 'exile' : undefined;
  return assemble(
    t,
    ws,
    {
      select,
      upTo,
      count,
      limits,
      whose: q.whose,
      zone: q.zone ?? zone ?? exiled,
      compare: q.compare,
    },
    g,
  );
}

/**
 * "Black and red creatures" are both colors; "blue spells and red spells" are either, as each
 * color has its noun: "and" joins colors only when it joins one color word to the next.
 */
function colorLimit(ws: Word[], colors: Word[]): string {
  const both = colors
    .slice(1)
    .some((w) => w.sep === 'and' && ws[ws.indexOf(w) - 1]?.cls === 'color');
  return `color:${[...new Set(colors.map((w) => w.value))].join(both ? '&' : '|')}`;
}

/** What the determiner and the qualifiers say of an object, beside its words. */
interface Framing {
  select: Select;
  upTo: boolean;
  count?: Amount | undefined;
  limits: string[];
  whose?: Whose | undefined;
  zone?: string | undefined;
  compare?: Comparison[] | undefined;
}

function assemble(t: string, ws: Word[], o: Framing, g: Grammar): EffectObject | undefined {
  const limits = [...o.limits];
  const whose = o.whose;
  // Colors: joined by "or" any of them, by "and" all of them.
  const colors = ws.filter((w) => w.cls === 'color' && !w.neg);
  if (colors.length) limits.push(colorLimit(ws, colors));
  // Each separator starts an alternative: "red creature or red planeswalker" is two.
  const segOf = new Map<Word, number>();
  ws.forEach((w, i) =>
    segOf.set(w, (i ? segOf.get(ws[i - 1]!)! : 0) + (i && w.sep !== '' ? 1 : 0)),
  );
  for (const w of ws) {
    if (w.neg) {
      const k =
        w.cls === 'color'
          ? 'color'
          : w.cls === 'super'
            ? 'supertype'
            : w.cls === 'type'
              ? 'type'
              : 'subtype';
      limits.push(`not-${k}:${w.value}`);
    } else if (w.cls === 'super') limits.push(`supertype:${w.value}`);
    else if (w.cls === 'adj' && w.limit) limits.push(w.limit);
  }
  // The noun phrase: alternatives split by separators; a trailing noun is the category of all.
  let heads = ws.filter((w) => HEADS.has(w.cls) && !w.neg);
  if (!heads.length) return undefined;
  let category: Word | undefined;
  const lastHead = heads[heads.length - 1]!;
  if (lastHead.cls === 'noun' && heads.length > 1 && lastHead.sep === '') category = heads.pop();
  else if (lastHead.cls === 'noun' && heads.length === 1 && lastHead.kind !== 'player')
    category = heads.pop();
  // "A basic land card or Gate card": the category said again in an earlier alternative.
  // "Legendary spells and artifact spells": a repeated noun with no other head beside it is an
  // alternative of its own, any spell that is legendary.
  // With no other head at all ("red spells and white spells"), the colors say it alone.
  const alone = (h: Word) => !heads.some((x) => x !== h && segOf.get(x) === segOf.get(h));
  const again = (h: Word) => h.cls === 'noun' && h.value === category?.value;
  const typed = heads.some((h) => !again(h));
  const repeated = category ? heads.filter((h) => again(h) && (!typed || !alone(h))) : [];
  if (repeated.length) heads = heads.filter((h) => !repeated.includes(h));
  const alts: Word[][] = [];
  for (const h of heads) {
    const prev = alts[alts.length - 1];
    if (!prev || segOf.get(h) !== segOf.get(prev[0]!)) alts.push([h]);
    else prev.push(h);
  }
  // "Artifact spells and colorless spells", "Spider spells and noncreature spells": the trailing
  // noun alone after a separator, past other heads, closes an alternative of its own.
  if (category && heads.length && alone(category)) {
    const last = heads[heads.length - 1]!;
    if (segOf.get(category)! > segOf.get(last)!) alts.push([category]);
  }
  if (alts.length > 1) {
    const own = alternatives(ws, alts, segOf, [category, ...repeated], g);
    // "Target artifact, enchantment, or creature with flying": a qualifier only a creature can
    // meet belongs to the last alternative, the creature, not to every one before it.
    const headType = (a: Word[]) => typeOf(a[a.length - 1]!, g);
    const lone =
      headType(alts[alts.length - 1]!) === 'creature' &&
      alts.some((a) => headType(a) !== 'creature')
        ? o.limits.filter((l) => CREATURE_ONLY.test(l))
        : [];
    limits.splice(0, limits.length, ...o.limits.filter((l) => !lone.includes(l)), ...own.shared);
    let altList = own.alts;
    if (lone.length) {
      const base = altList ?? alts.map((a) => ({ type: headType(a), limits: [] as string[] }));
      altList = base.map((x, i) =>
        i === base.length - 1 ? { ...x, limits: [...x.limits, ...lone] } : x,
      );
    }
    return finish(t, alts, category, o, limits, own.whose ?? whose, g, altList);
  }
  return finish(t, alts, category, o, limits, whose, g);
}

/** Limits only a creature meets: a stat, a creature keyword, a combat role. */
const CREATURE_ONLY =
  /^(?:power|toughness)\b|^(?:no-)?keyword:|^(?:attacking|blocking|blocked|unblocked)(?:\||$)/;

function typeOf(w: Word, g: Grammar): string {
  if (w.cls === 'type') return w.value;
  if (w.cls === 'sub') return g.subtypes.get(w.value)!.type;
  if (w.cls === 'group') return 'creature';
  return w.kind ?? 'permanent';
}

/** The limits a run of words before a noun sets: colors, negations, supertypes, adjectives, subtypes, and types besides the head. */
function wordLimits(
  words: Word[],
  head: Word | undefined,
  g: Grammar,
): { limits: string[]; whose?: Whose } {
  const limits: string[] = [];
  let whose: Whose | undefined;
  const colors = words.filter((w) => w.cls === 'color' && !w.neg);
  if (colors.length) limits.push(colorLimit(words, colors));
  const subs: string[] = [];
  for (const w of words) {
    if (w.neg) {
      const k =
        w.cls === 'color'
          ? 'color'
          : w.cls === 'super'
            ? 'supertype'
            : w.cls === 'type'
              ? 'type'
              : 'subtype';
      limits.push(`not-${k}:${w.value}`);
    } else if (w.cls === 'super') limits.push(`supertype:${w.value}`);
    else if (w.cls === 'adj' && w.limit) limits.push(w.limit);
    else if (w.cls === 'sub') subs.push(w.value);
    else if (w.cls === 'group') subs.push(...(g.groups.get(w.value) ?? []));
    else if (w.cls === 'type' && w !== head) limits.push(`type:${w.value}`);
    if (w.cls === 'noun' && w.limit) limits.push(w.limit);
    if (w.whose) whose = w.whose;
  }
  if (subs.length) limits.push(`subtype:${[...new Set(subs)].join('|')}`);
  return { limits: [...new Set(limits)], ...(whose ? { whose } : {}) };
}

/**
 * Each alternative's own limits, when the words give them: "red creature or white planeswalker",
 * "creature or Vehicle". Words before the first noun that no later alternative repeats are shared
 * ("untapped artifact or creature"), as are limits every alternative has. Undefined when nothing
 * differs between the alternatives but their types.
 */
function alternatives(
  ws: Word[],
  alts: Word[][],
  segOf: Map<Word, number>,
  skip: (Word | undefined)[],
  g: Grammar,
): { shared: string[]; alts?: Alternative[]; whose?: Whose } {
  const segs = alts.map((a) => segOf.get(a[0]!)!);
  const groups: Word[][] = alts.map(() => []);
  for (const w of ws) {
    if (skip.includes(w)) continue;
    const s = segOf.get(w)!;
    // A word in a run with no noun of its own goes with the next noun ("black or red creature or Vehicle").
    let i = segs.findIndex((x) => x >= s);
    if (i < 0) i = alts.length - 1;
    groups[i]!.push(w);
  }
  const firstHead = ws.indexOf(alts[0]![0]!);
  const bare = alts.slice(1).every((a, i) => groups[i + 1]!.length === a.length && a.length === 1);
  const noCategory = !skip.slice(1).some(Boolean);
  // "Legendary spells and artifact spells": the first alternative has its own noun, so the words
  // before it are its own.
  const head0 = alts[0]![alts[0]!.length - 1]!;
  const closed = head0.cls === 'noun' && head0.value === skip[0]?.value;
  const prefix =
    bare && noCategory && !closed ? groups[0]!.filter((w) => ws.indexOf(w) < firstHead) : [];
  const shared = wordLimits(prefix, undefined, g);
  const own = alts.map((a, i) => {
    const words = groups[i]!.filter((w) => !prefix.includes(w));
    return wordLimits(words, a[a.length - 1]!, g);
  });
  // "Target spell or nonland permanent": a spell is never a land, so "nonland" holds of both.
  const meets = (l: string, i: number) =>
    own[i]!.limits.includes(l) ||
    (l === 'not-type:land' &&
      ['spell', 'instant', 'sorcery'].includes(typeOf(alts[i]!.at(-1)!, g)));
  const common = [...new Set(own.flatMap((x) => x.limits))].filter((l) =>
    own.every((_, i) => meets(l, i)),
  );
  // "Target opponent or planeswalker": the side is the opponent's alone, not the planeswalker's.
  const side = (x: { whose?: Whose }) => x.whose ?? 'any';
  const split = !shared.whose && own.some((x) => side(x) !== side(own[0]!));
  const whose = shared.whose ?? (split ? undefined : own.find((x) => x.whose)?.whose);
  const sharedLimits = [...shared.limits, ...common];
  const rest = own.map((x) => x.limits.filter((l) => !common.includes(l)));
  if (!split && rest.every((x) => !x.length))
    return { shared: sharedLimits, ...(whose ? { whose } : {}) };
  // "A Mountain or Plains card", "Goblins and Orcs": a subtype names its type, so one limit says it.
  if (!split && rest.every((x) => x.length === 1 && x[0]!.startsWith('subtype:'))) {
    const subs = rest.flatMap((x) => x[0]!.slice('subtype:'.length).split('|'));
    return {
      shared: [...sharedLimits, `subtype:${[...new Set(subs)].join('|')}`],
      ...(whose ? { whose } : {}),
    };
  }
  return {
    shared: sharedLimits,
    alts: alts.map((a, i) => ({
      type: typeOf(a[a.length - 1]!, g),
      limits: rest[i]!,
      ...(split && own[i]!.whose && own[i]!.whose !== 'any' ? { whose: own[i]!.whose } : {}),
    })),
    ...(whose ? { whose } : {}),
  };
}

function finish(
  t: string,
  alts: Word[][],
  category: Word | undefined,
  o: Framing,
  limits: string[],
  whose: Whose | undefined,
  g: Grammar,
  own?: Alternative[],
): EffectObject {
  const subs: string[] = [];
  const altTypes: string[] = [];
  for (const alt of alts) {
    const head = alt[alt.length - 1]!;
    altTypes.push(typeOf(head, g));
    // With alternatives read one by one, their words are already in their limits.
    if (alts.length > 1) continue;
    for (const w of alt) {
      if (w.cls === 'sub') subs.push(w.value);
      if (w.cls === 'group') subs.push(...(g.groups.get(w.value) ?? []));
      if (w !== head && w.cls === 'type' && alts.length === 1) limits.push(`type:${w.value}`);
      if (w.whose) whose = w.whose;
      if (w.cls === 'noun' && w.limit) limits.push(w.limit);
    }
  }
  if (subs.length) limits.push(`subtype:${[...new Set(subs)].join('|')}`);
  const types = [...new Set(altTypes)];
  let kind: string;
  let typeList: string[] | undefined;
  if (category) {
    if (category.whose) whose = category.whose;
    if (category.limit) limits.push(category.limit);
    const ck = category.kind ?? 'permanent';
    const cardTypes = types.filter((x) => x !== 'spell');
    if (ck === 'card') kind = o.zone ? `card-in-${o.zone}` : 'card';
    else if (ck === 'token') {
      limits.push('token');
      kind = cardTypes.length === 1 ? cardTypes[0]! : 'permanent';
    } else kind = ck;
    if (cardTypes.length && !(ck === 'token' && cardTypes.length === 1)) typeList = cardTypes;
    // An alternative that is the noun itself ("legendary spells and artifact spells") is any type.
    if (alts.length > 1 && types.includes(ck))
      typeList = types.some((x) => x !== ck && !g.cardTypes.has(x)) ? types : undefined;
    // "Target spell or nonland permanent": a spell too, as "target spell or permanent" says.
    if (ck === 'permanent' && types.includes('spell'))
      typeList = ['spell', ...(cardTypes.length ? cardTypes : ['permanent'])];
  } else {
    const spells = types.every((x) => x === 'instant' || x === 'sorcery');
    const stack = types.every((x) => ['spell', 'ability', 'instant', 'sorcery'].includes(x));
    if (types.length === 1 && !spells) kind = types[0]!;
    else if (spells) {
      kind = 'spell';
      typeList = types;
    } else if (stack) {
      // "target spell or ability": an object on the stack.
      kind = types.includes('ability') ? 'object' : 'spell';
      typeList = types;
    } else if (types.includes('player')) {
      kind = 'any';
      typeList = types;
    } else {
      kind = 'permanent';
      typeList = types;
    }
  }
  if (kind === 'spell' && typeList?.length === 0) typeList = undefined;
  // "lands from your graveyard": a permanent type in a zone is a card there.
  if (
    o.zone &&
    !kind.startsWith('card') &&
    g.cardTypes.has(kind) &&
    kind !== 'instant' &&
    kind !== 'sorcery'
  ) {
    typeList = [kind];
    kind = `card-in-${o.zone}`;
  }
  return {
    kind,
    ...(typeList && typeList.length ? { types: typeList } : {}),
    whose: whose ?? 'any',
    select: o.select,
    ...(o.count ? { count: o.count } : {}),
    ...(o.upTo ? { upTo: true as const } : {}),
    limits: [...new Set(limits)],
    ...(own ? { alts: own } : {}),
    ...(o.compare ? { compare: o.compare } : {}),
    text: t,
  };
}

/**
 * "Target opponent, creature an opponent controls, or planeswalker an opponent controls": in a
 * list of alternatives after "target", a noun with no determiner of its own is targeted too.
 */
function sharedTarget(parts: string[]): string[] | undefined {
  const det = /^(?:up to \w+ )?(?:another )?target /i.exec(parts[0]!)?.[0];
  if (!det || parts.slice(1).every((p) => DETERMINED.test(p))) return parts;
  // "Target legendary permanent that's an artifact, creature, or enchantment": the list
  // belongs to an inner noun, which this reader does not follow, so it is left unread.
  if (/ (?:a|an|the) /i.test(parts[0]!)) return undefined;
  return parts.map((p, i) => (i && !DETERMINED.test(p) ? det + p : p));
}

/** One or more objects joined by "and" or commas ("target creature and each player"). */
export function parseObjects(t: string, g: Grammar, zone?: string): EffectObject[] | undefined {
  const one = parseObject(t, g, zone);
  if (one) return [one];
  // "Target creature card and up to one target Cleric, Rogue, Warrior, or Wizard creature card
  // from your graveyard": two items, the second a list of kinds the comma split would break.
  const pair = splitTop(t, ' and ');
  if (pair.length === 2 && !pair[0]!.includes(', ') && pair[1]!.includes(', ')) {
    const right = parseObject(pair[1]!, g, zone);
    const where = ZONED.exec(pair[1]!)?.[0];
    let left = parseObject(pair[0]!, g, zone);
    if (left?.kind === 'card' && where) left = parseObject(pair[0]! + where, g, zone) ?? left;
    if (left && right) return [left, right];
  }
  const split = splitTop(t, ', ').flatMap((p, i, all) => {
    const q = i === all.length - 1 ? p.replace(/^(?:and|or|and\/or) /, '') : p;
    // "~, all creatures and planeswalkers with mana value 3 or less, and ...": an item of the
    // list that reads whole is one object, its qualifier over both nouns.
    if (all.length > 1 && / and /.test(q) && parseObject(q, g, zone)) return [q];
    return splitTop(q, ' and ').flatMap((x) => splitTop(x, ' and/or '));
  });
  const alternatives = /(?:^|, | )or [^,]*$/.test(t) && !/ and /.test(t);
  const parts = alternatives ? sharedTarget(split) : split;
  if (!parts || parts.length < 2) return undefined;
  // "Each creature and planeswalker they control": a last noun with no determiner of its own
  // shares the first's, and its controller qualifier is the whole list's.
  const last = parts[parts.length - 1]!;
  const shared = DETERMINED.test(last) ? undefined : CONTROLLED.exec(last)?.[0];
  // "Target creature card and all other cards with the same name from your graveyard": the last
  // item's zone is also that of an earlier card or spell with none of its own.
  const where = ZONED.exec(last)?.[0];
  const out: EffectObject[] = [];
  for (const [i, p] of parts.entries()) {
    const own = shared && i < parts.length - 1 && !/\bcontrols?\b/.test(p);
    const with_ = own ? parseObject(p + shared, g, zone) : undefined;
    let o = (with_?.kind === 'player' ? undefined : with_) ?? parseObject(p, g, zone);
    if ((o?.kind === 'card' || o?.kind === 'spell') && where && i < parts.length - 1)
      o = parseObject(p + where, g, zone) ?? o;
    if (!o) return undefined;
    out.push(o);
  }
  return out;
}

const ZONED =
  / from (?:(?:your|their|its owner's|that player's|target player's|a) graveyard|the top of (?:your|their) library)$/i;

const DETERMINED =
  /^(?:an?|each|all|target|another|up to|any|one|two|three|four|five|x|\d+|the|that|those|these|this|your|their|its)\b/i;
const CONTROLLED =
  / (?:you|they|an opponent|your opponents|that player|target player|target opponent|defending player) (?:controls?)$| you don't control$/i;

// ---------------------------------------------------------------- keywords

/** A list of keywords ("flying, first strike, and trample"); each must be a known keyword. */
export function parseKeywords(t: string, g: Grammar): string[] | undefined {
  if (g.keyword.test(t)) return [t.toLowerCase()];
  for (const sep of [', and ', ', or ', ' and ', ' or ', ', ']) {
    let i = t.indexOf(sep);
    while (i > 0) {
      const head = t.slice(0, i);
      if (g.keyword.test(head)) {
        const rest = parseKeywords(t.slice(i + sep.length), g);
        if (rest) return [head.toLowerCase(), ...rest];
      }
      i = t.indexOf(sep, i + 1);
    }
  }
  return undefined;
}

// ---------------------------------------------------------------- mana

export function parseMana(t: string, g: Grammar): ManaSpec | undefined {
  if (/^(?:\{[^}]+\})+$/.test(t)) return { symbols: [t], text: t };
  const alts = t.split(/, or |, | or /);
  if (alts.length > 1 && alts.every((a) => /^(?:\{[^}]+\})+$/.test(a)))
    return { symbols: alts, text: t };
  if (g.mana.some((re) => re.test(t)))
    return {
      ...(/\bany (?:one )?(?:color|combination|type)\b/i.test(t) ? { any: true as const } : {}),
      text: t,
    };
  return undefined;
}

// ---------------------------------------------------------------- counters

/** "Your choice of": one of the keywords or counter kinds after it. */
export const CHOICE = /^your choice of /i;

/** A list of two or more items: "a, b, or c", "a or b". */
function choiceList(t: string): string[] | undefined {
  const items = t.split(/, or |, | or /);
  return items.length > 1 && items.every(Boolean) ? items : undefined;
}

/** A counter kind a choice may name: +1/+1, a keyword, or one word. */
function counterKind(k: string, g: Grammar): boolean {
  return /^[+-]\d+\/[+-]\d+$|^[a-z]+$/i.test(k) || g.keyword.test(k);
}

/**
 * "Your choice of a deathtouch counter or a lifelink counter", "your choice of a +1/+1, first
 * strike, or trample counter": one counter of one of these kinds. The kinds differ, so the
 * reading names none; the record's rider says it was a choice.
 */
function counterChoice(t: string, g: Grammar): string[] | undefined {
  const m = CHOICE.exec(t);
  if (!m) return undefined;
  const body = t.slice(m[0].length);
  // One article and one noun over the whole list.
  const shared = /^an? (.+) counter$/i.exec(body);
  const kinds =
    shared && !/\bcounter\b/i.test(shared[1]!)
      ? choiceList(shared[1]!)
      : choiceList(body)?.map((x) => /^an? (.+) counter$/i.exec(x)?.[1] ?? '');
  return kinds?.every((k) => counterKind(k, g)) ? kinds : undefined;
}

export function parseCounter(
  t: string,
  g: Grammar,
): { kind?: string; amount: Amount; choice?: string[] } | undefined {
  const choice = counterChoice(t, g);
  if (choice) return { amount: { value: 1 }, choice };
  const m = new RegExp(
    `^(?:(?<n>${g.numberSrc}|an additional|that many|a number of|twice that many|any number of|all|all the|up to (?:${g.numberSrc}|that many))(?: additional)? )(?:(?<kind>[+-]\\d+/[+-]\\d+|first strike|double strike|[a-z]+) )?counters?$`,
    'i',
  ).exec(t);
  if (!m) return undefined;
  const n = m.groups!.n!;
  const upTo = /^up to /i.test(n);
  const v = numberOf(n.replace(/^an additional$/i, 'an').replace(/^up to /i, ''), g);
  const amount: Amount = v !== undefined ? { value: v } : { text: n };
  return { kind: m.groups!.kind ?? 'any', amount: upTo ? { ...amount, text: n } : amount };
}

// ---------------------------------------------------------------- tokens and types

const TOKEN_WORDS =
  /^(?:(?<tapped>tapped) )?(?:(?<legendary>legendary) )?(?:(?<snow>snow) )?(?:(?<pt>(?:\d+|X|\*)\/(?:\d+|X|\*)) )?(?:(?<colors>colorless|(?:white|blue|black|red|green)(?:(?:, | and |, and )(?:white|blue|black|red|green))*) )?(?:(?<snow2>snow) )?(?<subs>(?:[A-Z][\w'-]*(?: |$))*)(?<types>(?:(?:artifact|enchantment|land|creature|kindred|tribal)s?(?: |$))*)/;

export interface TokenRead {
  spec: Omit<TokenSpec, 'count' | 'text'>;
  /** Where the words "with ..." start, after the types, or -1. */
  rest: string;
}

/** The words of a token or a type change: "1/1 white Soldier creature", "Treasure", "3/3 Elemental creature with haste". */
function tokenWords(t: string, g: Grammar, needNoun: 'token' | 'type'): TokenRead | undefined {
  const m = TOKEN_WORDS.exec(t);
  if (!m) return undefined;
  const gr = m.groups!;
  let rest = t.slice(m[0].length);
  let subtypes = (gr.subs ?? '').trim().split(' ').filter(Boolean);
  // "A Wicked Role token": words before the first known subtype are the token's name; a Role's
  // name may hold a creature type ("a Young Hero Role token"), so it runs up to "Role".
  let name: string | undefined;
  const role = subtypes.indexOf('Role');
  const firstKnown = role > 0 ? role : subtypes.findIndex((x) => g.subtypes.has(x));
  if (firstKnown > 0 && needNoun === 'token') {
    name = subtypes.slice(0, firstKnown).join(' ');
    subtypes = subtypes.slice(firstKnown);
  }
  // "become artifact creatures": a plural type word names the same type.
  const types = (gr.types ?? '')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((x) => x.replace(/s$/, ''));
  if (needNoun === 'token') {
    const tok = /^tokens?/.exec(rest);
    if (!tok) return undefined;
    rest = rest.slice(tok[0].length);
  } else if (!types.length && !subtypes.length) return undefined;
  // Subtypes are the card's printed words: each must be a known subtype or a token's own name.
  for (const s of subtypes) if (!g.subtypes.has(s) && needNoun === 'type') return undefined;
  // "Are Giants": a plural names the subtype itself.
  if (needNoun === 'type') subtypes = subtypes.map((s) => g.subtypes.get(s)!.subtype);
  const implied = subtypes
    .map((s) => g.subtypes.get(s)?.type)
    .filter((x): x is string => !!x && x !== 'spell');
  const allTypes = [...new Set(types.length ? types : implied)];
  const [power, toughness] = gr.pt ? gr.pt.split('/') : [];
  const colors = gr.colors
    ? gr.colors === 'colorless'
      ? ['C']
      : gr.colors.split(/, and |, | and /).map((c) => g.colors.get(c) ?? c)
    : undefined;
  const supertypes = [gr.legendary, gr.snow ?? gr.snow2].filter((x): x is string => !!x);
  return {
    spec: {
      ...(power !== undefined ? { power, toughness: toughness! } : {}),
      ...(colors ? { colors } : {}),
      types: allTypes,
      subtypes,
      ...(supertypes.length ? { supertypes } : {}),
      ...(gr.tapped ? { tapped: true as const } : {}),
      ...(name ? { name } : {}),
    },
    rest,
  };
}

/** Quoted abilities and keywords after "with": each piece is a keyword or a quote. */
export function withList(
  t: string,
  g: Grammar,
  quote: (text: string) => boolean,
): { keywords: string[] } | undefined {
  const keywords: string[] = [];
  const pieces = splitTop(t, ', ')
    .flatMap((p) => splitTop(p, ' and '))
    .map((p) => p.replace(/^and /, ''));
  // A keyword list with its own commas reads whole first.
  const kws = parseKeywords(t, g);
  if (kws) return { keywords: kws };
  for (const p of pieces) {
    if (p.startsWith('"') && p.endsWith('"') && p.length > 2) {
      if (!quote(p)) return undefined;
    } else {
      const k = parseKeywords(p, g);
      if (!k) return undefined;
      keywords.push(...k);
    }
  }
  return { keywords };
}

/**
 * One token description: count, words, and what follows ("with flying",
 * "named X", "that's tapped and attacking", "that's a copy of ..."). `quote`
 * reads a quoted ability at an offset into `t`.
 */
export function parseToken(
  t: string,
  g: Grammar,
  quote: (from: number, to: number) => boolean,
  objects: (text: string) => EffectObject | undefined,
): TokenSpec | undefined {
  // "Create Mowu, a legendary 3/3 green Dog creature token": the token's name, then one token.
  const named = /^((?:[A-Z~][\w'-]*|of|the)(?: (?:[A-Z~][\w'-]*|of|the))*), (?=an? )/.exec(t);
  if (named) {
    const at = named[0].length;
    const one = parseToken(t.slice(at), g, (f, e) => quote(f + at, e + at), objects);
    return one && !one.name && !one.copyOf && one.count.value === 1
      ? { ...one, name: named[1]!, text: t }
      : undefined;
  }
  // Longer counts first: "a number of" also begins with the number "a".
  const cm = new RegExp(
    `^(?<n>a number of|that many|twice that many|an additional|${g.numberSrc}) `,
    'i',
  ).exec(t);
  if (!cm) return undefined;
  const n = cm.groups!.n!;
  const nv = numberOf(n.replace(/^an additional$/i, 'an'), g);
  const count: Amount = nv !== undefined ? { value: nv } : { text: n };
  // "A tapped and attacking 1/1 red Devil creature token": the state may come first.
  const pre = /^(tapped and attacking|tapped) /i.exec(t.slice(cm[0].length));
  const body = t.slice(cm[0].length + (pre?.[0].length ?? 0));
  const base = cm[0].length + (pre?.[0].length ?? 0);
  // A copy: "a token that's a copy of target creature".
  const copy =
    /^tokens? (?:that's a copy|that are copies) of (.+?)(?:(?:,? and | )(?:that's|that are) (tapped and attacking|tapped)(?: (?:that player|that opponent|defending player)(?: or a planeswalker (?:they control|that player controls))?)?)?(?:, except (.+))?$/.exec(
      body,
    );
  if (copy) {
    // "Except it enters with an additional +1/+1 counter on it" is the clause's own rider
    // ("with-counters"), read as counters put on the token (Littjara Mirrorlake).
    if (
      /^(?:it|they) enters? with an additional [^,]+ counters? on (?:it|them)$/.test(copy[3] ?? '')
    )
      return undefined;
    const except = /^(?:it|they) enters?$/.test(copy[3] ?? '') ? undefined : copy[3];
    const of = objects(copy[1]!);
    if (!of) return undefined;
    const state = pre?.[1] ?? copy[2];
    return {
      count,
      types: [],
      subtypes: [],
      copyOf: of,
      ...(except ? { ...copyExcept(t, except, g, quote), except } : {}),
      ...(state ? { tapped: true as const } : {}),
      ...(state && /attacking/i.test(state) ? { attacking: true as const } : {}),
      text: t,
    };
  }
  const w = tokenWords(body, g, 'token');
  if (!w) return undefined;
  const spec: TokenSpec = { count, ...w.spec, text: t };
  if (pre) spec.tapped = true;
  if (pre && /attacking/i.test(pre[1]!)) spec.attacking = true;
  let rest = w.rest;
  let at = base + body.length - rest.length;
  // What follows, in its printed order.
  const tail: [RegExp, (m: RegExpExecArray) => boolean][] = [
    [/^ named ([A-Z~][^,"]*?)(?= with| that|,|$)/, (m) => ((spec.name = m[1]!), true)],
    // "A 4/4 Dragon creature token named Reliquary Dragon that's all colors".
    [
      /^,? (?:that's|that are) (all colors|(?:white|blue|black|red|green)(?:(?:, | and |, and )(?:white|blue|black|red|green))*)(?= with| named|,|$)/,
      (m) =>
        !spec.colors &&
        ((spec.colors =
          m[1] === 'all colors'
            ? ['W', 'U', 'B', 'R', 'G']
            : m[1]!.split(/, and |, | and /).map((c) => g.colors.get(c) ?? c)),
        true),
    ],
    [
      /^,?(?: and)? (?:that's|that are) tapped and attacking(?: (?:that player|that opponent|defending player)(?: or a planeswalker (?:they control|that player controls))?)?/,
      () => ((spec.tapped = true), (spec.attacking = true), true),
    ],
    [/^ tapped and attacking/, () => ((spec.tapped = true), (spec.attacking = true), true)],
    [/^,? (?:that's|that are) attacking/, () => ((spec.attacking = true), true)],
    [/^ attached to (.+)$/, (m) => !!objects(m[1]!)],
  ];
  while (rest) {
    const wm = /^ with (.+?)(?=(?: named | attached to |,? (?:that's|that are) |$))/.exec(rest);
    if (wm) {
      const from = at + 6;
      const list = withList(wm[1]!, g, (q) => {
        const i = t.indexOf(q, from);
        return i >= 0 && quote(i, i + q.length);
      });
      if (!list) return undefined;
      if (list.keywords.length) spec.keywords = [...(spec.keywords ?? []), ...list.keywords];
      rest = rest.slice(wm[0].length);
      at += wm[0].length;
      continue;
    }
    let hit = false;
    for (const [re, apply] of tail) {
      const m = re.exec(rest);
      if (m && apply(m)) {
        rest = rest.slice(m[0].length);
        at += m[0].length;
        hit = true;
        break;
      }
    }
    if (!hit) return undefined;
  }
  return spec;
}

/**
 * What a copy's "except ..." says it has or is: "it has haste and "At the beginning ..."",
 * "it's 1/1", "it's a 1/1 black Zombie ...". Other parts stay in the text only.
 */
function copyExcept(
  t: string,
  except: string,
  g: Grammar,
  quote: (from: number, to: number) => boolean,
): Pick<TokenSpec, 'power' | 'toughness' | 'keywords'> {
  const out: Pick<TokenSpec, 'power' | 'toughness' | 'keywords'> = {};
  // A quote after "and" belongs to the list before it ("haste and "..."").
  const parts: string[] = [];
  for (const p of splitTop(except, ', ').flatMap((x) => splitTop(x.replace(/^and /, ''), ' and ')))
    if (p.startsWith('"') && parts.length) parts[parts.length - 1] += ` and ${p}`;
    else parts.push(p);
  const from = t.length - except.length;
  for (const p of parts) {
    const has = /^(?:(?:it|they|the token|the copy) )?(?:has|have) (.+)$/.exec(p);
    const pt = /^(?:it's|it is|they're|the token is) (?:an? )?(\d+|X)\/(\d+|X)\b/.exec(p);
    if (has) {
      const list = withList(has[1]!, g, (q) => {
        const i = t.indexOf(q, from);
        return i >= 0 && quote(i, i + q.length);
      });
      if (list?.keywords.length) out.keywords = [...(out.keywords ?? []), ...list.keywords];
    } else if (pt) {
      out.power = pt[1]!;
      out.toughness = pt[2]!;
    }
  }
  return out;
}

/**
 * Tokens joined by "and" ("a 1/1 Soldier token and a Treasure token"), or listed with commas
 * up to a last "and" ("a Clue token, a Food token, and a Treasure token"). `listed`: the rest
 * of a comma list, which must still end with "and".
 */
export function parseTokens(
  t: string,
  g: Grammar,
  quote: (from: number, to: number) => boolean,
  objects: (text: string) => EffectObject | undefined,
  listed = false,
): TokenSpec[] | undefined {
  const one = listed ? undefined : parseToken(t, g, quote, objects);
  if (one) return [one];
  for (const m of t.matchAll(/,? and |, /g)) {
    // A comma or "and" inside a granted ability joins no tokens.
    if ((t.slice(0, m.index).match(/"/g)?.length ?? 0) % 2) continue;
    const a = parseToken(t.slice(0, m.index), g, quote, objects);
    if (!a) continue;
    const off = m.index + m[0].length;
    const at = (f: number, e: number) => quote(f + off, e + off);
    const tail = t.slice(off);
    const rest =
      m[0] === ', and '
        ? [parseToken(tail, g, at, objects)].filter((x) => !!x)
        : m[0] === ', '
          ? parseTokens(tail, g, at, objects, true)
          : listed
            ? undefined
            : parseTokens(tail, g, at, objects);
    if (rest?.length) return [a, ...rest];
  }
  return undefined;
}

/** What something becomes: "a 3/3 Elemental creature with haste", "an artifact creature", "a Zombie". */
const CHOSEN_TYPE =
  /^(?:the (?:creature |basic land )?type of (?:your|their|its controller's) choice|the chosen (?:creature |basic land )?type|that (?:creature |basic land )?type)$/i;

export function parseBecome(
  t: string,
  g: Grammar,
  quote: (from: number, to: number) => boolean,
): Omit<TokenSpec, 'count'> | undefined {
  // "The creature type of your choice", "the chosen type", "that type": one subtype, chosen as it
  // resolves, as "the color of your choice" is the color `chosen`.
  if (CHOSEN_TYPE.test(t)) return { types: [], subtypes: ['chosen'], text: t };
  const am = /^(?:an? )/.exec(t);
  const body = am ? t.slice(am[0].length) : t;
  const w = tokenWords(body, g, 'type');
  if (!w) return undefined;
  const spec: Omit<TokenSpec, 'count'> = { ...w.spec, text: t };
  const rest = w.rest;
  if (!rest) return spec;
  // The type words take the space after them, so "with" may start the rest.
  const wm = /^ ?with (.+)$/.exec(rest);
  if (!wm) return undefined;
  const from = t.length - wm[1]!.length;
  const list = withList(wm[1]!, g, (q) => {
    const i = t.indexOf(q, from);
    return i >= 0 && quote(i, i + q.length);
  });
  if (!list) return undefined;
  if (list.keywords.length) spec.keywords = list.keywords;
  return spec;
}

/** A color phrase: "blue", "black and red", "colorless", "the color of your choice", "the chosen color". */
export function parseColors(t: string, g: Grammar): string[] | undefined {
  if (
    /^(?:the color|the color or colors|a color|one or more colors|all colors) of (?:your|their|its controller's) choice$|^the chosen color$/i.test(
      t,
    )
  )
    return ['chosen'];
  if (/^(?:colorless)$/i.test(t)) return ['C'];
  if (/^all colors$/i.test(t)) return ['W', 'U', 'B', 'R', 'G'];
  const parts = t.split(/, and |, or |, | and | or /);
  const out: string[] = [];
  for (const p of parts) {
    const c = g.colors.get(p.toLowerCase());
    if (!c) return undefined;
    out.push(c);
  }
  return out;
}
