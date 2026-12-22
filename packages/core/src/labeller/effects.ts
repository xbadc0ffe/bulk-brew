// The card labeller's second layer: a card's effects. Every effect sentence of
// every ability (labeller/structure.ts) is read into effect records from the
// closed verb list in config/labeller.json, or marked unread with its shape.
// A sentence is read only when every clause of it is accounted for: each
// clause matches a template whole, and each phrase in it is read whole by its
// own reader (labeller/phrases.ts). It records what the text says the card
// does; it is no rules engine and knows nothing of decks or card quality.
// Pure and deterministic: no DOM, Node, or network.

import type { CardRecord } from '../types.ts';
import type {
  CompiledTemplate,
  Grammar,
  KeywordAbilityEntry,
  Segment,
  SubjectKind,
  Whose,
} from './grammar.ts';
import { matchSegments, type Capture } from './match.ts';
import {
  CHOICE,
  numberOf,
  parseAmount,
  parseBecome,
  parseColors,
  parseCounter,
  parseKeywords,
  parseMana,
  parseObject,
  parseObjects,
  parsePlayer,
  parseCountOf,
  parseStat,
  parseStats,
  parseTokens,
  type Amount,
  type EffectObject,
  type ManaSpec,
  type PlayerReading,
  type PlayerRef,
  type TokenSpec,
} from './phrases.ts';
import { ACTOR_ZONED, REFERENCE_WHO, WHO_HERE, resolveReferences } from './references.ts';
import {
  abilityTextParts,
  effectStructure,
  selfNounPattern,
  type AbilityShape,
  type TextPart,
} from './structure.ts';
import { normalizeText, selfNames, splitTop } from './text.ts';

export type { ObjectRef, PlayerRef, RefAt, RefRule } from './phrases.ts';

// ---------------------------------------------------------------- the model

/** A stretch of the card's text: as printed, with offsets in `ruleText(card)`. */
export interface Span {
  text: string;
  start: number;
  end: number;
}

/** A condition on an effect ("if", "unless", "as long as"), kept as text. */
export interface EffectCondition extends Span {
  kind: string;
  /** A "would" condition read into the event it watches for. */
  event?: ReplacedEvent;
  /** An "unless" condition that is a player's act, read by the effect templates. */
  action?: ConditionAction;
}

/** "Unless you sacrifice a land", "unless its controller pays {3}": the act that lifts it. */
export interface ConditionAction {
  verb: string;
  /** Who acts, as a record's `who` (you, controller, that-player, ...), not resolved. */
  who: string;
  object?: EffectObject;
  amount?: Amount;
  mana?: ManaSpec;
}

/** "A source you control would deal damage to a permanent or player": what a replacement watches for. */
export interface ReplacedEvent {
  /** From the grammar's `events`: a verb (damage, draw, create-token) or dies, enters, leaves, ... */
  event: string;
  /** Who or what would do it: a player or an object (the source of the damage). */
  by?: EffectObject;
  /** What it would happen to: the creature that would die, the player damage would be dealt to. */
  object?: EffectObject;
  /** Words of the event kept as text: what is created, which counters, a restriction after it. */
  words?: string;
}

/** A rider on an effect: "if you do", "then", "instead", "where X is ...". */
export interface EffectRider extends Span {
  kind: string;
}

export interface Duration {
  /** end-of-turn, next-turn, combat, while (a condition, or the card lasting), or lasting. */
  kind: string;
  text?: string;
}

/** An ability an effect grants in quotes, read as an ability of its own. */
export interface GrantedAbility extends Span {
  shape: AbilityShape;
  /** Granted as a keyword ("Creatures you control have myriad"): the keyword, its words the table's. */
  keyword?: string;
  /** A predefined token's ability from the token table ("Treasure"): its words are not printed. */
  token?: string;
  cost?: Span;
  trigger?: Span;
  condition?: Span;
  sentences: SentenceEffects[];
}

export interface EffectRecord extends Span {
  verb: string;
  object?: EffectObject;
  /** A second object: what an Aura is attached to, the creature fought. */
  other?: EffectObject;
  /** What deals the damage. */
  source?: EffectObject;
  /** Who gains or suffers it ("you", "each-opponent", "target-player"). */
  who?: string;
  /** When `who` is a reference ("that-player", "controller", "owner"): who it turned out to be. */
  whoRef?: PlayerRef;
  amount?: Amount;
  duration?: Duration;
  optional?: true;
  /** A stat change ("+2/+2"). */
  stats?: string;
  keywords?: string[];
  mana?: ManaSpec;
  token?: TokenSpec;
  /** The kind of counter put or removed ("+1/+1", "loyalty"). */
  counter?: string;
  /** What a permanent becomes (types, stats, keywords). */
  becomes?: Omit<TokenSpec, 'count'>;
  colors?: string[];
  /** Where it goes ("hand", "battlefield", "library-top") and where from. */
  to?: string;
  from?: string;
  tapped?: true;
  /** A permanent or token put onto the battlefield attacking. */
  attacking?: true;
  /** A fixed detail the template gives: what a restriction stops, which way a cost changes. */
  detail?: string;
  /** Words kept as text: a card name, a chosen thing. */
  words?: string;
  /**
   * The parts of the record whose words are kept as text rather than read: "amount",
   * "condition", "words", "rider" (a delayed trigger, a label, "instead of ...").
   */
  kept?: string[];
  /** A replacement effect: it happens instead of the event its condition watches for. */
  replacement?: true;
  /**
   * A copy of an earlier record of the ability that this one's sentence refers back to ("The
   * same is true for first strike"): where that record is. The copy has the keywords, object,
   * or player its own sentence names, and that record's conditions as they are written. `ability`
   * is set when the record is in the spell's paragraph before ("Spell mastery — ... deals 3
   * damage instead").
   */
  copyOf?: { ability?: number; sentence: number; effect: number };
  granted?: GrantedAbility[];
  conditions?: EffectCondition[];
  riders?: EffectRider[];
  /** Read from a keyword on a keyword line (`keywordAbilities`): the keyword it stands for. */
  keyword?: string;
  /** Index of the ability in the reading, and of the sentence in the ability. */
  ability: number;
  sentence: number;
}

/**
 * A keyword on a keyword line read into the ability it stands for (the grammar's
 * `keywordAbilities`). Its spans are the keyword as printed; its records carry `keyword`.
 */
export interface KeywordAbility extends GrantedAbility {
  keyword: string;
  /** What follows the keyword as printed ("2", "{2}{G}", "from red"). */
  parameter?: string;
}

/** A sentence that notes something about its ability rather than doing something. */
export interface EffectNote extends Span {
  kind: string;
  conditions?: EffectCondition[];
}

export interface SentenceEffects extends Span {
  normalized: string;
  effects: EffectRecord[];
  notes?: EffectNote[];
  /** Set when no reading accounts for every clause: the sentence's shape, for the work list. */
  unread?: string;
}

export interface AbilityEffects extends Span {
  face: number;
  /** The structure's shape, spell or static by the face's own types. */
  shape: AbilityShape;
  level?: number;
  /** A mode's header ability (index in `abilities`). */
  parent?: number;
  chapters?: number[];
  abilityWord?: string;
  modeCost?: string;
  station?: number;
  keywords?: TextPart[];
  choice?: TextPart;
  cost?: TextPart;
  trigger?: TextPart;
  condition?: TextPart;
  sentences: SentenceEffects[];
  /**
   * What the keywords of a keyword line stand for. Kept apart from `sentences`, so they
   * change neither whether a card is fully read nor the sentence counts.
   */
  keywordAbilities?: KeywordAbility[];
}

export interface CardEffects {
  /** `ruleText(card)`: the text every offset counts in. */
  text: string;
  abilities: AbilityEffects[];
}

// ---------------------------------------------------------------- drafts

/** A record while it is read: offsets in the normalized sentence. */
interface Draft {
  /** Rider words kept as text ("at the beginning of {text}"). */
  keptRider?: true;
  /** The duration is the template's default: a duration the text writes out replaces it. */
  durationSet?: true;
  verb: string;
  from: number;
  to: number;
  object?: EffectObject;
  other?: EffectObject;
  source?: EffectObject;
  who?: string;
  /** The object a "controller" or "owner" belongs to ("its controller" is "it"). */
  whoOf?: EffectObject;
  /** The player is named in this clause (as its subject or elsewhere), not carried over from the clause before. */
  whoHere?: 'subject' | 'other';
  amount?: Amount;
  duration?: Duration;
  optional?: true;
  stats?: string;
  keywords?: string[];
  mana?: ManaSpec;
  token?: TokenSpec;
  counter?: string;
  becomes?: Omit<TokenSpec, 'count'>;
  colors?: string[];
  to_?: string;
  from_?: string;
  tapped?: true;
  attacking?: true;
  detail?: string;
  words?: string;
  granted?: GrantedDraft[];
  conditions?: {
    kind: string;
    from: number;
    to: number;
    event?: ReplacedEvent;
    action?: ConditionAction;
  }[];
  riders?: { kind: string; from: number; to: number }[];
  replacement?: true;
}

interface GrantedDraft {
  shape: AbilityShape;
  from: number;
  to: number;
  cost?: [number, number];
  trigger?: [number, number];
  condition?: [number, number];
  sentences: SentenceDraft[];
}

interface SentenceDraft {
  from: number;
  to: number;
  effects: Draft[];
  notes: {
    kind: string;
    from: number;
    to: number;
    conditions?: { kind: string; from: number; to: number }[];
  }[];
}

/** "Who controls the most lands", "whose coin comes up tails": the words that qualify a player. */
interface Qualifier {
  kind: string;
  from: number;
  to: number;
}

/** A player with a qualifier after it ("each player who discarded a card this way"). */
type QualifiedPlayer = PlayerReading & { qualifier?: Qualifier };

/** A player object read with a qualifier: the condition its record gets. */
const QUALIFIED = new WeakMap<EffectObject, Qualifier>();

interface Subject {
  who?: string | undefined;
  whoOf?: EffectObject | undefined;
  /** The subject's qualifier, which a later clause that keeps the subject keeps too. */
  whoCond?: Qualifier | undefined;
  /** Named before "may": a later verb in its base form ("may search ..., put ...") is still its. */
  may?: boolean | undefined;
  object?: EffectObject | undefined;
  source?: EffectObject | undefined;
}

interface Read {
  recs: Draft[];
  subject: Subject;
}

interface Ctx {
  g: Grammar;
  s: string;
  memo: Map<string, unknown>;
  depth: number;
}

const NONE = null;

