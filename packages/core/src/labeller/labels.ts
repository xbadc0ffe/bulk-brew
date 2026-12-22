// The card labeller's third layer: labels (PLAN-labeller.md, "Labels"). Each
// ability's effect records (labeller/effects.ts) are matched against the label
// rules in config/labels.json. A label says what the ability does, the
// "Makes" side only, and carries attributes read from the structure and the
// records, never guessed: repeatable, speed, cost, scope, side, limits,
// condition, amount. It never reads the pack's tags and never says how good a
// card is. Records are read only through labeller/access.ts. Our guideline
// for every label: docs/guides/labels.md. Format: config/README.md. Pure and
// deterministic: no DOM, Node, or network.

import type { CardRecord } from '../types.ts';
import {
  abilitiesOf,
  amountOf,
  conditionOf,
  conditionTexts,
  costOf,
  counterOf,
  countValue,
  detailOf,
  durationOf,
  faceOf,
  grantedOf,
  grantedShape,
  grantedTriggerWord,
  isOptional,
  isPlayerObject,
  isSelf,
  isUnread,
  keywordsOf,
  manaAdded,
  manaSymbols,
  noteKinds,
  objectCount,
  objectKind,
  objectLimits,
  objectOf,
  objectSelect,
  objectTypes,
  objectWho,
  objectWhose,
  otherOf,
  parentOf,
  recordsIn,
  resolvedObject,
  riderTexts,
  sentencesOf,
  shapeOf,
  sourceOf,
  statsOf,
  toOf,
  tokenOf,
  triggerOf,
  triggerWord,
  verbOf,
  whoOf,
  type Amount,
  type EffectObject,
  type PartText,
  type TokenSpec,
} from './access.ts';
import type { CardEffects, EffectRecord, GrantedAbility, SentenceEffects } from './effects.ts';
import type { AbilityShape } from './structure.ts';

// ---------------------------------------------------------------- the format

export type LabelSide = 'yours' | 'opponents' | 'both';
export type LabelScope = 'one' | 'several' | 'all';
export type LabelSpeed = 'instant' | 'sorcery';
/** Whom a label's effect is meant for: an untargeted "target creature" goes to that side. */
export type LabelAim = 'help' | 'harm';

/** What an object must be; every field given must hold. */
export interface ObjectMatch {
  /** The object's kind ("creature", "any", "card-in-graveyard"). */
  kinds?: string[];
  notKinds?: string[];
  /** One of the card types it may be (or its kind when it names none). */
  types?: string[];
  whose?: string[];
  select?: string[];
  notSelect?: string[];
  /** Regular expressions: some limit must match one. */
  limits?: string[];
  /** Regular expressions: no limit may match any. */
  notLimits?: string[];
}

/** One way a record earns a label; every field given must hold. */
export interface LabelRule {
  verbs: string[];
  object?: ObjectMatch;
  source?: ObjectMatch;
  notSource?: ObjectMatch;
  other?: ObjectMatch;
  who?: string[];
  notWho?: string[];
  to?: string[];
  notTo?: string[];
  detail?: string[];
  notDetail?: string[];
  counter?: string[];
  /** Duration kinds; "none" for a record with none. */
  duration?: string[];
  /** A keyword set in the vocabulary: some keyword of the record must be in it. */
  keywordSet?: string;
  tokenSubtypes?: string[];
  /** The ability's shape (a mode reads its header's). */
  shapes?: string[];
  notShapes?: string[];
  repeatable?: boolean;
  /** The label's side must be one of these. */
  side?: LabelSide[];
  /** Overrides the label's aim for this rule. */
  aim?: LabelAim;
  /** Read the side from the record's second object ("fights target creature you don't control"). */
  sideFrom?: 'other';
  /** Named record tests in this file, all of which must hold (RECORD_TESTS). */
  test?: string[];
  set?: { kind?: string; kindOf?: string; needs?: string[] };
  note?: string;
}

/** Which Scryfall tags mean roughly the same as a label, for `npm run labels:compare`. */
export interface TagMapping {
  anyTags?: string[];
  allTags?: string[];
  notTags?: string[];
  /** Only our labels with these attributes count in the comparison. */
  where?: { side?: LabelSide[]; repeatable?: boolean; notSelf?: boolean };
  /** Our other labels that hold the meaning of a card only the tags mark. */
  related?: string[];
  /** Their other tags that hold the meaning of a card only we mark. */
  nearTags?: string[];
  note?: string;
}

export interface LabelDefinition {
  label: string;
  /** Our guideline in one line of plain words; the long form is docs/guides/labels.md. */
  definition: string;
  aim: LabelAim;
  rules?: LabelRule[];
  /** A reader in this file that weighs several records or the cost together (READERS). */
  reader?: string;
  tags?: TagMapping;
  note?: string;
}

export interface LabelsVocabulary {
  /** Token subtypes you sacrifice for mana. */
  manaTokens: string[];
  /** Verbs whose side is the player who does or gets it ("who"), not the object. */
  playerVerbs: string[];
  /** Verbs that hurt what they act on: the controller of such an object is an opponent. */
  harmVerbs: string[];
  /** Named keyword lists, as regular expressions over whole keywords. */
  keywordSets: Record<string, string[]>;
}

export interface LabelsConfig {
  version: string;
  vocabulary: LabelsVocabulary;
  labels: LabelDefinition[];
}

// ---------------------------------------------------------------- the output

/** An ability's cost: as printed, and its parts from a closed list (COST_PARTS). */
export interface LabelCost {
  text: string;
  parts: string[];
}

/** A token a label's ability makes, as the record reads it. */
export type LabelToken = Omit<TokenSpec, 'text' | 'copyOf'> & { copy?: true };

export interface CardLabel {
  label: string;
  /** Index of the ability in `cardEffects(card).abilities`. */
  ability: number;
  /**
   * The records it came from, as paths into the ability: [sentence, record],
   * then [granted, sentence, record] for each quoted ability inside. Empty for
   * a label read from the cost.
   */
  records: number[][];
  /** On a permanent and usable more than once; false for a spell, an enters or dies trigger, a self-sacrifice. */
  repeatable: boolean;
  /** Instant or sorcery speed, where the card says; left out otherwise. */
  speed?: LabelSpeed;
  cost?: LabelCost;
  /** The ability's trigger event as printed, for the "Wants" reading to join. */
  trigger?: string;
  scope: LabelScope;
  side: LabelSide;
  /** The kinds or card types of what it acts on. */
  object?: string[];
  /** What the object is limited to, straight from the record ("color:R", "power<=2"). */
  limits: string[];
  /** The ability's or the record's conditions as printed. */
  condition?: string;
  amount?: Amount;
  /** A label's own sub-kind from its rule ("destroy", "burn", "bounce", "land"). */
  kind?: string;
  /** What the ability needs of your own to work ("creature-you-control"). */
  needs?: string[];
  duration?: string;
  stats?: string;
  keywords?: string[];
  token?: LabelToken;
  /** Card advantage and card flow: cards into your hand and out of it. */
  cards?: { gained: number; spent: number };
  optional?: true;
  /** It comes from an ability the card grants in quotes. */
  granted?: true;
  /** The same ability holds a sentence the effect layer could not read: the reading is incomplete. */
  partial?: true;
}

