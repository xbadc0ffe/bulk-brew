// The effect layer's grammar: the closed verb list, the object vocabulary, and
// the templates, as data in config/labeller.json. This file types it, checks
// it (`checkLabeller`), and compiles it once (`compileGrammar`). The subtype
// words come from config/card-needs.json, so one list serves both readers.
// Pure: no DOM, Node, or network. Format: config/README.md.

import { pluralOf, type CardNeedsConfig } from '../card-needs.ts';
import type { StructureConfig } from './structure.ts';
import { escapeRe } from './text.ts';
import { checkWants } from './wants-grammar.ts';

// ---------------------------------------------------------------- the format

/** How an object is picked. */
export type Select = 'target' | 'each' | 'chosen' | 'you' | 'self' | 'attached' | 'referenced';
export type Whose = 'yours' | 'opponent' | 'any';
/** What the words before a template's verb are: a player, the object acted on, or a damage source. */
export type SubjectKind = 'player' | 'object' | 'source';

/** A word or phrase of an object: an adjective before its noun, or a qualifier after it. */
export interface WordEntry {
  re: string;
  /** The limit it adds; "{n}" stands for the number it read. */
  limit?: string;
  whose?: Whose;
  /** The zone a card is in ("from your graveyard"). */
  zone?: string;
}

export interface DeterminerEntry {
  re: string;
  select: Select;
  upTo?: boolean;
  limit?: string;
}

/** A whole object phrase with a fixed reading ("it", "enchanted creature", "any target"). */
export interface ReferenceEntry {
  re: string;
  kind: string;
  select: Select;
  whose?: Whose;
  limit?: string;
  /** "Up to three targets", "one or two targets": at most its number ("any number of": no number). */
  upTo?: boolean;
}

export interface PlayerEntry {
  re: string;
  who: string;
  whose: Whose;
  select: Select;
}

/** A noun that heads an object phrase and is not a card type ("permanent", "spell"). */
export interface NounEntry {
  re: string;
  kind: string;
  whose?: Whose;
  limit?: string;
}

export interface LabellerVocabulary {
  /** Color words and their letters. */
  colors: Record<string, string>;
  /** Card type words. */
  cardTypes: string[];
  supertypes: string[];
  nouns: NounEntry[];
  adjectives: WordEntry[];
  determiners: DeterminerEntry[];
  references: ReferenceEntry[];
  players: PlayerEntry[];
  /** Qualifiers after an object's noun: who controls it, its zone, its limits. */
  qualifiers: WordEntry[];
  /** Keyword abilities an effect can grant or name, as regular expressions. */
  keywords: string[];
  /** Amounts read as text ("that many", "twice that much"). */
  amounts: string[];
  /** Mana an effect adds beyond plain symbols ("one mana of any color"). */
  mana: string[];
}

/** Fixed fields a template or rider gives its records. */
export type TemplateSet = Record<string, unknown>;

export interface EffectTemplate {
  verb: string;
  re: string;
  /** The words before the verb, when present: a player (who), the object, or a source. */
  subject?: SubjectKind;
  set?: TemplateSet;
  /** Only after "and" or a comma, sharing the clause before's subject ("and 2 damage to ..."). */
  continuation?: boolean;
  /**
   * More records the same words make ("connive" is a draw and a discard). `object: "object2"`
   * gives one the {object2} capture as its object ("sacrifice a land or discard a card");
   * `object: "source"` gives it the {object} capture as its source and no object ("damage that
   * would be dealt to and dealt by that creature").
   */
  /**
   * More records the same words make. `object`: "object2" or "source" give the record that
   * capture; any other phrase is read by the object reader ("~": the card itself).
   */
  also?: { verb: string; set?: TemplateSet; object?: string }[];
  /**
   * The object of words that name it only by a possessive they hold ("its activated abilities
   * can't be activated"): a phrase the object reader reads ("it"), for a template with no
   * {object}.
   */
  object?: string;
  /**
   * The second object of words that name it only by a possessive ("put its counters on target
   * creature"): a phrase the object reader reads ("it"), for a template with no {object2}.
   */
  other?: string;
  note?: string;
}

export interface RiderTemplate {
  /** A regular expression around {rest}, the clauses the rider applies to. */
  re: string;
  /** A rider kind recorded on every record of {rest}. */
  rider?: string;
  /** What a {condition} capture is: "if", "unless", "as long as". */
  condition?: string;
  duration?: string;
  optional?: boolean;
  /** "Twice": how many times the rider's words say, where no {amount} does. */
  amount?: number;
  note?: string;
}

/** A sentence that is a note on its ability, not an effect ("Activate only as a sorcery."). */
export interface NoteTemplate {
  re: string;
  note: string;
  /** Joins the ability's previous effect record ("Spend this mana only ..."). */
  attach?: boolean;
}

/** What a "would" condition watches for ("a source you control would deal damage to {object}"). */
export interface EventTemplate {
  re: string;
  /** The event: a verb from "verbs", or dies, enters, leaves, begin, lose-mana. */
  event: string;
  note?: string;
}