function memo<T>(c: Ctx, key: string, f: () => T | undefined): T | undefined {
  if (c.memo.has(key)) return (c.memo.get(key) ?? undefined) as T | undefined;
  c.memo.set(key, NONE);
  const v = f();
  c.memo.set(key, v === undefined ? NONE : v);
  return v;
}

const subjectKey = (s: Subject | undefined) =>
  s
    ? `${s.who ?? ''}|${s.whoOf?.text ?? ''}|${s.may ? 1 : 0}|${s.object?.text ?? ''}|${s.source?.text ?? ''}|${s.whoCond ? `${s.whoCond.from}-${s.whoCond.to}` : ''}`
    : '';

// ---------------------------------------------------------------- placeholders

function text(c: Ctx, a: number, b: number): string {
  return c.s.slice(a, b);
}

const JOINERS = new Set([',', 'and', 'or', 'then', 'and/or']);
/** Joiners that coordinate words under one subject or verb ("sacrifices a creature or discards a card"). */
const COORDINATORS = new Set(['and', 'or', 'and/or']);
const PRONOUNS = new Set(['you', 'they', 'it', 'he', 'she', '~']);
const DETERMINERS = new Set(
  'that this the each target a an another its their your enchanted equipped all any those these'.split(
    ' ',
  ),
);
/** Words that open a clause of their own after a joiner: ", whenever this creature blocks". */
const SUBORDINATORS = new Set(['when', 'whenever', 'if', 'unless', 'otherwise', 'instead']);
/** Verbs that make a clause an effect: "and you may draw", "and it can't block". */
const MODALS = new Set(['may', 'must', 'can', "can't", 'cannot', 'will', "won't"]);
/** A present-tense helper: the verb after it is an effect ("and it doesn't untap"). */
const DO = new Set(['do', 'does', "don't", "doesn't"]);
/** A state or past-tense helper: the clause states a fact ("and it's your turn", "and you didn't attack"). */
const STATE = new Set(
  "is are was were isn't aren't wasn't weren't has have had hasn't haven't hadn't did didn't would could it's that's there's they're you're you've they've".split(
    ' ',
  ),
);
const RELATIVE = new Set(['that', 'which', 'who', 'whose']);
/** Words that end a subject: what follows them is another clause ("an enchantment as you cast ~"). */
const SUBJECT_ENDS = new Set(
  'as while until before after when whenever if unless where because though'.split(' '),
);
/** Words that may stand between a pronoun and its verb ("you next cast"). */
const ADVERBS = new Set([
  'next',
  'also',
  'then',
  'each',
  'both',
  'first',
  'still',
  'again',
  'only',
]);
/** A word before a verb-shaped word that makes it a noun: "+1/+1 counters", "in exile", "a copy". */
const NOUN_BEFORE =
  /^(?:a|an|the|that|this|those|these|each|another|any|no|its|your|their|of|in|from|into|on|with|combat|noncombat|first|next|same|additional|extra|last|other|[+-]\S+|\d+|one|two|three|x)$/;
/** A word after a verb-shaped word that makes it a noun or adjective: "double strike", "untap step". */
const NOUN_AFTER = /^(?:strike|step|phase|of|on)$/;

/**
 * Words the grammar keeps as text (an amount, a condition, a name) hold one clause at
 * most. After a joiner (a comma, "and", "or", "then"), a new clause starts at a verb
 * some effect template begins with ("and draw a card", ", then shuffle"), at a
 * subject followed by such a verb or a modal ("and you gain 2 life", "and it can't
 * block"), or at "when", "if", "unless", "otherwise", "instead". Text that is itself
 * a clause or a verb phrase ("they sacrifice a permanent or discard a card", "pay {1}
 * and return a land") may coordinate verbs with "and" or "or"; a subject with a state
 * verb ("and it's your turn") continues a condition; capitalized words are a name.
 * "; " and " — " always end the text. Text that would reach past any of these is not kept.
 */
export function freeText(t: string, g: Grammar): string | undefined {
  if (!t || t !== t.trim() || /^[,;]|[,;]$/.test(t)) return undefined;
  const plain = stripQuotes(t);
  // A duration is a rider's to read: "3/3 until end of turn" keeps only "3/3".
  if (/; | — |\buntil (?:end of turn|your next turn|the end of)\b/i.test(plain)) return undefined;
  // "Trample as long as you control a Beast, haste as long as ...": riders, not one text.
  if (/\bas long as\b/i.test(plain)) return undefined;
  const raw = plain.replace(/,/g, ' , ').split(/\s+/).filter(Boolean);
  const words = raw.map((w) => w.toLowerCase());
  const verb = (i: number) =>
    g.clauseVerbs.has(words[i] ?? '') &&
    !(i > 0 && /^[A-Z]/.test(raw[i]!)) &&
    !NOUN_BEFORE.test(words[i - 1] ?? '') &&
    !NOUN_AFTER.test(words[i + 1] ?? '');
  const finite = (k: number) =>
    MODALS.has(words[k]!) || (DO.has(words[k]!) && verb(k + 1)) || verb(k);
  // A subject at `i` with its verb within the next words: the index of that verb.
  const clauseAt = (i: number): number | undefined => {
    const w = words[i]!;
    // After a comma, a bare plural may be a subject too ("..., and creatures you control gain flying").
    const plural = words[i - 1] !== undefined && raw[i - 2] === ',' && /^[a-z]+s$/.test(raw[i]!);
    if (!PRONOUNS.has(w) && !DETERMINERS.has(w) && !(plural && !g.clauseVerbs.has(w)))
      return undefined;
    // "You next cast": the verb after an adverb.
    if (PRONOUNS.has(w) && ADVERBS.has(words[i + 1] ?? '') && g.clauseVerbs.has(words[i + 2] ?? ''))
      return i + 2;
    for (let k = i + 1; k < Math.min(words.length, i + 7); k++) {
      const x = words[k]!;
      if (JOINERS.has(x) || SUBJECT_ENDS.has(x)) return undefined;
      if (STATE.has(x)) return k;
      if (!(RELATIVE.has(words[k - 1]!) && k - 1 > i) && finite(k)) return k;
      // A pronoun is the whole subject: its verb comes next, perhaps after an adverb.
      if (PRONOUNS.has(w) && !(k === i + 1 && ADVERBS.has(x))) return undefined;
    }
    return undefined;
  };
  // Text that is a verb phrase or a clause itself may coordinate more verbs.
  const host = verb(0) || words[0] === 'to' || clauseAt(0) !== undefined;
  for (let i = 1; i < words.length; i++) {
    const j = words[i - 1]!;
    if (!JOINERS.has(j) || JOINERS.has(words[i]!)) continue;
    // "Or", "and" with no comma before them join words; after a comma they join clauses.
    const bare = COORDINATORS.has(j) && words[i - 2] !== ',';
    // "If you do or if you control a Dragon": one condition with two parts.
    if (SUBORDINATORS.has(words[i]!) && !bare && !/^[A-Z]/.test(raw[i]!)) return undefined;
    if (verb(i) && !(host && bare)) return undefined;
    // "If able and can't attack", "untap step and can't be beamed up": a modal starts its own
    // predicate, unless helpers are joined ("you don't or can't make an exchange").
    const helper = (w: string) => MODALS.has(w) || DO.has(w) || STATE.has(w);
    if (MODALS.has(words[i]!) && !(host && bare) && !(bare && helper(words[i - 2] ?? '')))
      return undefined;
    const k = clauseAt(i);
    if (k !== undefined && !STATE.has(words[k]!)) return undefined;
  }
  return t;
}

/** Text with quoted parts blanked, so a quote's own punctuation is not read as a boundary. */
function stripQuotes(t: string): string {
  return t.replace(/"[^"]*"/g, (q) => ' '.repeat(q.length));
}

function readPlaceholder(
  c: Ctx,
  ph: string,
  a: number,
  b: number,
  subject?: SubjectKind,
  zone?: string,
): unknown {
  return memo(c, `p:${ph}:${a}:${b}:${subject ?? ''}:${zone ?? ''}`, () => {
    const t = text(c, a, b);
    const g = c.g;
    switch (ph) {
      case 'subject':
        if (subject === 'player') return parsePlayer(t, g) ?? qualifiedPlayer(c, a, b);
        return parseObjects(t, g);
      case 'object':
      case 'object2':
        return parseObjects(t, g, zone) ?? qualifiedObjects(c, a, b, zone);
      case 'source':
        return parseObjects(t, g, zone);
      case 'who':
        return parsePlayer(t, g) ?? qualifiedPlayer(c, a, b);
      case 'amount':
        return parseAmount(t, g);
      case 'quantity':
        return parseStat(t, g) ?? parseCountOf(t, g) ?? (freeText(t, g) ? { text: t } : undefined);
      case 'count': {
        // "For each Aura attached to it and has ward {2}": the grant is a clause of its own.
        if (/ and (?:has|have|gains?) /.test(t)) return undefined;
        // "For each +1/+1 counter on it": the counters on it, as a stat of it.
        const counters = parseCountOf(
          `the number of ${t.replace(/\bcounter on\b/, 'counters on')}`,
          g,
        );
        if (counters?.stat) return { ...counters, text: `for each ${t}` };
        // "For each of those tokens": the tokens.
        const o = parseObject(t.replace(/^of (?=them\b|those\b|these\b|the\b)/, ''), g);
        return o ? { each: o } : freeText(t, g) ? { text: `for each ${t}` } : undefined;
      }
      case 'stats':
        return parseStats(t);
      case 'keywords': {
        // "Your choice of flying or lifelink": one of two or more keywords.
        const choice = CHOICE.exec(t);
        if (!choice) return parseKeywords(t, g);
        const kws = parseKeywords(t.slice(choice[0].length), g);
        return kws && kws.length > 1 ? kws : undefined;
      }
      case 'mana':
        return parseMana(t, g);
      case 'counter':
        return parseCounter(t, g);
      case 'token': {
        const granted: GrantedDraft[] = [];
        const tokens = parseTokens(
          t,
          g,
          (f, e) => {
            const r = readQuote(c, a + f, a + e);
            if (r) granted.push(r);
            return !!r;
          },
          (o) => parseObject(o, g),
        );
        return tokens ? { tokens, granted } : undefined;
      }
      case 'types': {
        const granted: GrantedDraft[] = [];
        const b2 = parseBecome(t, g, (f, e) => {
          const r = readQuote(c, a + f, a + e);
          if (r) granted.push(r);
          return !!r;
        });
        return b2 ? { becomes: b2, granted } : undefined;
      }
      case 'ability':
        return readQuotes(c, a, b);
      case 'color':
        return parseColors(t, g);
      case 'condition':
      case 'text':
        return freeText(t, g);
      default:
        return undefined;
    }
  });
}