/** The facts of the card the label layer reads besides its effects; never its tags. */
export type LabelCard = Pick<CardRecord, 'typeLine' | 'keywords'> & {
  faces?: { typeLine: string }[];
};

/** Cost parts, the closed list. */
export const COST_PARTS = [
  'mana',
  'tap',
  'untap',
  'energy',
  'loyalty',
  'sacrifice',
  'sacrifice-self',
  'discard',
  'discard-self',
  'exile',
  'exile-self',
  'life',
  'counters',
  'tap-other',
  'return',
  'return-self',
  'other',
] as const;

// ---------------------------------------------------------------- compiled

interface CompiledRule extends LabelRule {
  keywordRe?: RegExp;
  limitRe?: RegExp[];
  notLimitRe?: RegExp[];
}

interface CompiledLabel extends Omit<LabelDefinition, 'rules'> {
  index: number;
  rules: CompiledRule[];
}

export interface CompiledLabelRules {
  version: string;
  labels: CompiledLabel[];
  manaTokens: Set<string>;
  playerVerbs: Set<string>;
  harmVerbs: Set<string>;
}

// ---------------------------------------------------------------- checking

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' && x !== '');

const RULE_KEYS = new Set([
  'verbs',
  'object',
  'source',
  'notSource',
  'other',
  'who',
  'notWho',
  'to',
  'notTo',
  'detail',
  'notDetail',
  'counter',
  'duration',
  'keywordSet',
  'tokenSubtypes',
  'shapes',
  'notShapes',
  'repeatable',
  'side',
  'aim',
  'sideFrom',
  'test',
  'set',
  'note',
]);
const OBJECT_KEYS = new Set([
  'kinds',
  'notKinds',
  'types',
  'whose',
  'select',
  'notSelect',
  'limits',
  'notLimits',
]);
const SIDES = new Set(['yours', 'opponents', 'both']);

function regexProblem(re: string): string | undefined {
  try {
    new RegExp(re);
    return undefined;
  } catch (e) {
    return (e as Error).message;
  }
}

/**
 * Problems with a labels config, as lines a person can act on. With the
 * grammar's config, every verb a rule or the vocabulary names must be one of
 * its verbs.
 */
export function checkLabels(data: unknown, labeller?: { verbs: Record<string, string> }): string[] {
  const problems: string[] = [];
  if (!isObject(data)) return ['must be an object'];
  const cfg = data as unknown as LabelsConfig;
  if (typeof cfg.version !== 'string' || cfg.version === '')
    problems.push('"version" must be a non-empty string');
  const verbs = labeller ? new Set(Object.keys(labeller.verbs)) : undefined;
  const knownVerb = (where: string, v: string) => {
    if (verbs && !verbs.has(v)) problems.push(`${where}: "${v}" is not a verb in labeller.json`);
  };
  const v = cfg.vocabulary;
  if (!isObject(v)) problems.push('"vocabulary" must be an object');
  else {
    for (const k of ['manaTokens', 'playerVerbs', 'harmVerbs'] as const)
      if (!isStrings(v[k])) problems.push(`vocabulary.${k}: must be a list of strings`);
    for (const k of ['playerVerbs', 'harmVerbs'] as const)
      for (const x of isStrings(v[k]) ? v[k] : []) knownVerb(`vocabulary.${k}`, x);
    if (!isObject(v.keywordSets)) problems.push('vocabulary.keywordSets: must be an object');
    else
      for (const [k, list] of Object.entries(v.keywordSets)) {
        if (!isStrings(list)) problems.push(`vocabulary.keywordSets.${k}: must be a list`);
        else
          for (const re of list) {
            const p = regexProblem(re);
            if (p) problems.push(`vocabulary.keywordSets.${k}: ${p}`);
          }
      }
  }
  if (!Array.isArray(cfg.labels)) {
    problems.push('"labels" must be a list');
    return problems;
  }
  const names = new Set<string>();
  for (const [i, l] of cfg.labels.entries()) {
    const at = `labels[${i}]${isObject(l) && typeof l.label === 'string' ? ` (${l.label})` : ''}`;
    if (!isObject(l)) {
      problems.push(`${at}: must be an object`);
      continue;
    }
    if (typeof l.label !== 'string' || !/^[a-z][a-z-]*$/.test(l.label))
      problems.push(`${at}: "label" must be lower case words joined by "-"`);
    else if (names.has(l.label)) problems.push(`${at}: the label "${l.label}" is defined twice`);
    else names.add(l.label);
    if (typeof l.definition !== 'string' || l.definition.length < 20)
      problems.push(`${at}: needs a one-line "definition"`);
    else if (/—/.test(l.definition)) problems.push(`${at}: the definition has an em-dash`);
    if (l.aim !== 'help' && l.aim !== 'harm') problems.push(`${at}: "aim" must be help or harm`);
    if (!l.rules && !l.reader) problems.push(`${at}: needs "rules" or a "reader"`);
    if (l.reader !== undefined && !(l.reader in READERS))
      problems.push(`${at}: unknown reader "${String(l.reader)}"`);
    if (l.rules !== undefined && !Array.isArray(l.rules))
      problems.push(`${at}: "rules" must be a list`);
    for (const [j, r] of (Array.isArray(l.rules) ? l.rules : []).entries())
      checkRule(`${at}.rules[${j}]`, r, cfg, problems, knownVerb);
    if (l.tags !== undefined) {
      if (!isObject(l.tags)) problems.push(`${at}.tags: must be an object`);
      else
        for (const k of ['anyTags', 'allTags', 'notTags', 'related', 'nearTags'] as const)
          if (l.tags[k] !== undefined && !isStrings(l.tags[k]))
            problems.push(`${at}.tags.${k}: must be a list of strings`);
    }
  }
  for (const l of cfg.labels)
    for (const r of isObject(l) && isObject(l.tags) && isStrings(l.tags.related)
      ? l.tags.related
      : [])
      if (!names.has(r)) problems.push(`${l.label}.tags.related: "${r}" is not a label`);
  return problems;
}

function checkObject(at: string, m: unknown, problems: string[]): void {
  if (!isObject(m)) {
    problems.push(`${at}: must be an object`);
    return;
  }
  for (const [k, val] of Object.entries(m)) {
    if (!OBJECT_KEYS.has(k)) problems.push(`${at}: unknown field "${k}"`);
    else if (!isStrings(val)) problems.push(`${at}.${k}: must be a list of strings`);
    else if (k === 'limits' || k === 'notLimits')
      for (const re of val) {
        const p = regexProblem(re);
        if (p) problems.push(`${at}.${k}: ${p}`);
      }
  }
}