/** A rule that changes a record's verb by its fields, after pronouns are resolved. */
export interface RefineRule {
  verb: string;
  /** Regular expressions every named field must match (a list field: every item). */
  when: Record<string, string>;
  then: string;
  /**
   * A record whose list field only partly matches is split as it is read: the matching items
   * become a record of their own, which this rule then refines ("haste and shroud").
   */
  split?: boolean;
  note?: string;
}

export interface LabellerConfig {
  version: string;
  /** The closed verb list: each verb and its one-line definition. */
  verbs: Record<string, string>;
  /** Verbs whose effect lasts a while, so a duration is read or given. */
  continuous: string[];
  /** Other verbs a duration may still qualify: a permission, an exile that ends, becoming a copy. */
  timed: string[];
  vocabulary: LabellerVocabulary;
  riders: { lead: RiderTemplate[]; trail: RiderTemplate[] };
  notes: NoteTemplate[];
  events: EventTemplate[];
  templates: EffectTemplate[];
  refine: RefineRule[];
  keywordAbilities: KeywordAbilityEntry[];
  tokenAbilities: TokenAbilityEntry[];
}

/** A predefined token ("Treasure", "Food") and the ability its reminder text gives it. */
export interface TokenAbilityEntry {
  /** The token's name as printed, which is also its subtype. */
  token: string;
  /** The ability, as the reminder text quotes it ("{T}, Sacrifice this token: Add one mana of any color."). */
  text: string;
  /** A pack card whose reminder text says it. */
  source: string;
}

/**
 * A keyword on a keyword line and the ability it stands for. Exactly one of `text`, `has`,
 * and `none` is given.
 */
export interface KeywordAbilityEntry {
  /** The keyword as printed, in lower case ("cycling", "basic landcycling", "ward"). */
  keyword: string;
  /**
   * What follows it on the line: nothing, a number ("Bushido 2"), a cost, words ("from red"),
   * or a number and a cost after a dash ("Reinforce 2—{1}{G}").
   */
  param: 'none' | 'number' | 'cost' | 'words' | 'number-cost';
  /**
   * The ability it stands for, in the reader's words, or a list for several ("Modular": an
   * enters replacement and a dies trigger); `{param}` is what follows the keyword, and for
   * `number-cost` the number, with `{cost}` the cost.
   */
  text?: string | string[];
  /** The words for a card that is not a creature, where they differ (sunburst's charge counters). */
  noncreature?: string | string[];
  /**
   * The shape `text` with no cost or trigger is read with: `spell` for words that happen as the
   * spell resolves (awaken), so they work once; a static ability when left out.
   */
  shape?: 'spell';
  /** A keyword the card simply has (flying, ward {2}): one `has-keyword` record. */
  has?: true;
  /** Why it stands for no record: a deck or type rule, or a way to pay this card's own cost. */
  none?: string;
  /** A pack card whose reminder text says what the entry encodes. */
  source: string;
}

// ---------------------------------------------------------------- compiled

/** A template as compiled: literal regular expressions and placeholders, in order. */
/**
 * A template piece: literal words (`lit` sticky at a position, `end` the same reaching the end
 * of the text, so an alternative that is a prefix of another cannot stop it short), or a
 * placeholder.
 */
export type Segment = { lit: RegExp; end: RegExp; find: RegExp; src: string } | { ph: string };

const literalSegment = (src: string): Segment => ({
  lit: new RegExp(src, 'iy'),
  end: new RegExp(`(?:${src})$`, 'iy'),
  find: new RegExp(src, 'gi'),
  src,
});

export interface CompiledTemplate {
  t: EffectTemplate;
  /** The variants tried in order: without a subject, then with one (and "may"). */
  variants: { segs: Segment[]; subject: boolean; may: boolean }[];
  /** A word the clause must hold for the template to have a chance. */
  needs?: string;
}

export interface CompiledRider {
  r: RiderTemplate;
  segs: Segment[];
}

export interface CompiledNote {
  n: NoteTemplate;
  segs: Segment[];
}

export interface CompiledEvent {
  e: EventTemplate;
  segs: Segment[];
}

export interface CompiledWord<T> {
  e: T;
  /** Sticky, case-insensitive, at the current position. */
  re: RegExp;
  /**
   * A qualifier ending in `{amount}` ("with mana value less than or equal to {amount}"): `re`
   * is the words before it, and the amount after them is read whole by the amount readers.
   */
  amount?: true;
}

/** The placeholder a qualifier may end in: a stat compared with an amount. */
export const AMOUNT_PLACEHOLDER = '{amount}';

export interface CompiledRefine {
  r: RefineRule;
  when: [string, RegExp][];
}

/** Record fields a refine rule may test. */
export const REFINE_FIELDS = [
  'who',
  'objectKind',
  'objectTypes',
  'objectWhose',
  'keywords',
  'stats',
  'to',
  'from',
  'counter',
  'detail',
];

/** Refine fields that hold a list, which a `split` rule may divide. */
export const LIST_FIELDS = new Set(['keywords']);