/**
 * "Each player who discarded a card this way", "target player who lost life this turn", "the
 * player who controls the most creatures": a player the vocabulary reads, then "who" or "whose"
 * and words kept as text, which become a condition of that kind on the player's records. "The
 * player who ..." is one player picked by the words, as "the player with the most life" is.
 */
function qualifiedPlayer(c: Ctx, a: number, b: number): QualifiedPlayer | undefined {
  const t = text(c, a, b);
  for (const m of t.matchAll(/ (who|whose) /gi)) {
    const p = qualifiedHead(c, t.slice(0, m.index));
    const q = p && qualifier(c, a, b, m);
    if (q) return { ...p, qualifier: q };
  }
  return undefined;
}

/** The player before "who": one the vocabulary reads, not a reference back or you. */
function qualifiedHead(c: Ctx, head: string): PlayerReading | undefined {
  const p = parsePlayer(head.replace(/\bthe player$/i, 'a player'), c.g);
  return p && p.select !== 'referenced' && p.who !== 'you' && !p.of ? p : undefined;
}

/** The words after "who" or "whose", to the end of `[a, b)`, when they read as kept text. */
function qualifier(c: Ctx, a: number, b: number, m: RegExpExecArray): Qualifier | undefined {
  const from = a + m.index + m[0].length;
  const words = text(c, from, b);
  // "Each player who discarded a card this way may search": the "may" is the subject's; "who
  // didn't choose ... discards their hand, then": a comma or a joiner ends the qualifier.
  if (/ (?:may|must|also|each|then|and|or)$|,/i.test(words)) return undefined;
  const kind = m[1]!.toLowerCase();
  // A clause of the player's own: "who didn't sacrifice a permanent or discard a card" is "they didn't ...".
  return freeText(`${kind === 'whose' ? 'their' : 'they'} ${words}`, c.g)
    ? { kind, from, to: b }
    : undefined;
}

/** Objects whose last one is a qualified player ("each white creature and each player who controls a white creature"). */
function qualifiedObjects(
  c: Ctx,
  a: number,
  b: number,
  zone: string | undefined,
): EffectObject[] | undefined {
  const t = text(c, a, b);
  for (const m of t.matchAll(/ (who|whose) /gi)) {
    const head = t.slice(0, m.index);
    // "Each white creature and each player": the list before the last player.
    const join = [...head.matchAll(/, and |, | and /g)].at(-1);
    const tail = join ? head.slice(join.index + join[0].length) : head;
    const p = qualifiedHead(c, tail);
    const q = p && qualifier(c, a, b, m);
    if (!p || !q) continue;
    const before = join ? parseObjects(head.slice(0, join.index), c.g, zone) : [];
    if (!before) continue;
    const player: EffectObject = {
      kind: 'player',
      whose: p.whose,
      select: p.select,
      who: p.who,
      limits: [],
      text: tail,
    };
    QUALIFIED.set(player, q);
    return [...before, player];
  }
  return undefined;
}

/** One or more quoted abilities joined by "and" or commas. */
function readQuotes(c: Ctx, a: number, b: number): GrantedDraft[] | undefined {
  const t = text(c, a, b);
  const pieces = splitTop(t, ', ').flatMap((p) => splitTop(p.replace(/^and /, ''), ' and '));
  const out: GrantedDraft[] = [];
  let at = a;
  for (const p of pieces) {
    const i = c.s.indexOf(p, at);
    if (i < 0 || !p.startsWith('"') || !p.endsWith('"') || p.length < 3) return undefined;
    const r = readQuote(c, i, i + p.length);
    if (!r) return undefined;
    out.push(r);
    at = i + p.length;
  }
  return out.length ? out : undefined;
}

/** A quoted ability, quotes included at `[a, b)`: read as an ability of its own. */
function readQuote(c: Ctx, a: number, b: number): GrantedDraft | undefined {
  if (c.depth > 2 || c.s[a] !== '"' || c.s[b - 1] !== '"') return undefined;
  const from = a + 1;
  const inner = c.s.slice(from, b - 1);
  const parts = abilityTextParts(inner, 'static');
  if (!parts.sentences.length) return undefined;
  const sentences: SentenceDraft[] = [];
  c.depth++;
  try {
    for (const sp of parts.sentences) {
      const r = readSentence(c, from + sp.start, from + sp.end, parts.shape);
      if (!r) return undefined;
      sentences.push(r);
    }
  } finally {
    c.depth--;
  }
  const span = (p: TextPart | undefined): [number, number] | undefined =>
    p ? [from + p.start, from + p.end] : undefined;
  const cost = span(parts.cost);
  const trigger = span(parts.trigger);
  const condition = span(parts.condition);
  return {
    shape: parts.shape,
    from: a,
    to: b,
    ...(cost ? { cost } : {}),
    ...(trigger ? { trigger } : {}),
    ...(condition ? { condition } : {}),
    sentences,
  };
}

// ---------------------------------------------------------------- clauses

/** Words that join clauses, longest first at each place. */
const CONNECTORS = [
  ', and then ',
  ' and then ',
  ', then ',
  '; then ',
  ', and ',
  ', or ',
  '; ',
  ' and ',
  ' or ',
  ', ',
  ' then ',
];

function connectors(s: string, from: number, to: number): { a: number; b: number }[] {
  const out: { a: number; b: number }[] = [];
  let quote = false;
  for (let i = from; i < to; i++) {
    if (s[i] === '"') quote = !quote;
    if (quote) continue;
    for (const k of CONNECTORS)
      if (s.startsWith(k, i) && i + k.length < to && i > from) {
        out.push({ a: i, b: i + k.length });
        break;
      }
  }
  return out;
}

/** A clause's verb is third person ("draws"), so a missing subject is the clause before's. */
/**
 * "A source you control would deal damage to a permanent or player": the event a replacement
 * watches for, read by the grammar's `events`, or undefined when no event reads all the words.
 * A restriction after the event ("while your library has no cards in it") is kept as words.
 */
export function readEvent(t: string, g: Grammar): ReplacedEvent | undefined {
  if (!/\bwould\b/i.test(t)) return undefined;
  const s = t.replace(/ this (?:turn|combat)$/i, '');
  const cut = / (?:while|during|except) /i.exec(s);
  const rest = cut ? freeText(s.slice(cut.index + 1), g) : undefined;
  return eventOf(s, g) ?? (rest ? eventOf(s.slice(0, cut!.index), g, rest) : undefined);
}

function eventOf(s: string, g: Grammar, rest?: string): ReplacedEvent | undefined {
  if (!/\bwould\b/i.test(s)) return undefined;
  for (const ev of g.events) {
    const caps = matchSegments(ev.segs, s, 0, s.length, (ph, a, b) => {
      const w = s.slice(a, b);
      if (ph === 'text') return freeText(w, g);
      const os = parseObjects(w, g);
      return os?.length === 1 ? os[0] : undefined;
    });
    if (!caps) continue;
    const out: ReplacedEvent = { event: ev.e.event };
    const words: string[] = [];
    for (const cap of caps) {
      if (cap.ph === 'source') out.by = cap.value as EffectObject;
      if (cap.ph === 'object') out.object = cap.value as EffectObject;
      if (cap.ph === 'text') words.push(cap.value as string);
    }
    if (rest) words.push(rest);
    if (words.length) out.words = words.join('; ');
    return out;
  }
  return undefined;
}

/** Whether a duration can qualify the verb's effect. */
function lasts(c: Ctx, verb: string): boolean {
  return c.g.continuous.has(verb) || c.g.timed.has(verb);
}