function checkRule(
  at: string,
  r: unknown,
  cfg: LabelsConfig,
  problems: string[],
  knownVerb: (where: string, v: string) => void,
): void {
  if (!isObject(r)) {
    problems.push(`${at}: must be an object`);
    return;
  }
  for (const k of Object.keys(r))
    if (!RULE_KEYS.has(k)) problems.push(`${at}: unknown field "${k}"`);
  if (!isStrings(r.verbs) || r.verbs.length === 0)
    problems.push(`${at}: "verbs" must be a non-empty list`);
  else for (const v of r.verbs) knownVerb(`${at}.verbs`, v);
  for (const k of ['object', 'source', 'notSource', 'other'] as const)
    if (r[k] !== undefined) checkObject(`${at}.${k}`, r[k], problems);
  for (const k of [
    'who',
    'notWho',
    'to',
    'notTo',
    'detail',
    'notDetail',
    'counter',
    'duration',
    'tokenSubtypes',
    'shapes',
    'notShapes',
    'test',
  ] as const)
    if (r[k] !== undefined && !isStrings(r[k])) problems.push(`${at}.${k}: must be a list`);
  for (const t of isStrings(r.test) ? r.test : [])
    if (!(t in RECORD_TESTS)) problems.push(`${at}.test: unknown test "${t}"`);
  if (r.side !== undefined && (!isStrings(r.side) || r.side.some((s) => !SIDES.has(s))))
    problems.push(`${at}.side: must list yours, opponents, or both`);
  if (r.aim !== undefined && r.aim !== 'help' && r.aim !== 'harm')
    problems.push(`${at}.aim: must be help or harm`);
  if (r.sideFrom !== undefined && r.sideFrom !== 'other')
    problems.push(`${at}.sideFrom: must be "other"`);
  if (r.repeatable !== undefined && typeof r.repeatable !== 'boolean')
    problems.push(`${at}.repeatable: must be true or false`);
  if (
    r.keywordSet !== undefined &&
    (typeof r.keywordSet !== 'string' ||
      !isObject(cfg.vocabulary?.keywordSets) ||
      !(r.keywordSet in cfg.vocabulary.keywordSets))
  )
    problems.push(`${at}.keywordSet: "${String(r.keywordSet)}" is not in vocabulary.keywordSets`);
  if (r.set !== undefined) {
    if (!isObject(r.set)) problems.push(`${at}.set: must be an object`);
    else {
      for (const k of Object.keys(r.set))
        if (!['kind', 'kindOf', 'needs'].includes(k))
          problems.push(`${at}.set: unknown field "${k}"`);
      if (r.set.kindOf !== undefined && !(String(r.set.kindOf) in KIND_OF))
        problems.push(`${at}.set.kindOf: unknown "${String(r.set.kindOf)}"`);
      if (r.set.needs !== undefined && !isStrings(r.set.needs))
        problems.push(`${at}.set.needs: must be a list`);
    }
  }
}

const compiledCache = new WeakMap<LabelsConfig, CompiledLabelRules>();

/** The rules compiled once per config; throws on a problem `checkLabels` would report. */
export function compileLabels(
  cfg: LabelsConfig,
  labeller?: { verbs: Record<string, string> },
): CompiledLabelRules {
  const cached = compiledCache.get(cfg);
  if (cached) return cached;
  const problems = checkLabels(cfg, labeller);
  if (problems.length)
    throw new Error(
      `labels config has ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`,
    );
  const sets = cfg.vocabulary.keywordSets;
  const whole = (list: string[]) => new RegExp(`^(?:${list.join('|')})$`, 'i');
  const out: CompiledLabelRules = {
    version: cfg.version,
    manaTokens: new Set(cfg.vocabulary.manaTokens),
    playerVerbs: new Set(cfg.vocabulary.playerVerbs),
    harmVerbs: new Set(cfg.vocabulary.harmVerbs),
    labels: cfg.labels.map((l, index) => ({
      ...l,
      index,
      rules: (l.rules ?? []).map((r) => ({
        ...r,
        ...(r.keywordSet ? { keywordRe: whole(sets[r.keywordSet]!) } : {}),
        ...(r.object?.limits ? { limitRe: r.object.limits.map((x) => new RegExp(x)) } : {}),
        ...(r.object?.notLimits
          ? { notLimitRe: r.object.notLimits.map((x) => new RegExp(x)) }
          : {}),
      })),
    })),
  };
  compiledCache.set(cfg, out);
  return out;
}

// ---------------------------------------------------------------- costs

interface CostRead {
  cost: LabelCost;
  /** Each sacrifice of something other than the card: its words. */
  sacrifices: string[];
  /** Cards discarded from hand, the card itself not counted. */
  discards: number;
}

const COUNT_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};
const SELF_WORDS =
  /^(?:~|(?:this (?:card|creature|artifact|enchantment|land|permanent|token|aura|equipment|vehicle|planeswalker|spell)|it)\b)/;

/** An ability's cost split at its commas into parts from the closed list. */
function readCost(p: PartText | undefined): CostRead | undefined {
  if (!p || !p.text.trim()) return undefined;
  const parts: string[] = [];
  const sacrifices: string[] = [];
  let discards = 0;
  const add = (x: string) => {
    if (!parts.includes(x)) parts.push(x);
  };
  for (const raw of p.normalized.split(/,\s*(?![^"]*")/)) {
    const t = raw.trim().replace(/^and /i, '');
    const lower = t.toLowerCase();
    if (!t) continue;
    if (/^(?:\{[^}]+\})+$/.test(t)) {
      for (const s of t.match(/\{[^}]+\}/g) ?? []) {
        const b = s.slice(1, -1).toUpperCase();
        add(b === 'T' ? 'tap' : b === 'Q' ? 'untap' : b === 'E' ? 'energy' : 'mana');
      }
    } else if (/^[+−-]?\s?(?:\d+|x)$/i.test(t)) add('loyalty');
    else if (/^sacrifice /i.test(t)) {
      const what = lower.slice('sacrifice '.length);
      if (SELF_WORDS.test(what)) add('sacrifice-self');
      else {
        add('sacrifice');
        sacrifices.push(what);
      }
    } else if (/^discard /i.test(t)) {
      const what = lower.slice('discard '.length);
      if (SELF_WORDS.test(what)) add('discard-self');
      else {
        add('discard');
        const n = /^(\w+)/.exec(what)?.[1] ?? '';
        discards += COUNT_WORDS[n] ?? (/^\d+$/.test(n) ? Number(n) : VARIABLE_DISCARD);
      }
    } else if (/^pay .*\blife\b/i.test(t)) add('life');
    else if (/^pay \{/i.test(t)) add('mana');
    else if (/^exile /i.test(t))
      add(SELF_WORDS.test(lower.slice('exile '.length)) ? 'exile-self' : 'exile');
    else if (/^(?:remove|put) .*counters?\b/i.test(t)) add('counters');
    else if (
      /^tap (?:an?|one|two|three|four|five|x|\d+|any number of) (?:other )?untapped\b/i.test(t)
    )
      add('tap-other');
    else if (/^return /i.test(t))
      add(SELF_WORDS.test(lower.slice('return '.length)) ? 'return-self' : 'return');
    else add('other');
  }
  return { cost: { text: p.text, parts }, sacrifices, discards };
}