export interface Grammar {
  cfg: LabellerConfig;
  needs: CardNeedsConfig;
  /** The config the structure reads (the card needs vocabulary). */
  structure: StructureConfig;
  verbs: Set<string>;
  continuous: Set<string>;
  timed: Set<string>;
  templates: CompiledTemplate[];
  lead: CompiledRider[];
  trail: CompiledRider[];
  notes: CompiledNote[];
  events: CompiledEvent[];
  refine: CompiledRefine[];
  nouns: CompiledWord<NounEntry>[];
  adjectives: CompiledWord<WordEntry>[];
  determiners: CompiledWord<DeterminerEntry>[];
  references: CompiledWord<ReferenceEntry>[];
  players: CompiledWord<PlayerEntry>[];
  qualifiers: CompiledWord<WordEntry>[];
  /** Whole keyword phrases, anchored. */
  keyword: RegExp;
  amounts: RegExp;
  mana: RegExp[];
  colors: Map<string, string>;
  /** Card type words, singular and plural, to the singular. */
  cardTypes: Map<string, string>;
  supertypes: Set<string>;
  /** Subtype words, singular and plural, to the subtype and the card type it belongs to. */
  subtypes: Map<string, { subtype: string; type: string }>;
  /** Group words ("outlaw") to their creature types. */
  groups: Map<string, string[]>;
  /** Number words to numbers. */
  numbers: Map<string, number>;
  /** Every subtype word, for the unread shape. */
  typeRe: RegExp;
  numberSrc: string;
  /** Finite forms of the verbs the effect templates begin with ("draw", "draws", "deals"): a clause starts with one. */
  clauseVerbs: Set<string>;
  /** The keyword table, longest keyword first, so "basic landcycling" wins over "landcycling". */
  keywordAbilities: KeywordAbilityEntry[];
  /** The token table, by token name. */
  tokenAbilities: Map<string, TokenAbilityEntry>;
}

// ---------------------------------------------------------------- placeholders

/** Template placeholders and what reads them. */
export const PLACEHOLDERS = [
  'object',
  'object2',
  'source',
  'who',
  'amount',
  'quantity',
  'count',
  'stats',
  'keywords',
  'mana',
  'token',
  'counter',
  'ability',
  'condition',
  'text',
  'types',
  'color',
  'rest',
  'subject',
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

/** Fields a template's `set` may give. */
const SET_KEYS = new Set([
  'to',
  'from',
  'tapped',
  'attacking',
  'duration',
  'who',
  'counter',
  'zone',
  'token',
  'amount',
  'keywords',
  'stats',
  'mana',
  'optional',
  'object',
  'rider',
  'face',
  'detail',
  'colors',
  'words',
  'replacement',
]);

/** Placeholders a vocabulary phrase may hold; each becomes a group of the same name. */
function vocabSource(
  src: string,
  g: { numberSrc: string; colorSrc: string; kwSrc: string; typeSrc: string },
): string {
  let n = 0;
  let k = 0;
  let c = 0;
  let t = 0;
  return src
    .replace(/\{n\}/g, () => (n++ === 0 ? `(?<n>${g.numberSrc})` : `(?:${g.numberSrc})`))
    .replace(/\{color\}/g, () => (c++ === 0 ? `(?<color>${g.colorSrc})` : `(?:${g.colorSrc})`))
    .replace(/\{kw\}/g, () => (k++ === 0 ? `(?<kw>${g.kwSrc})` : `(?:${g.kwSrc})`))
    .replace(/\{type\}/g, () => (t++ === 0 ? `(?<type>${g.typeSrc})` : `(?:${g.typeSrc})`))
    .replace(/\{counter\}/g, `(?<counter>[+-]\\d+/[+-]\\d+|[a-z]+)`)
    .replace(/\{mana\}/g, '(?:\\{[^}]+\\})+')
    .replace(/\{name\}/g, NAME_SRC)
    .replace(/\{text\}/g, '(?<text>.+)');
}

// A card name ends on a capitalised word, so "named ~ in your graveyard" leaves the zone; the
// case test holds in case-blind patterns too. A comma goes on only to a capitalised word
// ("named Ajani, Valiant Protector, reveal it").
const NAME_SRC =
  '(?<name>(?-i:[A-Z~])[^\\s,.;"]*(?:(?: (?:(?-i:[a-z])[^\\s,.;"]* )*|, )(?-i:[A-Z~])[^\\s,.;"]*)*)';

/** Whether a regular expression has a "|" outside every group. */
function topLevelBar(src: string): boolean {
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') i++;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === '|' && depth === 0) return true;
  }
  return false;
}

/** Split a template into literals and placeholders. */
export function compileSegments(re: string, where: string, problems: string[]): Segment[] {
  const out: Segment[] = [];
  const parts = re.split(/\{([a-z][a-zA-Z0-9]*)\}/);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (i % 2 === 1) {
      if (!(PLACEHOLDERS as readonly string[]).includes(p)) {
        problems.push(`${where}: unknown placeholder {${p}}`);
        continue;
      }
      if (out.length && 'ph' in out[out.length - 1]!)
        problems.push(`${where}: two placeholders need words between them`);
      out.push({ ph: p });
    } else if (p !== '') {
      // An alternative outside a group would reach past the placeholder beside it.
      if (parts.length > 1 && topLevelBar(p))
        problems.push(`${where}: put "|" inside a group when the template has placeholders`);
      try {
        out.push(literalSegment(p));
      } catch (err) {
        problems.push(`${where}: bad regular expression: ${(err as Error).message}`);
      }
    }
  }
  return out;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const SELECTS: readonly Select[] = [
  'target',
  'each',
  'chosen',
  'you',
  'self',
  'attached',
  'referenced',
];
const WHOSE: readonly Whose[] = ['yours', 'opponent', 'any'];