function thirdPerson(t: string): boolean {
  const w = /^[a-z']+/i.exec(t)?.[0].toLowerCase() ?? '';
  return /[^s]s$|sses$|ches$|shes$/.test(w) || w === 'has';
}

function readClauses(
  c: Ctx,
  from: number,
  to: number,
  inh: Subject | undefined,
  cont: boolean,
): Read | undefined {
  return memo(c, `cs:${from}:${to}:${subjectKey(inh)}:${cont}`, () => {
    const r = readRidered(c, from, to, inh, cont, true);
    if (r) return r;
    // "Or" joins two clauses only where nothing else does, and not under a negation or an
    // open condition: "can't attack or block", "unless its controller or that player pays".
    const cuts = connectors(c.s, from, to);
    const isOr = (x: { a: number; b: number }) => /\bor\b/.test(c.s.slice(x.a, x.b));
    const ordered = [
      ...cuts.filter((x) => !isOr(x)),
      ...cuts.filter(
        (x) =>
          isOr(x) &&
          !/\b(?:can't|cannot|don't|doesn't|won't|unless|if)\b/i.test(c.s.slice(from, x.a)),
      ),
    ];
    for (const cut of ordered) {
      const left = readRidered(c, from, cut.a, inh, cont, false);
      if (!left) continue;
      const right = readClauses(c, cut.b, to, left.subject, true);
      if (right) {
        const joiner = c.s.slice(cut.a, cut.b);
        const then = /then/.test(joiner);
        const recs = then
          ? right.recs.map((d) => ({
              ...d,
              riders: [...(d.riders ?? []), { kind: 'then', from: cut.a, to: cut.b }],
            }))
          : right.recs;
        // "Put two +1/+1 counters on it or create two Servos": one or the other, never both.
        if (/\bor\b/.test(joiner)) {
          const or = (d: Draft): Draft => ({
            ...d,
            riders: [...(d.riders ?? []), { kind: 'or', from: cut.a, to: cut.b }],
          });
          return { recs: [...left.recs.map(or), ...recs.map(or)], subject: left.subject };
        }
        return { recs: [...left.recs, ...recs], subject: left.subject };
      }
    }
    return undefined;
  });
}

/** A clause with its riders; `many` lets a rider's {rest} hold several clauses. */
const ORDER_RIDERS = new Set(['any-order', 'random-order']);

/** A record that puts cards into a library, where an order rider can apply. */
function intoLibrary(d: Draft): boolean {
  return d.verb === 'arrange' || d.verb === 'tuck' || !!d.to_?.startsWith('library');
}

function readRidered(
  c: Ctx,
  from: number,
  to: number,
  inh: Subject | undefined,
  cont: boolean,
  many: boolean,
): Read | undefined {
  return memo(c, `cr:${from}:${to}:${subjectKey(inh)}:${cont}:${many}`, () => {
    const one = readClause(c, from, to, inh, cont);
    if (one) return one;
    for (const list of [c.g.lead, c.g.trail])
      for (const r of list) {
        let rest: Read | undefined;
        const caps = matchSegments(r.segs, c.s, from, to, (ph, a, b) => {
          if (ph === 'rest') {
            rest = many ? readClauses(c, a, b, inh, cont) : readRidered(c, a, b, inh, cont, false);
            return rest;
          }
          return readPlaceholder(c, ph, a, b);
        });
        if (!caps) continue;
        const restCap = caps.find((x) => x.ph === 'rest')!;
        const read = restCap.value as Read;
        // "Trample as long as you control a Beast, haste as long as ...": a trailing condition
        // right after another of its kind is a list of grants, not one condition on another.
        if (
          list === c.g.trail &&
          r.r.condition &&
          read.recs.some((d) =>
            d.conditions?.some((x) => x.kind === r.r.condition && x.to === restCap.to),
          )
        )
          continue;
        // "Where X is" runs to the end of the sentence: a later "this turn" is part of what X counts.
        if (
          list === c.g.trail &&
          r.r.rider !== 'where-x' &&
          /, where X is\b/i.test(text(c, restCap.from, restCap.to))
        )
          continue;
        // The rider's own words: the match before or after its rest.
        const span: [number, number] =
          restCap.from > from ? [from, restCap.from] : [restCap.to, to];
        // A trailing rider after "A, then B" qualifies B ("exile it, then return it at
        // the beginning of the next end step"). "Where X is" defines X for all, and a
        // duration also reaches earlier continuous effects ("gets +2/+0, gains flying,
        // and gains trample until end of turn").
        let cut = restCap.from;
        if (list === c.g.trail)
          for (const d of read.recs)
            if (
              d.from > cut &&
              /[,;] (?:and |or )?(?:then )?$/.test(c.s.slice(restCap.from, d.from))
            )
              cut = d.from;
        const durationOnly = !!r.r.duration && !r.r.rider && !r.r.condition && caps.length === 1;
        // A trailing duration qualifies only what can last: "this turn" in "draw a card for
        // each creature that died this turn" belongs to the count, so that reading is not taken.
        // A leading one ("Until your next turn, ...") can belong to nothing else.
        const trail = list === c.g.trail;
        // "In any order" orders the last cards put into a library: in "put that card into your
        // hand and the rest on the bottom in a random order" it is the rest's, not the hand's.
        const ordered = ORDER_RIDERS.has(r.r.rider ?? '')
          ? read.recs.filter(intoLibrary).at(-1)
          : undefined;
        const applies = (d: Draft) =>
          ordered
            ? d === ordered
            : durationOnly && trail
              ? lasts(c, d.verb) && (d.from >= cut || c.g.continuous.has(d.verb))
              : d.from >= cut ||
                r.r.rider === 'where-x' ||
                (durationOnly && c.g.continuous.has(d.verb));
        if (durationOnly && trail && !read.recs.some(applies)) continue;
        // "Return it to the battlefield with a +1/+1 counter on it": the counters go on what the last clause moved.
        const counted =
          r.r.rider === 'with-counters' ? read.recs.filter(applies).at(-1) : undefined;
        return {
          recs: read.recs.flatMap((d) =>
            counted
              ? d === counted
                ? withCounters(c, d, r.r, caps, span)
                : [d]
              : [applies(d) ? applyRider(c, d, r.r, caps, span, trail) : d],
          ),
          subject: read.subject,
        };
      }
    return undefined;
  });
}

/**
 * "With a +1/+1 counter on it": a put-counters record of its own after the record it follows,
 * on "it" as the reference step resolves it (the card where that record put it). A clause that
 * puts counters itself keeps them.
 */
function withCounters(
  c: Ctx,
  d: Draft,
  r: { rider?: string },
  caps: Capture[],
  span: [number, number],
): Draft[] {
  if (d.verb === 'put-counters' || d.counter) return [applyRider(c, d, r, caps, span, true)];
  // "If you control a creature with a +1/+1 counter on it": the counter is the condition's.
  if (d.conditions?.some((x) => x.to === span[0])) return [d];
  const cv = caps.find((x) => x.ph === 'counter')!.value as { kind: string; amount: Amount };
  const pronoun = /\b(?:each of them|it|them)$/i.exec(text(c, span[0], span[1]))?.[0] ?? 'it';
  const object = parseObject(pronoun, c.g);
  if (!object) return [d];
  const put: Draft = {
    verb: 'put-counters',
    from: span[0],
    to: span[1],
    object,
    counter: cv.kind,
    amount: cv.amount,
    riders: [{ kind: r.rider!, from: span[0], to: span[1] }],
    ...(d.optional ? { optional: true as const } : {}),
  };
  return [d, put];
}

/**
 * "Unless you sacrifice a land": a condition that is one player's act, read as one record with
 * a player as its subject and nothing kept as text.
 */
function unlessAction(c: Ctx, from: number, to: number): ConditionAction | undefined {
  // An act, not a state: "unless you sacrifice a land", not "unless you control a Forest".
  const m =
    /^(?:you|they|its controller|their controllers?|that player|that \w+'s controller|any player|an opponent) (\w+)/i.exec(
      text(c, from, to),
    );
  if (!m || /^(?:controls?|has|have|is|are|was|were|had|did|do|does|own|owns)$/i.test(m[1]!))
    return undefined;
  const r = readClauses(c, from, to, undefined, false);
  const d = r?.recs.length === 1 ? r.recs[0]! : undefined;
  if (!d?.who || d.conditions || d.riders || d.words !== undefined || d.granted) return undefined;
  if (d.amount?.text !== undefined && !d.amount.stat && !d.amount.each) return undefined;
  // The reference step does not reach a condition: "unless they sacrifice it" stays text.
  if (d.object && (d.object.select === 'referenced' || d.object.kind === 'object'))
    return undefined;
  // What a player sacrifices or discards is their own.
  const own =
    d.object &&
    d.who === 'you' &&
    d.object.whose === 'any' &&
    ['sacrifice', 'discard'].includes(d.verb);
  return {
    verb: d.verb,
    who: d.who,
    ...(d.object ? { object: own ? { ...d.object, whose: 'yours' as const } : d.object } : {}),
    ...(d.amount ? { amount: d.amount } : {}),
    ...(d.mana ? { mana: d.mana } : {}),
  };
}

function applyRider(
  c: Ctx,
  d: Draft,
  r: { rider?: string; condition?: string; duration?: string; optional?: boolean },
  caps: Capture[],
  span: [number, number],
  trail: boolean,
): Draft {
  const out: Draft = { ...d };
  for (const cap of caps) {
    if (cap.ph === 'condition') {
      const event = readEvent(text(c, cap.from, cap.to), c.g);
      const action = r.condition === 'unless' ? unlessAction(c, cap.from, cap.to) : undefined;
      out.conditions = [
        ...(d.conditions ?? []),
        {
          kind: r.condition!,
          from: cap.from,
          to: cap.to,
          ...(event ? { event } : {}),
          ...(action ? { action } : {}),
        },
      ];
    } else if (
      cap.ph === 'text' &&
      r.rider === 'delayed' &&
      /\bthe next time $/i.test(c.s.slice(0, cap.from))
    ) {
      // "The next time a source would deal damage to you this turn, ...": a shield watching an event.
      const event = readEvent(text(c, cap.from, cap.to), c.g);
      if (event) {
        out.conditions = [
          ...(d.conditions ?? []),
          { kind: 'next-time', from: cap.from, to: cap.to, event },
        ];
        out.riders = [...(out.riders ?? []), { kind: r.rider, from: cap.from, to: cap.to }];
        continue;
      }
    } else if (cap.ph === 'count') {
      const v = cap.value as Amount;
      out.amount = { ...(d.amount ?? {}), ...v };
    } else if (cap.ph === 'counter' && !d.counter) {
      // "... to the battlefield with a +1/+1 counter on it".
      const cv = cap.value as { kind: string; amount: Amount };
      out.counter = cv.kind;
      out.amount = { ...cv.amount, ...(d.amount ?? {}) };
    }
    if (cap.ph === 'text' && r.rider) {
      out.keptRider = true;
      if (r.rider === 'where-x' && d.amount?.value === 'X') {
        // "Where X is the exiled card's mana value": a stat of an object the reference step resolves.
        const t = text(c, cap.from, cap.to);
        // "Where X is the number of cards in your hand": X counts them.
        const stat = parseStat(t, c.g) ?? parseCountOf(t, c.g);
        out.amount = {
          ...d.amount,
          text: t,
          ...(stat?.stat ? { stat: stat.stat } : {}),
          ...(stat?.of ? { of: stat.of } : {}),
          ...(stat?.each && stat.value === undefined ? { each: stat.each } : {}),
        };
      }
      out.riders = [...(out.riders ?? []), { kind: r.rider, from: cap.from, to: cap.to }];
    }
  }
  if (r.rider && !caps.some((x) => x.ph === 'text'))
    out.riders = [...(out.riders ?? []), { kind: r.rider, from: span[0], to: span[1] }];
  // "During your turn, ...": a condition written out in the rider's own words.
  if (r.condition && !caps.some((x) => x.ph === 'condition')) {
    let end = span[1];
    while (end > span[0] && /[\s,]/.test(c.s[end - 1]!)) end--;
    out.conditions = [...(out.conditions ?? []), { kind: r.condition, from: span[0], to: end }];
  }
  if (r.duration && (!d.duration || d.durationSet) && (!trail || lasts(c, d.verb))) {
    out.duration = { kind: r.duration };
    delete out.durationSet;
  }
  if (r.optional) out.optional = true;
  return out;
}

function readClause(
  c: Ctx,
  from: number,
  to: number,
  inh: Subject | undefined,
  cont: boolean,
): Read | undefined {
  return memo(c, `c:${from}:${to}:${subjectKey(inh)}:${cont}`, () => {
    if (to <= from) return undefined;
    const lower = c.s.slice(from, to).toLowerCase();
    for (const ct of c.g.templates) {
      if (ct.t.continuation && !cont) continue;
      if (ct.needs && !lower.includes(ct.needs)) continue;
      for (const v of ct.variants) {
        if (!v.subject && ct.t.subject === 'object' && !inh?.object) continue;
        const zone = typeof ct.t.set?.zone === 'string' ? ct.t.set.zone : undefined;
        const caps = matchSegments(v.segs, c.s, from, to, (ph, a, b) =>
          readPlaceholder(c, ph, a, b, ct.t.subject, zone),
        );
        if (!caps) continue;
        const built = build(c, ct, v, caps, from, to, inh);
        if (built) return built;
      }
    }
    return undefined;
  });
}

const SET_FIELDS: Record<string, keyof Draft> = { to: 'to_', from: 'from_' };

function build(
  c: Ctx,
  ct: CompiledTemplate,
  v: { segs: Segment[]; subject: boolean; may: boolean },
  caps: Capture[],
  from: number,
  to: number,
  inh: Subject | undefined,
): Read | undefined {
  const t = ct.t;
  const base: Draft = { verb: t.verb, from, to };
  applySet(base, t.set);
  let objects: EffectObject[] | undefined;
  let tokens: TokenSpec[] | undefined;
  const subject: Subject = {};
  // The player's qualifier ("each player who can't"): a condition on what that player does.
  let whoCond: Qualifier | undefined;
  const sub = caps.find((x) => x.ph === 'subject');
  if (sub) {
    if (t.subject === 'player') {
      const p = sub.value as QualifiedPlayer;
      base.who = p.who;
      base.whoHere = 'subject';
      if (p.of) base.whoOf = p.of;
      whoCond = p.qualifier;
      if (v.may) subject.may = true;
    } else if (t.subject === 'object') objects = sub.value as EffectObject[];
    else if (t.subject === 'source') base.source = (sub.value as EffectObject[])[0]!;
  } else if (t.subject === 'player') {
    // "Its controller may search ..., put it ..., then shuffle": after "may", a base-form verb keeps the subject.
    const keep = !!inh?.who && (thirdPerson(c.s.slice(from, to)) || !!inh.may);
    base.who = keep ? inh!.who! : 'you';
    if (keep && inh!.whoOf) base.whoOf = inh!.whoOf;
    if (keep) whoCond = inh!.whoCond;
    if (keep && inh!.may) subject.may = true;
    // ... and the "may" with it, as "you may search ..., reveal it" already reads.
    if (keep && inh!.may && !thirdPerson(c.s.slice(from, to))) base.optional = true;
  } else if (t.subject === 'object') {
    if (!inh?.object) return undefined;
    objects = [inh.object];
  } else if (t.subject === 'source' && inh?.source) base.source = inh.source;
  if (v.may) base.optional = true;
  for (const cap of caps) {
    const val = cap.value;
    switch (cap.ph) {
      case 'object':
        objects = val as EffectObject[];
        break;
      case 'object2':
        base.other = (val as EffectObject[])[0]!;
        break;
      case 'source':
        base.source = (val as EffectObject[])[0]!;
        break;
      case 'who':
        base.who = (val as PlayerReading).who;
        base.whoHere = 'other';
        if ((val as PlayerReading).of) base.whoOf = (val as PlayerReading).of!;
        whoCond = (val as QualifiedPlayer).qualifier;
        break;
      case 'amount':
      case 'quantity':
        base.amount = { ...(base.amount ?? {}), ...(val as Amount) };
        break;
      case 'count':
        base.amount = { ...(base.amount ?? {}), ...(val as Amount) };
        break;
      case 'stats':
        base.stats = val as string;
        break;
      case 'keywords':
        base.keywords = val as string[];
        if (CHOICE.test(text(c, cap.from, cap.to))) choice(base, cap);
        break;
      case 'mana':
        base.mana = val as ManaSpec;
        break;
      case 'counter': {
        const cv = val as { kind?: string; amount: Amount; choice?: string[] };
        if (cv.kind) base.counter = cv.kind;
        if (cv.choice) choice(base, cap);
        base.amount = { ...cv.amount, ...(base.amount ?? {}) };
        break;
      }
      case 'token': {
        const tv = val as { tokens: TokenSpec[]; granted: GrantedDraft[] };
        tokens = tv.tokens;
        if (tv.granted.length) base.granted = [...(base.granted ?? []), ...tv.granted];
        break;
      }
      case 'types': {
        const bv = val as { becomes: Omit<TokenSpec, 'count'>; granted: GrantedDraft[] };
        base.becomes = bv.becomes;
        if (bv.granted.length) base.granted = [...(base.granted ?? []), ...bv.granted];
        break;
      }
      case 'ability':
        base.granted = [...(base.granted ?? []), ...(val as GrantedDraft[])];
        break;
      case 'color':
        base.colors = val as string[];
        break;
      case 'text':
        base.words = text(c, cap.from, cap.to);
        break;
    }
  }
  // A card in a zone the template names ("search your library for a card",
  // "discard a card"), or in "their library" when a player acts, is in the
  // zone of the player who acts.
  const named = !/(?:'s|s') (?:library|hand|graveyard)/.test(text(c, from, to));
  const actors = (o: EffectObject) =>
    o.whose === 'any' &&
    o.kind.startsWith('card-in-') &&
    (t.set?.zone
      ? named
      : t.subject === 'player' && /\btheir (?:library|hand|graveyard)\b/i.test(o.text));
  if (objects?.some(actors)) {
    const whose: Whose | undefined =
      base.who === 'you' ? 'yours' : /opponent/.test(base.who ?? '') ? 'opponent' : undefined;
    if (whose) objects = objects.map((o) => (actors(o) ? { ...o, whose } : o));
    // "Its controller searches their library": whose it is waits for the reference step.
    else if (REFERENCE_WHO.has(base.who ?? ''))
      objects = objects.map((o) => {
        if (!actors(o)) return o;
        const copy = { ...o };
        ACTOR_ZONED.add(copy);
        return copy;
      });
  }
  // "Add three mana of any one color": the amount is in the words.
  if (base.mana && !base.amount) {
    const n = /^(\w+) mana\b/i.exec(base.mana.text)?.[1];
    const v = n ? numberOf(n, c.g) : undefined;
    if (v !== undefined) base.amount = { value: v };
  }
  // "You get {E}{E}": a player's counters written as symbols.
  if (base.verb === 'put-counters' && base.mana?.symbols && !base.counter) {
    const syms = base.mana.symbols.join('').match(/\{[^}]+\}/g) ?? [];
    const kind = syms.every((x) => x === '{E}')
      ? 'energy'
      : syms.every((x) => x === '{TK}')
        ? 'ticket'
        : undefined;
    if (!kind) return undefined;
    base.counter = kind;
    base.amount = { value: syms.length };
    delete base.mana;
  }
  // "Pay {E}{E}": energy is counters, not mana.
  if (base.verb === 'pay' && base.mana?.symbols) {
    const syms = base.mana.symbols.join('').match(/\{[^}]+\}/g) ?? [];
    if (syms.length && syms.every((x) => x === '{E}')) {
      base.detail = 'energy';
      base.amount = { value: syms.length };
      delete base.mana;
    }
  }
  subject.who = base.who;
  subject.whoOf = base.whoOf;
  subject.whoCond = whoCond;
  subject.source = base.source;
  subject.object = objects?.[0];
  // "Choose target opponent who has more life than you do": the rest of the ability works only
  // when such a player is there, which the records after the choice cannot carry.
  if (t.verb === 'choose' && objects?.some((o) => QUALIFIED.has(o))) return undefined;
  const qualified = (q: Qualifier) => [
    ...(base.conditions ?? []),
    { kind: q.kind, from: q.from, to: q.to },
  ];
  if (whoCond) base.conditions = qualified(whoCond);
  const recs: Draft[] = [];
  const objs: (EffectObject | undefined)[] = objects ?? [undefined];
  const toks: (TokenSpec | undefined)[] = tokens ?? [undefined];
  for (const o of objs)
    for (const tk of toks) {
      const d: Draft = { ...base, ...(o ? { object: o } : {}), ...(tk ? { token: tk } : {}) };
      // "Deals 2 damage to each player who sacrificed a Plains this way": the damage's condition.
      const q = o && QUALIFIED.get(o);
      if (q) d.conditions = qualified(q);
      if (tk && !d.amount) d.amount = tk.count;
      recs.push(d);
    }
  for (const a of t.also ?? []) {
    const d: Draft = { verb: a.verb, from, to };
    if (base.who) d.who = base.who;
    if (base.whoOf) d.whoOf = base.whoOf;
    if (whoCond) d.conditions = [{ ...whoCond }];
    if (a.object === 'object2') {
      // "Sacrifice a land or discard a card": the second object is the other record's; a
      // number of plain cards is an amount, as in "discard two cards".
      const o = base.other;
      const n = o && /^(\S+) cards?$/i.exec(o.text);
      const amount = n ? parseAmount(n[1]!, c.g) : undefined;
      if (amount) d.amount = amount;
      else if (o) d.object = o;
      for (const r of recs) delete r.other;
    } else if (objs[0]) d.object = objs[0];
    if (base.optional) d.optional = true;
    // "Enters with a +1/+1 counter on it and with haste": the keywords are the granted ones.
    if (a.verb === 'grant-keyword' && base.keywords) {
      d.keywords = base.keywords;
      for (const r of recs) if (r.verb !== 'grant-keyword') delete r.keywords;
    }
    // "Becomes a Golem with base power and toughness 3/3" (or "each equal to ..."): the
    // stats or the amount are the set ones.
    if (a.verb === 'set-stats' && (base.stats || base.amount)) {
      if (base.stats) d.stats = base.stats;
      if (base.amount) d.amount = base.amount;
      for (const r of recs)
        if (r.verb !== 'set-stats') {
          delete r.stats;
          delete r.amount;
        }
    }
    applySet(d, a.set);
    // "set": { "object": null }: the record acts on nothing ("then shuffle").
    if (d.object === null) delete d.object;
    recs.push(d);
  }
  return { recs: recs.flatMap((d) => splitByRefine(d, c.g)), subject };
}