/** "Discard your hand" and the like: a count the cost leaves open. */
const VARIABLE_DISCARD = 2;

/** Cost parts that use the card itself up, so the ability works once. */
const SELF_SPENT = new Set(['sacrifice-self', 'exile-self', 'discard-self']);

// ---------------------------------------------------------------- abilities

interface Ctx {
  ability: number;
  shape: AbilityShape;
  cost?: CostRead;
  trigger?: PartText;
  condition?: string;
  repeatable: boolean;
  speed?: LabelSpeed;
  partial: boolean;
  granted: boolean;
  /** The ability is the land card's own printed ability. */
  landSource: boolean;
  /** A quoted ability given to an opponent or their object: its "you" is that opponent. */
  flip?: boolean;
}

/** One record with where it sits and its objects resolved. */
interface Info {
  rec: EffectRecord;
  path: number[];
  object?: EffectObject;
  source?: EffectObject;
  other?: EffectObject;
}

function faceTypeLine(card: LabelCard, face: number): string {
  return card.faces?.[face]?.typeLine ?? card.typeLine;
}

function repeatableOf(shape: AbilityShape, cost: CostRead | undefined, word: string | undefined) {
  switch (shape) {
    case 'activated':
      return !(cost?.cost.parts ?? []).some((p) => SELF_SPENT.has(p));
    case 'triggered':
      // Oracle text opens a trigger that happens once ("enters", "dies") with "When".
      return word !== 'when';
    case 'static':
    case 'level':
      return true;
    default:
      return false;
  }
}

function printedContexts(e: CardEffects, card: LabelCard): Ctx[] {
  const abs = abilitiesOf(e);
  return abs.map((a, i) => {
    const p = parentOf(a) !== undefined ? abs[parentOf(a)!] : undefined;
    const head = p ?? a;
    const typeLine = faceTypeLine(card, faceOf(a));
    const spellFace = /\b(?:Instant|Sorcery)\b/.test(typeLine);
    let shape = shapeOf(a) === 'mode' && p ? shapeOf(p) : shapeOf(a);
    if (shape === 'modal') shape = spellFace ? 'spell' : 'static';
    const cost = readCost(costOf(a) ?? (p ? costOf(p) : undefined));
    const trigger = triggerOf(a) ?? (p ? triggerOf(p) : undefined);
    const condition = conditionOf(a) ?? (p ? conditionOf(p) : undefined);
    const word = triggerWord(e, triggerOf(a) ? a : head);
    const notes = [...sentencesOf(head), ...(p ? sentencesOf(a) : [])].flatMap(noteKinds);
    let speed: LabelSpeed | undefined;
    if (shape === 'spell' || shape === 'additionalCost')
      speed = /\bInstant\b/.test(typeLine)
        ? 'instant'
        : /\bSorcery\b/.test(typeLine)
          ? 'sorcery'
          : undefined;
    else if (shape === 'activated')
      speed =
        notes.includes('sorcery-speed') || (cost?.cost.parts ?? []).includes('loyalty')
          ? 'sorcery'
          : 'instant';
    else if (shape === 'triggered' && !spellFace && /^~ enters\b/.test(trigger?.normalized ?? ''))
      // A permanent's own enters trigger happens when it can be cast.
      speed = card.keywords.includes('Flash') ? 'instant' : 'sorcery';
    return {
      ability: i,
      shape,
      ...(cost ? { cost } : {}),
      ...(trigger ? { trigger } : {}),
      ...(condition ? { condition: `if ${condition.text}` } : {}),
      repeatable: repeatableOf(shape, cost, word),
      ...(speed ? { speed } : {}),
      partial: sentencesOf(a).some(isUnread),
      granted: false,
      landSource: /\bLand\b/.test(typeLine),
    };
  });
}

function grantedContext(outer: Ctx, g: GrantedAbility, theirs: boolean): Ctx {
  const shape = grantedShape(g);
  const cost = readCost(costOf(g));
  const trigger = triggerOf(g);
  const cond = conditionOf(g);
  const notes = sentencesOf(g).flatMap(noteKinds);
  const speed: LabelSpeed | undefined =
    shape === 'activated' ? (notes.includes('sorcery-speed') ? 'sorcery' : 'instant') : undefined;
  const conditions = [outer.condition, cond ? `if ${cond.text}` : undefined].filter(
    (x): x is string => !!x,
  );
  return {
    ability: outer.ability,
    shape,
    ...(cost ? { cost } : {}),
    ...(trigger ? { trigger } : {}),
    ...(conditions.length ? { condition: conditions.join('; ') } : {}),
    repeatable: repeatableOf(shape, cost, grantedTriggerWord(g)),
    ...(speed ? { speed } : {}),
    partial: outer.partial,
    granted: true,
    landSource: false,
    ...(!!outer.flip !== theirs ? { flip: true } : {}),
  };
}

/** The records of a list of sentences in order, objects resolved against those before. */
function infosOf(sentences: SentenceEffects[], prefix: number[] = []): Info[] {
  const out: Info[] = [];
  const earlier: EffectObject[] = [];
  sentences.forEach((s, si) =>
    recordsIn(s).forEach((rec, ri) => {
      const o = objectOf(rec);
      const src = sourceOf(rec);
      const oth = otherOf(rec);
      const info: Info = { rec, path: [...prefix, si, ri] };
      if (o) info.object = resolvedObject(o, earlier);
      if (src) info.source = resolvedObject(src, earlier);
      if (oth) info.other = resolvedObject(oth, earlier);
      out.push(info);
      for (const x of [info.object, info.other]) if (x && !isPlayerObject(x)) earlier.push(x);
    }),
  );
  return out;
}

// ---------------------------------------------------------------- side and scope

const OPPONENT_WHO = new Set([
  'each-opponent',
  'target-opponent',
  'opponent',
  'defending-player',
  'each-other-player',
]);
const BOTH_WHO = new Set(['each-player', 'you-and-target-opponent']);
const REFERENCED_WHO = new Set(['that-player', 'controller', 'owner']);

const aimSide = (aim: LabelAim): LabelSide => (aim === 'help' ? 'yours' : 'opponents');