function words<T>(
  list: unknown,
  where: string,
  problems: string[],
  src: (s: string) => string,
  check: (e: T, at: string) => void,
  amounts = false,
): CompiledWord<T>[] {
  if (!Array.isArray(list)) {
    problems.push(`${where}: must be a list`);
    return [];
  }
  const out: CompiledWord<T>[] = [];
  list.forEach((raw: unknown, i) => {
    const at = `${where}[${i}]`;
    if (!isObject(raw) || typeof raw.re !== 'string' || raw.re === '') {
      problems.push(`${at}: needs a non-empty "re"`);
      return;
    }
    const e = raw as T;
    check(e, at);
    // "With power less than {amount}": the words before the amount; the reader reads the rest.
    const amount = raw.re.includes(AMOUNT_PLACEHOLDER);
    if (amount) {
      const before = raw.re.slice(0, -AMOUNT_PLACEHOLDER.length);
      if (!amounts) problems.push(`${at}: only a qualifier may hold ${AMOUNT_PLACEHOLDER}`);
      else if (!raw.re.endsWith(` ${AMOUNT_PLACEHOLDER}`) || before.includes(AMOUNT_PLACEHOLDER))
        problems.push(`${at}: ${AMOUNT_PLACEHOLDER} comes once, at the end, after a space`);
      else if (typeof raw.limit !== 'string' || !raw.limit)
        problems.push(`${at}: a qualifier with ${AMOUNT_PLACEHOLDER} needs a "limit"`);
      try {
        out.push({ e, re: new RegExp(`(?:${src(before)})`, 'iy'), amount: true });
      } catch (err) {
        problems.push(`${at}: bad regular expression: ${(err as Error).message}`);
      }
      return;
    }
    try {
      out.push({ e, re: new RegExp(`(?:${src(raw.re)})(?![\\w'+/-])`, 'iy') });
    } catch (err) {
      problems.push(`${at}: bad regular expression: ${(err as Error).message}`);
    }
  });
  return out;
}

/** Words that begin templates but say how a clause goes rather than what it does ("activated abilities of ..." is a noun). */
const NOT_CLAUSE_VERBS = new Set(
  "may can can't must don't doesn't is are has have the all if into on onto you your each their its it there after time excess control controls own owns that target damage mana monstrosity activated".split(
    ' ',
  ),
);

/** The verbs the effect templates begin with, after a leading subject, in every finite form. */
function clauseVerbs(templates: EffectTemplate[]): Set<string> {
  const out = new Set<string>();
  for (const t of templates) {
    if (!isObject(t) || typeof t.re !== 'string') continue;
    const s = t.re
      .replace(/^\{(?:object|object2|source|who)\} /, '')
      .replace(/^\(\?:may \)\?/, '')
      .replace(/^(?:may|also) /, '');
    let alts = [s];
    if (s.startsWith('(?:')) {
      let depth = 0;
      let end = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')' && --depth === 0) {
          end = i;
          break;
        }
      }
      const inner = s.slice(3, end);
      alts = [];
      let d = 0;
      let from = 0;
      for (let i = 0; i <= inner.length; i++) {
        const ch = inner[i];
        if (ch === '(') d++;
        else if (ch === ')') d--;
        else if ((ch === '|' && d === 0) || i === inner.length) {
          alts.push(inner.slice(from, i));
          from = i + 1;
        }
      }
    }
    for (const a of alts) {
      // "draw", "puts?", "scr(?:y|ies)": a word, a word with an optional last letter, or a stem with endings.
      const m = /^([a-z']+)(?:\(\?:([a-z|]+)\))?(\?)?(?![a-z'])/i.exec(a);
      if (!m) continue;
      const stem = m[1]!.toLowerCase();
      const words = m[2] ? m[2].split('|').map((x) => stem + x) : [stem];
      for (const w of words) {
        const base = !m[3] ? w : /(?:ss|sh|ch|x|z)es$/.test(w) ? w.slice(0, -2) : w.slice(0, -1);
        if (base.length < 3 || /[^a-z]/.test(base) || NOT_CLAUSE_VERBS.has(base)) continue;
        out.add(w);
        out.add(base);
        if (/[^s]s$/.test(base) && !m[3]) continue;
        out.add(
          /(?:s|sh|ch|x|z)$/.test(base)
            ? `${base}es`
            : /[^aeiou]y$/.test(base)
              ? `${base.slice(0, -1)}ies`
              : `${base}s`,
        );
      }
    }
  }
  return out;
}