/**
 * "Equipped creature has haste and shroud": a `split` refine rule's matching list items become a
 * record of their own, which the rule then refines. The part named first comes first.
 */
function splitByRefine(d: Draft, g: Grammar): Draft[] {
  for (const rule of g.refine) {
    if (!rule.r.split || rule.r.verb !== d.verb) continue;
    for (const [k, re] of rule.when) {
      const list = (d as unknown as Record<string, unknown>)[k];
      if (!Array.isArray(list)) continue;
      const hit = (list as string[]).filter((x) => re.test(x));
      if (!hit.length || hit.length === list.length) continue;
      const a: Draft = { ...d, [k]: (list as string[]).filter((x) => !re.test(x)) };
      const b: Draft = { ...d, [k]: hit };
      return re.test(list[0] as string) ? [b, a] : [a, b];
    }
  }
  return [d];
}

/** "Your choice of ...": the record gives one of the keywords or counter kinds it names. */
function choice(d: Draft, cap: { from: number; to: number }): void {
  d.riders = [...(d.riders ?? []), { kind: 'choice', from: cap.from, to: cap.to }];
}

function applySet(d: Draft, set: Record<string, unknown> | undefined): void {
  for (const [k, v] of Object.entries(set ?? {})) {
    if (k === 'amount' && typeof v === 'number') d.amount = { value: v };
    else if (k === 'amount' && typeof v === 'string') d.amount = { text: v };
    else if (k === 'duration' && typeof v === 'string') {
      d.duration = { kind: v };
      d.durationSet = true;
    } else if (k === 'rider' && typeof v === 'string')
      d.riders = [...(d.riders ?? []), { kind: v, from: d.from, to: d.to }];
    else if (k === 'zone' || k === 'face') continue;
    else (d as unknown as Record<string, unknown>)[SET_FIELDS[k] ?? k] = v;
  }
}