function objectSide(o: EffectObject, aim: LabelAim): LabelSide {
  if (isSelf(o)) return 'yours';
  const whose = objectWhose(o);
  if (whose === 'yours') return 'yours';
  if (whose === 'opponent') return 'opponents';
  return objectSelect(o) === 'each' ? 'both' : aimSide(aim);
}

/** Who a trigger names, for "that player" with nothing before it ("each player's draw step"). */
function triggerSide(trigger: PartText | undefined): LabelSide | undefined {
  const t = trigger?.normalized ?? '';
  if (/\bopponents?\b/i.test(t)) return 'opponents';
  if (/\b(?:each|a) player\b/i.test(t)) return 'both';
  if (/\byour?\b/i.test(t)) return 'yours';
  return undefined;
}

interface SideEnv {
  aim: LabelAim;
  ctx: Ctx;
  list: Info[];
  at: number;
  rules: CompiledLabelRules;
}

function playerSide(who: string | undefined, env: SideEnv): LabelSide {
  if (who === 'you') return 'yours';
  if (who && OPPONENT_WHO.has(who)) return 'opponents';
  if (who && BOTH_WHO.has(who)) return 'both';
  if (who === 'that-player') {
    // "That player" is the last player named before it other than you.
    for (let i = env.at - 1; i >= 0; i--) {
      const w = whoOf(env.list[i]!.rec);
      if (w && w !== 'you' && !REFERENCED_WHO.has(w)) return playerSide(w, { ...env, at: i });
    }
    return triggerSide(env.ctx.trigger) ?? aimSide(env.aim);
  }
  if (who === 'controller' || who === 'owner') {
    // The controller of the object the ability acted on last, as that record aimed it.
    for (let i = env.at - 1; i >= 0; i--) {
      const prev = env.list[i]!;
      if (!prev.object || isPlayerObject(prev.object)) continue;
      const aim: LabelAim = env.rules.harmVerbs.has(verbOf(prev.rec)) ? 'harm' : 'help';
      return objectSide(prev.object, aim);
    }
    return triggerSide(env.ctx.trigger) ?? aimSide(env.aim);
  }
  return aimSide(env.aim);
}

function sideOf(info: Info, env: SideEnv): LabelSide {
  const verb = verbOf(info.rec);
  const o = info.object;
  if (o && !isPlayerObject(o) && !env.rules.playerVerbs.has(verb)) return objectSide(o, env.aim);
  if (o && isPlayerObject(o)) return playerSide(objectWho(o) ?? whoOf(info.rec), env);
  const who = whoOf(info.rec);
  if (who) return playerSide(who, env);
  if (o) return objectSide(o, env.aim);
  return aimSide(env.aim);
}

function objectScope(o: EffectObject): LabelScope {
  if (objectSelect(o) === 'each') return 'all';
  return objectCount(o) > 1 ? 'several' : 'one';
}

function scopeOf(info: Info, rules: CompiledLabelRules): LabelScope {
  const o = info.object;
  const verb = verbOf(info.rec);
  if (o && !isPlayerObject(o) && !rules.playerVerbs.has(verb)) return objectScope(o);
  const who = (o && isPlayerObject(o) ? objectWho(o) : undefined) ?? whoOf(info.rec);
  if (who?.startsWith('each-') || (o && isPlayerObject(o) && objectSelect(o) === 'each'))
    return 'all';
  return 'one';
}

// ---------------------------------------------------------------- matching

function matchObject(
  m: ObjectMatch | undefined,
  o: EffectObject | undefined,
  limitRe?: RegExp[],
  notLimitRe?: RegExp[],
): boolean {
  if (!m) return true;
  if (!o) return false;
  if (m.kinds && !m.kinds.includes(objectKind(o))) return false;
  if (m.notKinds?.includes(objectKind(o))) return false;
  if (m.types && !objectTypes(o).some((t) => m.types!.includes(t))) return false;
  if (m.whose && !m.whose.includes(objectWhose(o))) return false;
  if (m.select && !m.select.includes(objectSelect(o))) return false;
  if (m.notSelect?.includes(objectSelect(o))) return false;
  const limits = objectLimits(o);
  if (limitRe && !limits.some((x) => limitRe.some((re) => re.test(x)))) return false;
  if (notLimitRe && limits.some((x) => notLimitRe.some((re) => re.test(x)))) return false;
  return true;
}

const has = (list: string[] | undefined, v: string | undefined) =>
  !list || (v !== undefined && list.includes(v));
const hasNot = (list: string[] | undefined, v: string | undefined) =>
  !list || v === undefined || !list.includes(v);

function matchRule(r: CompiledRule, info: Info, ctx: Ctx, test: TestEnv): boolean {
  const rec = info.rec;
  if (!r.verbs.includes(verbOf(rec))) return false;
  if (!matchObject(r.object, info.object, r.limitRe, r.notLimitRe)) return false;
  if (r.source && !matchObject(r.source, info.source)) return false;
  if (r.notSource && info.source && matchObject(r.notSource, info.source)) return false;
  if (r.other && !matchObject(r.other, info.other)) return false;
  if (!has(r.who, whoOf(rec)) || !hasNot(r.notWho, whoOf(rec))) return false;
  if (!has(r.to, toOf(rec)) || !hasNot(r.notTo, toOf(rec))) return false;
  if (!has(r.detail, detailOf(rec)) || !hasNot(r.notDetail, detailOf(rec))) return false;
  if (!has(r.counter, counterOf(rec))) return false;
  if (r.duration && !r.duration.includes(durationOf(rec) ?? 'none')) return false;
  if (r.keywordRe && !keywordsOf(rec).some((k) => r.keywordRe!.test(k))) return false;
  if (r.tokenSubtypes && !(tokenOf(rec)?.subtypes ?? []).some((s) => r.tokenSubtypes!.includes(s)))
    return false;
  if (!has(r.shapes, ctx.shape) || !hasNot(r.notShapes, ctx.shape)) return false;
  if (r.repeatable !== undefined && r.repeatable !== ctx.repeatable) return false;
  for (const t of r.test ?? []) if (!RECORD_TESTS[t]!(info, ctx, test)) return false;
  return true;
}

// ---------------------------------------------------------------- named tests

interface TestEnv {
  list: Info[];
  at: number;
  rules: CompiledLabelRules;
}

/** The record that returns what `list[at]` exiled to the battlefield in the same ability. */
function returnOf(list: Info[], at: number): number | undefined {
  for (let i = at + 1; i < list.length; i++) {
    const x = list[i]!;
    const o = objectOf(x.rec);
    if (
      verbOf(x.rec) === 'put-onto-battlefield' &&
      o &&
      (objectSelect(o) === 'referenced' || /^(?:it|them|that card|those cards)$/i.test(o.text)) &&
      !objectKind(o).startsWith('card-in-graveyard')
    )
      return i;
  }
  return undefined;
}