function compile(cfg: LabellerConfig, needs: CardNeedsConfig, problems: string[]): Grammar {
  const v = cfg.vocabulary;
  const nv = needs.vocabulary;
  const numbers = new Map<string, number>();
  for (const [w, n] of Object.entries(nv.numbers ?? {})) numbers.set(w.toLowerCase(), n);
  const numberSrc = `\\d+|x|${[...numbers.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escapeRe)
    .join('|')}`;
  const colors = new Map<string, string>(Object.entries(v.colors ?? {}));
  const colorSrc = [...colors.keys()].join('|');
  const kwSrc = (v.keywords ?? []).map((k) => `(?:${k})`).join('|');
  const cardTypes = new Map<string, string>();
  for (const t of v.cardTypes ?? []) {
    cardTypes.set(t, t);
    cardTypes.set(pluralOf(t, {}), t);
  }
  const typeSrc = [...cardTypes.keys()].sort((a, b) => b.length - a.length).join('|');
  const subtypes = new Map<string, { subtype: string; type: string }>();
  const lists: [string[] | undefined, string][] = [
    [nv.creatureTypes, 'creature'],
    [nv.artifactTypes, 'artifact'],
    [nv.enchantmentTypes, 'enchantment'],
    [nv.landTypes, 'land'],
    [nv.planeswalkerTypes, 'planeswalker'],
    [nv.battleTypes, 'battle'],
    [nv.spellTypes, 'spell'],
  ];
  for (const [list, type] of lists)
    for (const s of list ?? []) {
      if (!subtypes.has(s)) subtypes.set(s, { subtype: s, type });
      const pl = pluralOf(s, nv.plurals ?? {});
      if (!subtypes.has(pl)) subtypes.set(pl, { subtype: s, type });
    }
  const groups = new Map<string, string[]>(Object.entries(nv.groups ?? {}));
  const allTypes = [...subtypes.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const typeRe = new RegExp(`\\b([Nn]on-?)?(${allTypes.map(escapeRe).join('|')})(?![\\w'-])`, 'g');
  const g = { numberSrc, colorSrc, kwSrc, typeSrc };
  const src = (s: string) => vocabSource(s, g);
  const checkSelect = (e: { select?: unknown }, at: string) => {
    if (!SELECTS.includes(e.select as Select))
      problems.push(`${at}: select must be one of ${SELECTS.join(', ')}`);
  };
  const checkWhose = (e: { whose?: unknown }, at: string) => {
    if (e.whose !== undefined && !WHOSE.includes(e.whose as Whose))
      problems.push(`${at}: whose must be one of ${WHOSE.join(', ')}`);
  };
  let keyword = /$^/;
  try {
    keyword = new RegExp(`^(?:${kwSrc || '$^'})$`, 'i');
  } catch (err) {
    problems.push(`vocabulary.keywords: bad regular expression: ${(err as Error).message}`);
  }
  let amounts = /$^/;
  try {
    amounts = new RegExp(`^(?:${(v.amounts ?? []).map(src).join('|') || '$^'})$`, 'i');
  } catch (err) {
    problems.push(`vocabulary.amounts: bad regular expression: ${(err as Error).message}`);
  }
  const mana: RegExp[] = [];
  for (const [i, m] of (v.mana ?? []).entries()) {
    try {
      mana.push(new RegExp(`^(?:${src(m)})$`, 'i'));
    } catch (err) {
      problems.push(`vocabulary.mana[${i}]: bad regular expression: ${(err as Error).message}`);
    }
  }
  const verbs = new Set(Object.keys(cfg.verbs ?? {}));
  const templates: CompiledTemplate[] = [];
  (cfg.templates ?? []).forEach((t, i) => {
    const at = `templates[${i}]`;
    if (!isObject(t) || typeof t.re !== 'string' || !t.re) {
      problems.push(`${at}: needs a non-empty "re"`);
      return;
    }
    for (const k of Object.keys(t))
      if (
        ![
          'verb',
          're',
          'subject',
          'set',
          'continuation',
          'also',
          'object',
          'other',
          'note',
        ].includes(k)
      )
        problems.push(`${at}: unknown key "${k}"`);
    if (t.object !== undefined && (typeof t.object !== 'string' || /\{object\}/.test(t.re)))
      problems.push(`${at}: "object" is a phrase, for a template with no {object}`);
    if (t.other !== undefined && (typeof t.other !== 'string' || /\{object2\}/.test(t.re)))
      problems.push(`${at}: "other" is a phrase, for a template with no {object2}`);
    if (!verbs.has(t.verb)) problems.push(`${at}: "${t.verb}" is not a verb in "verbs"`);
    for (const a of t.also ?? []) {
      if (!verbs.has(a.verb)) problems.push(`${at}.also: "${a.verb}" is not a verb in "verbs"`);
      if (
        a.object !== undefined &&
        (typeof a.object !== 'string' ||
          (a.object === 'object2' && !t.re.includes('{object2}')) ||
          (a.object === 'source' && !t.re.includes('{object}')))
      )
        problems.push(
          `${at}.also: "object" is "object2", for a template with {object2}, "source", for one with {object}, or a phrase the object reader reads ("~")`,
        );
    }
    if (t.subject !== undefined && !['player', 'object', 'source'].includes(t.subject))
      problems.push(`${at}: subject must be player, object, or source`);
    for (const s of [t.set, ...(t.also ?? []).map((a) => a.set)])
      for (const k of Object.keys(s ?? {}))
        if (!SET_KEYS.has(k)) problems.push(`${at}: "set" has an unknown field "${k}"`);
    // With a subject, "may" is read by the variants below, so the record notes it.
    const segs = compileSegments(
      t.subject ? t.re.replace(/^\(\?:may \)\?/, '') : t.re,
      at,
      problems,
    );
    if (segs.some((s) => 'ph' in s && (s.ph === 'rest' || s.ph === 'subject')))
      problems.push(`${at}: {rest} and {subject} belong to riders and are added for a subject`);
    if (segs.some((s) => 'ph' in s && s.ph === 'condition'))
      problems.push(`${at}: a condition belongs to a rider`);
    const variants: CompiledTemplate['variants'] = [{ segs, subject: false, may: false }];
    const first = segs[0];
    if (t.subject && first && 'lit' in first) {
      for (const may of [false, true]) {
        // "Each opponent also discards a card": "also" only says the effect is in addition.
        // "Up to two target creatures each get +1/+1": "each" after a plural subject.
        // "~'s power ...": a possessive joins the subject with no space.
        const gap = /^(?:\(\?:'s|')/.test(first.src) && !may ? '' : ' (?:also )?(?:each )?';
        // "Any number of target players may each search ...".
        const s = `${gap}${may ? 'may (?:each )?' : ''}(?:${first.src})`;
        variants.push({
          segs: [{ ph: 'subject' }, literalSegment(s), ...segs.slice(1)],
          subject: true,
          may,
        });
      }
    } else if (t.subject && !t.continuation)
      problems.push(`${at}: a template with a subject must start with words`);
    // The longest plain word of the template, for a quick check before matching.
    const plain = segs
      .flatMap((s) => ('lit' in s ? s.src.split(/[^a-z']+/i) : []))
      .filter((w) => w.length >= 3 && !/[^a-z']/i.test(w))
      .sort((a, b) => b.length - a.length);
    const literal = segs.filter((s) => 'lit' in s).map((s) => (s as { src: string }).src);
    // Only a word outside every optional or alternative group is safe to require.
    const safe = plain.find((w) =>
      literal.some(
        (l) => !/[()|?*[\]]/.test(l) && new RegExp(`(?:^|[^a-z])${w}(?:[^a-z]|$)`, 'i').test(l),
      ),
    );
    templates.push({ t, variants, ...(safe ? { needs: safe.toLowerCase() } : {}) });
  });
  const riders = (list: RiderTemplate[] | undefined, where: string): CompiledRider[] =>
    (list ?? []).flatMap((r, i) => {
      const at = `${where}[${i}]`;
      if (!isObject(r) || typeof r.re !== 'string') {
        problems.push(`${at}: needs "re"`);
        return [];
      }
      for (const k of Object.keys(r))
        if (!['re', 'rider', 'condition', 'duration', 'optional', 'amount', 'note'].includes(k))
          problems.push(`${at}: unknown key "${k}"`);
      if (r.amount !== undefined && !(Number.isInteger(r.amount) && r.amount > 0))
        problems.push(`${at}: "amount" must be a whole number above 0`);
      const segs = compileSegments(r.re, at, problems);
      if (segs.filter((s) => 'ph' in s && s.ph === 'rest').length !== 1)
        problems.push(`${at}: needs one {rest}`);
      if (segs.some((s) => 'ph' in s && s.ph === 'condition') && !r.condition)
        problems.push(`${at}: a {condition} needs "condition" to say what it is`);
      return [{ r, segs }];
    });
  const notes = (cfg.notes ?? []).flatMap((n, i) => {
    const at = `notes[${i}]`;
    if (!isObject(n) || typeof n.re !== 'string' || typeof n.note !== 'string' || !n.note) {
      problems.push(`${at}: needs "re" and "note"`);
      return [];
    }
    return [{ n, segs: compileSegments(n.re, at, problems) }];
  });
  const events = (cfg.events ?? []).flatMap((e, i): CompiledEvent[] => {
    const at = `events[${i}]`;
    if (!isObject(e) || typeof e.re !== 'string' || typeof e.event !== 'string') {
      problems.push(`${at}: needs "re" and "event"`);
      return [];
    }
    if (!/^[a-z][a-z-]*$/.test(e.event))
      problems.push(`${at}: "event" must be lower case words joined by "-"`);
    const segs = compileSegments(e.re, at, problems);
    for (const sg of segs)
      if ('ph' in sg && !['source', 'object', 'text'].includes(sg.ph))
        problems.push(`${at}: only {source}, {object}, and {text} can be read in an event`);
    return [{ e, segs }];
  });
  const refine = (cfg.refine ?? []).flatMap((r, i): CompiledRefine[] => {
    const at = `refine[${i}]`;
    if (!isObject(r) || !verbs.has(r.verb) || !verbs.has(r.then) || !isObject(r.when)) {
      problems.push(`${at}: needs "verb" and "then" from "verbs" and a "when" object`);
      return [];
    }
    const when: [string, RegExp][] = [];
    if (
      r.split !== undefined &&
      (typeof r.split !== 'boolean' || Object.keys(r.when).some((k) => !LIST_FIELDS.has(k)))
    )
      problems.push(
        `${at}: "split" is true or false, and tests only list fields (${[...LIST_FIELDS].join(', ')})`,
      );
    for (const [k, src] of Object.entries(r.when)) {
      if (!REFINE_FIELDS.includes(k)) problems.push(`${at}.when: unknown field "${k}"`);
      try {
        when.push([k, new RegExp(src, 'i')]);
      } catch (err) {
        problems.push(`${at}.when.${k}: bad regular expression: ${(err as Error).message}`);
      }
    }
    return [{ r, when }];
  });
  return {
    cfg,
    needs,
    structure: { cardNeeds: needs },
    refine,
    verbs,
    continuous: new Set(cfg.continuous ?? []),
    timed: new Set(cfg.timed ?? []),
    templates,
    lead: riders(cfg.riders?.lead, 'riders.lead'),
    trail: riders(cfg.riders?.trail, 'riders.trail'),
    notes,
    events,
    nouns: words<NounEntry>(v.nouns, 'vocabulary.nouns', problems, src, (e, at) => {
      if (typeof e.kind !== 'string') problems.push(`${at}: needs "kind"`);
      checkWhose(e, at);
    }),
    adjectives: words<WordEntry>(v.adjectives, 'vocabulary.adjectives', problems, src, checkWhose),
    determiners: words<DeterminerEntry>(
      v.determiners,
      'vocabulary.determiners',
      problems,
      src,
      checkSelect,
    ),
    references: words<ReferenceEntry>(
      v.references,
      'vocabulary.references',
      problems,
      src,
      (e, at) => {
        checkSelect(e, at);
        checkWhose(e, at);
        if (typeof e.kind !== 'string') problems.push(`${at}: needs "kind"`);
      },
    ),
    players: words<PlayerEntry>(v.players, 'vocabulary.players', problems, src, (e, at) => {
      checkSelect(e, at);
      checkWhose(e, at);
      if (typeof e.who !== 'string') problems.push(`${at}: needs "who"`);
    }),
    qualifiers: words<WordEntry>(
      v.qualifiers,
      'vocabulary.qualifiers',
      problems,
      src,
      checkWhose,
      true,
    ),
    keyword,
    amounts,
    mana,
    colors,
    cardTypes,
    supertypes: new Set(v.supertypes ?? []),
    subtypes,
    groups,
    numbers,
    typeRe,
    numberSrc,
    clauseVerbs: clauseVerbs(cfg.templates ?? []),
    keywordAbilities: [...cfg.keywordAbilities].sort((a, b) => b.keyword.length - a.keyword.length),
    tokenAbilities: new Map(cfg.tokenAbilities.map((t) => [t.token, t])),
  };
}

// ---------------------------------------------------------------- entry

const KEYWORD_PARAMS = new Set(['none', 'number', 'cost', 'words', 'number-cost']);

function checkKeywordAbilities(list: unknown, verbs: Record<string, string> | undefined): string[] {
  if (!Array.isArray(list)) return ['"keywordAbilities" must be a list'];
  const problems: string[] = [];
  const seen = new Set<string>();
  if (!verbs?.['has-keyword']) problems.push('keywordAbilities: needs the verb "has-keyword"');
  for (const [i, k] of list.entries()) {
    const at = `keywordAbilities[${i}]`;
    if (!isObject(k) || typeof k.keyword !== 'string' || !/^[a-z][a-z' !-]*$/.test(k.keyword)) {
      problems.push(`${at}: "keyword" must be the keyword in lower case`);
      continue;
    }
    if (seen.has(k.keyword)) problems.push(`${at}: "${k.keyword}" is listed twice`);
    seen.add(k.keyword);
    if (typeof k.param !== 'string' || !KEYWORD_PARAMS.has(k.param))
      problems.push(`${at}: "param" must be none, number, cost, words, or number-cost`);
    const ways = [k.text !== undefined, k.has !== undefined, k.none !== undefined];
    if (ways.filter(Boolean).length !== 1)
      problems.push(`${at}: give exactly one of "text", "has", and "none"`);
    const texts: unknown[] = Array.isArray(k.text) ? k.text : k.text !== undefined ? [k.text] : [];
    if (
      k.text !== undefined &&
      (!texts.length || texts.some((t) => typeof t !== 'string' || t.length < 8))
    )
      problems.push(`${at}: "text" must be the ability's words, or a list of abilities`);
    if (k.param === 'none' && texts.some((t) => typeof t === 'string' && t.includes('{param}')))
      problems.push(`${at}: "{param}" needs a "param"`);
    if (
      k.param !== 'number-cost' &&
      texts.some((t) => typeof t === 'string' && t.includes('{cost}'))
    )
      problems.push(`${at}: "{cost}" needs the param number-cost`);
    const other: unknown[] = Array.isArray(k.noncreature)
      ? k.noncreature
      : k.noncreature !== undefined
        ? [k.noncreature]
        : [];
    if (
      k.noncreature !== undefined &&
      (k.text === undefined ||
        !other.length ||
        other.some((t) => typeof t !== 'string' || t.length < 8))
    )
      problems.push(`${at}: "noncreature" must be words beside a "text"`);
    if (k.shape !== undefined && (k.shape !== 'spell' || k.text === undefined))
      problems.push(`${at}: "shape" must be spell, beside a "text"`);
    if (k.has !== undefined && k.has !== true) problems.push(`${at}: "has" must be true`);
    if (k.none !== undefined && (typeof k.none !== 'string' || k.none.length < 8))
      problems.push(`${at}: "none" says in a line why it stands for no record`);
    if (typeof k.source !== 'string' || !k.source)
      problems.push(`${at}: "source" names a card whose reminder text says it`);
    for (const key of Object.keys(k))
      if (
        !['keyword', 'param', 'text', 'noncreature', 'shape', 'has', 'none', 'source'].includes(key)
      )
        problems.push(`${at}: unknown field "${key}"`);
  }
  return problems;
}

function checkTokenAbilities(list: unknown): string[] {
  if (!Array.isArray(list)) return ['"tokenAbilities" must be a list'];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const [i, t] of list.entries()) {
    const at = `tokenAbilities[${i}]`;
    if (
      !isObject(t) ||
      typeof t.token !== 'string' ||
      !/^[A-Z][a-z]+(?: [A-Z][a-z]+)*$/.test(t.token)
    ) {
      problems.push(`${at}: "token" must be the token's name, capitalized`);
      continue;
    }
    if (seen.has(t.token)) problems.push(`${at}: "${t.token}" is listed twice`);
    seen.add(t.token);
    // A quote inside is an ability the token grants ("Enchanted creature has \"...\""), so it pairs.
    if (
      typeof t.text !== 'string' ||
      t.text.length < 8 ||
      (t.text.match(/"/g) ?? []).length % 2 !== 0 ||
      t.text.startsWith('"')
    )
      problems.push(
        `${at}: "text" must be the ability's words, not in quotes, any quote inside paired`,
      );
    if (typeof t.source !== 'string' || !t.source)
      problems.push(`${at}: "source" names a card whose reminder text says it`);
    for (const key of Object.keys(t))
      if (!['token', 'text', 'source'].includes(key))
        problems.push(`${at}: unknown field "${key}"`);
  }
  return problems;
}

/** Every problem in a parsed labeller grammar file. */
export function checkLabeller(data: unknown, needs?: CardNeedsConfig): string[] {
  const problems: string[] = [];
  if (!isObject(data)) return ['must be an object'];
  const cfg = data as unknown as LabellerConfig;
  if (typeof cfg.version !== 'string' || cfg.version === '')
    problems.push('"version" must be a non-empty string');
  if (!isObject(cfg.verbs)) problems.push('"verbs" must be an object');
  for (const [verb, def] of Object.entries(cfg.verbs ?? {})) {
    if (!/^[a-z][a-z-]*$/.test(verb))
      problems.push(`verbs: "${verb}" must be lower case words joined by "-"`);
    if (typeof def !== 'string' || def.length < 8)
      problems.push(`verbs.${verb}: needs a one-line definition`);
  }
  if (!Array.isArray(cfg.continuous)) problems.push('"continuous" must be a list of verbs');
  for (const v of cfg.continuous ?? [])
    if (!cfg.verbs?.[v]) problems.push(`continuous: "${v}" is not a verb in "verbs"`);
  if (!Array.isArray(cfg.timed)) problems.push('"timed" must be a list of verbs');
  for (const v of cfg.timed ?? []) {
    if (!cfg.verbs?.[v]) problems.push(`timed: "${v}" is not a verb in "verbs"`);
    if (cfg.continuous?.includes(v)) problems.push(`timed: "${v}" is already continuous`);
  }
  const v = cfg.vocabulary;
  if (!isObject(v)) problems.push('"vocabulary" must be an object');
  else {
    if (!isObject(v.colors)) problems.push('vocabulary.colors: must be an object');
    for (const k of ['cardTypes', 'supertypes', 'keywords', 'amounts', 'mana'] as const)
      if (!Array.isArray(v[k]) || v[k].some((x) => typeof x !== 'string' || !x))
        problems.push(`vocabulary.${k}: must be a list of strings`);
  }
  if (!isObject(cfg.riders) || !Array.isArray(cfg.riders.lead) || !Array.isArray(cfg.riders.trail))
    problems.push('"riders" must hold "lead" and "trail" lists');
  if (!Array.isArray(cfg.notes)) problems.push('"notes" must be a list');
  if (!Array.isArray(cfg.events)) problems.push('"events" must be a list');
  if (!Array.isArray(cfg.templates)) problems.push('"templates" must be a list');
  if (!Array.isArray(cfg.refine)) problems.push('"refine" must be a list');
  problems.push(...checkWants(data));
  problems.push(...checkKeywordAbilities(cfg.keywordAbilities, cfg.verbs));
  problems.push(...checkTokenAbilities(cfg.tokenAbilities));
  // Templates compile once the shapes they are built from are there.
  if (problems.length === 0 && needs) compile(cfg, needs, problems);
  return problems;
}

const grammarCache = new WeakMap<LabellerConfig, WeakMap<CardNeedsConfig, Grammar>>();

/** The grammar compiled once per pair of files; throws on a problem `checkLabeller` would report. */
export function compileGrammar(cfg: LabellerConfig, needs: CardNeedsConfig): Grammar {
  let byNeeds = grammarCache.get(cfg);
  if (!byNeeds) grammarCache.set(cfg, (byNeeds = new WeakMap()));
  let g = byNeeds.get(needs);
  if (!g) {
    const problems = checkLabeller(cfg);
    if (!problems.length) g = compile(cfg, needs, problems);
    if (problems.length || !g) throw new Error(`config/labeller.json: ${problems.join('; ')}`);
    byNeeds.set(needs, g);
  }
  return g;
}