// ---------------------------------------------------------------- sentences

/** Read a sentence at `[from, to)` of the context's text: its notes, or its clauses. */
function readSentence(
  c: Ctx,
  from: number,
  to: number,
  shape: AbilityShape,
): SentenceDraft | undefined {
  let end = to;
  while (end > from && /[\s.—]/.test(c.s[end - 1]!)) end--;
  if (end <= from) return undefined;
  for (const n of c.g.notes) {
    const conds: { kind: string; from: number; to: number }[] = [];
    const caps = matchSegments(n.segs, c.s, from, end, (ph, a, b) => readPlaceholder(c, ph, a, b));
    if (!caps) continue;
    // A line of keywords alone ("7+ | Flying"): the card has them.
    const kw = caps.find((x) => x.ph === 'keywords');
    if (kw && caps.length === 1 && n.n.note === 'keywords')
      return {
        from,
        to,
        effects: [
          {
            verb: 'grant-keyword',
            from,
            to: end,
            object: { kind: 'self', whose: 'yours', select: 'self', limits: [], text: '~' },
            keywords: kw.value as string[],
            duration: { kind: 'while' },
          },
        ],
        notes: [],
      };
    for (const cap of caps)
      if (cap.ph === 'condition') conds.push({ kind: 'if', from: cap.from, to: cap.to });
    return {
      from,
      to,
      effects: [],
      notes: [{ kind: n.n.note, from, to: end, ...(conds.length ? { conditions: conds } : {}) }],
    };
  }
  const r = readClauses(c, from, end, undefined, false);
  if (!r) return undefined;
  const lasting = shape === 'static' || shape === 'level';
  // A spell's ability about itself ("This spell costs {1} less") works while it is a spell;
  // "This ability costs {1} less to activate" works for as long as the ability exists.
  const whileSelf = (d: Draft) =>
    (shape === 'spell' && d.object?.select === 'self') ||
    (d.object?.kind === 'ability' && /^this ability$/i.test(d.object.text));
  // "The next time ... this turn, prevent that damage": a shield that ends with the turn or
  // the combat, or once it is used.
  const shield = (d: Draft) =>
    d.riders
      ?.filter((x) => x.kind === 'delayed' && /\bthe next time $/i.test(c.s.slice(0, x.from)))
      .map((x) => text(c, x.from, x.to))[0];
  const effects = r.recs.map((d) => {
    if (!c.g.continuous.has(d.verb) || d.duration) return d;
    const once = shield(d);
    if (once !== undefined) {
      const kind = /\bthis turn\b/i.test(once)
        ? 'end-of-turn'
        : /\bthis combat\b/i.test(once)
          ? 'combat'
          : undefined;
      return kind ? { ...d, duration: { kind } } : d;
    }
    return { ...d, duration: { kind: lasting || whileSelf(d) ? 'while' : 'lasting' } };
  });
  return { from, to, effects, notes: [] };
}

/** A sentence's shape for the work list: names, numbers, types, and mana symbols normalized. */
export function unreadShape(t: string, g: Grammar): string {
  g.typeRe.lastIndex = 0;
  return t
    .replace(/\{[^}]+\}/g, '{M}')
    .replace(g.typeRe, (_w, neg: string | undefined) => `${neg ?? ''}TYPE`)
    .replace(/\b\d+\b/g, 'N')
    .replace(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, 'N')
    .replace(/[+-]N\/[+-]N/g, '+N/+N')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- the card

interface Mapper {
  /** Printed offsets for normalized `[a, b)`. */
  span(a: number, b: number): Span;
}

function finishDraft(d: Draft, m: Mapper, ability: number, sentence: number): EffectRecord {
  const {
    from,
    to,
    to_,
    from_,
    granted,
    conditions,
    riders,
    whoOf,
    whoHere,
    keptRider,
    durationSet: _set,
    ...rest
  } = d;
  const out: EffectRecord = { ...m.span(from, to), ...rest, ability, sentence } as EffectRecord;
  const kept = [
    ...(d.amount?.text !== undefined && !d.amount.stat && !d.amount.each ? ['amount'] : []),
    ...(conditions?.some((x) => !x.event && !x.action) ? ['condition'] : []),
    ...(conditions?.some((x) => x.event?.words !== undefined) ? ['event'] : []),
    ...(d.words !== undefined ? ['words'] : []),
    ...(keptRider ? ['rider'] : []),
  ];
  if (kept.length) out.kept = kept;
  // Filled in by the reference step.
  if (REFERENCE_WHO.has(d.who ?? ''))
    out.whoRef = { rule: 'unresolved', whose: 'any', ...(whoOf ? { of: whoOf } : {}) };
  if (whoHere) WHO_HERE.set(out, whoHere);
  if (to_ !== undefined) out.to = to_;
  if (from_ !== undefined) out.from = from_;
  if (granted?.length) out.granted = granted.map((gd) => finishGranted(gd, m, ability, sentence));
  if (conditions?.length)
    out.conditions = conditions.map((x) => ({
      kind: x.kind,
      ...m.span(x.from, x.to),
      ...(x.event ? { event: x.event } : {}),
      ...(x.action ? { action: x.action } : {}),
    }));
  // "If a source would deal damage ..., ... instead": a "would" condition and "instead".
  if (
    riders?.some((x) => x.kind === 'instead') &&
    conditions?.some((x) => x.event || /\bwould\b/i.test(m.span(x.from, x.to).text))
  )
    out.replacement = true;
  if (riders?.length) out.riders = riders.map((x) => ({ kind: x.kind, ...m.span(x.from, x.to) }));
  return out;
}

function finishGranted(
  gd: GrantedDraft,
  m: Mapper,
  ability: number,
  sentence: number,
): GrantedAbility {
  return {
    ...m.span(gd.from, gd.to),
    shape: gd.shape,
    ...(gd.cost ? { cost: m.span(...gd.cost) } : {}),
    ...(gd.trigger ? { trigger: m.span(...gd.trigger) } : {}),
    ...(gd.condition ? { condition: m.span(...gd.condition) } : {}),
    sentences: gd.sentences.map((sd) => finishSentence(sd, m, ability, sentence, '')),
  };
}

function finishSentence(
  sd: SentenceDraft,
  m: Mapper,
  ability: number,
  sentence: number,
  normalized: string,
): SentenceEffects {
  const notes = sd.notes.map((n) => ({
    kind: n.kind,
    ...m.span(n.from, n.to),
    ...(n.conditions
      ? { conditions: n.conditions.map((x) => ({ kind: x.kind, ...m.span(x.from, x.to) })) }
      : {}),
  }));
  return {
    ...m.span(sd.from, sd.to),
    normalized,
    effects: sd.effects.map((d) => finishDraft(d, m, ability, sentence)),
    ...(notes.length ? { notes } : {}),
  };
}

/** Read one effect sentence of an ability. */
function readPart(
  g: Grammar,
  part: TextPart,
  shape: AbilityShape,
  names: RegExp[],
  selfNoun: RegExp,
  ability: number,
  sentence: number,
): SentenceEffects {
  const s = part.normalized;
  const norm = normalizeText(part.text, names, selfNoun);
  const exact = norm.text === s;
  const m: Mapper = {
    span(a, b) {
      if (!exact || b <= a) return { text: part.text, start: part.start, end: part.end };
      const start = part.start + norm.from[a]!;
      const end = part.start + norm.to[b - 1]!;
      return { text: part.text.slice(start - part.start, end - part.start), start, end };
    },
  };
  const c: Ctx = { g, s, memo: new Map(), depth: 0 };
  const sd = readSentence(c, 0, s.length, shape);
  if (!sd)
    return {
      text: part.text,
      normalized: s,
      start: part.start,
      end: part.end,
      effects: [],
      unread: unreadShape(s, g),
    };
  const out = finishSentence(sd, m, ability, sentence, s);
  return { ...out, text: part.text, start: part.start, end: part.end };
}

/**
 * The structure ends a sentence at a period, so a sentence that follows a
 * quoted ability ("... with "Flying." Activate only as a sorcery.") stays
 * joined to it. Split it off where a quote closes after a period.
 */
function splitAfterQuote(p: TextPart, names: RegExp[], selfNoun: RegExp): TextPart[] {
  const t = p.text;
  const cuts: number[] = [];
  let quotes = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '"') continue;
    quotes++;
    if (quotes % 2 === 0 && /[.!]/.test(t[i - 1] ?? '') && /^ [A-Z{]/.test(t.slice(i + 1, i + 3)))
      cuts.push(i + 1);
  }
  if (!cuts.length) return [p];
  const out: TextPart[] = [];
  let from = 0;
  for (const cut of [...cuts, t.length]) {
    const a = from + (t.slice(from, cut).length - t.slice(from, cut).trimStart().length);
    const text = t.slice(a, cut);
    out.push({
      text,
      normalized: normalizeText(text, names, selfNoun).text,
      start: p.start + a,
      end: p.start + cut,
    });
    from = cut;
  }
  return out;
}

const effectsCache = new WeakMap<CardRecord, WeakMap<Grammar, CardEffects>>();

/**
 * A card's effects: its structure (spell or static by face, Station lines and
 * false modal headers corrected), each ability's effect sentences read into
 * records or marked unread. Cached per card record and grammar.
 */