/** A stat change that lowers toughness ("-2/-2", "+1/-1"). */
function lowersToughness(stats: string | undefined): boolean {
  const m = /^[+-](?:\d+|X|\*)\/-(\d+|X|\*)$/.exec(stats ?? '');
  return !!m && m[1] !== '0';
}

/** A token the record makes that you sacrifice for mana: by name, or by its own quoted ability. */
function makesManaToken(rec: EffectRecord, rules: CompiledLabelRules): boolean {
  if ((tokenOf(rec)?.subtypes ?? []).some((s) => rules.manaTokens.has(s))) return true;
  return grantedOf(rec).some(
    (g) =>
      (readCost(costOf(g))?.cost.parts ?? []).includes('sacrifice-self') &&
      sentencesOf(g).some((s) => recordsIn(s).some((r) => verbOf(r) === 'add-mana')),
  );
}

const RECORD_TESTS: Record<string, (info: Info, ctx: Ctx, env: TestEnv) => boolean> = {
  /** The exiled object does not come back in the same ability (that is a blink). */
  notReturned: (_i, _c, env) => returnOf(env.list, env.at) === undefined,
  lowersToughness: (i) => lowersToughness(statsOf(i.rec)),
  /** Not the land card's own printed ability: every land makes mana. */
  nonlandSource: (_i, ctx) => !ctx.landSource,
  /** Makes more mana than its cost spends. */
  netMana: (i, ctx) =>
    (manaAdded(i.rec) ?? 1) > manaSymbols(ctx.cost?.cost.text ?? '').reduce((a, b) => a + b, 0),
  manaToken: (i, _c, env) => makesManaToken(i.rec, env.rules),
  /** A search for something more than a land card. */
  notOnlyLand: (i) => {
    const t = i.object?.types;
    return !(t && t.length > 0 && t.every((x) => x === 'land'));
  },
  /** It comes from a graveyard: the card's zone, or a trigger on its dying. */
  fromGraveyard: (i, ctx) =>
    (i.object !== undefined && objectKind(i.object) === 'card-in-graveyard') ||
    /^~ (?:dies|is put into (?:a|your) graveyard)\b/.test(ctx.trigger?.normalized ?? ''),
  tokenCopy: (i) => !!tokenOf(i.rec)?.copyOf,
  /** Not the creature the same ability just took ("gain control ... It gains haste"). */
  notStolen: (i, _c, env) => {
    const o = objectOf(i.rec);
    return !(
      o &&
      objectSelect(o) === 'referenced' &&
      env.list.slice(0, env.at).some((x) => verbOf(x.rec) === 'gain-control')
    );
  },
};

/** Named ways a rule's `set.kindOf` reads the kind from the record. */
const KIND_OF: Record<string, (env: TestEnv) => { kind?: string; extra?: number }> = {
  tokenKind: (env) => ({
    kind: (tokenOf(env.list[env.at]!.rec)?.types ?? []).includes('creature')
      ? 'creature'
      : 'noncreature',
  }),
  /** Where a searched card goes: the next record that moves it. */
  destination: (env) => {
    for (let i = env.at + 1; i < env.list.length; i++) {
      const rec = env.list[i]!.rec;
      const v = verbOf(rec);
      const to = toOf(rec);
      if (v === 'put-into-hand') return { kind: 'hand', extra: i };
      if (v === 'land-to-battlefield' || v === 'put-onto-battlefield')
        return { kind: 'battlefield', extra: i };
      // Arranging is always on top of the library ("put that card on top").
      if ((v === 'tuck' && to === 'library-top') || v === 'arrange')
        return { kind: 'library-top', extra: i };
      if (v === 'put-into-graveyard') return { kind: 'graveyard', extra: i };
      if (v === 'exile') return { kind: 'exile', extra: i };
    }
    return {};
  },
};

// ---------------------------------------------------------------- drafts

interface Draft {
  def: CompiledLabel;
  ctx: Ctx;
  infos: Info[];
  side: LabelSide;
  scope: LabelScope;
  object?: string[];
  limits: string[];
  conditions: string[];
  kind?: string;
  needs?: string[];
  amount?: Amount;
  cards?: { gained: number; spent: number };
  /** The rule's keyword set: only those keywords are the label's. */
  keywordRe?: RegExp;
}

function draftOf(
  def: CompiledLabel,
  ctx: Ctx,
  infos: Info[],
  side: LabelSide,
  scope: LabelScope,
  extra: Partial<Draft> = {},
): Draft {
  const main = infos[0];
  const o = main?.object;
  const limits = o ? [...objectLimits(o)] : [];
  for (const i of infos)
    for (const t of riderTexts(i.rec, 'spend-only')) limits.push(`spend-only: ${t}`);
  const conditions = [ctx.condition, ...infos.flatMap((i) => conditionTexts(i.rec))].filter(
    (x): x is string => !!x,
  );
  const amount = main ? amountOf(main.rec) : undefined;
  return {
    def,
    ctx,
    infos,
    side,
    scope,
    ...(o && !isPlayerObject(o) ? { object: objectTypes(o) } : {}),
    limits,
    conditions,
    ...(amount ? { amount } : {}),
    ...extra,
  };
}

function ruleDrafts(
  def: CompiledLabel,
  list: Info[],
  ctx: Ctx,
  rules: CompiledLabelRules,
): Draft[] {
  const out: Draft[] = [];
  list.forEach((info, at) => {
    for (const r of def.rules) {
      const env: TestEnv = { list, at, rules };
      if (!matchRule(r, info, ctx, env)) continue;
      const aim = r.aim ?? def.aim;
      const sideInfo: Info =
        r.sideFrom === 'other' && info.other ? { ...info, object: info.other } : info;
      const side = sideOf(sideInfo, { aim, ctx, list, at, rules });
      if (r.side && !r.side.includes(side)) continue;
      const k = r.set?.kindOf ? KIND_OF[r.set.kindOf]!(env) : undefined;
      const infos = k?.extra !== undefined ? [info, list[k.extra]!] : [info];
      const kind = k?.kind ?? r.set?.kind;
      out.push(
        draftOf(def, ctx, infos, side, scopeOf(info, rules), {
          ...(kind ? { kind } : {}),
          ...(r.set?.needs ? { needs: r.set.needs } : {}),
          ...(r.keywordRe ? { keywordRe: r.keywordRe } : {}),
        }),
      );
      break;
    }
  });
  return out;
}

// ---------------------------------------------------------------- readers

interface ReaderEnv {
  def: CompiledLabel;
  ctx: Ctx;
  list: Info[];
  rules: CompiledLabelRules;
}