export function cardEffects(card: CardRecord, g: Grammar): CardEffects {
  let byGrammar = effectsCache.get(card);
  if (!byGrammar) effectsCache.set(card, (byGrammar = new WeakMap()));
  let out = byGrammar.get(g);
  if (out) return out;
  const st = effectStructure(card, g.structure);
  const names = selfNames(card);
  const selfNoun = selfNounPattern(g.structure);
  // Sunburst gives a creature +1/+1 counters and anything else charge counters.
  const creature = /\bCreature\b/.test(card.typeLine);
  // A spell's paragraph before this one, which a "deals 3 damage instead" may refer back to.
  let paragraph: { ability: number; sentences: SentenceEffects[] } | undefined;
  const abilities = st.abilities.map((a, ai): AbilityEffects => {
    const sentences = copySame(
      a.sentences
        .flatMap((p) => splitAfterQuote(p, names, selfNoun))
        .map((p, si) => readPart(g, p, a.shape, names, selfNoun, ai, si)),
      g,
      a.shape === 'spell' ? paragraph : undefined,
    );
    paragraph = a.shape === 'spell' ? { ability: ai, sentences } : undefined;
    // "Spend this mana only ...": the note joins the ability's last record before it.
    let last: EffectRecord | undefined;
    for (const s of sentences) {
      for (const n of s.notes ?? [])
        if (last && attaches(g, n.kind))
          last.riders = [
            ...(last.riders ?? []),
            { kind: n.kind, text: n.text, start: n.start, end: n.end },
          ];
      if (s.effects.length) last = s.effects[s.effects.length - 1];
    }
    // "If damage would be dealt to ~, prevent that damage. Remove a +1/+1 counter
    // from ~.": in a static ability, a one-shot sentence after a replacement is
    // part of that replacement.
    if (a.shape === 'static' || a.shape === 'level') {
      let would: EffectCondition | undefined;
      for (const s of sentences) {
        const oneShot =
          s.effects.length > 0 &&
          s.effects.every((r) => !g.continuous.has(r.verb) && !r.conditions && !r.riders);
        if (would && oneShot) for (const r of s.effects) r.conditions = [would];
        would =
          s.effects
            .flatMap((r) => r.conditions ?? [])
            .find((x) => x.kind === 'if' && / would /.test(x.text)) ?? would;
      }
    }
    return {
      face: a.face,
      text: a.text,
      start: a.start,
      end: a.end,
      shape: a.shape,
      ...(a.level !== undefined ? { level: a.level } : {}),
      ...(a.parent !== undefined ? { parent: a.parent } : {}),
      ...(a.chapters ? { chapters: a.chapters } : {}),
      ...(a.abilityWord !== undefined ? { abilityWord: a.abilityWord } : {}),
      ...(a.modeCost !== undefined ? { modeCost: a.modeCost } : {}),
      ...(a.station !== undefined ? { station: a.station } : {}),
      ...(a.keywords ? { keywords: a.keywords } : {}),
      ...(a.choice ? { choice: a.choice } : {}),
      ...(a.cost ? { cost: a.cost } : {}),
      ...(a.trigger ? { trigger: a.trigger } : {}),
      ...(a.condition ? { condition: a.condition } : {}),
      sentences,
      ...(a.keywords ? keywordAbilities(a.keywords, g, names, selfNoun, ai, creature) : {}),
    };
  });
  // A permission is not a choice the effect offers: "You may cast this card from your graveyard"
  // lets you, and casting is up to you anyway.
  for (const a of abilities) {
    dropPermissionMay(a.sentences, a.shape);
    for (const k of a.keywordAbilities ?? []) dropPermissionMay(k.sentences, k.shape);
  }
  // A predefined token ("create a Treasure token") has the ability its reminder text gives it,
  // also one a quoted or keyword ability makes (Ceremonial Knife's Blood tokens).
  const giveAll = (sentences: SentenceEffects[]): void => {
    for (const s of sentences)
      for (const r of s.effects) {
        giveTokenAbility(r, g, names, selfNoun);
        giveKeywordAbilities(r, g, names, selfNoun);
        for (const q of r.granted ?? []) if (!q.token) giveAll(q.sentences);
      }
  };
  for (const a of abilities) {
    giveAll(a.sentences);
    for (const k of a.keywordAbilities ?? []) giveAll(k.sentences);
  }
  // References are resolved once every ability is read (a spell's paragraphs,
  // a mode's header, and linked abilities look across abilities); verbs are
  // refined after, since a refine rule may depend on what a reference was.
  resolveReferences(abilities, g, (t) => normalizeText(t, names, selfNoun).text);
  for (const a of abilities) {
    refineAll(a.sentences, g);
    for (const k of a.keywordAbilities ?? []) refineAll(k.sentences, g);
  }
  out = { text: st.text, abilities };
  byGrammar.set(g, out);
  return out;
}

/**
 * Permission verbs carry no `optional`: an alternative cost anywhere, a play from a zone in a static
 * ability. After "When you do" a static ability's sentences are a trigger's (Anep), so they keep it.
 */
function dropPermissionMay(sentences: SentenceEffects[], shape: AbilityShape): void {
  let reflexive = false;
  for (const s of sentences)
    for (const r of s.effects) {
      if (r.riders?.some((x) => x.kind === 'when-you-do')) reflexive = true;
      if (
        r.verb === 'alternative-cost' ||
        (r.verb === 'play-from-zone' && shape === 'static' && !reflexive)
      )
        delete r.optional;
    }
}

/**
 * A token the text names but does not describe ("a Treasure token", "a Royal Role token"): its
 * ability from the `tokenAbilities` table, read like a quoted ability. Not for a creature token,
 * a copy, or one whose text gives abilities of its own.
 */
function giveTokenAbility(r: EffectRecord, g: Grammar, names: RegExp[], selfNoun: RegExp): void {
  const t = r.verb === 'create-token' ? r.token : undefined;
  if (!t || t.copyOf || r.granted?.length || t.types.includes('creature')) return;
  // A Role is known by its name ("a Royal Role token"); other tokens by their subtype.
  const keys = t.subtypes.includes('Role') && t.name ? [`${t.name} Role`] : t.subtypes;
  const entries = keys.flatMap((x) => g.tokenAbilities.get(x) ?? []);
  if (entries.length !== 1) return;
  const e = entries[0]!;
  const words = `"${normalizeText(e.text, names, selfNoun).text}"`;
  const gd = readQuote({ g, s: words, memo: new Map(), depth: 1 }, 0, words.length);
  if (!gd) return;
  // The words read are the table's; where they sit is the record that makes the token.
  const m: Mapper = { span: (a, b) => ({ text: words.slice(a, b), start: r.start, end: r.end }) };
  r.granted = [{ ...finishGranted(gd, m, r.ability, r.sentence), token: e.token }];
}

/**
 * The words a table keyword stands for with its parameter filled in, or undefined when the
 * parameter does not fit them.
 */
function keywordWords(
  e: KeywordAbilityEntry,
  parameter: string,
  creature: boolean,
): string[] | undefined {
  // "Vanishing" with no number, "Devour artifact 1", "Modular—Sunburst": the card's own
  // lines say the rest, so the table's words do not fit. "Mobilize X, where X is its power":
  // the X.
  const number = /^(\d+|x)(?:, where x is [^.]+)?\.?$/i.exec(parameter)?.[1]?.toUpperCase();
  if (e.param === 'number' && !number) return undefined;
  // "Reinforce 2—{1}{G}", "Awaken 4—{6}{R}": the number, then the cost after a dash.
  const numberCost = /^(\d+|X)—(.+)$/.exec(parameter);
  if (e.param === 'number-cost' && !numberCost) return undefined;
  // "Recover—Pay half your life, rounded up": a cost written as an act is that act, not
  // something to pay.
  const act =
    e.param === 'cost' && /^[A-Z]/.test(parameter)
      ? parameter.replace(/\.$/, '').replace(/^./, (x) => x.toLowerCase())
      : undefined;
  const fill = (t: string): string =>
    e.param === 'number-cost'
      ? t.replace(/\{param\}/g, numberCost![1]!).replace(/\{cost\}/g, numberCost![2]!)
      : (act ? t.replace(/\bpay \{param\}/g, act) : t).replace(/\{param\}/g, number ?? parameter);
  const words = (!creature && e.noncreature) || e.text!;
  return (typeof words === 'string' ? [words] : words).map(fill);
}

/**
 * A keyword the text gives other objects ("Creatures you control have myriad", "Equipped
 * creature has mobilize 2"): the ability the keyword table says it stands for, read like a
 * quoted ability and given with it, so its "~" is the holder.
 */
function giveKeywordAbilities(
  r: EffectRecord,
  g: Grammar,
  names: RegExp[],
  selfNoun: RegExp,
): void {
  if (r.verb !== 'grant-keyword' || !r.keywords?.length) return;
  for (const kw of r.keywords) {
    const e = g.keywordAbilities.find(
      (k) => k.text !== undefined && (kw === k.keyword || kw.startsWith(`${k.keyword} `)),
    );
    if (!e) continue;
    const texts = keywordWords(e, kw.slice(e.keyword.length).trim(), true);
    for (const t of texts ?? []) {
      const words = `"${normalizeText(t, names, selfNoun).text}"`;
      const gd = readQuote({ g, s: words, memo: new Map(), depth: 1 }, 0, words.length);
      if (!gd) continue;
      // The words read are the table's; where they sit is the record that grants them.
      const m: Mapper = {
        span: (a, b) => ({ text: words.slice(a, b), start: r.start, end: r.end }),
      };
      const done = finishGranted(gd, m, r.ability, r.sentence);
      for (const s of done.sentences) for (const x of s.effects) x.keyword = e.keyword;
      (r.granted ??= []).push({ ...done, keyword: e.keyword });
    }
  }
}

/**
 * The keywords of a keyword line, each read from its `keywordAbilities` entry: a keyword the
 * card simply has is one `has-keyword` record; one that stands for an ability has its words read
 * as that ability, with its parameter filled in. A keyword the table does not know, or marks
 * `none`, gives nothing.
 */