/** Readers that run per ability; the card count runs per unit (cardCounts). */
const READERS: Record<string, ((env: ReaderEnv) => Draft[]) | 'unit'> = {
  cardAdvantage: 'unit',
  cardFlow: 'unit',
  /** Opponents lose life (or take damage) and you gain life in one ability. */
  drain: ({ def, ctx, list, rules }) => {
    const sideAt = (at: number, aim: LabelAim) => sideOf(list[at]!, { aim, ctx, list, at, rules });
    const gain = list.findIndex(
      (i, at) => verbOf(i.rec) === 'gain-life' && sideAt(at, 'help') !== 'opponents',
    );
    const loss = list.findIndex(
      (i, at) =>
        (verbOf(i.rec) === 'lose-life' ||
          (verbOf(i.rec) === 'damage' &&
            !!i.object &&
            ['player', 'any'].includes(objectKind(i.object)))) &&
        sideAt(at, 'harm') !== 'yours',
    );
    if (gain < 0 || loss < 0) return [];
    return [
      draftOf(
        def,
        ctx,
        [list[loss]!, list[gain]!],
        sideAt(loss, 'harm'),
        scopeOf(list[loss]!, rules),
      ),
    ];
  },
  /** A permanent exiled and returned to the battlefield in the same ability. */
  blink: ({ def, ctx, list }) => {
    const out: Draft[] = [];
    list.forEach((info, at) => {
      const o = info.object;
      if (verbOf(info.rec) !== 'exile' || !o) return;
      if (isPlayerObject(o) || /^(?:card-in-|spell|ability)/.test(objectKind(o))) return;
      const back = returnOf(list, at);
      if (back === undefined) return;
      out.push(
        draftOf(def, ctx, [info, list[back]!], objectSide(o, 'help'), objectScope(o), {
          ...(isSelf(o) ? { kind: 'self' } : {}),
        }),
      );
    });
    return out;
  },
  /** A cost that sacrifices permanents other than the card. */
  costSacrifice: ({ def, ctx }) =>
    (ctx.cost?.sacrifices ?? []).map((words) => {
      const another = /\banother\b|\bother\b/.test(words);
      const n = /^(\w+)/.exec(words)?.[1] ?? '';
      const count = COUNT_WORDS[n] ?? (/^\d+$/.test(n) ? Number(n) : 2);
      const types = words
        .replace(/^(?:an?|one|two|three|four|five|x|\d+|any number of|another)\s+/, '')
        .replace(/\b(?:other|nontoken|untapped)\s+/g, '')
        .split(/,? or |, /)
        .map((w) => w.replace(/s$/, '').trim())
        .filter(Boolean);
      return draftOf(def, ctx, [], 'yours', count > 1 ? 'several' : 'one', {
        object: types,
        limits: another ? ['another'] : [],
      });
    }),
};

/** Abilities whose cards are counted together: a spell face's lines, or one ability. */
function unitKey(e: CardEffects, i: number): string {
  const a = abilitiesOf(e)[i]!;
  if (parentOf(a) !== undefined) return `mode:${i}`;
  const s = shapeOf(a);
  if (s === 'spell' || s === 'additionalCost') return `spell:${faceOf(a)}`;
  return `ability:${i}`;
}

/** One ability's context and records, as the card count reads it. */
interface Member {
  ctx: Ctx;
  list: Info[];
}

interface Tally {
  gained: number;
  spent: number;
  /** Where each gain, spend, or flow record is: [member, index in its list]. */
  found: { member: number; at: number; kind: string; gain: boolean }[];
  sides: Set<LabelSide>;
}

/** Card advantage and card flow, read per unit by the count in the guideline. */
function cardCounts(
  units: Member[][],
  defs: { advantage?: CompiledLabel; flow?: CompiledLabel },
  rules: CompiledLabelRules,
): Draft[] {
  const out: Draft[] = [];
  for (const members of units) {
    const mine: Tally = { gained: 0, spent: 0, found: [], sides: new Set() };
    const theirs: Tally = { gained: 0, spent: 0, found: [], sides: new Set() };
    members.forEach(({ ctx, list }, mi) => {
      mine.spent += ctx.cost?.discards ?? 0;
      list.forEach((info, at) => {
        const side = sideOf(info, { aim: 'help', ctx, list, at, rules });
        const t = side === 'opponents' ? theirs : mine;
        const o = info.object;
        const verb = verbOf(info.rec);
        const gain = (n: number, kind: string) => {
          t.gained += n;
          t.found.push({ member: mi, at, kind, gain: true });
          t.sides.add(side);
        };
        if (verb === 'draw') gain(countValue(amountOf(info.rec)), 'draw');
        else if (verb === 'put-into-hand' && o && /^card/.test(objectKind(o)))
          gain(
            objectCount(o),
            list.slice(0, at).some((x) => verbOf(x.rec) === 'search') ? 'search' : 'look',
          );
        else if (verb === 'return-from-graveyard' && toOf(info.rec) === 'hand' && o && !isSelf(o))
          gain(objectCount(o), 'regrowth');
        else if (
          verb === 'play-from-zone' &&
          o &&
          // A card exiled from a library ("until you exile a nonland card") is a "card".
          /^card(?:-in-(?:library|exile))?$/.test(objectKind(o))
        )
          gain(objectCount(o), 'impulse');
        else if (verb === 'discard' && side !== 'opponents') {
          t.spent += countValue(amountOf(info.rec), o ? objectCount(o) : 1);
          t.found.push({ member: mi, at, kind: 'discard', gain: false });
        } else if (verb === 'tuck' && o && objectKind(o) === 'card-in-hand') {
          t.spent += objectCount(o);
          t.found.push({ member: mi, at, kind: 'put-back', gain: false });
        } else if (
          verb === 'scry' ||
          verb === 'surveil' ||
          // Putting a searched card on top is where a tutor sends it, not flow.
          (verb === 'arrange' && !list.slice(0, at).some((x) => verbOf(x.rec) === 'search'))
        ) {
          t.found.push({ member: mi, at, kind: verb, gain: false });
          t.sides.add(side);
        }
      });
    });
    const t = mine.found.some((f) => f.gain || f.kind !== 'discard') ? mine : theirs;
    if (!t.found.some((f) => f.gain || ['scry', 'surveil', 'arrange'].includes(f.kind))) continue;
    const first = t.found.find((f) => f.gain) ?? t.found.find((f) => f.kind !== 'discard')!;
    const { ctx, list } = members[first.member]!;
    const net = t.gained - t.spent;
    const chosen = t.found.some((f) => f.gain && (f.kind === 'regrowth' || f.kind === 'search'));
    const advantage = t.gained > 0 && (net >= 2 || (net >= 1 && (ctx.repeatable || chosen)));
    const def = advantage ? defs.advantage : defs.flow;
    if (!def) continue;
    const infos = t.found.filter((f) => f.member === first.member).map((f) => list[f.at]!);
    // The first gain leads, so its amount and object are the label's.
    infos.sort((a, b) => (a === list[first.at] ? -1 : b === list[first.at] ? 1 : 0));
    const side: LabelSide = t === theirs ? 'opponents' : t.sides.has('both') ? 'both' : 'yours';
    const partial = members.some((m) => m.ctx.partial);
    out.push(
      draftOf(def, { ...ctx, partial }, infos, side, scopeOf(list[first.at]!, rules), {
        kind: first.kind,
        cards: { gained: t.gained, spent: t.spent },
      }),
    );
  }
  return out;
}