function keywordAbilities(
  parts: TextPart[],
  g: Grammar,
  names: RegExp[],
  selfNoun: RegExp,
  ability: number,
  creature: boolean,
): { keywordAbilities?: KeywordAbility[] } {
  const out: KeywordAbility[] = [];
  for (const p of parts) {
    const lower = p.text.toLowerCase();
    const e = g.keywordAbilities.find(
      (k) =>
        lower === k.keyword ||
        lower.startsWith(`${k.keyword} `) ||
        lower.startsWith(`${k.keyword}—`),
    );
    if (!e || e.none !== undefined) continue;
    const parameter = p.text
      .slice(e.keyword.length)
      .replace(/^[\s—]+/, '')
      .trim();
    const span: Span = { text: p.text, start: p.start, end: p.end };
    const head = { ...span, keyword: e.keyword, ...(parameter ? { parameter } : {}) };
    if (e.has) {
      const self = parseObject('~', g)!;
      const rec: EffectRecord = {
        ...span,
        verb: 'has-keyword',
        object: self,
        keywords: [p.normalized.toLowerCase()],
        duration: { kind: 'while' },
        keyword: e.keyword,
        ability,
        sentence: 0,
      };
      out.push({
        ...head,
        shape: 'static',
        sentences: [{ ...span, normalized: p.normalized, effects: [rec] }],
      });
      continue;
    }
    const texts = keywordWords(e, parameter, creature);
    if (!texts) continue;
    for (const t of texts) {
      const norm = normalizeText(t, names, selfNoun).text;
      // Words with no cost or trigger are a static ability, or part of the spell where the
      // entry says so (awaken's counters come as the spell resolves).
      const ap = abilityTextParts(norm, e.shape ?? 'static');
      // The words read are the keyword's own; where they sit is the keyword as printed.
      const m: Mapper = {
        span: (a, b) => ({ text: norm.slice(a, b), start: p.start, end: p.end }),
      };
      const sentences = ap.sentences.map((sp, si): SentenceEffects => {
        const c: Ctx = { g, s: norm, memo: new Map(), depth: 1 };
        const sd = readSentence(c, sp.start, sp.end, ap.shape);
        if (!sd)
          return {
            text: sp.normalized,
            normalized: sp.normalized,
            start: p.start,
            end: p.end,
            effects: [],
            unread: unreadShape(sp.normalized, g),
          };
        const read = finishSentence(sd, m, ability, si, sp.normalized);
        for (const r of read.effects) r.keyword = e.keyword;
        return { ...read, text: sp.normalized, start: p.start, end: p.end };
      });
      // The cost, trigger, and condition as read, for the reference step and the labels.
      const own = (x: TextPart | undefined): Span | undefined =>
        x ? { text: x.normalized, start: p.start, end: p.end } : undefined;
      const cost = own(ap.cost);
      const trigger = own(ap.trigger);
      const condition = own(ap.condition);
      out.push({
        ...head,
        // The ability's own words, so its opening word ("When") can be read from it.
        text: norm,
        shape: ap.shape,
        ...(cost ? { cost } : {}),
        ...(trigger ? { trigger } : {}),
        ...(condition ? { condition } : {}),
        sentences,
      });
    }
  }
  return out.length ? { keywordAbilities: out } : {};
}

/**
 * "The same is true for first strike", "then do the same for Aura cards", "Each opponent
 * attacking that player does the same": a `same` record becomes copies of what it refers back
 * to (the records before it in its sentence, else the nearest earlier sentence's), with the
 * keywords, object, or player it names. A sentence with one that cannot be copied is unread.
 */
function copySame(
  sentences: SentenceEffects[],
  g: Grammar,
  before?: { ability: number; sentences: SentenceEffects[] },
): SentenceEffects[] {
  const out: SentenceEffects[] = [];
  for (const [si, s] of sentences.entries()) {
    if (!s.effects.some((r) => r.verb === 'same')) {
      out.push(s);
      continue;
    }
    const effects: EffectRecord[] = [];
    // Records of this sentence a `same` may refer back to, by their place in `effects`.
    const plain: [EffectRecord, number][] = [];
    let ok = true;
    for (const r of s.effects) {
      if (r.verb !== 'same') {
        plain.push([r, effects.length]);
        effects.push(r);
        continue;
      }
      // What it refers back to: earlier in its sentence, else the nearest earlier sentence.
      let at = si;
      let from = plain.slice();
      while (!from.length && at > 0 && out[at - 1]!.unread === undefined) {
        at--;
        from = out[at]!.effects.map((x, ei): [EffectRecord, number] => [x, ei]);
      }
      // A new amount refers back across a spell's paragraphs, to the last sentence before.
      let ability: number | undefined;
      const last = before?.sentences[before.sentences.length - 1];
      if (!from.length && at === 0 && r.detail === 'amount' && last && last.unread === undefined) {
        ability = before!.ability;
        at = before!.sentences.length - 1;
        from = last.effects.map((x, ei): [EffectRecord, number] => [x, ei]);
      }
      const copies = from.flatMap(([x, ei]) => {
        const c = sameAs(r, x);
        const copyOf = { ...(ability !== undefined ? { ability } : {}), sentence: at, effect: ei };
        return c ? [{ ...c, copyOf }] : [];
      });
      // One object stands for one: "the same is true for spells" after two records is unclear,
      // and so is a new amount after two damage records.
      if (!copies.length || ((r.object || r.detail === 'amount') && copies.length > 1)) ok = false;
      effects.push(...copies);
    }
    out.push(ok ? { ...s, effects } : { ...s, effects: [], unread: unreadShape(s.normalized, g) });
  }
  return out;
}

/** A copy of `x` with what the `same` record `r` names, or undefined when `x` has no such part. */
function sameAs(r: EffectRecord, x: EffectRecord): EffectRecord | undefined {
  // The copy stands where its own sentence is.
  const own = {
    text: r.text,
    start: r.start,
    end: r.end,
    ability: r.ability,
    sentence: r.sentence,
  };
  const merged = {
    ...(r.optional || x.optional ? { optional: true as const } : {}),
    ...(r.conditions || x.conditions
      ? { conditions: [...(r.conditions ?? []), ...(x.conditions ?? [])] }
      : {}),
    ...(r.riders || x.riders ? { riders: [...(r.riders ?? []), ...(x.riders ?? [])] } : {}),
  };
  // "It deals 4 damage instead": the damage before, with the new amount.
  if (r.detail === 'amount')
    return r.amount && x.verb === 'damage'
      ? { ...x, ...own, ...merged, amount: r.amount }
      : undefined;
  if (r.keywords) return x.keywords ? { ...x, ...own, ...merged, keywords: r.keywords } : undefined;
  if (r.object) {
    const o = x.object;
    if (!o || o.kind === 'player' || r.object.select === 'referenced') return undefined;
    const cardish = (k: string) => k === 'card' || k.startsWith('card-in-');
    // "Return all non-Aura enchantment cards from your graveyard ..., then do the same for Aura
    // cards": the cards keep the zone and side. Cards from a set ("revealed this way") would need
    // the set too, so those are not copied.
    if (cardish(o.kind) && !cardish(r.object.kind)) return undefined;
    if (cardish(o.kind) && o.limits.some((l) => l === 'this-way' || l === 'among'))
      return undefined;
    // "Each opponent who controls more creatures than you can't cast creature spells. The same
    // is true for artifacts": the copy's condition would name artifacts, which no printed words say.
    const named = [...(o.types ?? []), o.kind].filter((w) => /^[a-z]+$/.test(w));
    if (
      x.conditions?.some(
        (c) =>
          !c.event && !c.action && named.some((w) => new RegExp(`\\b${w}s?\\b`, 'i').test(c.text)),
      )
    )
      return undefined;
    const object =
      cardish(o.kind) && r.object.kind === 'card'
        ? { ...r.object, kind: o.kind, whose: r.object.whose === 'any' ? o.whose : r.object.whose }
        : r.object;
    return { ...x, ...own, ...merged, object };
  }
  if (r.who) {
    const { whoRef: _w, ...rest } = x;
    return { ...rest, ...own, ...merged, who: r.who, ...(r.whoRef ? { whoRef: r.whoRef } : {}) };
  }
  return undefined;
}

const CARD_TYPES = 'land|creature|artifact|enchantment|planeswalker|instant|sorcery|battle';
const TYPE_TEST = new RegExp(
  `^(?:it's|it is|that card is) an? ((?:${CARD_TYPES})(?: or (?:${CARD_TYPES}))*) card$`,
  'i',
);

/** "If it's a land card, put it onto the battlefield": "it" is then a land card. */
function narrowByCondition(r: EffectRecord): void {
  const o = r.object;
  if (!o || o.select !== 'referenced' || o.types || !/^(?:it|that card)$/i.test(o.text)) return;
  for (const x of r.conditions ?? []) {
    const m = TYPE_TEST.exec(x.text);
    if (m) {
      r.object = { ...o, types: m[1]!.toLowerCase().split(' or ') };
      return;
    }
  }
}

function refineAll(sentences: SentenceEffects[], g: Grammar): void {
  millRevealed(sentences);
  for (const s of sentences)
    for (const r of s.effects) {
      narrowByCondition(r);
      refine(r, g);
      for (const ga of r.granted ?? []) refineAll(ga.sentences, g);
    }
}

/**
 * Cards a player revealed from the top of their library until a card turned up, put into the
 * graveyard (all of them, the rest, or some of them), are milled: nobody picks which go
 * ("reveals cards from the top of their library until they reveal a land card, then puts those
 * cards into their graveyard"). The player whose library it was mills. Cards looked at and
 * chosen from stay a put into the graveyard.
 */
function millRevealed(sentences: SentenceEffects[]): void {
  for (const s of sentences)
    for (const r of s.effects) {
      const at = r.object?.ref?.at;
      if (r.verb !== 'put-into-graveyard' || !at || at.ability !== undefined) continue;
      const src = sentences[at.sentence]?.effects[at.effect];
      if (
        src?.verb !== 'reveal' ||
        src.object?.kind !== 'card-in-library' ||
        !(src.conditions?.some((c) => c.kind === 'until') || /\buntil\b/.test(src.text))
      )
        continue;
      r.verb = 'mill';
      delete r.to;
      if (src.who !== undefined) r.who = src.who;
      if (src.whoRef) r.whoRef = src.whoRef;
      else delete r.whoRef;
    }
}

function attaches(g: Grammar, kind: string): boolean {
  return g.notes.some((n) => n.n.note === kind && n.n.attach);
}

function fieldOf(r: EffectRecord, k: string): string[] {
  switch (k) {
    case 'objectKind':
      return [r.object?.kind ?? ''];
    case 'objectTypes':
      return r.object?.types ?? (r.object ? [r.object.kind] : ['']);
    case 'objectWhose':
      return [r.object?.whose ?? ''];
    case 'keywords':
      return r.keywords ?? [''];
    default: {
      const v = (r as unknown as Record<string, unknown>)[k];
      return [typeof v === 'string' ? v : ''];
    }
  }
}

function refine(r: EffectRecord, g: Grammar): void {
  for (const rule of g.refine)
    if (
      rule.r.verb === r.verb &&
      rule.when.every(([k, re]) => fieldOf(r, k).every((x) => re.test(x)))
    ) {
      r.verb = rule.r.then;
      return;
    }
}

/** Whether every effect sentence of the card is read. */
export function fullyRead(e: CardEffects): boolean {
  return e.abilities.every((a) => a.sentences.every((s) => s.unread === undefined));
}