// ---------------------------------------------------------------- the card

const SCOPE_RANK: Record<LabelScope, number> = { one: 0, several: 1, all: 2 };
const FLIPPED: Record<LabelSide, LabelSide> = {
  yours: 'opponents',
  opponents: 'yours',
  both: 'both',
};

function finish(d: Draft, pathOf: Map<Info, number[]>): CardLabel {
  const recs = d.infos.map((i) => i.rec);
  const first = recs[0];
  const token = d.def.label === 'token-maker' && first ? tokenOf(first) : undefined;
  const duration = first ? durationOf(first) : undefined;
  const stats = first ? statsOf(first) : undefined;
  const keywords = (first ? keywordsOf(first) : []).filter(
    (k) => !d.keywordRe || d.keywordRe.test(k),
  );
  const ctx = d.ctx;
  let lt: LabelToken | undefined;
  if (token) {
    const { text: _t, copyOf, ...rest } = token;
    lt = { ...rest, ...(copyOf ? { copy: true as const } : {}) };
  }
  return {
    label: d.def.label,
    ability: ctx.ability,
    records: d.infos.map((i) => pathOf.get(i) ?? i.path),
    repeatable: ctx.repeatable,
    ...(ctx.speed ? { speed: ctx.speed } : {}),
    ...(ctx.cost ? { cost: ctx.cost.cost } : {}),
    ...(ctx.trigger ? { trigger: ctx.trigger.text } : {}),
    scope: d.scope,
    side: ctx.flip ? FLIPPED[d.side] : d.side,
    ...(d.object ? { object: d.object } : {}),
    limits: d.limits,
    ...(d.conditions.length ? { condition: [...new Set(d.conditions)].join('; ') } : {}),
    ...(d.amount ? { amount: d.amount } : {}),
    ...(d.kind ? { kind: d.kind } : {}),
    ...(d.needs ? { needs: d.needs } : {}),
    ...(duration ? { duration } : {}),
    ...(stats ? { stats } : {}),
    ...(keywords.length ? { keywords } : {}),
    ...(lt ? { token: lt } : {}),
    ...(d.cards ? { cards: d.cards } : {}),
    ...(recs.length && recs.every(isOptional) ? { optional: true as const } : {}),
    ...(ctx.granted ? { granted: true as const } : {}),
    ...(ctx.partial ? { partial: true as const } : {}),
  };
}

/** Labels of one ability and kind that fall on the same side join into one. */
function merge(labels: CardLabel[]): CardLabel[] {
  const out: CardLabel[] = [];
  const byKey = new Map<string, CardLabel>();
  for (const l of labels) {
    const key = `${l.label}|${l.ability}|${l.granted ? 1 : 0}|${l.kind ?? ''}|${l.side}`;
    const m = byKey.get(key);
    if (!m) {
      byKey.set(key, l);
      out.push(l);
      continue;
    }
    m.records.push(...l.records);
    if (l.object) m.object = [...new Set([...(m.object ?? []), ...l.object])];
    m.limits = [...new Set([...m.limits, ...l.limits])];
    if (SCOPE_RANK[l.scope] > SCOPE_RANK[m.scope]) m.scope = l.scope;
    if (l.condition && l.condition !== m.condition)
      m.condition = m.condition ? `${m.condition}; ${l.condition}` : l.condition;
    if (!l.optional) delete m.optional;
  }
  return out;
}

const comparePaths = (a: number[], b: number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d) return d;
  }
  return 0;
};

/**
 * A card's labels, one per ability and meaning, in ability order and then the
 * order of config/labels.json. `card` gives the type line and keywords the
 * speed and the land test read; the card's tags are never read.
 */
export function cardLabels(
  effects: CardEffects,
  rules: CompiledLabelRules,
  card: LabelCard,
): CardLabel[] {
  const ctxs = printedContexts(effects, card);
  const lists = abilitiesOf(effects).map((a) => infosOf(sentencesOf(a)));
  const drafts: Draft[] = [];
  const pathOf = new Map<Info, number[]>();
  // A spell face's lines count their cards together; every other ability alone.
  const byKey = new Map<string, Member[]>();
  ctxs.forEach((ctx, i) => {
    const k = unitKey(effects, i);
    byKey.set(k, [...(byKey.get(k) ?? []), { ctx, list: lists[i]! }]);
  });
  const units = [...byKey.values()];
  const visit = (ctx: Ctx, list: Info[], depth: number) => {
    for (const def of rules.labels) {
      if (def.rules.length) drafts.push(...ruleDrafts(def, list, ctx, rules));
      const reader = def.reader ? READERS[def.reader] : undefined;
      if (reader && reader !== 'unit') drafts.push(...reader({ def, ctx, list, rules }));
    }
    // A quoted ability is read as one of the card's; given to an opponent, its sides turn round.
    if (depth > 2) return;
    for (const info of list) {
      const who = whoOf(info.rec);
      const theirs =
        (info.object !== undefined && objectWhose(info.object) === 'opponent') ||
        (who !== undefined && OPPONENT_WHO.has(who));
      grantedOf(info.rec).forEach((g, gi) => {
        const inner = infosOf(sentencesOf(g));
        for (const x of inner) pathOf.set(x, [...(pathOf.get(info) ?? info.path), gi, ...x.path]);
        const gctx = grantedContext(ctx, g, theirs);
        units.push([{ ctx: gctx, list: inner }]);
        visit(gctx, inner, depth + 1);
      });
    }
  };
  ctxs.forEach((ctx, i) => visit(ctx, lists[i]!, 0));
  const advantage = rules.labels.find((l) => l.reader === 'cardAdvantage');
  const flow = rules.labels.find((l) => l.reader === 'cardFlow');
  if (advantage || flow)
    drafts.push(
      ...cardCounts(
        units,
        { ...(advantage ? { advantage } : {}), ...(flow ? { flow } : {}) },
        rules,
      ),
    );
  const order = new Map(rules.labels.map((l) => [l.label, l.index]));
  const labels = merge(drafts.map((d) => finish(d, pathOf)));
  return labels.sort(
    (a, b) =>
      a.ability - b.ability ||
      order.get(a.label)! - order.get(b.label)! ||
      comparePaths(a.records[0] ?? [], b.records[0] ?? []),
  );
}

/** Abilities with a sentence the effect layer left unread: a card with any is not fully read. */
export function unreadAbilities(effects: CardEffects): number[] {
  return abilitiesOf(effects).flatMap((a, i) => (sentencesOf(a).some(isUnread) ? [i] : []));
}
