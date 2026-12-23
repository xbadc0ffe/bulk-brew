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
  abilityWordOf,
  amountOf,
  amountValue,
  becomesTypesOf,
  chaptersOf,
  conditionEvents,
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
  keywordAbilitiesOf,
  keywordLineTexts,
  keywordOf,
  levelOf,
  recordConditions,
  hasRider,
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
  mutualPrevention,
  objectOf,
  objectRef,
  objectSelect,
  objectTypes,
  objectWho,
  objectWhose,
  otherOf,
  parentOf,
  recordText,
  recordsIn,
  resolvedObject,
  riderTexts,
  sentencesOf,
  sentenceText,
  shapeOf,
  sourceOf,
  statsOf,
  toOf,
  fromOf,
  tokenOf,
  triggerOf,
  triggerWord,
  VARIABLE_COUNT,
  verbOf,
  whoOf,
  whoRefObject,
  type Amount,
  type EffectObject,
  type PartText,
  type RefAt,
  type TokenSpec,
} from './access.ts';
import type {
  AbilityEffects,
  CardEffects,
  EffectCondition,
  EffectRecord,
  GrantedAbility,
  KeywordAbility,
  SentenceEffects,
} from './effects.ts';
import { plural } from './references.ts';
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
  /** The record's second object, when it has one, must not match ("can't block creatures you control"). */
  notOther?: ObjectMatch;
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
  /** A keyword set in the vocabulary: the record's counter kind must be in it ("a flying counter"). */
  counterSet?: string;
  /** A keyword set in the vocabulary: some keyword of the token the record makes is in it ("a token with lifelink"). */
  tokenKeywordSet?: string;
  /** The record has no object ("Prevent all combat damage"). */
  noObject?: boolean;
  /** The object as printed is not a reference back ("sacrifice it at the next end step"). */
  notReferenced?: boolean;
  /** Named record tests in this file, all of which must hold (RECORD_TESTS). */
  test?: string[];
  /**
   * The ability gains you nothing else: no label of another of its records helps you or harms
   * an opponent (a sacrifice outlet aside, which is the harm itself). A price you pay for a gain
   * is no drawback.
   */
  noGain?: boolean;
  /** What the label gets: a kind (or `kindOf`, read from the record), needs, and a side or scope the record cannot say. */
  set?: {
    kind?: string;
    kindOf?: string;
    needs?: string[];
    side?: LabelSide;
    scope?: LabelScope;
  };
  note?: string;
}

/** Which Scryfall tags mean roughly the same as a label, for `npm run labels:compare`. */
export interface TagMapping {
  anyTags?: string[];
  allTags?: string[];
  notTags?: string[];
  /** Cards with any of these tags are left out of the comparison: the tags cannot tell. */
  ignoreTags?: string[];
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
  /**
   * A way out the label's target may take ("unless its controller pays {3}") and a condition
   * the layer reads as a limit of the object ("if it's red", "if it was kicked") are the label's
   * own terms, carried in `unless` and `limits`, not as a condition: a soft counter is still a
   * counter.
   */
  ownTerms?: boolean;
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
  /** Ability words whose ability works once, a rule kept only in reminder text ("Exhaust"). */
  onceAbilityWords: string[];
  /** Verbs that help what they act on: a harm later in the same ability on that object is a drawback on your own. */
  helpVerbs: string[];
  /** Keywords that cast the spell a second time from one card, each with the cards a recast spends from hand. */
  castAgain: Record<string, number>;
  /** Keywords that put the permanent onto the battlefield again, so its enters trigger happens twice. */
  entersAgain: string[];
  /** Keywords that let a spell be cast again and again from one card, so it repeats (buyback). */
  castRepeatedly: string[];
  /** Keywords a permanent has that harm it or its controller ("phasing"): a drawback of its own. */
  harmKeywords: string[];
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
  /** The mana in it, counted as mana value counts it ({X} is 0); absent for none. */
  mana?: number;
  /** The life it pays ("Pay 50 life"), a number or X; absent for none or a life total it names in words. */
  life?: number | 'X';
  /** The energy it pays ("Pay eight {E}" is 8), a cost built up over turns; absent for none. */
  energy?: number | 'X';
  /** The counters it removes ("Remove three quest counters" is 3; all of them or X is X); absent for none. */
  counters?: number | 'X';
}

/** A token a label's ability makes, as the record reads it. */
export type LabelToken = Omit<TokenSpec, 'text' | 'copyOf'> & {
  copy?: true;
  /** The same ability takes it away again (sacrificed or exiled at end of combat or turn). */
  temporary?: true;
  /**
   * The most the ability keeps at once: it makes one only while you control fewer of its kind
   * ("if you control no Snakes" is 1, "fewer than two Devil tokens" 2).
   */
  most?: number;
};

export interface CardLabel {
  label: string;
  /** Index of the ability in `cardEffects(card).abilities`. */
  ability: number;
  /** The face the ability is printed on, for a card with several; absent for the first. */
  face?: number;
  /**
   * The records it came from, as paths into the ability: [sentence, record],
   * then [granted, sentence, record] for each quoted ability inside. Empty for
   * a label read from the cost.
   */
  records: number[][];
  /** On a permanent and usable more than once; false for a spell, an enters or dies trigger, a self-sacrifice. */
  repeatable: boolean;
  /**
   * How many times a repeatable ability works, where the card fixes it: a Saga chapter line by
   * the chapters it names, a cost by the counters the card enters with. Absent when open.
   */
  uses?: number;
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
  /**
   * A condition that asks only whether the caster paid one of the card's own optional costs
   * ("if it was kicked", "if the gift was promised"), as printed: a choice, not a condition.
   */
  choice?: string;
  amount?: Amount;
  /** A label's own sub-kind from its rule ("destroy", "burn", "bounce", "land"). */
  kind?: string;
  /** What the ability needs of your own to work ("creature-you-control"). */
  needs?: string[];
  duration?: string;
  stats?: string;
  keywords?: string[];
  token?: LabelToken;
  /**
   * Card advantage and card flow: cards into your hand and out of it. `discarded`: how many of
   * the spent go to your graveyard, given only when not all do (Brainstorm puts two back).
   */
  cards?: { gained: number; spent: number; discarded?: number };
  optional?: true;
  /**
   * A way out the effect holds against, as printed: a payment or an act another player may make
   * ("unless its controller pays {3}"), a state of theirs ("unless that player is the monarch"),
   * or an exception of what it covers ("unless they're mana abilities"), with the generic mana it
   * asks where a plain payment is all it asks. A state or an exception is no condition: the
   * effect holds wherever it does not. Another player's act is their choice, so it is a
   * condition too, except on a label whose definition has `ownTerms` (a soft counter). An
   * "unless" of your own act or state is only a condition.
   */
  unless?: { text: string; mana?: number | 'X' };
  /** It comes from an ability the card grants in quotes. */
  granted?: true;
  /**
   * It comes from a keyword on a keyword line (`keywordAbilities` in the grammar): the keyword.
   * Its record paths start with -1 for the ability's first keyword, -2 for its second, and so on.
   */
  keyword?: string;
  /** The same ability holds a sentence the effect layer could not read: the reading is incomplete. */
  partial?: true;
}

/** The facts of the card the label layer reads besides its effects; never its tags. */
export type LabelCard = Pick<CardRecord, 'name' | 'typeLine' | 'keywords' | 'layout'> &
  Partial<Pick<CardRecord, 'loyalty'>> & {
    faces?: { name: string; typeLine: string }[];
  };

/** Cost parts, the closed list. */
export const COST_PARTS = [
  'mana',
  'colorless',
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
  'tuck-self',
  'other',
] as const;

// ---------------------------------------------------------------- compiled

interface CompiledRule extends LabelRule {
  keywordRe?: RegExp;
  counterRe?: RegExp;
  tokenKeywordRe?: RegExp;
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
  onceAbilityWords: Set<string>;
  helpVerbs: Set<string>;
  /** Lower case keyword: cards each recast spends. */
  castAgain: Map<string, number>;
  entersAgain: Set<string>;
  castRepeatedly: Set<string>;
  harmKeywords: Set<string>;
  /** Every keyword in the vocabulary's sets: keywords that help the creature that has them. */
  helpKeywords: RegExp;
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
  'notOther',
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
  'counterSet',
  'tokenKeywordSet',
  'noObject',
  'notReferenced',
  'test',
  'noGain',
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
    for (const k of [
      'manaTokens',
      'playerVerbs',
      'harmVerbs',
      'onceAbilityWords',
      'helpVerbs',
      'entersAgain',
      'castRepeatedly',
      'harmKeywords',
    ] as const)
      if (!isStrings(v[k])) problems.push(`vocabulary.${k}: must be a list of strings`);
    for (const k of ['playerVerbs', 'harmVerbs', 'helpVerbs'] as const)
      for (const x of isStrings(v[k]) ? v[k] : []) knownVerb(`vocabulary.${k}`, x);
    if (
      !isObject(v.castAgain) ||
      Object.values(v.castAgain).some((n) => typeof n !== 'number' || !(n >= 0))
    )
      problems.push('vocabulary.castAgain: must map keywords to a number of cards, 0 or more');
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
    if (l.ownTerms !== undefined && typeof l.ownTerms !== 'boolean')
      problems.push(`${at}: "ownTerms" must be true or false`);
    if (l.rules !== undefined && !Array.isArray(l.rules))
      problems.push(`${at}: "rules" must be a list`);
    for (const [j, r] of (Array.isArray(l.rules) ? l.rules : []).entries())
      checkRule(`${at}.rules[${j}]`, r, cfg, problems, knownVerb);
    if (l.tags !== undefined) {
      if (!isObject(l.tags)) problems.push(`${at}.tags: must be an object`);
      else
        for (const k of [
          'anyTags',
          'allTags',
          'notTags',
          'ignoreTags',
          'related',
          'nearTags',
        ] as const)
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
  for (const k of ['object', 'source', 'notSource', 'other', 'notOther'] as const)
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
  for (const k of ['counterSet', 'tokenKeywordSet'] as const)
    if (
      r[k] !== undefined &&
      (typeof r[k] !== 'string' ||
        !isObject(cfg.vocabulary?.keywordSets) ||
        !(r[k] in cfg.vocabulary.keywordSets))
    )
      problems.push(`${at}.${k}: "${String(r[k])}" is not in vocabulary.keywordSets`);
  for (const k of ['noObject', 'notReferenced', 'noGain'] as const)
    if (r[k] !== undefined && typeof r[k] !== 'boolean')
      problems.push(`${at}.${k}: must be true or false`);
  if (r.set !== undefined) {
    if (!isObject(r.set)) problems.push(`${at}.set: must be an object`);
    else {
      for (const k of Object.keys(r.set))
        if (!['kind', 'kindOf', 'needs', 'side', 'scope'].includes(k))
          problems.push(`${at}.set: unknown field "${k}"`);
      if (r.set.kindOf !== undefined && !(String(r.set.kindOf) in KIND_OF))
        problems.push(`${at}.set.kindOf: unknown "${String(r.set.kindOf)}"`);
      if (r.set.side !== undefined && !SIDES.has(String(r.set.side)))
        problems.push(`${at}.set.side: must be yours, opponents, or both`);
      if (r.set.scope !== undefined && !['one', 'several', 'all'].includes(String(r.set.scope)))
        problems.push(`${at}.set.scope: must be one, several, or all`);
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
    onceAbilityWords: new Set(cfg.vocabulary.onceAbilityWords),
    helpVerbs: new Set(cfg.vocabulary.helpVerbs),
    castAgain: new Map(
      Object.entries(cfg.vocabulary.castAgain).map(([k, n]) => [k.toLowerCase(), n]),
    ),
    entersAgain: new Set(cfg.vocabulary.entersAgain.map((k) => k.toLowerCase())),
    castRepeatedly: new Set(cfg.vocabulary.castRepeatedly.map((k) => k.toLowerCase())),
    harmKeywords: new Set(cfg.vocabulary.harmKeywords.map((k) => k.toLowerCase())),
    helpKeywords: whole(Object.values(sets).flat()),
    labels: cfg.labels.map((l, index) => ({
      ...l,
      index,
      rules: (l.rules ?? []).map((r) => ({
        ...r,
        ...(r.keywordSet ? { keywordRe: whole(sets[r.keywordSet]!) } : {}),
        ...(r.counterSet ? { counterRe: whole(sets[r.counterSet]!) } : {}),
        ...(r.tokenKeywordSet ? { tokenKeywordRe: whole(sets[r.tokenKeywordSet]!) } : {}),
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
/** Number words a cost may spell out ("Pay eight {E}", "Remove ten charge counters"). */
const COST_COUNT_WORDS: Record<string, number> = {
  ...COUNT_WORDS,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  twenty: 20,
  fifty: 50,
};
const SELF_WORDS =
  /^(?:~|(?:this (?:card|creature|artifact|enchantment|land|permanent|token|aura|equipment|vehicle|planeswalker|spell)|it)\b)/;

/** An ability's cost split at its commas into parts from the closed list. */
function readCost(p: PartText | undefined, names: string[] = []): CostRead | undefined {
  if (!p || !p.text.trim()) return undefined;
  // In a quoted ability the card names itself: Ninja's Kunai's "Sacrifice Ninja's Kunai".
  const isSelf = (what: string) =>
    SELF_WORDS.test(what) || names.some((n) => what === n.toLowerCase());
  const parts: string[] = [];
  const sacrifices: string[] = [];
  let discards = 0;
  let life: number | 'X' | undefined;
  let energy: number | 'X' | undefined;
  let counters: number | 'X' | undefined;
  const add = (x: string) => {
    if (!parts.includes(x)) parts.push(x);
  };
  const sum = (a: number | 'X' | undefined, b: number | 'X'): number | 'X' =>
    typeof a === 'number' && typeof b === 'number' ? a + b : a === undefined ? b : 'X';
  const countOf = (w: string): number | 'X' | undefined =>
    /^(?:x|all|any number of)$/i.test(w)
      ? 'X'
      : (COST_COUNT_WORDS[w.toLowerCase()] ?? (/^\d+$/.test(w) ? Number(w) : undefined));
  // A part may offer alternatives ("pay 5 life or sacrifice a creature") or join two acts
  // ("Remove three quest counters from this enchantment and sacrifice it"): each is read.
  // One verb over two objects ("Exile two cards from your graveyard and this creature") is two
  // parts: the card itself after "and" is spent as surely as when it comes first.
  const pieces = p.normalized
    .split(/,\s*(?![^"]*")/)
    .flatMap((x) =>
      x.split(/\s+(?:or|and) (?=(?:sacrifice|discard|pay|exile|tap|remove|return) )/i),
    )
    .flatMap((x) => {
      const m = /^(\s*(?:and )?(?:sacrifice|discard|exile|return) )(.+)$/i.exec(x);
      if (!m) return [x];
      return m[2]!.split(/\s+and\s+(?!\/)/i).map((o) => m[1]! + o);
    });
  for (const raw of pieces) {
    const t = raw.trim().replace(/^and /i, '');
    const lower = t.toLowerCase();
    if (!t) continue;
    if (/^(?:\{[^}]+\})+$/.test(t)) {
      for (const s of t.match(/\{[^}]+\}/g) ?? []) {
        const b = s.slice(1, -1).toUpperCase();
        add(b === 'T' ? 'tap' : b === 'Q' ? 'untap' : b === 'E' ? 'energy' : 'mana');
        if (b === 'E') energy = sum(energy, 1);
        // {C} is paid only with colorless mana, which basic lands do not make.
        if (b === 'C') add('colorless');
      }
    } else if (/^pay (?:(\w+) )?(?:\{E\})+$/i.test(t)) {
      // "Pay {E}{E}", "Pay eight {E}": energy, gathered over turns.
      add('energy');
      const word = /^pay (\w+) \{E\}$/i.exec(t)?.[1];
      const n = word ? countOf(word) : (t.match(/\{E\}/gi) ?? []).length;
      if (n !== undefined) energy = sum(energy, n);
    } else if (/^\[?[+−-]?\s?(?:\d+|x)\]?$/i.test(t)) add('loyalty');
    else if (/^sacrifice /i.test(t)) {
      const what = lower.slice('sacrifice '.length);
      if (isSelf(what)) add('sacrifice-self');
      else {
        add('sacrifice');
        sacrifices.push(what);
      }
    } else if (/^discard /i.test(t)) {
      const what = lower.slice('discard '.length);
      if (isSelf(what)) add('discard-self');
      else {
        add('discard');
        const n = /^(\w+)/.exec(what)?.[1] ?? '';
        discards += COUNT_WORDS[n] ?? (/^\d+$/.test(n) ? Number(n) : VARIABLE_DISCARD);
      }
    } else if (/^pay .*\blife\b/i.test(t)) {
      add('life');
      // "Pay 50 life", "Pay X life"; "half your life" names no number.
      const n = /^pay (\w+) life$/i.exec(t)?.[1]?.toLowerCase();
      const v =
        n === 'x'
          ? 'X'
          : n
            ? (COUNT_WORDS[n] ?? (/^\d+$/.test(n) ? Number(n) : undefined))
            : undefined;
      if (v !== undefined) life = typeof life === 'number' && typeof v === 'number' ? life + v : v;
    } else if (/^pay \{/i.test(t)) add('mana');
    else if (/^exile /i.test(t)) add(isSelf(lower.slice('exile '.length)) ? 'exile-self' : 'exile');
    else if (/^(?:remove|put) .*counters?\b/i.test(t)) {
      add('counters');
      // "Remove three quest counters from ~", "Remove all aim counters": what the card built up.
      const word = /^remove (a|an|one|\w+|any number of)\b/i.exec(t)?.[1];
      const n = word ? (/^an?$/i.test(word) ? 1 : countOf(word)) : undefined;
      if (n !== undefined) counters = sum(counters, n);
    } else if (
      /^tap (?:an?|one|two|three|four|five|x|\d+|any number of) (?:other )?untapped\b/i.test(t)
    )
      add('tap-other');
    else if (/^return /i.test(t))
      add(isSelf(lower.slice('return '.length)) ? 'return-self' : 'return');
    else if (
      // "Put this creature on the bottom of its owner's library": the card is gone, as exiled.
      /^(?:put|shuffle) (.+?) (?:on (?:the )?(?:top|bottom) of|into) (?:its owner's|your) library$/i.test(
        t,
      ) &&
      isSelf(/^(?:put|shuffle) (.+?) (?:on (?:the )?(?:top|bottom) of|into)/i.exec(lower)![1]!)
    )
      add('tuck-self');
    else add('other');
  }
  const mana = manaSymbols(p.text).reduce((a, b) => a + b, 0);
  return {
    cost: {
      text: p.text,
      parts,
      ...(mana ? { mana } : {}),
      ...(life !== undefined ? { life } : {}),
      ...(energy !== undefined ? { energy } : {}),
      ...(counters !== undefined ? { counters } : {}),
    },
    sacrifices,
    discards,
  };
}

/** "Discard your hand" and the like: a count the cost leaves open. */
const VARIABLE_DISCARD = 2;

/** Cost parts that use the card itself up, so the ability works once. */
const SELF_SPENT = new Set(['sacrifice-self', 'exile-self', 'discard-self', 'tuck-self']);

/** Riders that put a record on a branch the ability may not take. */
const BRANCH_RIDERS = [
  'if-they-do',
  'if-they-dont',
  'if-you-dont',
  'otherwise',
  'die-result',
  'instead',
];

/**
 * Records that use the card itself up for good: it is sacrificed, exiled and not returned in
 * the same ability (a self-blink comes back; one returned transformed does not), shuffled into
 * or put under its library, transformed (a planeswalker that transforms turns back), or flipped.
 */
function selfSpends(recs: EffectRecord[], typeLine: string): EffectRecord[] {
  return recs.filter((r, i) => {
    // Exiled and returned in the same ability, it comes back with its Aura (Flickerform).
    if (/\bAura\b/.test(typeLine) && takesEnchanted(r))
      return (
        verbOf(r) !== 'exile' ||
        !recs.slice(i + 1).some((x) => verbOf(x) === 'put-onto-battlefield')
      );
    const o = objectOf(r);
    if (!o || !isSelf(o)) return false;
    const v = verbOf(r);
    // "Hold for Ransom's controller sacrifices it": the card spends itself too.
    if (v === 'sacrifice' || v === 'tuck' || v === 'force-sacrifice') return true;
    // "An opponent gains control of this artifact": it is no longer yours to use (Wishclaw Talisman).
    if (v === 'gain-control') return whoOf(r) === 'opponent';
    if (v === 'transform') return !/\bPlaneswalker\b/.test(typeLine);
    // A flip card stays flipped.
    if (v === 'flip') return true;
    if (v !== 'exile') return false;
    return !recs.slice(i + 1).some((x) => {
      const xo = objectOf(x);
      return (
        verbOf(x) === 'put-onto-battlefield' && !!xo && isSelf(xo) && detailOf(x) !== 'transformed'
      );
    });
  });
}

const AURA_SPENT = new Set(['sacrifice', 'force-sacrifice', 'destroy', 'exile', 'tuck', 'bounce']);

/**
 * "Destroy enchanted creature", "enchanted creature's controller sacrifices it": the Aura goes
 * with what it enchants, so it is used up too (Parasitic Implant makes its Myr once).
 */
function takesEnchanted(r: EffectRecord): boolean {
  const o = objectOf(r);
  if (!o || !AURA_SPENT.has(verbOf(r))) return false;
  if (objectSelect(o) === 'attached') return true;
  const owner = whoRefObject(r);
  return objectSelect(o) === 'referenced' && !!owner && objectSelect(owner) === 'attached';
}

const STEP_WORDS = /\b(?:upkeep|steps?|phases?|combat)\b/i;
const EVENT_WORDS =
  /\b(?:dies|attacks?|blocks?|deals?|dealt|would|is|cast|enters|leaves|becomes?|gain|resolves|activate|spend|fought|prevented|put)\b/i;

/**
 * A delayed trigger on an event ("When that creature dies this turn, flip ~"): the event may
 * not happen. One at a step ("at the beginning of the next end step") always comes.
 */
const onEvent = (r: EffectRecord): boolean =>
  riderTexts(r, 'delayed').some((t) => !STEP_WORDS.test(t) || EVENT_WORDS.test(t));

/** A use of the card that may not happen: it has a condition, sits on a branch, or waits on an event. */
const onBranchOf = (r: EffectRecord): boolean =>
  conditionTexts(r).length > 0 || BRANCH_RIDERS.some((k) => hasRider(r, k)) || onEvent(r);

/** A trigger on your playing what the card itself exiled ("When you play a card exiled with ~"). */
const PLAYS_OWN_EXILE = /^you (?:play|cast) an? [\w ]*?(?:card|spell) exiled with (?:~|this \w+)$/;

/** Players other than you whose "may" is their own choice. */
const OTHER_CHOOSERS = new Set(['player', 'that-player', 'controller', 'owner', 'each-player']);

/** An optional act of another player's ("that player may exile it"), not of yours. */
const theirOption = (r: EffectRecord): boolean =>
  isOptional(r) &&
  !hasRider(r, 'have') &&
  (OTHER_CHOOSERS.has(whoOf(r) ?? '') || OPPONENT_WHO.has(whoOf(r) ?? ''));

/** A spell's sure return of itself to its owner's hand ("Return Hanabi Blast to its owner's hand"). */
function returnsItself(r: EffectRecord): boolean {
  const o = objectOf(r);
  return (
    (verbOf(r) === 'bounce' || verbOf(r) === 'put-into-hand') &&
    toOf(r) === 'hand' &&
    !!o &&
    isSelf(o) &&
    !isOptional(r) &&
    !onBranchOf(r) &&
    // "If you do, return Petals of Insight": the price of a choice whose other branch gains.
    !hasRider(r, 'if-you-do')
  );
}

/**
 * The effect always uses the card itself up ("you may sacrifice ~. If you do, ...",
 * "transform this enchantment"). A use on a branch that may not happen ("If that player
 * can't, ... sacrifice ~") leaves the ability repeatable; what shares its branch works
 * once (`onceRecords`).
 */
function spendsSelf(sentences: SentenceEffects[], typeLine: string): boolean {
  return selfSpends(sentences.flatMap(recordsIn), typeLine).some((r) => !onBranchOf(r));
}

/**
 * Records on the branch of a use of the card that may not happen: they share its conditions
 * and branch riders (Doom Foretold's "If that player can't, ..., then you sacrifice this
 * enchantment"; Daredevil Dragster's "if it has two or more velocity counters on it,
 * sacrifice it and draw two cards"), or follow it with "If you do" (Charitable Levy).
 */
function onceRecords(sentences: SentenceEffects[], typeLine: string): Set<EffectRecord> {
  const recs = sentences.flatMap(recordsIn);
  const out = new Set<EffectRecord>();
  for (const s of selfSpends(recs, typeLine).filter(onBranchOf)) {
    const conds = conditionTexts(s);
    // "If you put a card into your hand this way, ... transform this enchantment": the use
    // follows whenever what came before is done, so that works once (Sidequest: Catch a Fish).
    // Not on what it found ("If an instant or sorcery card was milled this way").
    if (conds.some((c) => /^(?:if )?you \w+\b.*\bthis way$/i.test(c.trim())))
      for (const x of recs.slice(0, recs.indexOf(s))) out.add(x);
    const riders = BRANCH_RIDERS.filter((k) => hasRider(s, k));
    const at = recs.indexOf(s);
    let chained = true;
    recs.forEach((x, i) => {
      if (x === s) {
        out.add(x);
        return;
      }
      const xc = new Set(conditionTexts(x));
      const shares =
        conds.every((c) => xc.has(c)) &&
        riders.every((k) => hasRider(x, k)) &&
        (conds.length > 0 || riders.length > 0);
      // "Sacrifice it. If you do, draw a card, then ...": what follows depends on it.
      const follows = i > at && chained && hasRider(x, 'if-you-do');
      if (i > at && !hasRider(x, 'if-you-do')) chained = false;
      if (shares || follows) out.add(x);
    });
  }
  // "If you do, it enters with two +1/+1 counters on it" (Worldheart Phoenix): once, as it enters.
  for (const s of sentences)
    if (AS_IT_ENTERS.test(s.normalized.trim())) for (const r of recordsIn(s)) out.add(r);
  return out;
}

/** "Activate only once", "This ability triggers only once": the ability works once. */
const ONCE_NOTE = 'once';

/** A one-time change to the card: monstrosity and adapt work while it is not yet changed. */
const ONCE_DETAILS = new Set(['monstrosity', 'adapt']);

/** A sentence that acts only as the card enters: "~ enters with two +1/+1 counters on it". */
const AS_IT_ENTERS =
  /^(?:if [^,]+, )?(?:~|it|this \w+) (?:enters|escapes)(?: the battlefield)?(?: tapped| prepared)?(?: with\b| as\b|[,.]|$)|^as (?:~|it|this \w+) enters\b|^(?:you may )?have (?:~|it|this \w+) enter(?: the battlefield)? as\b/i;

/** A sentence that follows from the one before it: "If you do, ...", "If you exiled a card ... this way, ...". */
const FOLLOWS = /^if (?:you do\b|.*\bthis way,)/i;

/**
 * Every sentence of a static ability acts only as the card enters, or follows from one that
 * does (Werewhat's "As ~ enters the battlefield, you may exile a creature card ... If you exiled
 * a card from your hand this way, draw a card"): it works once.
 */
function onlyAsItEnters(sentences: SentenceEffects[]): boolean {
  return (
    sentences.some((s) => recordsIn(s).length > 0) &&
    // "As this creature enters or is turned face up ... 'you may turn this creature face down'":
    // turned face down, it can be turned up again (Vesuvan Shapeshifter).
    !sentences.some((s) => /\bturn (?:this creature|~|it) face down\b/i.test(s.normalized)) &&
    sentences.every((s, i) => {
      const t = s.normalized.trim();
      // "The same is true for first strike": copies of an earlier sentence act when it does.
      const recs = recordsIn(s);
      const copies =
        recs.length > 0 &&
        recs.every((r) => r.copyOf && r.copyOf.ability === undefined && r.copyOf.sentence < i);
      // The first sentence may be unread: its text still says when the ability acts.
      return (i > 0 && (FOLLOWS.test(t) || copies)) || AS_IT_ENTERS.test(t);
    })
  );
}

/** A die result row ("1—9 | You draw a card"): part of the ability that rolls the die. */
const dieRow = (sentences: SentenceEffects[]): boolean =>
  !!sentences[0] && recordsIn(sentences[0]).some((r) => hasRider(r, 'die-result'));

// ---------------------------------------------------------------- abilities

interface Ctx {
  ability: number;
  /** The face the ability is printed on. */
  face: number;
  /** The card's names as its text may print them. */
  names: string[];
  /** The card has kicker, so "if it was kicked" is the caster's choice, not the target's. */
  kicks?: boolean;
  shape: AbilityShape;
  cost?: CostRead;
  trigger?: PartText;
  condition?: string;
  /** A cost of the card's own the caster pays for the ability to work at all ("at level 3"). */
  choice?: string;
  repeatable: boolean;
  speed?: LabelSpeed;
  partial: boolean;
  granted: boolean;
  /** The ability is the land card's own printed ability. */
  landSource: boolean;
  /** A quoted ability given to an opponent or their object: its "you" is that opponent. */
  flip?: boolean;
  /** A quoted ability on tokens each player gets ("each player creates a Lander token"): its "you" is every player. */
  both?: boolean;
  /** A quoted ability of the tokens a record creates ("create a Treasure token", "a token with ..."). */
  madeToken?: boolean;
  /** A quoted ability on tokens a repeatable ability makes: each token brings its own, so cards it gains come again. */
  madeAgain?: boolean;
  /** For a quoted ability: what it is given to, which its "this creature" means. */
  receiver?: EffectObject;
  /** For a keyword's ability: the keyword. */
  keyword?: string;
  /** It works only on an opponent's turn ("Activate only during an opponent's upkeep"). */
  theirTurn?: boolean;
  /** An activated ability any player may activate ("Any player may activate this ability"). */
  anyPlayer?: boolean;
  /** On a back face the card returns to only after it dies (`secondLife`). */
  secondLife?: boolean;
  /** Counter kinds the card's activated abilities remove from it as a cost (`spentKinds`). */
  spentKinds?: string[];
  /** A quoted ability of a token the card makes that triggers on the token dying or leaving. */
  tokenDeath?: boolean;
  /** Records on the branch of a use of the card itself (`onceRecords`): they work once. */
  once?: Set<EffectRecord>;
  /** The card gives itself to an opponent as it enters (`givenAway`): its controller is that opponent. */
  givenAway?: boolean;
  /** The ability works only while the card is in your graveyard: "~" there is the card in it. */
  inGraveyard?: boolean;
  /** A mode of a modal ability: chosen, so what it costs you is a choice. */
  mode?: boolean;
  /** The card has an enters trigger of its own, which returning it to hand lets it use again. */
  ownEnters?: boolean;
  /** How many cards the once-filled pile of cards "exiled with ~" holds, when printed. */
  pile?: number;
  /** How many times a repeatable ability works where the card fixes it (CardLabel.uses). */
  uses?: number;
  /** The mana each counter its cost removes was bought with (`storedPrice`). */
  stored?: number;
  /** Records a delayed "whenever" trigger repeats on each event (`perEventRecords`), with its words. */
  perEvent?: Map<EffectRecord, string>;
}

/** The label works again: its ability repeats and none of its records sits on a use of the card. */
function labelRepeats(ctx: Ctx, recs: EffectRecord[]): boolean {
  // The monarch draws at each of your end steps for as long as you stay the monarch.
  if (recs.some((r) => verbOf(r) === 'monarch')) return true;
  // "Return this card ... with a +1/+1 counter on it": the counters come with the card as it
  // enters, once each time, and leave with it (Phoenix Chick, Dodecapod).
  if (recs.length && recs.every(entersWithCounters)) return false;
  return ctx.repeatable && !recs.some((r) => ctx.once?.has(r));
}

/** Counters the card itself gets as it is put onto the battlefield ("with two +1/+1 counters"). */
function entersWithCounters(r: EffectRecord): boolean {
  return verbOf(r) === 'put-counters' && hasRider(r, 'with-counters') && isSelfRecord(r);
}

/** One record with where it sits and its objects resolved. */
interface Info {
  rec: EffectRecord;
  path: number[];
  object?: EffectObject;
  source?: EffectObject;
  other?: EffectObject;
  /** A side or scope the card says elsewhere ("each player chooses ... a doom counter"). */
  side?: LabelSide;
  scope?: LabelScope;
  /** A duration the card says elsewhere: `saga`, until the Saga it is on is sacrificed. */
  duration?: string;
  /** The object a "controller" or "owner" belongs to, resolved ("enchanted creature's controller"). */
  owner?: EffectObject;
  /** How the record that acted on `owner` aimed it, when that record is in another ability. */
  ownerAim?: LabelAim;
  /** "If that creature would die this turn, exile it instead" after what kills it: exiles it. */
  killsInstead?: boolean;
  /** "Each of those creatures deals damage ... to the other": two creatures, each the source. */
  mutual?: boolean;
  /** A harm on what the same ability just helped (Shallow Grave's exile): a drawback on your own. */
  undone?: boolean;
  /** Conditions read into the object's types or limits ("if it's red"): the limit says them. */
  asLimits?: string[];
  /** The player who acts is one the caster picks: "target player", or "that player" after it. */
  picked?: boolean;
}

function faceTypeLine(card: LabelCard, face: number): string {
  return card.faces?.[face]?.typeLine ?? card.typeLine;
}

/**
 * A trigger only on the card's own entering, dying, leaving, or mutating, joined by "or": a
 * mutate creature mutates as it is cast, and again only as another mutate card is cast onto it.
 */
const OWN_ONCE_EVENTS =
  /^(?:~|this (?:creature|artifact|enchantment|permanent))(?: (?:enters|dies|mutates|leaves the battlefield|is put into a graveyard from the battlefield)(?:,| or|$))+$/;

function repeatableOf(
  shape: AbilityShape,
  cost: CostRead | undefined,
  word: string | undefined,
  trigger: PartText | undefined,
  sentences: SentenceEffects[] = [],
) {
  const notes = sentences.flatMap(noteKinds);
  // "You may reveal this card from your opening hand": once, as the game begins.
  if (notes.includes(ONCE_NOTE) || notes.includes('opening-hand')) return false;
  switch (shape) {
    case 'activated':
      // Monstrosity and adapt change the card once: "If this creature isn't monstrous".
      if (
        sentences.some((s) =>
          recordsIn(s).some((r) => ONCE_DETAILS.has(detailOf(r) ?? '') && isSelfRecord(r)),
        )
      )
        return false;
      return !(cost?.cost.parts ?? []).some((p) => SELF_SPENT.has(p));
    case 'triggered':
      // Oracle text opens a trigger that happens once ("enters", "dies") with "When";
      // "When X and whenever Y" and "When X and at the beginning of Y" happen again.
      // "Whenever this creature enters or dies": each of the card's own once-only events
      // happens once, whatever the opening word.
      if (OWN_ONCE_EVENTS.test(trigger?.normalized ?? '')) return false;
      return (
        word !== 'when' ||
        /\bwhenever\b|\band at the beginning of\b/i.test(trigger?.normalized ?? '')
      );
    case 'static':
    case 'level':
      // "~ enters with two +1/+1 counters on it", "As ~ enters, ...": once, as it enters.
      return !onlyAsItEnters(sentences);
    default:
      return false;
  }
}

const REMOVE_OWN =
  /\bremove (a|an|one|two|three|four|five|\d+) (?:(\S+) )?counters? from (?:~|this (?:creature|artifact|enchantment|permanent|land))\b/i;

/**
 * How often a cost that removes the card's own counters can be paid, when the card gets those
 * counters only as it enters: "enters with a -1/-1 counter" and "Remove a counter from this
 * creature" is once (Flitterwing Nuisance); three wish counters are three times. Undefined when
 * the card gets them some other way too, and for +1/+1 counters, which the deck's other cards
 * add as well (Barkhide Troll, Monoskelion).
 */
function counterUses(costText: string, recs: EffectRecord[]): number | undefined {
  const m = REMOVE_OWN.exec(costText);
  if (!m) return undefined;
  const per = COUNT_WORDS[m[1]!.toLowerCase()] ?? Number(m[1]);
  const kind = m[2]?.toLowerCase();
  if (kind === '+1/+1') return undefined;
  // "Remove a counter": any kind the card puts on itself.
  const puts = recs.filter(
    (r) =>
      r.verb === 'put-counters' &&
      (kind ? r.counter?.toLowerCase() === kind : isSelfRecord(r) && r.counter !== undefined),
  );
  if (puts.length === 0 || puts.some((r) => r.detail !== 'as-enters')) return undefined;
  let total = 0;
  for (const r of puts) {
    // "A page counter on it for each person who has signed it" is no fixed count.
    if (!plainAmount(r.amount) || typeof r.amount!.value !== 'number') return undefined;
    total += r.amount!.value;
  }
  return Math.floor(total / per);
}

/**
 * "{3}: Put an ice counter on this enchantment. Remove an ice counter from this enchantment: Add
 * {C}": counters the card's own abilities sell for mana, and only those, store mana bought before
 * (Iceberg, Gemstone Array). The mana one counter cost, the least of those prices.
 */
function storedPrice(costText: string, abs: AbilityEffects[]): number | undefined {
  const m = REMOVE_OWN.exec(costText);
  const kind = m?.[2]?.toLowerCase();
  if (!kind || kind === '+1/+1' || kind === '-1/-1') return undefined;
  let price: number | undefined;
  for (const b of abs)
    for (const r of sentencesOf(b).flatMap(recordsIn)) {
      if (r.verb !== 'put-counters' || r.counter?.toLowerCase() !== kind || !isSelfRecord(r))
        continue;
      if (r.detail === 'as-enters') continue;
      const mana = readCost(costOf(b))?.cost.mana;
      const n = typeof r.amount?.value === 'number' ? r.amount.value : undefined;
      if (shapeOf(b) !== 'activated' || typeof mana !== 'number' || !mana || !n) return undefined;
      price = Math.min(price ?? Infinity, mana / n);
    }
  return price;
}

/** A record on the card itself, as printed or by reference. */
function isSelfRecord(r: EffectRecord): boolean {
  const o = objectOf(r);
  return !o || isSelf(o);
}

/** The card's names as its text may print them: whole, and a legend's short name. */
function cardNames(card: LabelCard): string[] {
  return [card.name, ...(card.faces ?? []).map((f) => f.name)]
    .flatMap((n) => (n ? [n, n.split(',')[0]!] : []))
    .filter((n, i, all) => n.length > 2 && all.indexOf(n) === i);
}

/** An instant's or a sorcery's speed, from its type line. */
function spellSpeed(typeLine: string): LabelSpeed | undefined {
  return /\bInstant\b/.test(typeLine)
    ? 'instant'
    : /\bSorcery\b/.test(typeLine)
      ? 'sorcery'
      : undefined;
}

const WHENEVER_DELAYED = /\bwhenever (.+?) this (turn|combat), /i;
/** An event that comes once: one named object's, "one or more" at a time, your attack. */
const ONE_EVENT =
  /^(?:that|this|target|the|it|its|either of those|one or more)\b|^you (?:attack|next)\b/i;

/**
 * "Whenever a creature you control deals combat damage to a player this turn, draw a card": a
 * delayed trigger that does its work on each event, an open number of times (Flitterwing
 * Nuisance). One on an event that comes once ("Whenever that creature deals combat damage to a
 * player this turn", "Whenever you attack this turn") is not.
 */
function perEventRecords(sentences: SentenceEffects[]): Map<EffectRecord, string> {
  const out = new Map<EffectRecord, string>();
  for (const s of sentences) {
    const m = WHENEVER_DELAYED.exec(sentenceText(s));
    if (!m || ONE_EVENT.test(m[1]!)) continue;
    for (const r of recordsIn(s))
      if (hasRider(r, 'delayed')) out.set(r, `whenever ${m[1]} this ${m[2]}`);
  }
  return out;
}

const IN_GRAVEYARD = /^(?:this card|~|this creature) is in your graveyard\b/;
const ONLY_IN_GRAVEYARD = /\bonly if (?:this card|~|this creature) is in your graveyard\b/i;
const ACTIVATE_IF =
  /^(?:activate|any player may activate)\b.*?\bonly if (.+?)(?:,? and only\b.*|, only\b.*)?$/i;

/**
 * "Activate only if this creature's power is 4 or greater": the ability works only while that
 * holds, as an "if" in its text would say. Not where it works from (the graveyard, which
 * `inGraveyard` says) nor when ("only as a sorcery", "only once each turn").
 */
function activateIf(sentences: SentenceEffects[], names: string[]): string[] {
  const out: string[] = [];
  for (const s of sentences)
    for (const n of s.notes ?? []) {
      const t = ACTIVATE_IF.exec(n.text ?? '')?.[1]?.trim();
      if (!t) continue;
      const named = names.reduce((x, name) => x.split(name).join('~'), t);
      if (!IN_GRAVEYARD.test(named)) out.push(`if ${t}`);
    }
  return out;
}

function printedContexts(e: CardEffects, card: LabelCard, rules: CompiledLabelRules): Ctx[] {
  const abs = abilitiesOf(e);
  const names = cardNames(card);
  const ownEnters = abs.some(
    (a) => shapeOf(a) === 'triggered' && /^~ enters\b/.test(triggerOf(a)?.normalized ?? ''),
  );
  const cardRecs = abs.flatMap((a) => sentencesOf(a).flatMap(recordsIn));
  // "When this creature dies, return it to the battlefield transformed": the back face is a
  // second life, and its own harms cost nothing the card had (Loyal Cathar).
  const secondLife = abs.some(
    (a) =>
      faceOf(a) === 0 &&
      /\bdies$/.test(triggerOf(a)?.normalized ?? '') &&
      sentencesOf(a)
        .flatMap(recordsIn)
        .some(
          (r) =>
            verbOf(r) === 'return-from-graveyard' &&
            detailOf(r) === 'transformed' &&
            !!objectOf(r) &&
            isSelf(objectOf(r)!),
        ),
  );
  // Counters the card's own activated abilities remove from it as a cost: its uses.
  const spentKinds = abs.flatMap((b) => {
    if (shapeOf(b) !== 'activated') return [];
    const k = REMOVE_OWN.exec(readCost(costOf(b))?.cost.text ?? '')?.[2]?.toLowerCase();
    return k ? [k] : [];
  });
  const out = abs.map((a, i): Ctx => {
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
    const word2 = abilityWordOf(a) ?? abilityWordOf(head);
    const own = [...(p ? sentencesOf(head) : []), ...sentencesOf(a)];
    const repeatableHere = (): boolean => {
      // A chapter that names two or more chapter numbers runs that many times.
      if (shape === 'chapter') return (chaptersOf(a) ?? chaptersOf(head) ?? []).length > 1;
      if (word2 !== undefined && rules.onceAbilityWords.has(word2)) return false;
      if (spendsSelf(sentencesOf(a), typeLine)) return false;
      // "Choose one that hasn't been chosen": each mode works once.
      if (p && /\bthat hasn't been chosen(?! this turn)/i.test(head.text)) return false;
      // Buyback, retrace, cipher: the one card is cast again and again.
      if (shape === 'spell' && card.keywords.some((k) => rules.castRepeatedly.has(k.toLowerCase())))
        return true;
      // "Whenever you cast a creature spell, Abigale becomes prepared": a copy of the spell face
      // may be cast each time.
      if (
        shape === 'spell' &&
        abs.some(
          (b) =>
            faceOf(b) !== faceOf(a) &&
            sentencesOf(b).some((s) => recordsIn(s).some((r) => verbOf(r) === 'prepare')) &&
            repeatableOf(
              shapeOf(b),
              readCost(costOf(b)),
              triggerWord(e, b),
              triggerOf(b),
              sentencesOf(b),
            ),
        )
      )
        return true;
      // "Return Hanabi Blast to its owner's hand": the same, always. A return on a condition
      // (a reveal, a clash, the life totals) is not promised, so the spell works once.
      if (shape === 'spell' && sentencesOf(a).flatMap(recordsIn).some(returnsItself)) return true;
      // "−8: ..." on a planeswalker that starts with 5: an ultimate, used once if ever.
      const minus = /^[−-]\s?(\d+)$/.exec(cost?.cost.text.trim() ?? '');
      if (minus && Number(minus[1]) > Number(card.loyalty ?? Infinity)) return false;
      if (shape === 'activated' && counterUses(cost?.cost.text ?? '', cardRecs) === 1) return false;
      // "When you play a card exiled with this creature, transform this creature": using what
      // the ability exiles spends the card, so the gain comes once (Voltaic Visionary).
      if (
        sentencesOf(a).some((s) => recordsIn(s).some((r) => verbOf(r) === 'play-from-zone')) &&
        abilitiesOf(e).some(
          (b) =>
            PLAYS_OWN_EXILE.test(triggerOf(b)?.normalized ?? '') &&
            selfSpends(sentencesOf(b).flatMap(recordsIn), typeLine).length > 0,
        )
      )
        return false;
      return repeatableOf(shape, cost, word, trigger, own);
    };
    // A Saga chapter line runs once per chapter it names; a cost that removes counters the card
    // gets only as it enters can be paid as often as they last (three wish counters, three uses).
    const usesHere = (): number | undefined => {
      if (shape === 'chapter') {
        const n = (chaptersOf(a) ?? chaptersOf(head) ?? []).length;
        return n > 1 ? n : undefined;
      }
      if (shape !== 'activated') return undefined;
      const n = counterUses(cost?.cost.text ?? '', cardRecs);
      return n !== undefined && n > 1 ? n : undefined;
    };
    const uses = usesHere();
    const stored = shape === 'activated' ? storedPrice(cost?.cost.text ?? '', abs) : undefined;
    let speed: LabelSpeed | undefined;
    if (shape === 'spell' || shape === 'additionalCost') speed = spellSpeed(typeLine);
    else if (shape === 'activated')
      speed =
        notes.includes('sorcery-speed') || (cost?.cost.parts ?? []).includes('loyalty')
          ? 'sorcery'
          : 'instant';
    else if (shape === 'triggered' && !spellFace && /^~ enters\b/.test(trigger?.normalized ?? ''))
      // A permanent's own enters trigger happens when it can be cast.
      speed = card.keywords.includes('Flash') ? 'instant' : 'sorcery';
    const theirTurn = [...sentencesOf(head), ...(p ? sentencesOf(a) : [])].some((s) =>
      THEIR_TURN.test(sentenceText(s)),
    );
    // "If this card is in your graveyard", "Activate only if ~ is in your graveyard".
    const inGraveyard =
      IN_GRAVEYARD.test(condition?.text ?? '') ||
      sentencesOf(head).some((s) => ONLY_IN_GRAVEYARD.test(sentenceText(s)));
    // A Class starts at level 1 and a leveler at 0: a higher level's ability works only once the
    // caster has paid to reach it.
    const level = levelOf(a) ?? (p ? levelOf(p) : undefined);
    const gated =
      level !== undefined &&
      ((card.layout === 'class' && level > 1) || (card.layout === 'leveler' && level > 0));
    const conditions = [
      ...(condition ? [`if ${condition.text}`] : []),
      ...activateIf([...sentencesOf(head), ...(p ? sentencesOf(a) : [])], names),
    ];
    const perEvent = perEventRecords(sentencesOf(a));
    return {
      ability: i,
      face: faceOf(a),
      names,
      ...(card.keywords.some((k) => /^(?:multi)?kicker$/i.test(k)) ? { kicks: true } : {}),
      shape,
      ...(cost ? { cost } : {}),
      ...(trigger ? { trigger } : {}),
      ...(conditions.length ? { condition: conditions.join('; ') } : {}),
      ...(gated ? { choice: `at level ${level}` } : {}),
      repeatable: repeatableHere(),
      ...(uses !== undefined ? { uses } : {}),
      ...(stored !== undefined ? { stored } : {}),
      ...(speed ? { speed } : {}),
      partial: sentencesOf(a).some(isUnread),
      granted: false,
      once: onceRecords(sentencesOf(a), typeLine),
      // A transforming card's land back face is a land the card became, not one it was played as.
      landSource: /\bLand\b/.test(typeLine) && !(card.layout === 'transform' && faceOf(a) > 0),
      ...(theirTurn ? { theirTurn } : {}),
      ...(shape === 'activated' && notes.includes('any-player') ? { anyPlayer: true } : {}),
      ...(secondLife && faceOf(a) > 0 ? { secondLife: true } : {}),
      ...(spentKinds.length ? { spentKinds } : {}),
      ...(inGraveyard ? { inGraveyard } : {}),
      ...(shapeOf(a) === 'mode' && p ? { mode: true } : {}),
      ...(ownEnters ? { ownEnters } : {}),
      ...(perEvent.size ? { perEvent } : {}),
    };
  });
  // Cards "exiled with ~" come only from the card's own exiles. When those happen once, so does
  // what takes the whole pile ("You may cast cards exiled with Azula") or the one card in it
  // (Nyla's "return target card exiled with Nyla"); one card at a time from a bigger pile repeats
  // (Endless Horizons' Plains).
  const fills = abs.map((a) =>
    sentencesOf(a)
      .flatMap(recordsIn)
      .filter((r) => r.verb === 'exile' && !isSelfRecord(r)),
  );
  out.forEach((c, i) => {
    const uses = sentencesOf(abs[i]!)
      .flatMap(recordsIn)
      .filter((r) => objectOf(r)?.limits.includes('exiled-with-self'));
    if (uses.length === 0 || !c.repeatable || fills[i]!.length > 0) return;
    const linked = uses.map((r) => objectOf(r)?.ref?.at?.ability).filter((x) => x !== undefined);
    const from = linked.length ? linked : fills.flatMap((f, j) => (f.length ? [j] : []));
    if (from.length === 0 || from.some((j) => out[j]!.repeatable)) return;
    const pile = from.flatMap((j) => fills[j]!);
    const oneCard = pile.length === 1 && !pile[0]!.amount && !plural(objectOf(pile[0]!)!);
    const whole = uses.every((r) => plural(objectOf(r)!));
    if (!oneCard && !whole) return;
    c.once = new Set([...(c.once ?? []), ...uses]);
    // Taken whole, the pile is as many cards as its exiles printed: Colfenor's Plans' seven.
    if (whole && pile.every((r) => !r.amount && objectOf(r)!.count))
      c.pile = pile.reduce((n, r) => n + objectCount(objectOf(r)!), 0);
  });
  // A die result row works as often as the ability that rolls the die, from where it does, and
  // for what it costs.
  out.forEach((c, i) => {
    if (!dieRow(sentencesOf(abs[i]!))) return;
    for (let j = i - 1; j >= 0; j--)
      if (!dieRow(sentencesOf(abs[j]!))) {
        const roll = out[j]!;
        c.repeatable = roll.repeatable;
        if (roll.uses !== undefined) c.uses = roll.uses;
        if (roll.inGraveyard) c.inGraveyard = true;
        if (roll.condition) c.condition = [roll.condition, c.condition].filter(Boolean).join('; ');
        if (!c.cost && roll.cost) c.cost = roll.cost;
        if (!c.speed && roll.speed) c.speed = roll.speed;
        break;
      }
  });
  return out;
}

/**
 * A card that gives itself to an opponent as it enters ("When this creature enters, an opponent
 * gains control of it", "~ enters under the control of an opponent of your choice") is that
 * opponent's for its other abilities: their "you" is the opponent, so their sides turn round
 * (Akroan Horse's upkeep tokens are yours). An ability any player may activate keeps "you" as
 * whoever activates it; only the card's controller is the opponent (Xantcha, Sleeper Agent).
 * A trigger on casting the card happens before it enters, and stays yours.
 */
function markGivenAway(e: CardEffects, ctxs: Ctx[]): void {
  const abs = abilitiesOf(e);
  const giving = abs.findIndex((a, i) => {
    const ctx = ctxs[i]!;
    const entering =
      ctx.shape === 'static' ||
      (ctx.shape === 'triggered' && /^~ enters$/.test(ctx.trigger?.normalized ?? ''));
    return (
      entering &&
      !ctx.condition &&
      sentencesOf(a)
        .flatMap(recordsIn)
        .some((r) => {
          const o = objectOf(r);
          return (
            verbOf(r) === 'gain-control' &&
            !!o &&
            isSelf(o) &&
            OPPONENT_WHO.has(whoOf(r) ?? '') &&
            !isOptional(r) &&
            !conditionTexts(r).length &&
            !BRANCH_RIDERS.some((k) => hasRider(r, k))
          );
        })
    );
  });
  if (giving < 0) return;
  const face = faceOf(abs[giving]!);
  abs.forEach((a, i) => {
    const ctx = ctxs[i]!;
    if (i === giving || faceOf(a) !== face) return;
    if (/^you cast ~/.test(ctx.trigger?.normalized ?? '')) return;
    ctx.givenAway = true;
    const head = parentOf(a) !== undefined ? abs[parentOf(a)!]! : a;
    const anyPlayer = [...sentencesOf(head), ...sentencesOf(a)]
      .flatMap(noteKinds)
      .includes('any-player');
    if (!anyPlayer) ctx.flip = true;
  });
}

/** Words that keep an ability to an opponent's turn: "Activate only during an opponent's upkeep". */
const THEIR_TURN =
  /\b(?:only during an opponent's|during each other player's|during each opponent's)\b/i;

interface GrantedFrom {
  /** It is given to an opponent or their object. */
  theirs: boolean;
  /** It is given to tokens each player gets. */
  both?: boolean;
  /** What it is given to (the object, or the token made). */
  receiver?: EffectObject;
  /** The giving record's duration and verb. */
  duration?: string;
  verb: string;
  /** The giving record's conditions, as a label carries them: the grant holds only while they do. */
  conditions?: string[];
  /** It is given to a copy the same ability made, a token if a permanent spell (Nalfeshnee). */
  copied?: boolean;
}

function grantedContext(outer: Ctx, g: GrantedAbility, from: GrantedFrom): Ctx {
  const { theirs, receiver } = from;
  const shape = grantedShape(g);
  const cost = readCost(costOf(g), outer.names);
  const trigger = triggerOf(g);
  const cond = conditionOf(g);
  const notes = sentencesOf(g).flatMap(noteKinds);
  const speed: LabelSpeed | undefined =
    shape === 'activated'
      ? notes.includes('sorcery-speed') || (cost?.cost.parts ?? []).includes('loyalty')
        ? 'sorcery'
        : 'instant'
      : undefined;
  const conditions = [
    outer.condition,
    ...(from.conditions ?? []),
    cond ? `if ${cond.text}` : undefined,
    ...activateIf(sentencesOf(g), outer.names),
  ].filter((x): x is string => !!x);
  // "Create a Spawn token. It has 'Sacrifice this token: Add {C}.'": given to a token the same
  // ability made, as if the token were made with it.
  const made =
    from.verb === 'create-token' ||
    !!from.copied ||
    (receiver !== undefined && objectLimits(receiver).includes('made-here'));
  const grantedRepeatable = () => {
    // Given until end of turn by a one-shot, it works that turn only.
    if (!outer.repeatable && from.duration === 'end-of-turn') return false;
    // Each token a repeatable ability makes brings its own copy, even one that sacrifices itself
    // (Tireless Tracker's Clues).
    if (outer.repeatable && made) return true;
    // Given for good to every permanent of a kind, each holder brings its own too: Mindlash
    // Sliver's "Sacrifice this permanent" works once per Sliver.
    if (outer.repeatable && holderSpent({ granted: true, receiver, cost } as Ctx)) return true;
    if (spendsSelf(sentencesOf(g), '') || (cost?.cost.parts ?? []).some((p) => SELF_SPENT.has(p)))
      return false;
    return repeatableOf(shape, cost, grantedTriggerWord(g), trigger, sentencesOf(g));
  };
  return {
    ability: outer.ability,
    face: outer.face,
    names: outer.names,
    ...(outer.kicks ? { kicks: true } : {}),
    shape,
    ...(cost ? { cost } : {}),
    ...(trigger ? { trigger } : {}),
    ...(conditions.length ? { condition: conditions.join('; ') } : {}),
    ...(outer.choice ? { choice: outer.choice } : {}),
    repeatable: grantedRepeatable(),
    ...(speed ? { speed } : {}),
    partial: outer.partial,
    granted: true,
    once: onceRecords(sentencesOf(g), ''),
    landSource: false,
    ...(g.keyword ? { keyword: g.keyword } : {}),
    ...(outer.both || from.both ? { both: true } : !!outer.flip !== theirs ? { flip: true } : {}),
    ...(made ? { madeToken: true } : {}),
    ...(outer.repeatable && made ? { madeAgain: true } : {}),
    ...(receiver ? { receiver } : {}),
    ...(made && TOKEN_DEATH.test(trigger?.normalized ?? '') ? { tokenDeath: true } : {}),
    ...(THEIR_TURN.test(sentencesOf(g).map(sentenceText).join(' ')) ? { theirTurn: true } : {}),
    ...(outer.mode ? { mode: true } : {}),
  };
}

const UNTIL_LEAVES = /^until (?:~|this \w+) leaves the battlefield$/;
const MOVE_VERBS = new Set(['put-into-hand', 'put-onto-battlefield', 'land-to-battlefield']);
/** Verbs that keep damage from what it would be dealt to: prevented, reduced, or sent elsewhere. */
const SHIELD_VERBS = new Set(['prevent-damage', 'redirect']);
/** An Aura's or Equipment's trigger on the death of what it is on. */
const DIES_ATTACHED = /^(?:enchanted|equipped) creature dies\b/;
const MOVE_BACK = new Set(['return-from-graveyard', 'put-onto-battlefield']);
/**
 * Triggers you control that come at a time when untapped lands still make mana for a main phase:
 * your own cast, your land entering, your attack, the start of your combat or main phase.
 */
const USEFUL_UNTAP_TRIGGER = new RegExp(
  [
    '\\byou cast\\b',
    '\\blands? you control enters?\\b',
    '^(?:~|this creature|equipped creature|enchanted creature) attacks\\b',
    '^you attack\\b',
    '\\bthe beginning of (?:combat on your turn|your (?:precombat |first )?main phase)\\b',
  ].join('|'),
);

/**
 * A repeatable untap that reliably nets mana you can use in your main phase: an activated ability
 * with no delayed part (Arbor Elf, Garruk Wildspeaker's +1), or a trigger you control at a useful
 * time (Bear Umbra's attack). One at your end step, on combat damage, at an upkeep, on a
 * condition, or once is not (Wilderness Reclamation, Nature's Will, Frantic Search).
 */
function reliableUntap(i: Info, ctx: Ctx): boolean {
  if (!labelRepeats(ctx, [i.rec]) || ctx.theirTurn) return false;
  if (hasRider(i.rec, 'delayed') || conditionTexts(i.rec).length || ctx.condition) return false;
  const trigger = ctx.trigger?.normalized;
  return trigger ? USEFUL_UNTAP_TRIGGER.test(trigger) : !!ctx.cost;
}

/**
 * Triggers whose mana you can spend in your main phase: on casting, on a permanent entering, on
 * tapping for mana, at the start of your main phase. Mana an attack, an upkeep, or combat damage
 * adds empties before then (firebending's "lasts until end of combat").
 */
const USEFUL_MANA_TRIGGER = new RegExp(
  [
    '\\bcasts?\\b',
    '\\benters?\\b',
    '\\bfor (?:mana|\\{)',
    '\\bcauses you to add\\b',
    '\\bthe beginning of [^,]*\\bmain phases?\\b',
  ].join('|'),
);

/** A trigger on an attack, a block, or combat damage: it comes only when a creature fights. */
const COMBAT_MANA_TRIGGER = /\battacks?\b|\bblocks?\b|\bbecomes blocked\b|\bcombat damage\b/;

/**
 * Mana with no trigger, a trigger at a useful time, or kept as steps end (Karn, Legacy Reforged).
 * Mana an attack or combat damage brings is a burst each time the creature fights, even when it
 * lasts the turn (Kessig Naturalist), and a Saga's chapters add it on a few turns only.
 */
function usefulMana(i: Info, ctx: Ctx): boolean {
  if (ctx.shape === 'chapter') return false;
  const trigger = ctx.trigger?.normalized;
  if (trigger && COMBAT_MANA_TRIGGER.test(trigger)) return false;
  return !trigger || USEFUL_MANA_TRIGGER.test(trigger) || hasRider(i.rec, 'mana-persists');
}

/** A trigger on a permanent becoming a target: what a ward-like counter keeps safe. */
const WARD_TRIGGER = /^(.+?) becomes? the target of (?:a|an) (?:spell|ability)\b/;
const WARD_KINDS = 'creature|permanent|artifact|enchantment|land|planeswalker';

/**
 * The permanent a ward-like trigger names, as an object: "this creature", "enchanted creature",
 * "a Sliver creature you control", "you or another permanent you control". None for "you" alone
 * (Amulet of Safekeeping), which keeps the player safe.
 */
function wardSubject(trigger: string): EffectObject | undefined {
  const who = WARD_TRIGGER.exec(trigger)?.[1];
  if (!who) return undefined;
  if (new RegExp(`^(?:~|this (?:${WARD_KINDS}))$`).test(who))
    return { kind: 'self', whose: 'yours', select: 'self', limits: [], text: who };
  const on = new RegExp(`^(?:enchanted|equipped) (${WARD_KINDS})$`).exec(who);
  if (on) return { kind: on[1]!, whose: 'any', select: 'attached', limits: [], text: who };
  const m = new RegExp(
    `^(?:you or )?(another|an?) (?:([A-Z][a-z]+) )?(${WARD_KINDS}) you control$`,
  ).exec(who);
  if (!m) return undefined;
  const limits = [...(m[1] === 'another' ? ['another'] : []), ...(m[2] ? [`subtype:${m[2]}`] : [])];
  return { kind: m[3]!, whose: 'yours', select: 'each', limits, text: who };
}

/** A condition naming damage about to be dealt: "a source of your choice would deal damage to you". */
const REPLACED_DAMAGE = /\bwould deal\b.*\bdamage\b|\bdamage would be dealt\b/;

/** An amount read from the card's own power or toughness. */
function selfStat(rec: EffectRecord): boolean {
  const a = amountOf(rec);
  return /^(?:power|toughness)$/.test(a?.stat ?? '') && !!a?.of && objectSelect(a.of) === 'self';
}

/** A token's own trigger on dying or leaving: "When this token dies, it deals 1 damage to any target." */
const TOKEN_DEATH =
  /^(?:~|this (?:creature|token|artifact|permanent)) (?:dies|leaves the battlefield|is put into (?:a|your) graveyard)\b/;

/** A keyword's ability: one of the card's own, read from the grammar's keyword table. */
function keywordContext(outer: Ctx, k: KeywordAbility, card: LabelCard): Ctx {
  const shape = grantedShape(k);
  const cost = readCost(costOf(k));
  const trigger = triggerOf(k);
  const notes = sentencesOf(k).flatMap(noteKinds);
  const speed: LabelSpeed | undefined =
    shape === 'activated'
      ? notes.includes('sorcery-speed')
        ? 'sorcery'
        : 'instant'
      : shape === 'triggered' && /^~ enters\b/.test(trigger?.normalized ?? '')
        ? card.keywords.includes('Flash')
          ? 'instant'
          : 'sorcery'
        : // A keyword that adds to the spell as it resolves (awaken) has the spell's speed.
          shape === 'spell' || shape === 'additionalCost'
          ? spellSpeed(faceTypeLine(card, outer.face))
          : undefined;
  return {
    ability: outer.ability,
    face: outer.face,
    names: outer.names,
    ...(outer.kicks ? { kicks: true } : {}),
    shape,
    ...(cost ? { cost } : {}),
    ...(trigger ? { trigger } : {}),
    repeatable:
      !spendsSelf(sentencesOf(k), '') &&
      repeatableOf(shape, cost, grantedTriggerWord(k), trigger, sentencesOf(k)),
    ...(speed ? { speed } : {}),
    partial: sentencesOf(k).some(isUnread),
    granted: false,
    once: onceRecords(sentencesOf(k), ''),
    landSource: outer.landSource,
    keyword: keywordOf(k),
    ...(outer.choice ? { choice: outer.choice } : {}),
  };
}

/** The detail of a create-token record read from "incubate N": N is the token's counters. */
const INCUBATE = 'incubate';

/** The tokens a record makes, as an object later words can point back at ("exile them"). */
function tokenObject(rec: EffectRecord): EffectObject | undefined {
  const t = tokenOf(rec);
  if (!t) return undefined;
  const who = whoOf(rec);
  // "Investigate twice": the record's amount times the tokens each time. In "create two Blood
  // tokens" the amount is the count itself.
  // "Incubate 3" makes one token with three counters.
  const times = detailOf(rec) === INCUBATE ? 1 : amountValue(amountOf(rec));
  const each = amountValue(t.count);
  const count =
    typeof times === 'number' && typeof each === 'number' && times > 1 && times !== each
      ? { value: times * each }
      : t.count;
  return {
    kind: 'token',
    types: t.types.length ? t.types : ['token'],
    whose: !who || who === 'you' ? 'yours' : OPPONENT_WHO.has(who) ? 'opponent' : 'any',
    select: 'each',
    count,
    // Marks a token this ability made: removing it again is no answer and no outlet.
    limits: ['made-here'],
    text: t.text,
  };
}

/** What the card says elsewhere about the permanent an Aura or Equipment is attached to. */
interface AttachedView {
  whose?: 'yours' | 'opponent';
  /** From the enchant line ("Enchant artifact or enchantment"): the types "enchanted permanent" may be. */
  types?: string[];
  limits?: string[];
  /** The card takes control of it: what it then does to it helps its new controller. */
  stolen?: true;
}

/** Counters the card puts on one object at a time, by kind: what "each permanent with a doom counter" is. */
interface Mark {
  side?: LabelSide;
  limits: string[];
}

interface InfoOptions {
  prefix?: number[];
  /** In a quoted ability, what it is given to. */
  receiver?: EffectObject;
  names?: string[];
  /** The ability's trigger, as read ("enchanted creature deals damage to a creature"). */
  trigger?: string;
  attached?: AttachedView;
  marks?: Map<string, Mark>;
  /** Overload: "target" in the text reads "each". */
  overload?: boolean;
  rules?: CompiledLabelRules;
  /** The subtypes of the tokens the card makes, lower case. */
  tokenTypes?: Set<string>;
  /** The object as printed of a record in another ability, for a reference to it. */
  objectAt?: (at: RefAt) => EffectObject | undefined;
  /** That record itself. */
  recordAt?: (at: RefAt) => EffectRecord | undefined;
}

/** The subtypes of every token the card's own records make. */
function madeTokenTypes(e: CardEffects): Set<string> {
  const out = new Set<string>();
  for (const a of abilitiesOf(e))
    for (const s of sentencesOf(a))
      for (const r of recordsIn(s))
        for (const t of tokenOf(r)?.subtypes ?? []) out.add(t.toLowerCase());
  return out;
}

/**
 * Tokens the card itself makes: "exile those tokens" after "create a token that's a copy"
 * (Mirror Match), or "exile all Serf tokens" on a card that makes Serfs (Sengir Autocrat).
 * Taking them away again is no answer.
 */
function ownTokens(
  rec: EffectRecord,
  o: EffectObject,
  makes: boolean,
  types: Set<string>,
): boolean {
  const lim = objectLimits(o);
  if (!TAKE_AWAY.has(verbOf(rec)) && verbOf(rec) !== 'bounce') return false;
  if (!lim.includes('token') || lim.includes('made-here') || objectWhose(o) === 'opponent')
    return false;
  if (objectSelect(o) !== 'each' && objectSelect(o) !== 'referenced') return false;
  if (makes && objectSelect(o) === 'referenced' && objectRef(o)?.rule === 'unresolved') return true;
  const subs = lim.filter((l) => l.startsWith('subtype:')).flatMap((l) => l.slice(8).split('|'));
  return subs.length > 0 && subs.every((t) => types.has(t.toLowerCase()));
}

const ATTACHED_WORDS =
  /\b(?:enchanted|equipped) (?:creature|permanent|artifact|land|planeswalker)\b/;
const UNATTACHED = /^~ becomes unattached from a permanent\b/;
/** The card or what it is on, as a trigger names it ("~", "this creature", "enchanted creature"). */
const HOLDER_WORDS = new RegExp(`~|\\bthis creature\\b|${ATTACHED_WORDS.source}`, 'g');
/** Another object named in a trigger: "a creature", "blocked by a Vampire", "deals damage to target". */
const OTHER_OBJECT =
  /\b(?:creature|permanent|artifact|land|planeswalker)s?\b|\bblocks? (?:a|an|another)\b|\bblocked by\b|\bdamage to (?:a|an|another|target)\b|\bdealt damage by\b|\bfights?\b/;
const namesAnother = (trigger: string): boolean =>
  OTHER_OBJECT.test(trigger.replace(UNATTACHED, '').replace(HOLDER_WORDS, ''));

/** A trigger that names the attached permanent and no other object: "it" and "that creature" are that permanent. */
function triggerIsAttached(trigger: string): boolean {
  return (ATTACHED_WORDS.test(trigger) || UNATTACHED.test(trigger)) && !namesAnother(trigger);
}

function withView(o: EffectObject, v: AttachedView): EffectObject {
  return {
    ...o,
    ...(v.whose && objectWhose(o) === 'any' ? { whose: v.whose } : {}),
    ...(v.types && objectKind(o) === 'permanent' ? { types: v.types } : {}),
    ...(v.limits ? { limits: [...objectLimits(o), ...v.limits] } : {}),
  };
}

/** A pump of power alone ("+4/+0"): it keeps nothing alive. */
const POWER_ONLY = /^\+(?:\d+|X|\*)\/\+?0$/;

const PERMANENT_TYPES = new Set([
  'artifact',
  'creature',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
]);

const COLOR_CONDITION =
  /^if (?:it's|it is|that creature is|that permanent is|that spell is) (white|blue|black|red|green)(?: or (white|blue|black|red|green))?$/i;

/** Verbs whose object is an opponent's even after a help: a steal, a goad. */
const AIMED_AT_THEIRS = new Set(['gain-control', 'goad']);
/** What an Aura does to the creatures its creature fights: it fights for that creature. */
const COMBAT_REMOVAL = new Set(['destroy', 'exile', 'damage', 'bounce', 'tuck']);

/** Two objects a reference could join: the same kind, or one says no kind ("it", "that permanent"). */
const GENERIC_KINDS = new Set(['object', 'card', 'permanent']);
const sameKind = (a: EffectObject, b: EffectObject): boolean =>
  objectKind(a) === objectKind(b) ||
  GENERIC_KINDS.has(objectKind(a)) ||
  GENERIC_KINDS.has(objectKind(b)) ||
  objectTypes(a).some((t) => objectTypes(b).includes(t));

/**
 * A trigger on the card's own block or being blocked, or on a creature attacking you ("a
 * creature attacks you or a planeswalker you control"): the other creature is an opponent's.
 */
const COMBAT_FOE =
  /^(?:~|this creature) (?:becomes blocked by|blocks) (?:a|an|one or more) (?:[a-z]+ )?creatures?$|^(?:a|an) (?:[a-z]+ )?creature blocks (?:~|this creature)$|^(?:a|an|one or more) (?:[a-z]+ )?creatures? (?:with(?:out)? [a-z]+ )?attacks? you(?: or (?:a|another) planeswalker you control)?$/;

/** A record that helps its object: a harm later on the same object is a drawback, not an answer. */
function helps(rec: EffectRecord, rules: CompiledLabelRules): boolean {
  const v = verbOf(rec);
  if (!rules.helpVerbs.has(v)) return false;
  if (v === 'put-counters') return counterOf(rec) === '+1/+1';
  if (v === 'return-from-graveyard') return toOf(rec) === 'battlefield';
  return true;
}

/** "Each creature that player controls", "that player or that planeswalker's controller". */
const THAT_PLAYERS = /\bthat player(?: or that planeswalker's controller)? controls$/i;

/** Whether the last player the ability named is one the caster picks ("target player"). */
function pickedBefore(out: Info[]): boolean {
  for (let i = out.length - 1; i >= 0; i--) {
    const x = out[i]!;
    if (x.picked) return true;
    const o = objectOf(x.rec);
    if (o && objectSelect(o) === 'target' && /^target player\b/i.test(o.text)) return true;
    const w = whoOf(x.rec);
    if (w && w !== 'you' && !REFERENCED_WHO.has(w)) return false;
    if (o && isPlayerObject(o)) return false;
  }
  return false;
}

/**
 * The records of a list of sentences in order, objects resolved against those
 * before. In a quoted ability, "this creature" is what the ability is given to.
 */
function infosOf(sentences: SentenceEffects[], opts: InfoOptions = {}): Info[] {
  const { prefix = [], receiver, names = [], trigger = '', attached, marks, rules } = opts;
  const tokenTypes = opts.tokenTypes ?? new Set<string>();
  const makes = sentences.some((s) => /\bcreates?\b/i.test(sentenceText(s)));
  const out: Info[] = [];
  const earlier: EffectObject[] = [];
  const attachedTrigger = attached !== undefined && triggerIsAttached(trigger);
  // "When the creature put onto the battlefield with this enchantment dies, exile it."
  const ownTrigger = /\b(?:put|returned) onto the battlefield with ~/.test(trigger);
  sentences.forEach((s, si) => {
    // The effect layer writes both "this creature" and the card's own name as "~"; only
    // the name still means the card that gives the ability.
    const named = names.some((n) => sentenceText(s).includes(n));
    const resolve = (raw: EffectObject, rec?: EffectRecord) => {
      if (receiver && isSelf(raw) && !named)
        // Marked, so rules can still tell "this creature" from another object.
        return { ...receiver, limits: [...objectLimits(receiver), 'holder'], text: raw.text };
      let o = raw;
      if (opts.overload && objectSelect(o) === 'target') {
        const { count: _c, upTo: _u, ...rest } = o;
        o = { ...rest, select: 'each' };
      }
      const ref = objectRef(o)?.rule;
      if (attached && objectSelect(o) === 'attached') o = withView(o, attached);
      else if (
        attached &&
        attachedTrigger &&
        (ref === 'trigger' || ref === 'unresolved') &&
        !/^(?:the other|another)\b/i.test(o.text)
      )
        o = withView(o, attached);
      // "As long as enchanted permanent is a creature, it has base power and toughness 1/1."
      else if (
        attached &&
        ref === 'condition' &&
        rec &&
        conditionTexts(rec).some((t) => ATTACHED_WORDS.test(t))
      )
        o = withView(o, attached);
      else if (ownTrigger && ref === 'trigger' && objectWhose(o) === 'any')
        o = { ...o, whose: 'yours' };
      if (rec && ownTokens(rec, o, makes, tokenTypes))
        o = { ...o, limits: [...objectLimits(o), 'made-here'] };
      // The reference step names the record a reference points at: what that record acted on
      // or made gives its count, owner, and limits.
      const from = objectRef(o)?.at;
      if (objectSelect(o) === 'referenced' && from && from.ability === undefined) {
        const there = out.find(
          (x) =>
            x.path[prefix.length] === from.sentence && x.path[prefix.length + 1] === from.effect,
        );
        // A target named only in the amount ("equal to target creature's power") counts too.
        const of = there?.rec.amount?.of;
        const objects = there
          ? [
              there.object,
              there.other,
              tokenObject(there.rec),
              !there.object && of && objectSelect(of) === 'target' ? of : undefined,
            ].filter((x): x is EffectObject => !!x && !isPlayerObject(x))
          : [];
        const found = resolvedObject(o, objects);
        // "... onto the battlefield under their control. Goad it": a permanent of theirs now.
        if (objectSelect(found) !== 'referenced')
          return there && givesControl(there.rec) && objectWhose(o) !== 'any'
            ? { ...found, kind: o.kind, whose: o.whose }
            : found;
        // "Destroy that creature. Otherwise, it gets +3/+3": a reference to a reference is
        // whose that one was found to be (Paroxysm's enchanted creature).
        const chained = objects.find(
          (x) => objectSelect(x) === 'referenced' && objectWhose(x) !== 'any' && sameKind(x, o),
        );
        if (chained && objectWhose(o) === 'any') o = { ...o, whose: chained.whose };
      }
      // "Choose target creature you control and target creature an opponent controls. Put a
      // +1/+1 counter on the creature you control": a reference that says whose it is takes the
      // last object on that side, not the last one named.
      const whose = objectWhose(o);
      if (objectSelect(o) === 'referenced' && whose !== 'any') {
        const mine = resolvedObject(
          o,
          earlier.filter((x) => objectWhose(x) === whose),
        );
        if (objectSelect(mine) !== 'referenced') return mine;
        // "If you cast a creature spell this way, it gains haste": the condition says whose.
        if (ref === 'condition') return { ...resolvedObject(o, earlier), whose: o.whose };
      }
      // "Addendum —... put a +1/+1 counter on each of those creatures": a reference to a record
      // of another ability (Unbreakable Formation's "Creatures you control").
      const at = objectRef(o)?.at;
      if (objectSelect(o) === 'referenced' && at?.ability !== undefined && opts.objectAt) {
        const there = opts.objectAt(at);
        if (there && objectSelect(there) !== 'referenced' && objectKind(there) === objectKind(o))
          return resolvedObject(o, [there]);
        // Never this ability's own records: The Spot's "return the exiled cards" is not the
        // card it put on its library first.
        return resolvedObject(o, []);
      }
      return resolvedObject(o, earlier);
    };
    recordsIn(s).forEach((rec, ri) => {
      const o = objectOf(rec);
      const src = sourceOf(rec);
      const oth = otherOf(rec);
      const info: Info = { rec, path: [...prefix, si, ri] };
      if (o) info.object = resolve(o, rec);
      // "When enchanted creature dies, return that card to the battlefield": the creature the
      // Aura or Equipment was on comes back, as a quoted "When this creature dies" would.
      if (
        info.object &&
        attached &&
        !attached.stolen &&
        DIES_ATTACHED.test(trigger) &&
        objectRef(o!)?.rule === 'trigger' &&
        (toOf(rec) ?? 'battlefield') === 'battlefield' &&
        MOVE_BACK.has(verbOf(rec))
      )
        info.object = { ...info.object, limits: [...objectLimits(info.object), 'holder'] };
      // "Whenever this creature becomes the target of a spell an opponent controls, counter that
      // spell": ward in other words, acting on the permanent it keeps safe.
      const kept =
        verbOf(rec) === 'counter' && o && objectRef(o)?.rule === 'trigger'
          ? wardSubject(trigger)
          : undefined;
      if (kept) info.object = resolve(kept, rec);
      // "Tap target permanent. If it's an artifact, destroy it": the destroy acts on an artifact.
      const narrow = conditionTexts(rec)
        .map((c) =>
          /^if it's an? (artifact|creature|enchantment|land|planeswalker|battle)$/i.exec(c),
        )
        .find(Boolean);
      if (narrow && o && info.object && objectSelect(o) === 'referenced') {
        info.object = withView(info.object, { types: [narrow[1]!.toLowerCase()] });
        info.asLimits = [...(info.asLimits ?? []), narrow[0]];
      }
      // "Destroy target permanent if it's red", "If that creature is black or red, destroy it":
      // only an object of those colors. So for a help to a permanent: "put a +1/+1 counter on
      // equipped creature if it's white" grows only a white creature (Ring of Thune).
      const colorText = conditionTexts(rec)
        .map((c) => COLOR_CONDITION.exec(c))
        .find(Boolean);
      const colors = colorText
        ?.slice(1)
        .filter((c): c is string => !!c)
        .map((c) => COLOR_LETTER[c.toLowerCase()]!);
      if (
        colors &&
        o &&
        info.object &&
        ((rules?.harmVerbs.has(verbOf(rec)) &&
          ['referenced', 'target'].includes(objectSelect(o))) ||
          (['referenced', 'target', 'attached'].includes(objectSelect(o)) &&
            !/^(?:card|spell|ability)/.test(objectKind(info.object))))
      ) {
        info.object = withView(info.object, { limits: [`color:${colors.join('|')}`] });
        info.asLimits = [...(info.asLimits ?? []), colorText![0]];
      }
      // "Counter target ability from an artifact or enchantment source. If a permanent's ability
      // is countered this way, destroy that permanent": the permanent is that source, not the
      // ability.
      if (
        o &&
        objectSelect(o) === 'referenced' &&
        conditionTexts(rec).some((c) => /^if a permanent's ability is countered this way$/i.test(c))
      ) {
        const countered = [...out].reverse().find((x) => verbOf(x.rec) === 'counter')?.object;
        const types = (countered ? objectLimits(countered) : [])
          .map((l) => /^source:(.+)$/.exec(l)?.[1])
          .find(Boolean)
          ?.split(/,? or |, /)
          .filter((t) => PERMANENT_TYPES.has(t));
        info.object = types?.length ? withView(o, { types }) : o;
      }
      if (src) info.source = resolve(src);
      // "The next time target creature would deal damage this turn, prevent that damage."
      const hit = conditionEvents(rec).find((e) => e.event === 'damage');
      const by = hit?.by;
      if (!src && by && verbOf(rec) === 'prevent-damage') info.source = resolve(by);
      // "If a source would deal damage to a creature you control, prevent 1 of that damage": what
      // the damage would be dealt to is what is kept safe. An event's "a creature" is any of them.
      if (!o && hit?.object && SHIELD_VERBS.has(verbOf(rec)) && !isPlayerObject(hit.object)) {
        const on = resolve(hit.object, rec);
        info.object = objectSelect(on) === 'chosen' ? { ...on, select: 'each' } : on;
      }
      if (oth) info.other = resolve(oth);
      // "Choose target creature you control and target creature you don't control. Then those
      // creatures fight each other": the two creatures chosen.
      if (o && !oth && verbOf(rec) === 'fight' && objectSelect(o) === 'referenced') {
        const pair = fightPair(out);
        if (pair) [info.object, info.other] = pair;
      }
      // "Choose target creature you control and target creature an opponent controls. Each of
      // those creatures deals damage equal to its toughness to the other": a fight.
      if (src && o && /^each of those creatures$/i.test(src.text) && /^the other$/i.test(o.text)) {
        const pair = fightPair(out);
        if (pair) {
          const mineFirst = objectWhose(pair[1]) !== 'yours';
          [info.source, info.object] = mineFirst ? pair : [pair[1], pair[0]];
          info.mutual = true;
        }
      }
      const owner = whoRefObject(rec);
      const ownerAt = owner ? objectRef(owner)?.at : undefined;
      const ownerRec = ownerAt?.ability !== undefined ? opts.recordAt?.(ownerAt) : undefined;
      const ownerThere = ownerRec ? objectOf(ownerRec) : undefined;
      if (owner && objectSelect(owner) !== 'referenced') info.owner = resolve(owner);
      // "Exile target creature, then roll a d20. 1—9 | Its controller creates a 4/4 Ox": a die
      // row's "its controller" is the controller of what the rolling ability acted on, as that
      // record aimed it.
      else if (ownerRec && ownerThere && objectSelect(ownerThere) !== 'referenced') {
        info.owner = ownerThere;
        info.ownerAim = rules?.harmVerbs.has(verbOf(ownerRec)) ? 'harm' : 'help';
      }
      // "Whenever this creature becomes blocked by a creature, that creature's controller draws a
      // card": the card's foe in combat is an opponent's (Nessian Boar).
      else if (owner && objectRef(owner)?.rule === 'trigger' && COMBAT_FOE.test(trigger))
        info.owner = { ...owner, whose: 'opponent' };
      // "If a source would deal damage to this creature, prevent that damage. The source's
      // controller draws cards": a source the replacement watches for may be anyone's.
      else if (
        owner &&
        objectRef(owner)?.rule === 'condition' &&
        objectWhose(owner) === 'any' &&
        !isPlayerObject(owner) &&
        conditionEvents(rec).length
      )
        info.side = 'both';
      // "When enchanted creature blocks, destroy it", "Whenever a creature attacks, ~ deals 1
      // damage to it": the harm finds only a creature in that combat role.
      const role = combatRole(trigger);
      if (
        role &&
        o &&
        objectRef(o)?.rule === 'trigger' &&
        info.object &&
        !isSelf(info.object) &&
        !isPlayerObject(info.object) &&
        rules?.harmVerbs.has(verbOf(rec)) &&
        !objectLimits(info.object).some((l) => /^(?:attacking|blocking)/.test(l))
      )
        info.object = { ...info.object, limits: [...objectLimits(info.object), role] };
      // "Target player reveals ... That player discards that card", "each creature target player
      // controls", "target player or planeswalker and each creature that player ... controls":
      // the caster picks the player, so what they act on or control goes to the label's aim.
      const picked =
        whoOf(rec) === 'target-player' || (whoOf(rec) === 'that-player' && pickedBefore(out));
      if (picked) info.picked = true;
      if (
        info.object &&
        !isPlayerObject(info.object) &&
        objectSelect(info.object) !== 'target' &&
        objectWhose(info.object) === 'any' &&
        !objectLimits(info.object).includes('target-player') &&
        (picked || (THAT_PLAYERS.test(info.object.text) && pickedBefore(out)))
      )
        info.object = { ...info.object, limits: [...objectLimits(info.object), 'target-player'] };
      const killed = killedBefore(rec, out);
      if (killed) {
        info.object = { ...killed, text: info.object?.text ?? killed.text };
        info.killsInstead = true;
      }
      if (o && info.object) {
        const limits = objectLimits(info.object);
        // "Exile each permanent with the most votes": the one the vote chose.
        const vote = limits.includes('most-votes')
          ? [...out].reverse().find((x) => verbOf(x.rec) === 'vote' && x.object)
          : undefined;
        if (vote) {
          const { count: _c, upTo: _u, ...one } = vote.object!;
          info.object = {
            ...one,
            select: 'chosen',
            limits: [...objectLimits(one), ...limits],
            text: info.object.text,
          };
        }
        const mark = limits
          .map((l) => /^counter:(.+)$/.exec(l)?.[1])
          .map((k) => (k ? marks?.get(k) : undefined))
          .find((m) => m !== undefined);
        if (mark && rules?.harmVerbs.has(verbOf(rec)) && objectSelect(info.object) === 'each') {
          info.object = {
            ...info.object,
            select: 'chosen',
            limits: [...limits, ...mark.limits],
          };
          info.scope = 'several';
          if (mark.side) info.side = mark.side;
        }
        // "That creature gains haste ... Exile it at the next end step": your own creature.
        // A steal or a goad after a pump ("untap target creature and gain control of it",
        // "put a +1/+1 counter on target creature and goad it") is aimed at an opponent's.
        // A sacrifice is yours already; it still undoes the help ("Sacrifice the creature").
        const whose = objectWhose(info.object);
        if (
          rules &&
          (rules.harmVerbs.has(verbOf(rec)) || verbOf(rec) === 'sacrifice') &&
          !AIMED_AT_THEIRS.has(verbOf(rec)) &&
          objectSelect(o) === 'referenced' &&
          (whose === 'any' || whose === 'yours') &&
          !out.some((x) => AIMED_AT_THEIRS.has(verbOf(x.rec)))
        ) {
          const at = objectRef(o)?.at;
          const n = prefix.length;
          const from =
            at && at.ability === undefined
              ? out.find((x) => x.path[n] === at.sentence && x.path[n + 1] === at.effect)
              : !at
                ? [...out]
                    .reverse()
                    .find(
                      (x) =>
                        x.object &&
                        !isPlayerObject(x.object) &&
                        !isSelf(x.object) &&
                        sameKind(x.object, o),
                    )
                : undefined;
          // "Gets +2/+2 as long as it's a Vampire. Otherwise, it gets -2/-2": one or the other.
          // "Gets +2/+0 ... deals 2 damage to that creature", "+4/+0 ... destroy that creature
          // at the beginning of the next end step": more power keeps nothing alive, so the harm
          // is meant, unless the ability helps it otherwise too (Berserk's trample).
          const powerOnly =
            !!from &&
            out
              .filter((x) => x.object && !isPlayerObject(x.object) && !isSelf(x.object))
              .filter((x) => helps(x.rec, rules))
              .every((x) => verbOf(x.rec) === 'pump' && POWER_ONLY.test(statsOf(x.rec) ?? '')) &&
            verbOf(from.rec) === 'pump' &&
            POWER_ONLY.test(statsOf(from.rec) ?? '');
          if (
            from &&
            helps(from.rec, rules) &&
            !powerOnly &&
            !conditionTexts(from.rec).length &&
            !hasRider(rec, 'otherwise')
          ) {
            if (whose === 'any' && rules.harmVerbs.has(verbOf(rec)))
              info.object = { ...info.object, whose: 'yours' };
            // Tokens the ability made for the turn are no loss (encore, Kiki-style copies), nor
            // is a card it put onto the battlefield until the next end step: that is how it
            // comes (Shallow Grave, Sneak Attack). "The rest" are the cards it did not help.
            const forTheTurn =
              hasRider(rec, 'delayed') &&
              out.some(
                (x) =>
                  (verbOf(x.rec) === 'put-onto-battlefield' ||
                    (verbOf(x.rec) === 'return-from-graveyard' && toOf(x.rec) === 'battlefield')) &&
                  (x === from || pointsThrough(from.rec, x, out)),
              );
            info.undone =
              !forTheTurn &&
              !out.some((x) => MAKES_TOKENS.has(verbOf(x.rec))) &&
              !/^the rest\b/i.test(o.text);
          }
        }
        // "Whenever you cast a noncreature spell, counter that spell": the spell is yours; one
        // an opponent casts is theirs to lose, whatever else the trigger names (a copy is yours).
        const caster = /^(you|an? opponent) casts?\b/.exec(trigger)?.[1];
        if (
          caster &&
          (caster === 'you' || rules?.harmVerbs.has(verbOf(rec))) &&
          objectSelect(o) === 'referenced' &&
          objectRef(o)?.rule === 'trigger' &&
          objectKind(info.object) === 'spell'
        )
          info.object = { ...info.object, whose: caster === 'you' ? 'yours' : 'opponent' };
        // "You may cast that card ... it gains haste": a card you cast is yours.
        if (
          objectSelect(o) === 'referenced' &&
          objectWhose(info.object) !== 'yours' &&
          castByYou(out, objectRef(o)?.at, prefix.length)
        )
          info.object = { ...info.object, whose: 'yours' };
        // "Gain control of target land that player controls. Untap it": yours for good once
        // taken. A steal for the turn keeps its untap and haste as its own (Act of Treason).
        if (
          objectSelect(o) === 'referenced' &&
          objectWhose(info.object) !== 'yours' &&
          verbOf(rec) !== 'gain-control'
        ) {
          const at = objectRef(o)?.at;
          const there =
            at && at.ability === undefined
              ? out.find(
                  (x) =>
                    x.path[prefix.length] === at.sentence &&
                    x.path[prefix.length + 1] === at.effect,
                )
              : undefined;
          if (
            there &&
            verbOf(there.rec) === 'gain-control' &&
            (!whoOf(there.rec) || whoOf(there.rec) === 'you') &&
            there.rec.duration?.kind === 'lasting'
          )
            info.object = { ...info.object, whose: 'yours' };
        }
        // A creature an Aura takes is yours: what the Aura then does to it helps you.
        if (
          attached?.stolen &&
          objectSelect(info.object) === 'attached' &&
          verbOf(rec) !== 'gain-control'
        )
          info.object = { ...info.object, whose: 'yours' };
      }
      out.push(info);
      // What a shield keeps safe is the event's object, not one the record names for later words.
      for (const x of [o ? info.object : undefined, info.other, tokenObject(rec)])
        if (x && !isPlayerObject(x)) earlier.push(x);
    });
  });
  return out;
}

/**
 * The combat role of a trigger's subject, when that is not the card itself and the trigger names
 * no other creature: "enchanted creature blocks" is `blocking`, "a creature without flying
 * attacks you" `attacking`. In "blocks or becomes blocked by a creature" or "blocks a creature",
 * "that creature" may be the other one.
 */
function combatRole(trigger: string): string | undefined {
  const m =
    /^(.+?) (attacks or blocks|attacks|blocks)(?: (?:~|this \w+|you|you or a planeswalker you control))?$/.exec(
      trigger,
    );
  if (!m || /~|\bthis \w+/.test(m[1]!)) return undefined;
  return { 'attacks or blocks': 'attacking|blocking', attacks: 'attacking', blocks: 'blocking' }[
    m[2]!
  ];
}

/** Verbs that can make a creature die, so a replacement "exile it instead" exiles it. */
const KILL_VERBS = new Set(['destroy', 'damage', 'shrink', 'put-counters', 'pump', 'set-stats']);

/**
 * What an "exile it instead" replacement exiles when the same ability kills first: the object
 * the dying refers back to ("If that creature would die this turn": Bleed Dry), or for any
 * creature dying ("If a creature would die this turn": Flaying Tendrils) the last one it harms.
 */
function killedBefore(rec: EffectRecord, before: Info[]): EffectObject | undefined {
  if (verbOf(rec) !== 'exile' || !hasRider(rec, 'instead')) return undefined;
  const dies = conditionEvents(rec).find((e) => e.event === 'dies')?.object;
  if (!dies) return undefined;
  const kills = before.filter(
    (x) =>
      KILL_VERBS.has(verbOf(x.rec)) &&
      x.object &&
      !isPlayerObject(x.object) &&
      !isSelf(x.object) &&
      objectTypes(x.object).some((t) => t === 'creature' || t === 'permanent'),
  );
  if (objectSelect(dies) !== 'referenced') return kills[kills.length - 1]?.object;
  const at = objectRef(dies)?.at;
  if (!at || at.ability !== undefined) return undefined;
  return kills.find((x) => {
    const [s, e] = x.path.slice(-2);
    return s === at.sentence && e === at.effect;
  })?.object;
}

/** The two creatures "those creatures fight each other" names: the last two targeted or chosen. */
function fightPair(before: Info[]): [EffectObject, EffectObject] | undefined {
  const picked = before
    .filter((x) => {
      const raw = objectOf(x.rec);
      return (
        raw &&
        x.object &&
        ['target', 'chosen'].includes(objectSelect(raw)) &&
        objectTypes(x.object).includes('creature')
      );
    })
    .map((x) => x.object!);
  if (picked.length >= 2) return [picked[picked.length - 2]!, picked[picked.length - 1]!];
  // "Choose two target creatures": one object, two of them.
  const only = picked[0];
  if (only && objectCount(only) >= 2) {
    const { count: _c, upTo: _u, ...one } = only;
    return [one, one];
  }
  return undefined;
}

/** The record `at` points to (or the last before) is a card you cast ("You may cast that card"). */
function castByYou(
  before: Info[],
  at: { sentence: number; effect: number; ability?: number } | undefined,
  n: number,
): boolean {
  const from =
    at && at.ability === undefined
      ? before.find((x) => x.path[n] === at.sentence && x.path[n + 1] === at.effect)
      : undefined;
  if (!from) return false;
  if (CAST_VERBS.has(verbOf(from.rec))) return (whoOf(from.rec) ?? 'you') === 'you';
  // "it gains haste" points at the cast, or at a record that points at it.
  const up = objectOf(from.rec);
  return !!up && objectSelect(up) === 'referenced' && castByYou(before, objectRef(up)?.at, n);
}

const CAST_VERBS = new Set(['cast-free']);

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
  // "Each creature target player controls": the caster picks the player the effect aims at.
  if (objectLimits(o).includes('target-player')) return aimSide(aim);
  return objectSelect(o) === 'each' ? 'both' : aimSide(aim);
}

/** Who a trigger names, for "that player" with nothing before it ("each player's draw step"). */
function triggerSide(trigger: PartText | undefined, thatPlayer = false): LabelSide | undefined {
  const t = trigger?.normalized ?? '';
  if (/\bopponents?\b/i.test(t)) return 'opponents';
  // "That player" after combat damage to a player is the player attacked: an opponent.
  if (thatPlayer && /\bdeals combat damage to a player\b/i.test(t)) return 'opponents';
  if (/\b(?:each|a) player\b/i.test(t)) return 'both';
  if (/\byour?\b/i.test(t)) return 'yours';
  return undefined;
}

/**
 * "If a player would draw a card ..., that player discards a card instead": the player a
 * condition names, as a trigger's would (Magus of the Chains: every player alike).
 */
function conditionPlayerSide(env: SideEnv): LabelSide | undefined {
  for (let i = env.at; i >= 0; i--)
    for (const c of conditionTexts(env.list[i]!.rec)) {
      // "If a player is dealt damage this way": the player the ability hit, not any player.
      const m = /^(?:if )?(a|each|an) (player|opponent)\b(?!.*\bthis way\b)/i.exec(c.trim());
      if (m) return m[2]!.toLowerCase() === 'opponent' ? 'opponents' : 'both';
    }
  return undefined;
}

interface SideEnv {
  aim: LabelAim;
  ctx: Ctx;
  list: Info[];
  at: number;
  rules: CompiledLabelRules;
}

/**
 * The aim a record gives what it acts on: a harm aims at an opponent's. "The owner of target
 * permanent shuffles it into their library ... they put it onto the battlefield": the owner the
 * shuffle aimed at, whatever label asks.
 */
const recordAim = (rec: EffectRecord, env: SideEnv): LabelAim =>
  env.rules.harmVerbs.has(verbOf(rec)) ? 'harm' : env.aim;

/** The card's own controller or owner, once it has given itself to an opponent (`markGivenAway`). */
function givenAwaySide(who: string, env: SideEnv): LabelSide {
  // Read before the ability's sides turn round: the controller is the opponent, the owner you.
  return (who === 'controller') !== !!env.ctx.flip ? 'opponents' : 'yours';
}

/**
 * The record harms its object, or names again one an earlier record harmed: "Exile another target
 * nonland permanent. If you controlled it, return it ... Otherwise, its controller creates a 2/2
 * Detective" (Unyielding Gatekeeper): that controller is the exiled permanent's, an opponent.
 */
function harmedHere(list: Info[], i: number, rules: CompiledLabelRules): boolean {
  let x: Info | undefined = list[i];
  for (let hop = 0; x && hop < 3; hop++) {
    if (rules.harmVerbs.has(verbOf(x.rec))) return true;
    const o = objectOf(x.rec);
    const at = o && objectSelect(o) === 'referenced' ? objectRef(o)?.at : undefined;
    if (!at || at.ability !== undefined) return false;
    x = list.find((y) => y.path.at(-2) === at.sentence && y.path.at(-1) === at.effect);
  }
  return false;
}

/** A player named by the zone a record looks in or takes from ("search its controller's graveyard"). */
const ZONE_OWNER =
  /\b(?:search(?:es)?|from|of|at) (its controller|its owner|target opponent|an opponent|each opponent|defending player)'s (?:graveyard|hand|library)\b/i;

function playerSide(who: string | undefined, env: SideEnv): LabelSide {
  if (who === 'you') return 'yours';
  if (who && OPPONENT_WHO.has(who)) return 'opponents';
  if (who && BOTH_WHO.has(who)) return 'both';
  if (who === 'that-player') {
    // "That opponent may put ... onto the battlefield" (Metamorphose): an opponent, whoever it is.
    const self = env.list[env.at];
    if (self && /^(?:then,? )?that opponent\b/i.test(recordText(self.rec))) return 'opponents';
    // The reference layer found an opponent: "Destroy target ... an opponent controls. That
    // player may search their library" (Boseiju, Who Endures).
    if (self?.rec.whoRef?.whose === 'opponent') return 'opponents';
    // "That player" is the last player named before it other than you.
    for (let i = env.at - 1; i >= 0; i--) {
      const w = whoOf(env.list[i]!.rec);
      // "Search its controller's graveyard, hand, and library ... That player shuffles": the
      // player whose zones the record named, not the one searching.
      const zone = ZONE_OWNER.exec(recordText(env.list[i]!.rec))?.[1]?.toLowerCase();
      if (zone === 'its controller' || zone === 'its owner')
        return playerSide(zone.slice(4), { ...env, at: i });
      if (zone) return 'opponents';
      if (w && w !== 'you' && !REFERENCED_WHO.has(w)) return playerSide(w, { ...env, at: i });
      // "Clash with an opponent. ... Otherwise, that player gains control": the opponent.
      if (/\bclash with an opponent\b/i.test(env.list[i]!.rec.text)) return 'opponents';
      // "Enchanted permanent's controller sacrifices ..., then that player loses 1 life";
      // "that creature's controller sacrifices it. If the player does, they create a token":
      // the same player, on the side the record that named them gave.
      if (w === 'controller' || w === 'owner')
        return playerSide(w, { ...env, at: i, aim: recordAim(env.list[i]!.rec, env) });
    }
    // "Each opponent faces a villainous choice — You draw a card, or that player discards a
    // card": the player the words before the dash name (Davros, Dalek Creator).
    const own = env.list[env.at];
    if (own && riderTexts(own.rec, 'label').some((t) => /\bopponents?\b/i.test(t)))
      return 'opponents';
    return triggerSide(env.ctx.trigger, true) ?? conditionPlayerSide(env) ?? aimSide(env.aim);
  }
  if (who === 'controller' || who === 'owner') {
    // "Enchanted creature's controller", "target creature's owner": the object the text names.
    const named = env.list[env.at]?.owner;
    if (named && isSelf(named) && env.ctx.givenAway) return givenAwaySide(who, env);
    if (named && !isPlayerObject(named))
      return objectSide(named, env.list[env.at]!.ownerAim ?? recordAim(env.list[env.at]!.rec, env));
    // "Its controller may sacrifice it": the controller of what this record harms.
    const own = env.list[env.at];
    const ownRaw = own ? objectOf(own.rec) : undefined;
    if (
      own?.object &&
      ownRaw &&
      objectSelect(ownRaw) === 'referenced' &&
      !isPlayerObject(own.object) &&
      !isSelf(own.object) &&
      env.rules.harmVerbs.has(verbOf(own.rec))
    )
      return objectSide(own.object, 'harm');
    // The controller of the object the ability acted on last, as that record aimed it.
    for (let i = env.at - 1; i >= 0; i--) {
      const prev = env.list[i]!;
      // A shield's object is what the damage would be dealt to, not a permanent it acts on.
      if (!prev.object || isPlayerObject(prev.object) || !objectOf(prev.rec)) continue;
      // "Its controller searches their library": that player's own acts name no new object.
      if (whoOf(prev.rec) === who) continue;
      const aim: LabelAim = harmedHere(env.list, i, env.rules) ? 'harm' : 'help';
      return objectSide(prev.object, aim);
    }
    return triggerSide(env.ctx.trigger) ?? aimSide(env.aim);
  }
  return aimSide(env.aim);
}

/** A trigger on your own attack: "this creature attacks", "you attack", "~ and at least two other creatures attack". */
const OWN_ATTACK =
  /^(?:~|this (?:creature|vehicle)|you|(?:a|one or more|another) (?:other )?creatures? you control) (?!.*\bopponents?\b).*\battacks?\b/i;

/**
 * "Target opponent puts target creature card from your graveyard onto the battlefield under
 * their control": it enters under the acting player's control, not yours.
 */
function givesControl(rec: EffectRecord): boolean {
  const who = whoOf(rec);
  return (
    !!who &&
    who !== 'you' &&
    toOf(rec) === 'battlefield' &&
    /\bunder (?:their|that player's) control\b/i.test(rec.text ?? '')
  );
}

function sideOf(info: Info, env: SideEnv): LabelSide {
  if (info.side) return info.side;
  const verb = verbOf(info.rec);
  const o = info.object;
  if (o && !isPlayerObject(o) && !env.rules.playerVerbs.has(verb)) {
    // "Its controller may ... put that card onto the battlefield": a card from a player's own
    // library, hand, or graveyard is on that player's side.
    const who = whoOf(info.rec);
    if (givesControl(info.rec)) return playerSide(who!, env);
    // "Put target creature card from that player's graveyard onto the battlefield under your
    // control": the permanent is yours, whoever's graveyard or library it left (Sepulchral
    // Primordial, Lord of the Void).
    if (
      (verb === 'return-from-graveyard' || verb === 'put-onto-battlefield') &&
      toOf(info.rec) === 'battlefield' &&
      /\bunder your control\b/i.test(info.rec.text ?? '')
    )
      return 'yours';
    if (
      who &&
      who !== 'you' &&
      objectWhose(o) === 'any' &&
      /^card-in-(?:library|hand|graveyard)$/.test(objectKind(o))
    )
      return playerSide(who, env);
    // "Each player exiles a creature they control": each acts on their own.
    if (who && who !== 'you' && objectWhose(o) === 'any' && objectSelect(o) === 'chosen')
      return playerSide(who, env);
    // "Whenever this creature attacks, put a +1/+1 counter on each attacking creature": on
    // your own attack the attackers are yours.
    if (
      objectWhose(o) === 'any' &&
      objectLimits(o).includes('attacking') &&
      OWN_ATTACK.test(env.ctx.trigger?.normalized ?? '')
    )
      return 'yours';
    return objectSide(o, env.aim);
  }
  // "Enchanted artifact's controller", once the card says whose that artifact is.
  if (o && isPlayerObject(o) && objectSelect(o) === 'attached' && objectWhose(o) !== 'any')
    return objectSide(o, env.aim);
  if (o && isPlayerObject(o)) return playerSide(objectWho(o) ?? whoOf(info.rec), env);
  const who = whoOf(info.rec);
  if (who) return playerSide(who, env);
  if (o) return objectSide(o, env.aim);
  return aimSide(env.aim);
}

function objectScope(o: EffectObject): LabelScope {
  // "The top card of target player's library" is one card, however the reader selects it, and
  // so is "the top creature card of your graveyard", also where it went (Shallow Grave).
  const pile = objectLimits(o).some((x) => x === 'top' || x === 'bottom');
  if (objectSelect(o) === 'each' && !pile) return 'all';
  return objectCount(o) > 1 ? 'several' : 'one';
}

function scopeOf(info: Info, rules: CompiledLabelRules): LabelScope {
  if (info.scope) return info.scope;
  const o = info.object;
  const verb = verbOf(info.rec);
  if (o && !isPlayerObject(o) && !rules.playerVerbs.has(verb)) return objectScope(o);
  const who = (o && isPlayerObject(o) ? objectWho(o) : undefined) ?? whoOf(info.rec);
  if (who?.startsWith('each-') || (o && isPlayerObject(o) && objectSelect(o) === 'each'))
    return 'all';
  return 'one';
}

// ---------------------------------------------------------------- matching

/** Each object match's limit patterns, compiled once. */
const limitPatterns = new WeakMap<ObjectMatch, { yes?: RegExp[]; no?: RegExp[] }>();

function patternsOf(m: ObjectMatch) {
  let p = limitPatterns.get(m);
  if (!p) {
    p = {
      ...(m.limits ? { yes: m.limits.map((x) => new RegExp(x)) } : {}),
      ...(m.notLimits ? { no: m.notLimits.map((x) => new RegExp(x)) } : {}),
    };
    limitPatterns.set(m, p);
  }
  return p;
}

function matchObject(m: ObjectMatch | undefined, o: EffectObject | undefined): boolean {
  if (!m) return true;
  if (!o) return false;
  if (m.kinds && !m.kinds.includes(objectKind(o))) return false;
  if (m.notKinds?.includes(objectKind(o))) return false;
  if (m.types && !objectTypes(o).some((t) => m.types!.includes(t))) return false;
  if (m.whose && !m.whose.includes(objectWhose(o))) return false;
  if (m.select && !m.select.includes(objectSelect(o))) return false;
  if (m.notSelect?.includes(objectSelect(o))) return false;
  const limits = objectLimits(o);
  const { yes, no } = patternsOf(m);
  if (yes && !limits.some((x) => yes.some((re) => re.test(x)))) return false;
  if (no && limits.some((x) => no.some((re) => re.test(x)))) return false;
  return true;
}

const has = (list: string[] | undefined, v: string | undefined) =>
  !list || (v !== undefined && list.includes(v));
const hasNot = (list: string[] | undefined, v: string | undefined) =>
  !list || v === undefined || !list.includes(v);

function matchRule(r: CompiledRule, info: Info, ctx: Ctx, test: TestEnv): boolean {
  const rec = info.rec;
  if (!r.verbs.includes(verbOf(rec))) return false;
  if (!matchObject(r.object, info.object)) return false;
  if (r.source && !matchObject(r.source, info.source)) return false;
  if (r.notSource && info.source && matchObject(r.notSource, info.source)) return false;
  if (r.other && !matchObject(r.other, info.other)) return false;
  if (r.notOther && info.other && matchObject(r.notOther, info.other)) return false;
  if (!has(r.who, whoOf(rec)) || !hasNot(r.notWho, whoOf(rec))) return false;
  if (!has(r.to, toOf(rec)) || !hasNot(r.notTo, toOf(rec))) return false;
  if (!has(r.detail, detailOf(rec)) || !hasNot(r.notDetail, detailOf(rec))) return false;
  if (!has(r.counter, counterOf(rec))) return false;
  if (r.duration && !r.duration.includes(info.duration ?? durationOf(rec) ?? 'none')) return false;
  if (r.keywordRe && !keywordsOf(rec).some((k) => r.keywordRe!.test(k))) return false;
  if (r.tokenKeywordRe && !(tokenOf(rec)?.keywords ?? []).some((k) => r.tokenKeywordRe!.test(k)))
    return false;
  if (r.counterRe && !r.counterRe.test(counterOf(rec) ?? '')) return false;
  if (r.noObject && objectOf(rec)) return false;
  if (r.notReferenced) {
    const raw = objectOf(rec);
    // "Whenever a Goblin or Orc you control deals combat damage ..., you may sacrifice it": what
    // the trigger names, yours to keep or not, unlike what the ability itself made or moved.
    const chosen = !!raw && isOptional(rec) && objectRef(raw)?.rule === 'trigger';
    if (raw && objectSelect(raw) === 'referenced' && !chosen) return false;
  }
  if (r.tokenSubtypes && !(tokenOf(rec)?.subtypes ?? []).some((s) => r.tokenSubtypes!.includes(s)))
    return false;
  if (!has(r.shapes, ctx.shape) || !hasNot(r.notShapes, ctx.shape)) return false;
  if (r.repeatable !== undefined && r.repeatable !== labelRepeats(ctx, [info.rec])) return false;
  for (const t of r.test ?? []) if (!RECORD_TESTS[t]!(info, ctx, test)) return false;
  return true;
}

// ---------------------------------------------------------------- named tests

interface TestEnv {
  list: Info[];
  at: number;
  rules: CompiledLabelRules;
}

const FIND_VERBS = new Set(['reveal', 'search', 'look']);

/** The record that returns what `list[at]` exiled to the battlefield in the same ability. */
function returnOf(list: Info[], at: number, fresh = false): number | undefined {
  for (let i = at + 1; i < list.length; i++) {
    const x = list[i]!;
    const o = objectOf(x.rec);
    if (
      // A land comes back as a land put onto the battlefield, when it is the one exiled
      // (Ruin Ghost), not a land searched for in its place (Path to Exile).
      (verbOf(x.rec) === 'put-onto-battlefield' ||
        (verbOf(x.rec) === 'land-to-battlefield' && pointsAt(x.rec, list[at]!))) &&
      o &&
      (objectSelect(o) === 'referenced' ||
        /^(?:it|them|that card|those cards)$/i.test(o.text) ||
        // "Exile this creature. Return this creature to the battlefield ...": the card itself.
        (isSelf(o) && !!list[at]!.object && isSelf(list[at]!.object!))) &&
      !objectKind(o).startsWith('card-in-graveyard') &&
      // A card revealed from a library in its place is another card (Chaotic Transformation):
      // with `fresh` it counts as a return, since its controller gets a permanent back.
      (fresh ||
        !/^card-in-(?:library|hand)/.test(objectKind(o)) ||
        !list.slice(at + 1, i).some((y) => FIND_VERBS.has(verbOf(y.rec))))
    )
      // "If the gift wasn't promised, return that creature", "If you don't, return that card":
      // a return on a branch the exile is not on may not come, so the exile stands.
      return onBranch(x.rec, list[at]!.rec) ? undefined : i;
  }
  return undefined;
}

/** The raw object of `rec` points back at `to`, a record of the same ability ("exiled this way"). */
/** Verbs that put an object onto the battlefield, for what the same ability does to it after. */
const ON_BATTLEFIELD_VERBS = new Set([
  'put-onto-battlefield',
  'land-to-battlefield',
  'return-from-graveyard',
]);

function pointsAt(rec: EffectRecord, to: Info): boolean {
  const o = objectOf(rec);
  const at = o ? objectRef(o)?.at : undefined;
  const [s, e] = to.path.slice(-2);
  return !!at && at.ability === undefined && at.sentence === s && at.effect === e;
}

/** `pointsAt`, or through records that name the same object in turn ("It gains haste. Goad it. ... exile it"). */
function pointsThrough(rec: EffectRecord, to: Info, list: Info[]): boolean {
  let r: EffectRecord | undefined = rec;
  for (let n = 0; r && n < list.length; n++) {
    if (pointsAt(r, to)) return true;
    const o = objectOf(r);
    const at = o && objectSelect(o) === 'referenced' ? objectRef(o)?.at : undefined;
    if (!at || at.ability !== undefined) return false;
    r = list.find((x) => {
      const [s, e] = x.path.slice(-2);
      return s === at.sentence && e === at.effect;
    })?.rec;
  }
  return false;
}

/**
 * The record that puts what `list[at]` exiled into its owner's hand ("Exile all creatures ...
 * Then put all cards exiled this way into their owners' hands"): the exile does not last.
 */
function returnedToHand(list: Info[], at: number): number | undefined {
  for (let i = at + 1; i < list.length; i++) {
    const x = list[i]!;
    if (!['put-into-hand', 'bounce'].includes(verbOf(x.rec)) || !pointsAt(x.rec, list[at]!))
      continue;
    return onBranch(x.rec, list[at]!.rec) ? undefined : i;
  }
  return undefined;
}

/** Cards put into hand that the same ability exiled from the battlefield: bounced, not gained. */
function bouncedBack(list: Info[], at: number): boolean {
  const from = list.find((x) => pointsAt(list[at]!.rec, x));
  const o = from ? objectOf(from.rec) : undefined;
  return !!from && verbOf(from.rec) === 'exile' && !!o && !/^card|^spell/.test(objectKind(o));
}

/** `rec` has a condition or a branch rider that `than` does not have. */
function onBranch(rec: EffectRecord, than: EffectRecord): boolean {
  const conds = new Set(conditionTexts(than));
  if (conditionTexts(rec).some((c) => !conds.has(c))) return true;
  return BRANCH_RIDERS.some((k) => hasRider(rec, k) && !hasRider(than, k));
}

/** A stat change that lowers toughness ("-2/-2", "+1/-1"). */
function lowersToughness(stats: string | undefined): boolean {
  const m = /^[+-](?:\d+|X|\*)\/-(\d+|X|\*)$/.exec(stats ?? '');
  return !!m && m[1] !== '0';
}

/** A stat change that lowers power and leaves toughness ("-4/-0"): the creature stays, weaker. */
function keepsToughness(stats: string | undefined): boolean {
  const m = /^-(\d+|X|\*)\/([+-]?)(\d+|X|\*)$/.exec(stats ?? '');
  return !!m && m[1] !== '0' && !(m[2] === '-' && m[3] !== '0');
}

/** The mana in the ability's cost ({2}, {T} is 2). */
const costMana = (ctx: Ctx): number =>
  manaSymbols(ctx.cost?.cost.text ?? '').reduce((a, b) => a + b, 0);

/** The card, or the creature it gives an ability to or is attached to, as a trigger names it. */
const HOLDER = '(?:~|this creature|enchanted creature|equipped creature)';

/**
 * Who "it" or "that creature" is in combat with: the card or the creature it is on, named by a
 * trigger ("deals combat damage to a creature", "a creature without flanking blocks ~").
 */
const COMBAT_TRIGGER = new RegExp(
  [
    `^${HOLDER} deals (?:combat )?damage to\\b`,
    `^${HOLDER} (?:blocks|becomes blocked|is blocked|is dealt (?:combat )?damage)\\b`,
    `\\bblocks ${HOLDER}$`,
  ].join('|'),
);

/** An object the ability reaches only through combat with the card or the creature it is on. */
function inCombat(info: Info, ctx: Ctx): boolean {
  const o = objectOf(info.rec);
  if (!o || !info.object || isPlayerObject(info.object)) return false;
  if (objectLimits(info.object).includes('in-combat-with-self')) return true;
  const trigger = ctx.trigger?.normalized ?? '';
  // "When enchanted creature blocks, destroy it": "it" is what the card is on, not its foe.
  return objectRef(o)?.rule === 'trigger' && COMBAT_TRIGGER.test(trigger) && namesAnother(trigger);
}

/** A token the record makes that you sacrifice for mana: by name, or by its own quoted ability. */
function makesManaToken(rec: EffectRecord, rules: CompiledLabelRules): boolean {
  if ((tokenOf(rec)?.subtypes ?? []).some((s) => rules.manaTokens.has(s))) return true;
  return sacrificesForMana(rec);
}

/** A quoted ability the record gives that sacrifices its holder to add mana. */
function sacrificesForMana(rec: EffectRecord): boolean {
  return grantedOf(rec).some(
    (g) =>
      (readCost(costOf(g))?.cost.parts ?? []).includes('sacrifice-self') &&
      sentencesOf(g).some((s) => recordsIn(s).some((r) => verbOf(r) === 'add-mana')),
  );
}

/** A search of a library another player owns: "search that player's library", "target opponent's". */
const OTHER_LIBRARY =
  /\bsearch(?:es)? (?:that player's|target player's|target opponent's|an opponent's|each opponent's|defending player's|its controller's|its owner's) (?:graveyard, hand, and )?library\b/i;

const RECORD_TESTS: Record<string, (info: Info, ctx: Ctx, env: TestEnv) => boolean> = {
  /** Control goes to you, not to "that player" an opponent ("Otherwise, that player gains control"). */
  notToOpponent: (i, ctx, env) =>
    whoOf(i.rec) !== 'that-player' ||
    playerSide('that-player', {
      aim: 'harm',
      ctx,
      list: env.list,
      at: env.at,
      rules: env.rules,
    }) !== 'opponents',
  /**
   * The exiled object does not come back in the same ability: to the battlefield (a blink), or
   * to its owner's hand (Worlds Within Worlds, a bounce).
   */
  notReturned: (i, _c, env) =>
    returnOf(env.list, env.at, true) === undefined &&
    returnedToHand(env.list, env.at) === undefined &&
    i.duration !== 'saga',
  /** Put into its owner's hand after the exile, and not onto the battlefield after that. */
  returnedToHand: (_i, _c, env) =>
    returnedToHand(env.list, env.at) !== undefined &&
    returnOf(env.list, env.at, true) === undefined,
  /** "If that creature would die this turn, exile it instead" after what kills it (infosOf). */
  killsInstead: (i) => !!i.killsInstead,
  /** Into another player's graveyard: "put that card into that player's graveyard", not "the rest into your graveyard". */
  notYourGraveyard: (i) => !/\byour graveyard\b/i.test(recordText(i.rec)),
  /** Not what the trigger names ("Whenever a player casts a spell, that player exiles it"). */
  notTriggerObject: (i) => {
    const raw = objectOf(i.rec);
    return !raw || objectRef(raw)?.rule !== 'trigger';
  },
  /** No counter before it in the ability: "If that spell is countered this way, exile it" is the same counter. */
  notCountered: (_i, _c, env) =>
    !env.list.slice(0, env.at).some((x) => verbOf(x.rec) === 'counter'),
  /** Two creatures deal damage to each other: a fight by damage (Grim Contest). */
  mutual: (i) => !!i.mutual,
  lowersToughness: (i) => lowersToughness(statsOf(i.rec)),
  /** Not the land card's own printed ability: every land makes mana. */
  nonlandSource: (_i, ctx) => !ctx.landSource,
  /** The land card's own printed ability (a fetch land's search). */
  landSource: (_i, ctx) => !!ctx.landSource,
  /** Not mana a holder of a grant to every permanent of a kind pays for with itself (Basal Sliver): a ritual each. */
  notSpentHolder: (_i, ctx) => !holderSpent(ctx),
  spentHolder: (_i, ctx) => holderSpent(ctx),
  /** Not a token sacrificing itself for mana (a Treasure, a Spawn): that is a mana token, and the card is not spent. */
  notTokenMana: (_i, ctx) =>
    !(ctx.madeToken && (ctx.cost?.cost.parts ?? []).includes('sacrifice-self')),
  /** Makes more mana than its cost spends; given to a land, more than the land makes anyway. */
  netMana: (i, ctx) =>
    (manaAdded(i.rec) ?? 1) >
    costMana(ctx) +
      (ctx.stored ?? 0) *
        (typeof ctx.cost?.cost.counters === 'number' ? ctx.cost.cost.counters : 1) +
      (ctx.receiver && objectTypes(ctx.receiver).includes('land') ? 1 : 0),
  /** Untaps more lands than the mana its cost spends: each land makes its mana again. */
  netUntap: (i, ctx) => (i.object ? groupSize(i.object) : 1) > costMana(ctx),
  /** Mana you can spend in your main phase (see usefulMana). */
  usefulMana: (i, ctx) => usefulMana(i, ctx),
  /** Mana a trigger adds at a moment you do not choose: mana for that moment. */
  notUsefulMana: (i, ctx) => !usefulMana(i, ctx),
  /** An untap that nets mana for your main phase each turn (see reliableUntap). */
  reliableUntap: (i, ctx) => reliableUntap(i, ctx),
  /** An untap at a moment you do not choose, or once: mana for that moment. */
  notReliableUntap: (i, ctx) => !reliableUntap(i, ctx),
  keepsToughness: (i) => keepsToughness(statsOf(i.rec)),
  /**
   * Not a replacement ("If a card would be put into a graveyard, exile it instead"): it
   * changes another event. A kicked "destroy all creatures instead" is no replacement.
   */
  notReplacement: (i) => !isReplacement(i.rec),
  /** Not in place of a draw, which empties a library no faster ("the next time they would draw a card this turn, instead they exile the top card of their library": Urabrask, Heretic Praetor). */
  notForDraw: (i) =>
    !(isReplacement(i.rec) && (i.rec.conditions ?? []).some((c) => c.event?.event === 'draw')),
  /** Not a loot's price: the same player drew first ("Target player draws a card, then exiles a card from their hand": Arcane Artisan). */
  notLoot: (i, _c, env) =>
    !env.list
      .slice(0, env.at)
      .some((x) => verbOf(x.rec) === 'draw' && whoOf(x.rec) === whoOf(i.rec)),
  /**
   * Not done to what the same ability just put onto the battlefield: persist's "return it
   * ... with a -1/-1 counter on it", unearth's "Exile it at the beginning of the next end
   * step" are how the creature comes back, also when a card grants them.
   */
  notOnReturned: (i, _c, env) =>
    !hasRider(i.rec, 'with-counters') &&
    !env.list
      .slice(0, env.at)
      .some(
        (x) =>
          ON_BATTLEFIELD_VERBS.has(verbOf(x.rec)) &&
          (verbOf(x.rec) !== 'return-from-graveyard' || toOf(x.rec) === 'battlefield') &&
          (pointsThrough(i.rec, x, env.list) || (isSelfRecord(i.rec) && isSelfRecord(x.rec))),
      ),
  manaToken: (i, _c, env) =>
    makesManaToken(i.rec, env.rules) ||
    // "Create a Spawn token. It has 'Sacrifice this token: Add {C}.'"
    env.list
      .slice(env.at + 1)
      .some(
        (x) =>
          verbOf(x.rec) === 'grant-ability' &&
          !!x.object &&
          objectLimits(x.object).includes('made-here') &&
          sacrificesForMana(x.rec),
      ),
  /** A search for something more than a land card. */
  notOnlyLand: (i) => {
    const t = i.object?.types;
    return !(t && t.length > 0 && t.every((x) => x === 'land'));
  },
  /** It comes from a graveyard: the card's zone, a trigger on its dying, or an ability that works there. */
  fromGraveyard: (i, ctx) =>
    (i.object !== undefined && objectKind(i.object) === 'card-in-graveyard') ||
    !!ctx.inGraveyard ||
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
  /** "If damage would be dealt to any creature, ... that damage dealt to you instead": every creature. */
  damageToAnyCreature: (i) =>
    conditionTexts(i.rec).some((t) =>
      /^(?:if )?damage would be dealt to (?:any|a|each) creature$/i.test(t.trim()),
    ),
  /** The creature the same ability just took ("gain control ... It gains lifelink"): yours this turn. */
  stolen: (i, c, env) => !RECORD_TESTS.notStolen!(i, c, env),
  /**
   * Not a replacement of a life gain ("If you would gain life, you gain that much life plus 1
   * instead": Honor Troll adds to life gained, it makes none). A draw or a death replaced by a
   * gain makes life (Words of Worship, The Darkness Crystal).
   */
  notGainReplacement: (i) =>
    !(
      isReplacement(i.rec) &&
      (detailOf(i.rec) === 'replacement' ||
        conditionEvents(i.rec).some((e) => e.event === 'gain-life') ||
        conditionTexts(i.rec).some((t) => /\bwould gain life\b/.test(t)))
    ),
  /** "+3/-3" on a creature that may be theirs: it loses at least as much toughness as it gains power. */
  harmfulStats: (i) => harmfulStats(i),
  notHarmfulStats: (i) => !harmfulStats(i),
  /** A base toughness of 0 ("base power and toughness 0/0"). */
  zeroToughness: (i) => /^(?:\d+|X|\*)\/0$/.test(statsOf(i.rec) ?? ''),
  /** A base power of 0 or 1 that leaves the creature alive ("1/1", "0/1"). */
  smallPower: (i) => {
    const m = /^(\d+)\/(\d+)$/.exec(statsOf(i.rec) ?? '');
    return !!m && Number(m[1]) <= 1 && Number(m[2]) > 0;
  },
  /** A quoted ability given to an opponent or their permanent: its "you" is that opponent. */
  givenToOpponent: (_i, ctx) => !!ctx.flip,
  /** A trigger at a step ("At the beginning of your upkeep"): it comes by itself, every turn. */
  atStep: (_i, ctx) => /^the beginning of\b/.test(ctx.trigger?.normalized ?? ''),
  /**
   * The same ability puts stun counters on what it taps ("Tap target creature an opponent
   * controls and put three stun counters on it"): it stays tapped for turns, a freeze.
   */
  stunned: (i, _c, env) =>
    env.list
      .slice(env.at + 1)
      .some(
        (x) => verbOf(x.rec) === 'put-counters' && x.rec.counter === 'stun' && pointsAt(x.rec, i),
      ),
  notStunned: (i, c, env) => !RECORD_TESTS.stunned!(i, c, env),
  /** Stun counters on what the same ability tapped first: that tap's label says the freeze. */
  notAfterTap: (i, _c, env) =>
    !env.list.slice(0, env.at).some((x) => verbOf(x.rec) === 'tap' && pointsAt(i.rec, x)),
  /**
   * The cost removes the kind of counter the ability puts on one creature ("Remove a +1/+1
   * counter from this creature: Put a +1/+1 counter on target creature", Spike Rogue): the
   * counter moves. One on each other creature makes more (Mikaeus, the Lunarch).
   */
  costRemovesSame: (i, ctx) => {
    const kind = i.rec.counter;
    if (!kind || (i.object && objectSelect(i.object) === 'each')) return false;
    const m = /\bremove (?:a|an|one|two|three|\w+) (\S+) counters? from\b/i.exec(
      ctx.cost?.cost.text ?? '',
    );
    return !!m && m[1]!.toLowerCase() === kind.toLowerCase();
  },
  notCostRemovesSame: (i, c, env) => !RECORD_TESTS.costRemovesSame!(i, c, env),
  notGivenToOpponent: (_i, ctx) => !ctx.flip,
  yourUpkeep: (_i, ctx) => /^the beginning of your upkeep$/.test(ctx.trigger?.normalized ?? ''),
  /** The card names land among what the object may be ("land and/or legendary permanent cards"). */
  mayBeLand: (i) =>
    !!i.object &&
    (objectTypes(i.object).includes('land') ||
      (i.object.alts ?? []).some((a) => a.type === 'land')),
  /**
   * Not damage prevented only to come back as -1/-1 counters ("Put a -1/-1 counter on this
   * creature for each 1 damage prevented this way": Phyrexian Hydra): nothing is kept safe.
   */
  notTurnedToCounters: (_i, _c, env) =>
    !env.list.some(
      (x) =>
        verbOf(x.rec) === 'put-counters' &&
        counterOf(x.rec) === '-1/-1' &&
        /\bdamage prevented this way\b/i.test(amountOf(x.rec)?.text ?? ''),
    ),
  /** You choose each time whether it happens ("you may have that damage dealt to you instead"). */
  yourChoice: (i) => isOptional(i.rec) && (whoOf(i.rec) ?? 'you') === 'you',
  /**
   * A sacrifice you choose to make: in a spell or an activated ability, a mode, or a trigger's
   * "you may sacrifice" or "sacrifice any number of" (or one you can pay to avoid, or one a
   * choice of yours sets off). A trigger's plain "sacrifice a creature" comes whether you want
   * it or not (Eldrazi Monument).
   */
  chosenSacrifice: (i, ctx) =>
    ctx.shape !== 'triggered' ||
    !!ctx.mode ||
    isOptional(i.rec) ||
    !!objectOf(i.rec)?.upTo ||
    recordConditions(i.rec).some((c) => c.kind === 'unless') ||
    ['if-you-do', 'if-you-dont'].some((k) => hasRider(i.rec, k)),
  /**
   * Not a sacrifice the player may decline ("Each player may sacrifice a creature", "target
   * opponent may sacrifice a permanent. If they don't, ..."): that player's choice, no edict.
   * "You may have target opponent sacrifice" is yours to make.
   */
  notTheirOption: (i) =>
    !isOptional(i.rec) || hasRider(i.rec, 'have') || /^you may\b/i.test(recordText(i.rec)),
  /** Damage equal to the card's own power or toughness: "deals damage equal to its power". */
  selfStat: (i) => selfStat(i.rec),
  notSelfStat: (i) => !selfStat(i.rec),
  /** Lasts until the card leaves the battlefield: "phases out until this enchantment leaves". */
  untilLeaves: (i) => conditionTexts(i.rec).some((t) => UNTIL_LEAVES.test(t)),
  notUntilLeaves: (i) => !conditionTexts(i.rec).some((t) => UNTIL_LEAVES.test(t)),
  /** Not a card the card exiled coming back ("return the exiled card ... under its owner's control"). */
  notExiledReturn: (i) =>
    !(
      i.object &&
      objectKind(i.object) === 'card-in-exile' &&
      objectSelect(i.object) === 'referenced'
    ),
  /** What it finds goes to an opponent: Head Games's "The player puts those cards into their hand". */
  notForOpponent: (_i, ctx, env) =>
    !env.list.some(
      (x, k) =>
        k > env.at &&
        MOVE_VERBS.has(verbOf(x.rec)) &&
        sideOf(x, { aim: 'help', ctx, list: env.list, at: k, rules: env.rules }) === 'opponents',
    ),
  /**
   * The searcher's own library: not "search that player's library" (Thada Adel, Acquisitor),
   * unless that is each player's in turn ("For each player, search that player's library").
   */
  ownLibrary: (i) => {
    if (!OTHER_LIBRARY.test(recordText(i.rec))) return true;
    const each = amountOf(i.rec)?.each;
    return !!each && objectKind(each) === 'player' && objectWhose(each) === 'any';
  },
  /** Not a token's own trigger on dying ("When this token dies, it deals 1 damage"). */
  notTokenDeath: (_i, ctx) => !ctx.tokenDeath,
  /** Not an ability that works only on an opponent's turn: no more mana on yours. */
  notTheirTurn: (_i, ctx) => !ctx.theirTurn,
  /**
   * Prevents damage without naming what it would be dealt to: a fog, by all or some sources. A
   * shield for a player ("would deal damage to you") is none.
   */
  fogLike: (i) => !i.object && !conditionEvents(i.rec).some((e) => e.object),
  /**
   * Not the "dealt by" half of damage prevented both to and by one object of yours or anyone's
   * (Maze of Ith keeps a creature safe), unless the card means it for theirs: an Aura that
   * silences what it is on (Gaseous Form).
   */
  oneWay: (i, _c, env) =>
    (!!i.source && objectWhose(i.source) === 'opponent') ||
    !mutualPrevention(
      i.rec,
      env.list.map((x) => x.rec),
    ),
  /**
   * Not the damage a replacement changes: in "the next time a source would deal damage to you,
   * instead that source deals that much damage to you" the source's damage is the event's own
   * (Eye for an Eye, Forethought Amulet); the card's own new damage stays (Eye for an Eye's to
   * that source's controller).
   */
  notReplacedDamage: (i) => {
    const src = sourceOf(i.rec);
    return !(
      !!src &&
      objectSelect(src) === 'referenced' &&
      hasRider(i.rec, 'instead') &&
      conditionTexts(i.rec).some((t) => REPLACED_DAMAGE.test(t))
    );
  },
  /** A counter of the spell or ability that targets a permanent the trigger names: ward in other words. */
  wardTrigger: (i, ctx) => {
    const o = objectOf(i.rec);
    return !!o && objectRef(o)?.rule === 'trigger' && !!wardSubject(ctx.trigger?.normalized ?? '');
  },
  /**
   * A quoted "When this creature dies, return it to the battlefield", or an Aura's "When enchanted
   * creature dies, return that card to the battlefield": the creature comes back.
   */
  diesReturn: (i, ctx) =>
    ((ctx.granted && /^(?:~|this creature) dies\b/.test(ctx.trigger?.normalized ?? '')) ||
      DIES_ATTACHED.test(ctx.trigger?.normalized ?? '')) &&
    (toOf(i.rec) ?? 'battlefield') === 'battlefield',
  /**
   * A harm the card's own controller must take: not a land's, not a token's or an opponent's
   * quoted ability, not a replacement, and not one you may decline or choose (a mode, "up to
   * one"); an opponent's "may" is still theirs to take.
   */
  ownDrawback: (i, ctx) =>
    !ctx.landSource &&
    !ctx.secondLife &&
    !usedUp(i, ctx) &&
    !ctx.mode &&
    !i.object?.upTo &&
    !ctx.flip &&
    !ctx.both &&
    !ctx.madeToken &&
    !ctx.tokenDeath &&
    (!ctx.granted ||
      !ctx.receiver ||
      isSelf(ctx.receiver) ||
      objectWhose(ctx.receiver) === 'yours') &&
    (!isOptional(i.rec) || OPPONENT_WHO.has(whoOf(i.rec) ?? '')) &&
    // "You may pay 1 life. If you do, return this enchantment": the price of a choice, unless it
    // undoes what the choice helped. A die result is one row of a roll whose other rows may gain.
    (!!i.undone || !hasRider(i.rec, 'if-you-do')) &&
    !hasRider(i.rec, 'die-result') &&
    !isReplacement(i.rec),
  /**
   * The card is on the battlefield as the ability works: not a trigger on its dying, leaving,
   * or being cast, nor one that works while it is in a graveyard.
   */
  onField: (i, ctx) =>
    !ON_THE_WAY_OUT.test(ctx.trigger?.normalized ?? '') &&
    // "If this card is in your graveyard", not "if there are seven or more cards in your graveyard".
    ![ctx.condition ?? '', ...conditionTexts(i.rec)].some((t) =>
      /\b(?:~|this \w+|it) is in (?:your|a) graveyard\b/.test(t),
    ),
  /** Not "can't attack you": your own creature never would. */
  notAgainstYou: (i) => !/\battack(?: or block)? you\b/i.test(recordText(i.rec)),
  /** Not a return to hand of a card with an enters trigger of its own: it comes back to use it again. */
  noReplay: (i, ctx) => !(verbOf(i.rec) === 'bounce' && ctx.ownEnters),
  /**
   * An upkeep price: a trigger at the beginning of your upkeep whose ability asks you to pay
   * ("unless you pay"), sacrifice or discard something else, or take a harm if you can't or
   * don't ("you may sacrifice an artifact. If you don't, ...").
   */
  upkeepPrice: (_i, ctx, env) => {
    if (!/^the beginning of your upkeep$/.test(ctx.trigger?.normalized ?? '')) return false;
    const orElse = env.list.some((x) => hasRider(x.rec, 'if-you-dont'));
    return env.list.some(
      (x) =>
        (x.rec.conditions ?? []).some(
          (c) => c.kind === 'unless' && (c.action?.who === 'you' || /^you\b/.test(c.text)),
        ) ||
        (['sacrifice', 'discard', 'pay'].includes(verbOf(x.rec)) &&
          whoOf(x.rec) === 'you' &&
          (orElse || !isOptional(x.rec)) &&
          !(x.object && isSelf(x.object))),
    );
  },
  /** A harm on what the same ability just helped: Shallow Grave's exile, War Barge's destroy. */
  undone: (i) => !!i.undone,
  /** An activated ability any player may activate: an opponent pays for what it does (Flailing Ogre). */
  anyPlayer: (_i, ctx) => !!ctx.anyPlayer,
  /**
   * On the branch of another player's choice: "any player may exile three cards from their
   * graveyard. If a player does, this creature assigns no combat damage" (Carrion Wurm).
   */
  theirChoice: (i, _c, env) =>
    hasRider(i.rec, 'if-they-do') &&
    env.list
      .slice(0, env.at)
      .some((x) => isOptional(x.rec) && !['you', undefined].includes(whoOf(x.rec))),
  /** A trigger on casting the card itself: what it names as "~" or "this spell" is the spell. */
  onOwnCast: (_i, ctx) => /^you cast ~$/.test(ctx.trigger?.normalized ?? ''),
  /**
   * A copy of a card off the battlefield is one to cast ("copy that card and you may cast the
   * copy"), unless the card enters as it (Body Double, a clone).
   */
  castCopy: (i) => !/\benters? as a copy\b/i.test(recordText(i.rec)),
  /** You make the copy: no other player is named as copying it (Eye of the Storm's "that player"). */
  ownCopy: (i) => {
    const who = whoOf(i.rec);
    return !who || who === 'you';
  },
  /** A type change that leaves no creature: "is a colorless Clue artifact" (see dropsCreature). */
  dropsCreature: (i) => dropsCreature(i.rec),
  /** A keyword that harms the permanent that has it ("phasing"). */
  harmKeyword: (i, _c, env) => keywordsOf(i.rec).some((k) => env.rules.harmKeywords.has(k)),
  /** What it gives goes to an opponent: "target opponent creates two 3/3 ... tokens". */
  forOpponent: (i, ctx, env) =>
    sideOf(i, { aim: 'help', ctx, list: env.list, at: env.at, rules: env.rules }) === 'opponents',
};

/**
 * "If there are no arrowhead counters on this artifact, sacrifice it", where its abilities spend
 * those counters: the card is used up, which its uses already count (Serrated Arrows).
 */
function usedUp(i: Info, ctx: Ctx): boolean {
  if (!ctx.spentKinds) return false;
  return [ctx.condition ?? '', ...conditionTexts(i.rec)].some((t) => {
    const m = /\bno ([\w+/-]+) counters\b/i.exec(t);
    return !!m && ctx.spentKinds!.includes(m[1]!.toLowerCase());
  });
}

/**
 * Not a replacement ("If a card would be put into a graveyard, exile it instead"): it changes
 * another event. A kicked "destroy all creatures instead" is no replacement.
 */
const isReplacement = (rec: EffectRecord): boolean =>
  detailOf(rec) === 'replacement' ||
  (hasRider(rec, 'instead') && conditionTexts(rec).some((t) => /\bwould\b/i.test(t)));

/** The labels that count cards gained. */
const CARD_GAINS = new Set(['card-advantage', 'card-flow']);

/** Verbs that make tokens: what an ability made and then loses was never a card of yours. */
const MAKES_TOKENS = new Set(['create-token', 'copy']);

/** A trigger on the card leaving, dying, or being cast: it is not on the battlefield to lose. */
const ON_THE_WAY_OUT =
  /^(?:~|this \w+) (?:dies|leaves|is put into (?:a|your) graveyard|is exiled)\b|^you cast ~/;

/**
 * "+N/-M" on a creature that may be an opponent's, with M at least N: an answer (Auger Spree's
 * +4/-4, Lash of Malice's +2/-2). More power than toughness lost is a pump (Riot Spikes' +2/-1).
 */
function harmfulStats(i: Info): boolean {
  const m = /^\+(\d+|X)\/-(\d+|X)$/.exec(statsOf(i.rec) ?? '');
  if (!m || !i.object || isSelf(i.object) || objectWhose(i.object) === 'yours') return false;
  if (objectLimits(i.object).includes('holder')) return false;
  const [n, t] = [m[1]!, m[2]!];
  // "+4/-X, where X is its toughness minus 1"; "+4/-4" only "if target creature has toughness 5
  // or greater": the creature lives (Blood Lust).
  if (riderTexts(i.rec, 'where-x').some((x) => /\btoughness minus [1-9]/i.test(x))) return false;
  const floor = conditionTexts(i.rec)
    .map((c) => /\btoughness (\d+) or greater\b/i.exec(c)?.[1])
    .find(Boolean);
  if (floor && t !== 'X' && Number(floor) > Number(t)) return false;
  if (t === 'X') return true;
  return n !== 'X' && Number(t) >= Number(n);
}

/** The toughness a stat change takes away ("+3/-3", "-2/-2"): what it can kill. */
function toughnessLost(stats: string | undefined): Amount | undefined {
  const m = /^[+-](?:\d+|X|\*)\/-(\d+|X)$/.exec(stats ?? '');
  if (!m || m[1] === '0') return undefined;
  return { value: m[1] === 'X' ? 'X' : Number(m[1]) };
}

const PLAY_VERBS = new Set(['play-from-zone', 'cast-free']);
/** Verbs that put a card to use from where it lies: onto the battlefield, or cast. */
const PLACE_VERBS = new Set([...PLAY_VERBS, 'put-onto-battlefield']);

/**
 * `list[at]` puts onto the battlefield or casts a part of known size, not land cards alone, from
 * among cards looked at, revealed or exiled from a library's top. A part of open size that "the
 * rest" into your hand already holds is counted there (Glorious Purpose).
 */
function keptFromLibrary(list: Info[], at: number): boolean {
  const printed = objectOf(list[at]!.rec);
  if (!printed || !printed.limits.includes('among')) return false;
  const part = objectRef(printed)?.part;
  if (part !== 'one' && part !== 'some') return false;
  const types = printed.types ?? [];
  if (types.length > 0 && types.every((t) => t === 'land')) return false;
  const src = list.find((x) => pointsAt(list[at]!.rec, x));
  const so = src && objectOf(src.rec);
  if (!so || objectKind(so) !== 'card-in-library' || !so.limits.includes('top')) return false;
  if (!['look', 'reveal', 'exile'].includes(verbOf(src.rec))) return false;
  const restToHand = list.some(
    (x, i) =>
      i > at &&
      verbOf(x.rec) === 'put-into-hand' &&
      objectRef(objectOf(x.rec)!)?.part === 'rest' &&
      pointsAt(x.rec, src),
  );
  return !(restToHand && objectCount(printed) === VARIABLE_COUNT);
}

/** Named ways a rule's `set.kindOf` reads the kind from the record. */
const KIND_OF: Record<string, (env: TestEnv) => { kind?: string; extra?: number }> = {
  /** "Can't attack alone", "can't block alone", "can't attack or block alone": what it can't do. */
  alone: (env) => {
    const t = recordText(env.list[env.at]!.rec);
    if (/\battack or block\b/i.test(t)) return { kind: 'cant-attack-block' };
    return { kind: /\bblock\b/i.test(t) ? 'cant-block' : 'cant-attack' };
  },
  /**
   * The card itself taken away: sacrificed (kind `sacrifice`), or destroyed, exiled, or returned
   * to hand or library (kind `leaves`), which no "whenever you sacrifice" sees (Mark of Fury).
   */
  selfGone: (env) => ({
    kind: verbOf(env.list[env.at]!.rec) === 'sacrifice' ? 'sacrifice' : 'leaves',
  }),
  /** "Manifest the top card of your library", "cloak two of them": the face-down creature's kind. */
  faceDown: (env) => ({ kind: detailOf(env.list[env.at]!.rec) === 'cloak' ? 'cloak' : 'manifest' }),
  tokenKind: (env) => {
    const t = tokenOf(env.list[env.at]!.rec);
    // A copy's types are the copied object's, which the record does not hold.
    if (t?.copyOf && !t.types.length) return { kind: 'copy' };
    return { kind: (t?.types ?? []).includes('creature') ? 'creature' : 'noncreature' };
  },
  /** Where a searched card goes: the next record that moves it. */
  destination: (env) => {
    for (let i = env.at + 1; i < env.list.length; i++) {
      const rec = env.list[i]!.rec;
      // "Search your library and graveyard for five cards and exile the rest": the rest are
      // not what the search finds (Doomsday puts its five on top).
      const ro = objectOf(rec);
      if (ro && objectRef(ro)?.part === 'rest') continue;
      const v = verbOf(rec);
      const to = toOf(rec);
      if (v === 'put-into-hand') return { kind: 'hand', extra: i };
      if (v === 'land-to-battlefield' || v === 'put-onto-battlefield')
        return { kind: 'battlefield', extra: i };
      // Arranging is always on top of the library ("put that card on top").
      if ((v === 'tuck' && to === 'library-top') || v === 'arrange')
        return { kind: 'library-top', extra: i };
      if (v === 'put-into-graveyard') return { kind: 'graveyard', extra: i };
      // "Exile it face down. You may cast it this turn": the card is still yours to play.
      if (v === 'exile') {
        const play = env.list.slice(i + 1).some((x) => PLAY_VERBS.has(verbOf(x.rec)));
        return { kind: play ? 'play' : 'exile', extra: i };
      }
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
  /** Conditions that ask only whether the caster paid an optional cost (casterChoice). */
  choices?: string[];
  unless?: CardLabel['unless'];
  kind?: string;
  needs?: string[];
  amount?: Amount;
  cards?: { gained: number; spent: number; discarded?: number };
  /** The rule's keyword set: only those keywords are the label's. */
  keywordRe?: RegExp;
  /** The rule's token keyword set: only those keywords of the token are the label's. */
  tokenKeywordRe?: RegExp;
  /** The rule's aim, where it differs from the label's. */
  aim?: LabelAim;
  /** The rule's `noGain`: dropped when another label of the ability gains you something. */
  noGain?: boolean;
}

/**
 * "As long as this creature remains on the battlefield", "as long as you control Dragonlord
 * Silumgar", "until this enchantment leaves the battlefield".
 */
function selfPresence(t: string, names: string[]): boolean {
  const m =
    /^(?:as long as (?:(.+) remains on the battlefield|you control (.+))|until (.+) leaves the battlefield)$/.exec(
      t,
    );
  const who = m?.[1] ?? m?.[2] ?? m?.[3];
  return who !== undefined && (/^(?:~|this \w+)$/.test(who) || names.includes(who));
}

/**
 * A record's conditions as its labels carry them. How long a lasting effect lasts is its
 * duration, what the same ability does to a creature that would die is its own, and a condition
 * read into the object's limits is said by the limit.
 */
function labelConditions(i: Info, ctx: Pick<Ctx, 'names'>): string[] {
  return conditionTexts(i.rec).filter(
    (t) =>
      // "The next time target creature would deal damage this turn": when the shield works, as
      // a trigger says, and no condition (Awe Strike).
      !/^next time /.test(t) &&
      (durationOf(i.rec) !== 'while' || !selfPresence(t, ctx.names)) &&
      !(i.killsInstead && /\bwould die\b/.test(t)) &&
      !i.asLimits?.includes(t),
  );
}

/** "Its controller pays {1} for each ...", "they sacrifice a creature or discard a card": another player's act. */
const OTHERS_ACT =
  /^(?:(?:its|their|that (?:spell|creature|permanent|card|ability)'s|enchanted \w+'s) controller|that player|they|any player|a player|an opponent|defending player|target (?:player|opponent)) (?:pays?|sacrifices?|discards?|exiles?|returns?|reveals?|puts?|has .+ (?:deals?|draws?)|taps?|removes?|gives?|draws?|loses?|mills?)\b/i;

/** "Unless that player is the monarch", "unless defending player controls an Island": another player's state. */
const OTHERS_STATE =
  /^(?:(?:its|their|that (?:spell|creature|permanent|card|ability|source)'s|enchanted \w+'s|equipped \w+'s) controller|that player|they|any player|an opponent|each opponent|defending player|target (?:player|opponent)|one of their opponents) (?:is|are|has|have|controls?|was|were|had)\b/i;

/** "Unless they're mana abilities": an exception of what the effect covers. */
const EXCEPTION = /^(?:they're|they are|it's|it is) (?:a )?mana abilit(?:y|ies)$/i;

/** "Unless that player is the monarch", "unless they're mana abilities": a way out that is no act. */
function stateOut(c: EffectCondition): boolean {
  return (
    !c.action && !OTHERS_ACT.test(c.text) && (OTHERS_STATE.test(c.text) || EXCEPTION.test(c.text))
  );
}

/**
 * The way out the effect holds against ("unless its controller pays {3}", "unless that player is
 * the monarch", "unless they're mana abilities"), with the generic mana it asks where a plain
 * payment of generic mana is all it asks.
 */
function wayOut(infos: Info[]): CardLabel['unless'] {
  const outs = infos.flatMap((i) =>
    recordConditions(i.rec).filter(
      (c) =>
        c.kind === 'unless' &&
        (c.action ? c.action.who !== 'you' : OTHERS_ACT.test(c.text) || stateOut(c)),
    ),
  );
  if (!outs.length) return undefined;
  const texts = [...new Set(outs.map((c) => `unless ${c.text}`))];
  const one = outs.length === 1 ? outs[0]! : undefined;
  const generic =
    one?.action?.verb === 'pay' && one.action.mana
      ? /^\{(\d+|X)\}$/.exec(one.action.mana.text)?.[1]
      : undefined;
  return {
    text: texts.join('; '),
    ...(generic ? { mana: generic === 'X' ? 'X' : Number(generic) } : {}),
  };
}

/** "If it was kicked" said of the spell the label acts on, on a card without kicker of its own. */
const TARGET_KICKED = /^if (?:it|that spell) was kicked$/;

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
  const limits = o ? [...objectLimits(o), ...altLimits(o)] : [];
  // "Target player mills three cards": the side is the aim's, and the caster may pick
  // themselves; the limit lets a reader that wants your own graveyard filled count it.
  // So also where that player picks what it acts on: "Target player discards two cards at
  // random" (Hymn to Tourach), "Target player sacrifices a creature".
  if (main?.picked && !o) limits.push('target-player');
  for (const i of infos)
    for (const t of riderTexts(i.rec, 'spend-only')) limits.push(`spend-only: ${t}`);
  const unless = wayOut(infos);
  let all = [
    ...(ctx.condition ?? '').split('; '),
    ...infos.flatMap((i) => labelConditions(i, ctx)),
  ].filter((x): x is string => !!x);
  // "Counter target spell if it was kicked": only a kicked spell, a limit of what it counters.
  if (
    o &&
    objectTypes(o).includes('spell') &&
    all.some((t) => TARGET_KICKED.test(t) && !casterChoice(t, ctx))
  ) {
    limits.push('kicked');
    all = all.filter((t) => !TARGET_KICKED.test(t) || casterChoice(t, ctx));
  }
  // A soft counter is a counter with a price: the price is the label's own term. Another
  // player's state or an exception is a way out on any label: the lock holds wherever "that
  // player is the monarch" does not (Fall from Favor).
  if (def.ownTerms && unless) {
    const outs = new Set(unless.text.split('; '));
    all = all.filter((t) => !outs.has(t));
  }
  const states = new Set(
    infos.flatMap((i) =>
      recordConditions(i.rec)
        .filter((c) => c.kind === 'unless' && stateOut(c))
        .map((c) => `unless ${c.text}`),
    ),
  );
  if (states.size) all = all.filter((t) => !states.has(t));
  const conditions = all.filter((t) => !casterChoice(t, ctx));
  const choices = all.filter((t) => casterChoice(t, ctx));
  const printed = main ? amountOf(main.rec) : undefined;
  // Each event the delayed trigger sees gives it again: an open number.
  const each = main ? ctx.perEvent?.get(main.rec) : undefined;
  const amount = printed && each && !printed.text ? { ...printed, text: each } : printed;
  return {
    def,
    ctx,
    infos,
    side,
    scope,
    ...(o && !isPlayerObject(o) ? { object: objectTypes(o) } : {}),
    limits,
    conditions,
    ...(choices.length ? { choices } : {}),
    ...(ctx.choice ? { choices: [ctx.choice, ...choices] } : {}),
    ...(unless ? { unless } : {}),
    ...(amount ? { amount } : {}),
    ...extra,
  };
}

/**
 * A condition that asks only whether the caster paid one of the card's own optional costs:
 * "if it was kicked", "if this spell was bargained", "if the gift was promised", "if a Dragon
 * was beheld".
 */
function casterChoice(t: string, ctx: Pick<Ctx, 'names' | 'kicks'>): boolean {
  const m =
    /^if (it|this (?:spell|creature|card|permanent)|~|he|she|.+?) was (kicked(?: twice| with its .+ kicker)?|bargained)$/.exec(
      t,
    );
  // "Counter target spell if it was kicked": without kicker of its own, "it" is the target.
  if (m && m[2]!.startsWith('kicked') && !ctx.kicks) return false;
  if (m) return /^(?:it|this \w+|~|he|she)$/.test(m[1]!) || ctx.names.includes(m[1]!);
  return /^if (?:the gift (?:was|wasn't) promised|this spell's additional cost was paid|evidence was collected|an? [A-Za-z]+ was beheld)$/.test(
    t,
  );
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
      // "Prevent all damage target creature would deal": the source is what an answer acts on. A
      // shield's object stays what it keeps safe.
      const bySource =
        aim === 'harm' && !objectOf(info.rec) && r.source && info.source ? info.source : undefined;
      const sideInfo: Info =
        r.sideFrom === 'other' && info.other
          ? { ...info, object: info.other }
          : bySource
            ? { ...info, object: bySource }
            : info;
      // "All Slivers have '{T}: This creature deals 2 damage to any target and 3 damage to
      // itself'": what a granted activated ability does to its holder, whoever activates it does
      // to their own (Psionic Sliver, Hibernation Sliver's bounce, Predatory Urge's return blow).
      if (
        aim === 'harm' &&
        ctx.granted &&
        ctx.shape === 'activated' &&
        sideInfo.object &&
        objectLimits(sideInfo.object).includes('holder')
      )
        continue;
      const side = r.set?.side ?? sideOf(sideInfo, { aim, ctx, list, at, rules });
      if (r.side && !r.side.includes(side)) continue;
      // "Its controller may exile it", "any player may exile a card from their graveyard": a
      // harm another player may bring on their own side is their option, no answer (Livio,
      // Carrion Rats). A gain they may take is still yours to give (Harbor Guardian).
      if (aim === 'harm' && side !== 'yours' && theirOption(info.rec)) break;
      const k = r.set?.kindOf ? KIND_OF[r.set.kindOf]!(env) : undefined;
      const infos = k?.extra !== undefined ? [info, list[k.extra]!] : [info];
      const kind = k?.kind ?? r.set?.kind;
      // "-2/-2", "+3/-3": the toughness taken is how much it can kill.
      const lost =
        kind === 'shrink' && !amountOf(info.rec) ? toughnessLost(statsOf(info.rec)) : undefined;
      const needs =
        r.set?.needs ?? (aim === 'harm' && inCombat(info, ctx) ? ['combat'] : undefined);
      out.push(
        // The scope too is the second object's: what can't be blocked, not who can't block it.
        draftOf(def, ctx, infos, side, r.set?.scope ?? scopeOf(bySource ? info : sideInfo, rules), {
          ...(kind ? { kind } : {}),
          ...(needs ? { needs } : {}),
          ...(lost ? { amount: lost } : {}),
          ...(bySource
            ? { object: objectTypes(bySource), limits: [...objectLimits(bySource)] }
            : {}),
          // A fight's limits are the fought creature's, not the fighter's ("target attacking
          // creature you control fights up to one target creature you don't control").
          ...(sideInfo !== info && !bySource
            ? { object: objectTypes(sideInfo.object!), limits: [...objectLimits(sideInfo.object!)] }
            : {}),
          ...(r.keywordRe ? { keywordRe: r.keywordRe } : {}),
          ...(r.tokenKeywordRe ? { tokenKeywordRe: r.tokenKeywordRe } : {}),
          ...(r.aim ? { aim: r.aim } : {}),
          ...(r.noGain ? { noGain: true } : {}),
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
const COST_MINUS =
  /\b(?:blight (\d+|X)|put (a|an|one|two|three|\d+|X) -1\/-1 counters? on (~|this (?:creature|permanent)|(?:a|an|another|target) (?:[a-z]+ )*creature you control))/i;

/** A return of the exiled card only on your side or your choice: "if you controlled it", a gift. */
const OWN_BRANCH = /^if (?:you controlled it|the gift wasn't promised)$/i;

const READERS: Record<string, ((env: ReaderEnv) => Draft[]) | 'unit'> = {
  cardAdvantage: 'unit',
  cardFlow: 'unit',
  /** "Blight 1" or "Put a -1/-1 counter on a creature you control" in a cost: on your own. */
  costMinusCounters: ({ def, ctx }) => {
    // A cost given to a creature that may be an opponent's is theirs to pay (Sinking Feeling).
    if (ctx.flip || ctx.both) return [];
    if (ctx.granted && ctx.receiver && objectWhose(ctx.receiver) !== 'yours') return [];
    const m = COST_MINUS.exec(ctx.cost?.cost.text ?? '');
    if (!m) return [];
    const n = (m[1] ?? m[2]!).toLowerCase();
    const value = n === 'x' ? ('X' as const) : (COUNT_WORDS[n] ?? Number(n));
    const self = /^(?:~|this )/.test(m[3] ?? '');
    return [
      draftOf(def, ctx, [], 'yours', 'one', {
        kind: m[1] ? 'blight' : 'cost',
        amount: { value },
        object: [self ? 'self' : 'creature'],
      }),
    ];
  },
  /** Opponents lose life (or take damage) and you gain life in one ability. */
  drain: ({ def, ctx, list, rules }) => {
    const sideAt = (at: number, aim: LabelAim) => sideOf(list[at]!, { aim, ctx, list, at, rules });
    const gain = list.findIndex(
      (i, at) => verbOf(i.rec) === 'gain-life' && sideAt(at, 'help') === 'yours',
    );
    const loss = list.findIndex(
      (i, at) =>
        (verbOf(i.rec) === 'lose-life' ||
          (verbOf(i.rec) === 'damage' &&
            !!i.object &&
            ['player', 'any'].includes(objectKind(i.object)))) &&
        sideAt(at, 'harm') === 'opponents',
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
      // "If you controlled it, return it to the battlefield" (Unyielding Gatekeeper), "If the
      // gift wasn't promised, return that card" (Parting Gust): the exile of theirs stands, and
      // your own permanent comes back on that branch, a blink of yours.
      if (back === undefined) {
        const i = list.findIndex(
          (x, j) =>
            j > at &&
            MOVE_BACK.has(verbOf(x.rec)) &&
            toOf(x.rec) === 'battlefield' &&
            objectSelect(objectOf(x.rec) ?? o) === 'referenced' &&
            conditionTexts(x.rec).some((c) => OWN_BRANCH.test(c)),
        );
        if (i < 0 || isSelf(o)) return;
        const d = draftOf(def, ctx, [info, list[i]!], 'yours', objectScope(o));
        out.push({
          ...d,
          conditions: d.conditions.filter((c) => !/^if you controlled it$/i.test(c)),
        });
        return;
      }
      // Returned transformed, the card flips to its other face: no blink (Boseiju Reaches Skyward).
      if (detailOf(list[back]!.rec) === 'transformed') return;
      // A double-faced card comes back front face up, so its back face exiling and returning
      // itself flips it too (Sheoldred's Saga: "Exile this Saga, then return it").
      if (isSelf(o) && ctx.face > 0) return;
      out.push(
        draftOf(def, ctx, [info, list[back]!], objectSide(o, 'help'), objectScope(o), {
          ...(isSelf(o) ? { kind: 'self' } : {}),
        }),
      );
    });
    return out;
  },
  /** A cost that sacrifices permanents other than the card. */
  costSacrifice: ({ def, ctx, list }) => [
    // "Sacrifice this creature unless you sacrifice a land": the land is yours to choose.
    ...(ctx.flip ||
    ctx.both ||
    (ctx.granted && ctx.receiver && objectWhose(ctx.receiver) !== 'yours')
      ? []
      : list.flatMap((i) =>
          (i.rec.conditions ?? []).flatMap((x) => {
            const a = x.action;
            if (a?.verb !== 'sacrifice' || a.who !== 'you' || !a.object || isSelf(a.object))
              return [];
            return [
              draftOf(def, ctx, [], 'yours', objectScope(a.object), {
                object: objectTypes(a.object),
                limits: objectLimits(a.object),
              }),
            ];
          }),
        )),
    // "All Slivers have 'Sacrifice this permanent: ...'": each of them can be sacrificed. Not an
    // opponent's permanent made a Treasure (Kitesail Larcenist): it spends only itself.
    ...(ctx.receiver &&
    !ctx.flip &&
    !isSelf(ctx.receiver) &&
    objectScope(ctx.receiver) !== 'one' &&
    // A Treasure or Spawn sacrificing itself spends only itself.
    !objectLimits(ctx.receiver).includes('made-here') &&
    (ctx.cost?.cost.parts ?? []).includes('sacrifice-self')
      ? [
          draftOf(def, ctx, [], 'yours', objectScope(ctx.receiver), {
            object: objectTypes(ctx.receiver),
            limits: objectLimits(ctx.receiver),
          }),
        ]
      : []),
    ...(ctx.cost?.sacrifices ?? []).map((words) => {
      const another = /\banother\b|\bother\b/.test(words);
      const n = /^(\w+)/.exec(words)?.[1] ?? '';
      // "Another creature" is one.
      const count = COUNT_WORDS[n] ?? (n === 'another' ? 1 : /^\d+$/.test(n) ? Number(n) : 2);
      const types = words
        .replace(/^(?:an?|one|two|three|four|five|x|\d+|any number of|another)\s+/, '')
        .replace(/\b(?:other|nontoken|untapped)\s+/g, '')
        .replace(/\s+you control$/, '')
        .split(/,? or |, /)
        .map((w) => w.replace(/s$/, '').trim())
        .filter(Boolean);
      return draftOf(def, ctx, [], 'yours', count > 1 ? 'several' : 'one', {
        object: types,
        limits: another ? ['another'] : [],
      });
    }),
  ],
};

/** The card going to a graveyard or leaving: a self-sacrifice sets it off, so the two count together. */
const LEAVES_TRIGGER =
  /^~ (?:dies|is put into (?:a|your) graveyard from the battlefield|leaves the battlefield)\b/;

/**
 * Abilities whose cards are counted together: a spell face's lines; a self-sacrifice and the
 * card's own dies trigger, which the sacrifice sets off; or one ability.
 */
function unitKeys(e: CardEffects, ctxs: Ctx[]): string[] {
  const abs = abilitiesOf(e);
  const keys = abs.map((a, i) => {
    if (parentOf(a) !== undefined) return `mode:${i}`;
    const s = shapeOf(a);
    if (s === 'spell' || s === 'additionalCost') return `spell:${faceOf(a)}`;
    return `ability:${i}`;
  });
  abs.forEach((a, i) => {
    if (shapeOf(a) !== 'triggered' || !LEAVES_TRIGGER.test(ctxs[i]!.trigger?.normalized ?? ''))
      return;
    const sac = ctxs.findIndex(
      (c, j) =>
        faceOf(abs[j]!) === faceOf(a) &&
        parentOf(abs[j]!) === undefined &&
        (c.cost?.cost.parts ?? []).includes('sacrifice-self'),
    );
    if (sac >= 0) keys[i] = keys[sac]!;
  });
  return keys;
}

/** One ability's context and records, as the card count reads it. */
interface Member {
  ctx: Ctx;
  list: Info[];
  /** How many times one card does it: twice with flashback, or an enters trigger with unearth. */
  times?: number;
  /** Cards from hand each extra time spends ("Jump-start": a discard). */
  spends?: number;
}

interface Tally {
  gained: number;
  spent: number;
  /** Gains that may not come: on a condition the caster does not choose, or an "Otherwise". */
  unsure: number;
  /** Of those, the gains of an "Otherwise" branch: the card gains one branch or the other. */
  otherwise: number;
  /** Cards a recast spends from hand (jump-start's discard): the cost of a second cast. */
  recast: number;
  /** Of the spent, those not put into your graveyard: put back, exiled, or a skipped draw. */
  kept: number;
  /** Where each gain, spend, or flow record is: [member, index in its list]. */
  found: { member: number; at: number; kind: string; gain: boolean }[];
  sides: Set<LabelSide>;
}

/**
 * The cards a discard of `n` spends, given its conditions. Avoided by paying another price
 * ("unless you pay {E}{E}", "unless you return a land you control"), it spends none; "unless
 * you discard an artifact card" spends one; avoided only by how the game stands ("unless you
 * attacked this turn"), it spends them all, since the card does not promise more. Any other
 * condition ("if you control a Wizard") makes it no sure cost.
 */
function avoidableDiscard(conditions: string[], n: number): number {
  if (!conditions.length) return n;
  if (conditions.some((c) => !/^unless /.test(c))) return 0;
  const who = '(?:you|they|that player)';
  if (conditions.some((c) => new RegExp(`^unless ${who} discards? an? .*card$`).test(c)))
    return Math.min(n, 1);
  const price = new RegExp(
    `^unless ${who} (?:pays?|sacrifices?|returns?|exiles?|taps?|removes?|puts?|reveals?|waterbends?|discards?)\\b`,
  );
  // A price that needs what the game may not give ("{E}{E}", "a historic card from your
  // graveyard") is no sure way out.
  const scarce = (c: string) => /\{E\}|\bfrom (?:your|their|a) graveyard\b/.test(c);
  return conditions.some((c) => price.test(c) && !scarce(c)) ? 0 : n;
}

const DISCARDED_THIS_TURN = /^for each card you've discarded this turn$/;

/** Records that move cards without gaining any. */
const FLOW_KINDS = new Set(['scry', 'surveil', 'arrange', 'explore', 'clash']);

/** Card advantage and card flow, read per unit by the count in the guideline. */
/** How many objects: "all Elf cards" or "creatures you control" are a group of open size. */
const groupSize = (o: EffectObject, select = objectSelect(o)) =>
  select === 'each' && !o.count ? VARIABLE_COUNT : objectCount(o);

/**
 * "Reveal the top three cards. An opponent chooses one of them. Put that card into your
 * graveyard and the rest into your hand": a group of a fixed size, less what the group's other
 * parts took.
 */
/**
 * "Separate them into two piles. An opponent chooses one of those piles. Put that pile into your
 * hand": you keep the smaller half of the cards split when an opponent picks the pile (Steam
 * Augury, Split the Spoils), the larger when you do (Fact or Fiction).
 */
function pileShare(list: Info[], at: number): { n: number; kind: string } | undefined {
  const split = list
    .slice(0, at)
    .map((x) => objectOf(x.rec))
    .find((o) => o && /^card/.test(objectKind(o)) && objectSelect(o) !== 'referenced');
  const n = split && amountValue(split.count);
  if (!split || typeof n !== 'number') return undefined;
  const theyPick = list
    .slice(0, at)
    .some(
      (x) =>
        verbOf(x.rec) === 'choose' &&
        whoOf(x.rec) !== 'you' &&
        /\bchooses one of\b/i.test(x.rec.text ?? ''),
    );
  return {
    n: theyPick ? Math.floor(n / 2) : Math.ceil(n / 2),
    kind: objectKind(split) === 'card-in-graveyard' ? 'regrowth' : 'look',
  };
}

function restSize(list: Info[], at: number, printed: EffectObject, group: EffectObject): number {
  const whole = groupSize(group, objectSelect(printed));
  const from = objectRef(printed)?.at;
  if (!from || typeof amountValue(group.count) !== 'number') return whole;
  let rest = whole;
  for (const x of list.slice(0, at)) {
    const p = objectOf(x.rec);
    const r = p ? objectRef(p) : undefined;
    // Only a part of a known size: "any number of permanent cards from among them" may be all.
    const known =
      r?.part === 'one' ||
      typeof amountValue(p?.count) === 'number' ||
      /^(?:an?|one)\b/i.test(p?.text ?? '');
    if (
      p &&
      known &&
      (r?.part === 'one' || r?.part === 'some') &&
      r.at?.sentence === from.sentence &&
      r.at.effect === from.effect &&
      r.at.ability === from.ability
    )
      rest -= objectCount(p);
  }
  return Math.max(rest, 1);
}

/**
 * A gain that may not come: on a condition the caster does not choose ("if a card with the
 * chosen name was milled this way"), or on an "Otherwise" branch or another player's choice.
 */
function unsureGain(rec: EffectRecord, ctx: Pick<Ctx, 'names' | 'kicks'>): boolean {
  if (conditionTexts(rec).some((c) => !casterChoice(c, ctx))) return true;
  return ['otherwise', 'if-they-do', 'if-they-dont'].some((k) => hasRider(rec, k));
}

function cardCounts(
  units: Member[][],
  defs: { advantage?: CompiledLabel; flow?: CompiledLabel },
  rules: CompiledLabelRules,
): Draft[] {
  const out: Draft[] = [];
  for (const members of units) {
    const fresh = (): Tally => ({
      gained: 0,
      spent: 0,
      unsure: 0,
      otherwise: 0,
      recast: 0,
      kept: 0,
      found: [],
      sides: new Set(),
    });
    const mine = fresh();
    const theirs = fresh();
    members.forEach(({ ctx, list, times: again = 1, spends = 0 }, mi) => {
      // A one-shot grant to several creatures ("up to two target creatures each gain
      // 'Whenever this creature deals combat damage ..., draw a card'") works once on each,
      // and so do two tokens made once: each Blood token discards and draws.
      // "All Slivers have 'When this permanent enters, draw a card'": each Sliver is a card of
      // its own that the draw replaces, one card each, not two.
      const ownEach =
        !!ctx.receiver &&
        objectSelect(ctx.receiver) === 'each' &&
        OWN_ONCE_EVENTS.test(ctx.trigger?.normalized ?? '');
      const times =
        again *
        (ctx.granted && !ctx.repeatable && ctx.receiver && !ownEach ? groupSize(ctx.receiver) : 1);
      mine.spent += (ctx.cost?.discards ?? 0) * times + spends * (again - 1);
      mine.recast += spends * (again - 1);
      // "You draw a card, or that player discards a card": another player picks the branch.
      const othersPick = list.some(
        (i) => hasRider(i.rec, 'or') && (whoOf(i.rec) ?? 'you') !== 'you',
      );
      list.forEach((info, at) => {
        const side = sideOf(info, { aim: 'help', ctx, list, at, rules });
        const t = side === 'opponents' ? theirs : mine;
        const o = info.object;
        const verb = verbOf(info.rec);
        // A delayed "whenever" trigger works an open number of times: counted as two.
        const per = ctx.perEvent?.has(info.rec) ? VARIABLE_COUNT : 1;
        const gain = (n: number, kind: string) => {
          t.gained += n * times * per;
          if (unsureGain(info.rec, ctx) || (othersPick && hasRider(info.rec, 'or'))) {
            t.unsure += n * times * per;
            if (hasRider(info.rec, 'otherwise')) t.otherwise += n * times * per;
          }
          t.found.push({ member: mi, at, kind, gain: true });
          t.sides.add(side);
        };
        // "Discard a card. Then draw a card for each card you've discarded this turn": as many
        // as the ability discards, the card promises no more.
        if (verb === 'draw' && DISCARDED_THIS_TURN.test(amountOf(info.rec)?.text ?? ''))
          gain(Math.max(1, t.spent), 'draw');
        else if (verb === 'draw') gain(countValue(amountOf(info.rec)), 'draw');
        else if (verb === 'put-into-hand' && o && /^card/.test(objectKind(o))) {
          // Cards the same ability exiled from the battlefield go back: a bounce, no gain.
          if (bouncedBack(list, at)) return;
          const printed = objectOf(info.rec)!;
          const part = objectRef(printed)?.part;
          const share = /^(?:one|that|the|all cards from (?:the|that)) pile\b/i.test(printed.text)
            ? pileShare(list, at)
            : undefined;
          if (share) return gain(share.n, share.kind);
          gain(
            // "Put one of them into your hand": the cards kept, not those looked at. "All Elf
            // cards revealed this way": a group of open size.
            part === 'one' || part === 'some'
              ? objectCount(printed)
              : part === 'rest'
                ? restSize(list, at, printed, o)
                : groupSize(o, objectSelect(printed)),
            list.slice(0, at).some((x) => verbOf(x.rec) === 'search') ? 'search' : 'look',
          );
        } else if (verb === 'return-from-graveyard' && toOf(info.rec) === 'hand' && o && !isSelf(o))
          gain(objectCount(o), 'regrowth');
        // "You may cast target instant or sorcery card from a graveyard": that card, as if
        // returned to hand. A standing permission ("You may play lands from your graveyard") is not.
        else if (
          PLAY_VERBS.has(verb) &&
          o &&
          objectKind(o) === 'card-in-graveyard' &&
          !isSelf(o) &&
          objectSelect(o) !== 'each' &&
          // "If this card is in your graveyard ..., you may cast it": the card itself.
          !(ctx.inGraveyard && objectRef(objectOf(info.rec)!)?.rule === 'unresolved')
        )
          gain(objectCount(o), 'regrowth');
        else if (
          verb === 'play-from-zone' &&
          o &&
          // A card exiled from a library ("until you exile a nonland card") is a "card".
          /^card(?:-in-(?:library|exile))?$/.test(objectKind(o)) &&
          // "You may cast this card from exile": the card itself, no card gained (granted to
          // cards exiled from the library, they are new cards: Lukka, Coppercoat Outcast).
          !(isSelf(o) && !ctx.granted) &&
          !exiledPermanent(info, list)
        )
          gain(
            ctx.pile !== undefined && objectOf(info.rec)!.limits.includes('exiled-with-self')
              ? ctx.pile
              : objectCount(o),
            'impulse',
          );
        // "You may play lands and cast spells from the top of your library": its top card, also
        // when only some spells may be cast ("creature spells": Vizier of the Menagerie).
        else if (
          (verb === 'play-from-zone' && fromOf(info.rec) === 'library') ||
          (PLAY_VERBS.has(verb) &&
            o &&
            objectKind(o) === 'spell' &&
            objectWhose(o) === 'yours' &&
            o.limits.includes('top'))
        )
          gain(1, 'impulse');
        // "Put up to two creature cards ... from among them onto the battlefield", "cast a spell
        // from among them without paying its mana cost": cards kept from a library's top, as if
        // put into your hand (Collected Company, Svella). A land card so put is ramp's.
        else if (PLACE_VERBS.has(verb) && keptFromLibrary(list, at)) {
          const printed = objectOf(info.rec)!;
          const src = list.find((x) => pointsAt(info.rec, x))!;
          // "You may cast spells from among them": a part of open size, as an open draw counts.
          const open = !printed.count && !printed.upTo && objectSelect(printed) === 'each';
          gain(
            open ? VARIABLE_COUNT : objectCount(printed),
            verbOf(src.rec) === 'exile' ? 'impulse' : 'look',
          );
        }
        // The monarch draws a card at each of its end steps: an open number of cards.
        else if (verb === 'monarch') gain(VARIABLE_COUNT, 'draw');
        else if (verb === 'connive' || verb === 'learn') {
          // Connive is draw a card, then discard a card; learn counts as its rummage ("discard
          // a card to draw a card"), since the decks have no sideboard to fetch a Lesson from.
          const n = verb === 'connive' && o ? groupSize(o) : 1;
          gain(n, 'draw');
          t.spent += again * n;
          t.found.push({ member: mi, at, kind: 'discard', gain: false });
        } else if (verb === 'discard' && side !== 'opponents') {
          // "Draw a card, then you may discard a card": after the draw, a discard you may leave
          // is your choice, not a price (Serum-Core Chimera). Before a gain, "you may discard a
          // card. If you do" still pays for it (Resonance Technician), and so does "you may draw a
          // card, then discard a card", where the "may" is the loot's (Visitor from Planet Q).
          const drawnFirst = t.found.some(
            (f) => f.gain && f.member === mi && !isOptional(list[f.at]!.rec),
          );
          if (isOptional(info.rec) && drawnFirst) return;
          const n = countValue(amountOf(info.rec), o ? objectCount(o) : 1);
          const conditions = conditionTexts(info.rec);
          t.spent += again * per * avoidableDiscard(conditions, n);
          // Its "unless" is the price's, not a condition on the cards gained.
          if (!conditions.length) t.found.push({ member: mi, at, kind: 'discard', gain: false });
        } else if (
          verb === 'skip' &&
          side !== 'opponents' &&
          /\bdraw step\b/i.test(info.rec.text ?? '')
        ) {
          // "If you do, you skip your draw step this turn": the card that draw would give.
          t.spent += again;
          t.kept += again;
          t.found.push({ member: mi, at, kind: 'skip', gain: false });
        } else if (
          (verb === 'tuck' || verb === 'exile') &&
          o &&
          objectKind(o) === 'card-in-hand' &&
          objectWhose(o) !== 'opponent'
        ) {
          // "Then exile a card from your hand face down" spends it, as putting one back does.
          t.spent += again * objectCount(o);
          t.kept += again * objectCount(o);
          t.found.push({ member: mi, at, kind: 'put-back', gain: false });
        } else if (
          verb === 'scry' ||
          verb === 'surveil' ||
          // Explore is a land into your hand or a surveil 1.
          verb === 'explore' ||
          // Putting a searched card on top is where a tutor sends it, not flow; a
          // random order orders nothing.
          (verb === 'arrange' &&
            !hasRider(info.rec, 'random-order') &&
            detailOf(info.rec) !== 'shuffle' &&
            !list.slice(0, at).some((x) => verbOf(x.rec) === 'search'))
        ) {
          t.found.push({ member: mi, at, kind: verb, gain: false });
          t.sides.add(side);
        } else if (verb === 'reveal' && detailOf(info.rec) === 'clash') {
          // Clash is a scry 1 for you.
          t.found.push({ member: mi, at, kind: 'clash', gain: false });
          t.sides.add(side);
        }
      });
    });
    const t = mine.found.some((f) => f.gain || f.kind !== 'discard') ? mine : theirs;
    if (!t.found.some((f) => f.gain || FLOW_KINDS.has(f.kind))) continue;
    // The card promises only what it always gains: beside a sure gain, one that may not come
    // adds nothing (Foreshadow); of two branches, the lesser counts (Predict).
    const sure = t.gained - t.unsure;
    const unsureAt = (f: Tally['found'][number]) =>
      f.gain && unsureGain(members[f.member]!.list[f.at]!.rec, members[f.member]!.ctx);
    // The first sure gain leads where there is one, so its amount and object are the label's.
    const first =
      (sure > 0 ? t.found.find((f) => f.gain && !unsureAt(f)) : undefined) ??
      t.found.find((f) => f.gain) ??
      t.found.find((f) => f.kind !== 'discard')!;
    const { ctx, list } = members[first.member]!;
    const counted =
      sure > 0
        ? sure
        : t.otherwise > 0 && t.unsure > t.otherwise
          ? Math.min(t.unsure - t.otherwise, t.otherwise)
          : t.gained;
    // Cast again (flashback) or entering again (unearth), each cast counts alone: Think Twice
    // is a cantrip twice, not card advantage, while Chemister's Insight draws two each time.
    const casts = Math.min(...members.map((m) => m.times ?? 1));
    const net = (counted - t.spent + t.recast) / casts;
    const chosen = t.found.some((f) => f.gain && (f.kind === 'regrowth' || f.kind === 'search'));
    // A gain that may not come adds nothing beside a sure one, nor its condition: Roots of
    // Wisdom's "If you can't, draw a card" leaves the return it backs up unconditional.
    const infos = t.found
      .filter((f) => f.member === first.member && !(sure > 0 && unsureAt(f)))
      .map((f) => list[f.at]!);
    // Tireless Tracker's Clues: each one draws once, but the card makes them again and again.
    const again =
      labelRepeats(
        ctx,
        infos.map((i) => i.rec),
      ) || !!ctx.madeAgain;
    // Retrace or jump-start cast again and again: each recast spends a card, so the spell gains
    // only what one cast takes beyond that (Oona's Grace draws one and discards a land).
    const spendsEach = Math.max(0, ...members.map((m) => m.spends ?? 0));
    const byRecast = again && ctx.shape === 'spell' && spendsEach > 0;
    const advantage =
      counted > 0 &&
      (net >= 2 || (net >= 1 && (again || chosen))) &&
      (!byRecast || counted / casts - spendsEach >= 1);
    const def = advantage ? defs.advantage : defs.flow;
    if (!def) continue;
    // The first gain leads, so its amount and object are the label's.
    infos.sort((a, b) => (a === list[first.at] ? -1 : b === list[first.at] ? 1 : 0));
    const side: LabelSide = t === theirs ? 'opponents' : t.sides.has('both') ? 'both' : 'yours';
    const partial = members.some((m) => m.ctx.partial);
    out.push(
      draftOf(def, { ...ctx, partial }, infos, side, scopeOf(list[first.at]!, rules), {
        kind: first.kind,
        cards: {
          gained: counted,
          spent: t.spent,
          ...(t.kept > 0 ? { discarded: Math.max(0, t.spent - t.kept) } : {}),
        },
      }),
    );
  }
  return out;
}

// ---------------------------------------------------------------- the card

const COLOR_LETTER: Record<string, string> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

/** What an Aura's enchant line says of what it is on: "Enchant red or green creature you control". */
function enchantView(text: string): AttachedView {
  const v: AttachedView = {};
  if (/\byou control\b/.test(text)) v.whose = 'yours';
  else if (/\b(?:an opponent controls|you don't control)\b/.test(text)) v.whose = 'opponent';
  const limits: string[] = [];
  const colors = [...text.matchAll(/\b(white|blue|black|red|green)\b/g)].map(
    (m) => COLOR_LETTER[m[1]!]!,
  );
  if (colors.length) limits.push(`color:${colors.join('|')}`);
  if (/\bnonland\b/.test(text)) limits.push('not-type:land');
  if (limits.length) v.limits = limits;
  const types = [...text.matchAll(/\b(artifact|enchantment|creature|land|planeswalker)s?\b/g)];
  if (types.length) v.types = [...new Set(types.map((m) => m[1]!))];
  return v;
}

/**
 * Whose the attached permanent is, as the card's records say: theirs when the card steals or goads
 * it or attaches itself to an opponent's creature; yours when it puts it onto the battlefield under
 * your control or plainly helps it in a lasting way (+3/+3, flying, a +1/+1 counter).
 */
function attachedWhose(
  abs: AbilityEffects[],
  rules: CompiledLabelRules,
  aura = false,
): 'yours' | 'theirs' | 'stolen' | undefined {
  let help = false;
  let harm = false;
  for (const a of abs)
    for (const s of sentencesOf(a))
      for (const r of recordsIn(s)) {
        const v = verbOf(r);
        const other = otherOf(r);
        if (v === 'attach' && other && objectWhose(other) === 'opponent') return 'theirs';
        if (aura && harmsHoldersController(r, a)) harm = true;
        // "Prevent all damage that would be dealt by enchanted creature" silences what it is on,
        // whatever it gives besides (Temporal Isolation's shadow).
        if (aura && preventsItsDamage(r, a)) return 'theirs';
        const o = objectOf(r);
        // "Destroy all non-Wall creatures blocking enchanted creature": the Aura fights for it.
        if (
          aura &&
          o &&
          COMBAT_REMOVAL.has(v) &&
          objectLimits(o).includes('in-combat-with-self') &&
          objectSelect(o) !== 'attached'
        )
          help = true;
        // "At the beginning of the upkeep of enchanted creature's controller, ... If that card is
        // a land card, destroy that creature": a take-away that may come, meant for theirs unless
        // the Aura plainly helps it besides (Paroxysm).
        if (aura && mayTakeAway(r, a)) harm = true;
        if (!o || objectSelect(o) !== 'attached') continue;
        if (v === 'gain-control') return 'stolen';
        if (AIMED_AT_THEIRS.has(v)) return 'theirs';
        // An Aura whose own trigger takes what it is on off the battlefield is meant for theirs,
        // whatever it gives first (Parallax Dementia).
        if (aura && takesAway(r, a)) return 'theirs';
        // Animate Dead: "Return enchanted creature card to the battlefield under your control".
        if (v === 'put-onto-battlefield' || v === 'return-from-graveyard') return 'yours';
        // "When this Aura enters, put X +1/+1 counters on enchanted permanent."
        if (
          v === 'put-counters' &&
          counterOf(r) === '+1/+1' &&
          shapeOf(a) === 'triggered' &&
          /^~ enters\b/.test(triggerOf(a)?.normalized ?? '')
        )
          help = true;
        if (shapeOf(a) !== 'static' || conditionTexts(r).length || hasRider(r, 'otherwise'))
          continue;
        // "Enchanted permanent is a colorless Clue artifact ... and loses all other abilities".
        if (aura && unmakes(r)) harm = true;
        // "Enchanted creature gets -1/+1": less power is a weakening, whatever toughness comes
        // with it (Defensive Stance).
        if (aura && v === 'pump' && /^-(?:\d+|X)\//.test(statsOf(r) ?? '')) harm = true;
        const stats = /^\+(?:\d+|X)\/\+(\d+|X)$/.exec(statsOf(r) ?? '');
        const kw = keywordsOf(r);
        if (
          (v === 'pump' && stats && stats[1] !== '0') ||
          (v === 'grant-keyword' && kw.length > 0 && kw.every((k) => rules.helpKeywords.test(k))) ||
          (v === 'put-counters' && counterOf(r) === '+1/+1') ||
          v === 'protect'
        )
          help = true;
      }
  return help ? 'yours' : harm ? 'theirs' : undefined;
}

/**
 * A type change that leaves the permanent no creature: "is a colorless Clue artifact", "become
 * Treasure artifacts". Not one "in addition to its other types" or "that's still a land"
 * (detail `add-types`), and not one that keeps it a creature ("is a green Elk creature").
 */
function dropsCreature(r: EffectRecord): boolean {
  const types = becomesTypesOf(r);
  return (
    verbOf(r) === 'become-type' &&
    detailOf(r) !== 'add-types' &&
    types.length > 0 &&
    !types.includes('creature')
  );
}

/** The record's object is a target or an enchanted permanent, or points back at a target. */
function aimed(info: Info, list: Info[]): boolean {
  const o = info.object;
  if (!o) return false;
  const sel = objectSelect(o);
  if (sel === 'target' || sel === 'attached') return true;
  return (
    sel === 'referenced' &&
    list.some((x) => pointsAt(info.rec, x) && !!x.object && objectSelect(x.object) === 'target')
  );
}

/** A lasting harm to what a static ability names: it loses its abilities or stops being a creature. */
const unmakes = (r: EffectRecord): boolean => verbOf(r) === 'lose-abilities' || dropsCreature(r);

/** Verbs that take a permanent off the battlefield for good. */
const TAKE_AWAY = new Set(['destroy', 'exile', 'tuck', 'force-sacrifice']);

/**
 * A record of an Aura's own trigger that takes the enchanted permanent away for good: a destroy,
 * exile, tuck, or "its controller sacrifices it", unconditional, on an event that is not the
 * enchanted permanent's own (the Aura leaving, its upkeep). An ability you may activate
 * (Redemption Arc's "{1}{W}: Exile enchanted creature") is an option, not the card's aim.
 */
function takesAway(r: EffectRecord, a: AbilityEffects): boolean {
  if (!TAKE_AWAY.has(verbOf(r)) || conditionTexts(r).length) return false;
  if (BRANCH_RIDERS.some((k) => hasRider(r, k))) return false;
  if (shapeOf(a) !== 'triggered' || ATTACHED_WORDS.test(triggerOf(a)?.normalized ?? ''))
    return false;
  // An exile returned in the same ability is a blink.
  return !sentencesOf(a)
    .flatMap(recordsIn)
    .some((x) => verbOf(x) === 'put-onto-battlefield');
}

/**
 * A record of an Aura's own trigger that may take the enchanted permanent away: one on a condition
 * or a branch, or at a step of its controller's turn ("At the beginning of the upkeep of
 * enchanted creature's controller"). Not on an event of the enchanted permanent's own ("When
 * enchanted creature attacks"), which the Aura's controller may steer.
 */
function mayTakeAway(r: EffectRecord, a: AbilityEffects): boolean {
  if (!TAKE_AWAY.has(verbOf(r)) || shapeOf(a) !== 'triggered') return false;
  const o = objectOf(r);
  const t = triggerOf(a)?.normalized ?? '';
  const onIt =
    !!o &&
    (objectSelect(o) === 'attached' ||
      (objectSelect(o) === 'referenced' &&
        objectRef(o)?.rule === 'trigger' &&
        triggerIsAttached(t)));
  if (!onIt) return false;
  if (ATTACHED_WORDS.test(t) && !/^the beginning of\b/.test(t)) return false;
  return !sentencesOf(a)
    .flatMap(recordsIn)
    .some((x) => verbOf(x) === 'put-onto-battlefield');
}

/**
 * An Aura's static, unconditional "Prevent all damage that would be dealt by enchanted creature":
 * the damage of what it is on, not damage to it (Gaseous Form's "to and dealt by" is a shield).
 */
function preventsItsDamage(r: EffectRecord, a: AbilityEffects): boolean {
  const src = sourceOf(r);
  // "Dealt to and dealt by enchanted creature" silences it as well: what it is on deals no
  // damage, the point of the Aura (Gaseous Form, Heart of Light).
  return (
    verbOf(r) === 'prevent-damage' &&
    shapeOf(a) === 'static' &&
    !objectOf(r) &&
    !!src &&
    objectSelect(src) === 'attached' &&
    !conditionTexts(r).length &&
    !conditionEvents(r).some((e) => e.object) &&
    !hasRider(r, 'otherwise')
  );
}

/**
 * A quoted ability an Aura gives the enchanted permanent that only harms its controller: "At the
 * beginning of your upkeep, sacrifice a creature" (Inevitable End), "you lose 2 life" (Relic
 * Bane), or damage the Aura deals to that controller (Gremlin Infestation).
 */
function harmsHoldersController(r: EffectRecord, a: AbilityEffects): boolean {
  const o = objectOf(r);
  if (verbOf(r) === 'damage' && o && isPlayerObject(o) && objectSelect(o) === 'attached')
    return true;
  // "All damage that would be dealt to enchanted creature is dealt to its controller instead".
  const to = otherOf(r);
  if (
    verbOf(r) === 'redirect' &&
    o &&
    objectSelect(o) === 'attached' &&
    to &&
    isPlayerObject(to) &&
    objectWho(to) === 'controller'
  )
    return true;
  if (verbOf(r) !== 'grant-ability' || !o || objectSelect(o) !== 'attached') return false;
  if (shapeOf(a) !== 'static') return false;
  const inner = grantedRecords(r).filter((x) => !bookkeeping(x));
  return inner.length > 0 && inner.every(harmsOwnController);
}

/**
 * What a grant gives, looking through a keyword it grants to the keyword's own abilities:
 * Mana Chains' "Cumulative upkeep {1}" is its upkeep sacrifice.
 */
function grantedRecords(r: EffectRecord): EffectRecord[] {
  return grantedOf(r).flatMap((g) =>
    sentencesOf(g)
      .flatMap(recordsIn)
      .flatMap((x) => (grantedOf(x).length ? grantedRecords(x) : [x])),
  );
}

/** A counter that only keeps count on the card itself (cumulative upkeep's age counter). */
const bookkeeping = (r: EffectRecord): boolean => {
  const o = objectOf(r);
  const c = counterOf(r) ?? '';
  return verbOf(r) === 'put-counters' && !!o && isSelf(o) && !/^[+-]\d|^loyalty$/.test(c);
};

/** A record that harms the player whose ability it is: "you" sacrifice, lose life, or discard. */
function harmsOwnController(r: EffectRecord): boolean {
  const v = verbOf(r);
  const o = objectOf(r);
  // "Sacrifice that token at end of combat": a token the ability made is no loss.
  if (v === 'sacrifice')
    return !!o && !objectLimits(o).includes('made-here') && !/\btokens?\b/.test(o.text);
  if (v === 'lose-life' || v === 'discard') return (whoOf(r) ?? 'you') === 'you';
  if (v === 'damage') return !!o && (isSelf(o) || (isPlayerObject(o) && objectSelect(o) === 'you'));
  return false;
}

/**
 * On a Saga, what lasts "for as long as you control this Saga", or is exiled by one chapter and
 * returned by a later one, lasts until the Saga is sacrificed after its last chapter: `saga`.
 */
function sagaDurations(e: CardEffects, card: LabelCard, lists: Info[][], names: string[]): void {
  const abs = abilitiesOf(e);
  abs.forEach((a, i) => {
    if (!/\bSaga\b/.test(faceTypeLine(card, faceOf(a)))) return;
    for (const info of lists[i]!) {
      if (
        durationOf(info.rec) === 'while' &&
        conditionTexts(info.rec).some((t) => selfPresence(t, names))
      )
        info.duration = 'saga';
      // "III — Return the exiled card to the battlefield": the exile of chapter I ends.
      const o = objectOf(info.rec);
      const at = o ? objectRef(o)?.at : undefined;
      if (verbOf(info.rec) !== 'put-onto-battlefield' || at?.ability === undefined) continue;
      if (at.ability >= i || shapeOf(abs[at.ability]!) !== 'chapter') continue;
      const from = lists[at.ability]!.find(
        (x) => x.path[0] === at.sentence && x.path[1] === at.effect && verbOf(x.rec) === 'exile',
      );
      if (from) from.duration = 'saga';
    }
  });
}

/** Each face's view of the permanent its Aura or Equipment is attached to. */
function attachedViews(
  e: CardEffects,
  card: LabelCard,
  rules: CompiledLabelRules,
): Map<number, AttachedView> {
  const out = new Map<number, AttachedView>();
  const abs = abilitiesOf(e);
  for (const f of new Set(abs.map(faceOf))) {
    const typeLine = faceTypeLine(card, f);
    const onFace = abs.filter((a) => faceOf(a) === f);
    // Equip attaches it to a creature you control.
    if (/\bEquipment\b/.test(typeLine) && attachedWhose(onFace, rules) !== 'theirs')
      out.set(f, { whose: 'yours' });
    if (!/\bAura\b/.test(typeLine)) continue;
    // A keyword line, or a sentence read as the card having that keyword ("Enchant red or green creature").
    const line = [
      ...onFace.flatMap(keywordLineTexts),
      ...onFace
        .flatMap((a) => sentencesOf(a).flatMap(recordsIn))
        .filter((r) => {
          const o = objectOf(r);
          return verbOf(r) === 'grant-keyword' && o !== undefined && isSelf(o);
        })
        .flatMap(keywordsOf),
    ]
      .map((t) => /^Enchant (.+)$/i.exec(t)?.[1])
      .find((t) => t !== undefined);
    const v = line ? enchantView(line) : {};
    const whose = attachedWhose(onFace, rules, true);
    if (whose === 'stolen') v.stolen = true;
    else if (!v.whose && whose) v.whose = whose === 'yours' ? 'yours' : 'opponent';
    out.set(f, v);
  }
  return out;
}

/** Counters the card puts on one object at a time ("each player chooses a nonland permanent and puts a doom counter on it"). */
function counterMarks(e: CardEffects): Map<string, Mark> {
  const seen = new Map<string, Mark | null>();
  for (const a of abilitiesOf(e))
    for (const s of sentencesOf(a))
      for (const r of recordsIn(s)) {
        const k = counterOf(r);
        const o = objectOf(r);
        if (verbOf(r) !== 'put-counters' || !k || !o || isPlayerObject(o) || isSelf(o)) continue;
        // "Whenever a creature or land becomes tapped, put an hourglass counter on it": each
        // one in turn, anyone's, so what has the counter is all of them (Temporal Distortion).
        const everyOne =
          objectSelect(o) === 'referenced' &&
          objectRef(o)?.rule === 'trigger' &&
          objectWhose(o) === 'any';
        if (objectSelect(o) === 'each' || everyOne || seen.get(k) === null) seen.set(k, null);
        else if (!seen.has(k))
          seen.set(k, {
            ...(whoOf(r) === 'each-player' ? { side: 'both' as const } : {}),
            limits: objectLimits(o),
          });
      }
  return new Map([...seen].filter((x): x is [string, Mark] => x[1] !== null));
}

/** Each face's overload cost, from its "Overload {1}{R}" line. */
function overloadCosts(e: CardEffects): Map<number, PartText> {
  const out = new Map<number, PartText>();
  for (const a of abilitiesOf(e))
    for (const t of keywordLineTexts(a)) {
      const m = /^Overload (\{.+)$/i.exec(t);
      if (m) out.set(faceOf(a), { text: m[1]!, normalized: m[1]! });
    }
  return out;
}

const SCOPE_RANK: Record<LabelScope, number> = { one: 0, several: 1, all: 2 };
const FLIPPED: Record<LabelSide, LabelSide> = {
  yours: 'opponents',
  opponents: 'yours',
  both: 'both',
};

const CARD_TYPES = new Set([
  'artifact',
  'battle',
  'creature',
  'enchantment',
  'land',
  'planeswalker',
]);

/** A type line's card types, lower case, and its subtypes ("Artifact Creature — Alien Scientist"). */
function typeLineFacts(typeLine: string): { types: string[]; subtypes: string[] } {
  const [left = '', right = ''] = typeLine.split(' — ');
  return {
    types: left
      .toLowerCase()
      .split(' ')
      .filter((w) => CARD_TYPES.has(w)),
    subtypes: right.split(' ').filter(Boolean),
  };
}

/** "It's a Food artifact", "it's a 4/4 black Zombie", "an artifact in addition to its other types". */
const EXCEPT_IS =
  /\b(?:it's|it is|they're|they are)(?: an?)?(?: (?:\d+|X)\/(?:\d+|X))?(?: (?:white|blue|black|red|green|colorless)(?:(?:,| and|, and) (?:white|blue|black|red|green))*)?((?: [A-Z][\w'-]*)*)((?: (?:artifact|battle|creature|enchantment|land|planeswalker))*)/g;

/**
 * The types and subtypes of a token copy where the text gives them: the card's own for a copy
 * of itself, the copied object's one card type and subtype otherwise ("a copy of target
 * artifact you control"), and what its "except" says it is ("except it's a Food artifact ...
 * and it loses all other card types": Shelob, Child of Ungoliant).
 */
function copyTypes(
  token: TokenSpec,
  card: LabelCard,
  ctx: Ctx,
): { types: string[]; subtypes: string[] } {
  // In a granted ability ("It gains myriad"), "~" is what receives it.
  const of = isSelf(token.copyOf!) && ctx.granted ? ctx.receiver : token.copyOf!;
  let types: string[] = [];
  let subtypes: string[] = [];
  if (!of) {
    // A receiver the text does not name: its types are unknown.
  } else if (isSelf(of)) ({ types, subtypes } = typeLineFacts(faceTypeLine(card, ctx.face)));
  else {
    const named = objectTypes(of).filter((t) => CARD_TYPES.has(t));
    const limits = objectLimits(of);
    // Alternatives ("artifact or creature") leave the type open.
    if (named.length === 1 && !(of.alts?.length ?? 0)) {
      types = [...limits.flatMap((l) => (/^type:[a-z]+$/.test(l) ? [l.slice(5)] : [])), named[0]!];
      subtypes = limits.flatMap((l) => (/^subtype:[^|]+$/.test(l) ? [l.slice(8)] : []));
    }
  }
  const except = token.except ?? '';
  for (const m of except.matchAll(EXCEPT_IS)) {
    const subs = m[1]!.trim().split(' ').filter(Boolean);
    const ts = m[2]!.trim().split(' ').filter(Boolean);
    // "It's a 1/1 green Frog" sets its creature types; "in addition to its other types" adds.
    const adds = /^ in addition to its other types\b/.test(except.slice(m.index + m[0].length));
    if (subs.length) subtypes = adds ? [...new Set([...subtypes, ...subs])] : subs;
    types = /\bloses all other card types\b/.test(except) && ts.length ? ts : [...types, ...ts];
  }
  return { types: [...new Set(types)], subtypes };
}

/**
 * A manifested or cloaked card: a face-down 2/2 colorless creature with no name or creature
 * type, and ward {2} when cloaked. Its count is the cards put face down: "the top two cards",
 * "manifest dread twice", "for each permanent exiled this way"; "your hand" is an open number.
 */
function faceDownToken(rec: EffectRecord): LabelToken {
  const o = objectOf(rec);
  const open = o && objectSelect(o) === 'each' && !o.count && !objectLimits(o).includes('top');
  const count = amountOf(rec) ?? o?.count ?? (open ? { text: o.text } : { value: 1 });
  return {
    count,
    power: '2',
    toughness: '2',
    colors: ['C'],
    types: ['creature'],
    subtypes: [],
    ...(detailOf(rec) === 'cloak' ? { keywords: ['ward {2}'] } : {}),
  };
}

/** An amass record's Army: "amass Zombies 2" makes a 0/0 black Zombie Army creature token. */
function amassToken(rec: EffectRecord): LabelToken | undefined {
  // "Amass Orcs X." opens an ability with a capital: only the type must be capitalized.
  const m = /\b[Aa]mass(?:es)? ([A-Z][\w'-]*?)s? (?:\d+|X|[a-z]+)\b/.exec(recordText(rec));
  if (!m) return undefined;
  return {
    count: { value: 1 },
    power: '0',
    toughness: '0',
    colors: ['B'],
    types: ['creature'],
    subtypes: [m[1]!, 'Army'],
  };
}

/** Verbs that take a token away again: what the same ability does to its tokens later. */
const UNMAKE_VERBS = new Set([
  'sacrifice',
  'force-sacrifice',
  'exile',
  'destroy',
  'bounce',
  'tuck',
]);

/**
 * The same ability takes the tokens it made away again ("Sacrifice that token at end of combat",
 * "Exile them at the beginning of the next end step"): they last a turn at most.
 */
function temporaryTokens(maker: Info, list: Info[]): boolean {
  const at = list.indexOf(maker);
  if (at < 0) return false;
  return list.slice(at + 1).some((x) => {
    const o = x.object;
    if (!o || !UNMAKE_VERBS.has(verbOf(x.rec)) || conditionTexts(x.rec).length) return false;
    if (objectLimits(o).includes('made-here')) return true;
    // "That token gains haste. Exile it": a reference to the token through the records between.
    const points = (r: EffectRecord, to: Info): boolean => {
      const ref = objectRef(objectOf(r) ?? o)?.at;
      if (!ref || ref.ability !== undefined) return false;
      const n = to.path.length;
      return to.path[n - 2] === ref.sentence && to.path[n - 1] === ref.effect;
    };
    if (points(x.rec, maker)) return true;
    const via = list.find((y) => y !== x && points(x.rec, y));
    return !!via && points(via.rec, maker);
  });
}

/** "If you control no Snakes", "if you don't control a Glimmer creature", "fewer than two Devil tokens". */
const NONE_OF =
  /^if you (?:control no|don't control an?|do not control an?|control fewer than (\w+)) (.+)$/i;

/**
 * The most tokens a maker keeps at once: it makes them only while you control fewer of their kind
 * than a number (Ophiomancer's "if you control no Snakes" is 1). The kind must be the token's: a
 * subtype, a keyword, or creatures for a creature token.
 */
function mostKept(t: TokenSpec, conditions: string[]): number | undefined {
  for (const c of conditions) {
    const m = NONE_OF.exec(c.trim());
    if (!m) continue;
    const words = m[2]!
      .toLowerCase()
      .replace(/\btokens?\b/g, '')
      .split(/[\s,]+/);
    const kinds = [
      ...t.subtypes.flatMap((s) => [s.toLowerCase(), `${s.toLowerCase()}s`]),
      ...(t.keywords ?? []).map((k) => k.toLowerCase()),
      ...(t.types.includes('creature') ? ['creature', 'creatures'] : []),
    ];
    if (!words.some((w) => kinds.includes(w))) continue;
    const n = m[1] ? (COUNT_WORDS[m[1].toLowerCase()] ?? Number(m[1])) : 1;
    if (Number.isInteger(n) && n > 0) return n;
  }
  return undefined;
}

/** "As long as it entered this turn", said of the card itself. */
const ENTERED_THIS_TURN =
  /^as long as (?:~|it|he|she|this (?:creature|aura|enchantment|artifact|permanent|planeswalker)) entered this turn$/i;

function finish(
  d: Draft,
  pathOf: Map<Info, number[]>,
  card: LabelCard,
  listOf?: Map<Info, Info[]>,
): CardLabel {
  const recs = d.infos.map((i) => i.rec);
  const first = recs[0];
  const token = d.def.label === 'token-maker' && first ? tokenOf(first) : undefined;
  // "As long as this creature entered this turn, creatures you control have haste": the turn
  // the card enters, once (Keldon Strike Team).
  const enteredTurn = d.conditions.some((c) => ENTERED_THIS_TURN.test(c));
  if (enteredTurn) d = { ...d, conditions: d.conditions.filter((c) => !ENTERED_THIS_TURN.test(c)) };
  const duration = enteredTurn
    ? 'end-of-turn'
    : (d.infos[0]?.duration ?? (first ? durationOf(first) : undefined));
  const stats = first ? statsOf(first) : undefined;
  // A keyword counter grants its keyword, which the label names as a grant does ("a trample
  // counter": `keywords: [trample]`).
  const counted =
    d.kind === 'counter' && first && verbOf(first) === 'put-counters'
      ? counterOf(first)
      : undefined;
  const keywords = (
    first ? (d.tokenKeywordRe ? (tokenOf(first)?.keywords ?? []) : keywordsOf(first)) : []
  )
    .filter((k) => !(d.keywordRe ?? d.tokenKeywordRe) || (d.keywordRe ?? d.tokenKeywordRe)!.test(k))
    .concat(counted && !/\d/.test(counted) ? [counted] : []);
  const ctx = d.ctx;
  let lt: LabelToken | undefined;
  if (token) {
    const { text: _t, copyOf, ...rest } = token;
    const list = d.infos[0] ? listOf?.get(d.infos[0]) : undefined;
    const most = mostKept(token, d.conditions);
    lt = {
      ...rest,
      ...(copyOf ? { ...copyTypes(token, card, ctx), copy: true as const } : {}),
      ...(list && temporaryTokens(d.infos[0]!, list) ? { temporary: true as const } : {}),
      ...(most !== undefined ? { most } : {}),
    };
  } else if (first && verbOf(first) === 'amass') lt = amassToken(first);
  else if (first && verbOf(first) === 'manifest' && d.def.label === 'token-maker')
    lt = faceDownToken(first);
  return {
    label: d.def.label,
    ability: ctx.ability,
    ...(ctx.face ? { face: ctx.face } : {}),
    records: d.infos.map((i) => pathOf.get(i) ?? i.path),
    repeatable: !enteredTurn && labelRepeats(ctx, recs),
    ...(ctx.uses !== undefined && !enteredTurn && labelRepeats(ctx, recs)
      ? { uses: ctx.uses }
      : {}),
    ...(ctx.speed ? { speed: ctx.speed } : {}),
    ...(ctx.cost ? { cost: ctx.cost.cost } : {}),
    ...(ctx.trigger ? { trigger: ctx.trigger.text } : {}),
    scope: d.scope,
    side: ctx.both ? 'both' : ctx.flip ? FLIPPED[d.side] : d.side,
    ...(d.object ? { object: d.object } : {}),
    // A holder of a holder's grant is the same permanent.
    limits: [...new Set(d.limits)],
    ...(d.conditions.length ? { condition: [...new Set(d.conditions)].join('; ') } : {}),
    ...(d.choices?.length ? { choice: [...new Set(d.choices)].join('; ') } : {}),
    ...(d.unless ? { unless: d.unless } : {}),
    // A token's keyword is no amount: the record's amount counts the tokens. An Incubator's
    // amount is its counters: one token. Support's is the creatures: one counter each.
    ...(lt && first && (detailOf(first) === INCUBATE || verbOf(first) === 'manifest')
      ? { amount: lt.count }
      : first && detailOf(first) === 'support'
        ? { amount: { value: 1 } }
        : d.amount && !d.tokenKeywordRe
          ? { amount: d.amount }
          : {}),
    ...(d.kind ? { kind: d.kind } : {}),
    ...(d.needs ? { needs: d.needs } : {}),
    ...(duration ? { duration } : {}),
    ...(stats ? { stats } : {}),
    ...(keywords.length ? { keywords } : {}),
    ...(lt ? { token: lt } : {}),
    ...(d.cards ? { cards: d.cards } : {}),
    ...(recs.length && recs.every(isOptional) ? { optional: true as const } : {}),
    ...(ctx.granted ? { granted: true as const } : {}),
    ...(ctx.keyword ? { keyword: ctx.keyword } : {}),
    ...(ctx.partial ? { partial: true as const } : {}),
  };
}

/** Limits whose alternatives join with "|", as the object reader writes them ("subtype:Elf|Wizard"). */
const ALTERNATIVE_LIMIT = /^(subtype|color|type|supertype|keyword):(.+)$/;

/**
 * Two parts' limits joined: the label reaches what any part reaches, so only a limit both have
 * narrows it, and the same kind of limit on both joins its alternatives (Death Baron's
 * "Skeletons you control and other Zombies you control" is `subtype:Skeleton|Zombie`).
 */
function joinLimits(a: string[], b: string[]): string[] {
  const out = a.filter((x) => b.includes(x));
  const alternatives = (ls: string[]) =>
    new Map(
      ls.flatMap((x) => {
        const m = ALTERNATIVE_LIMIT.exec(x);
        return m && !out.includes(x) ? [[m[1]!, m[2]!.split('|')] as const] : [];
      }),
    );
  const right = alternatives(b);
  for (const [kind, values] of alternatives(a)) {
    const more = right.get(kind);
    if (more) out.push(`${kind}:${[...new Set([...values, ...more])].join('|')}`);
  }
  return out;
}

/** Alternative types that name no narrower kind of the object. */
const GENERIC_ALTERNATIVES = new Set(['card', 'permanent', 'object', 'spell']);

/**
 * What an object's alternatives narrow it to, joined as two records' limits are ("Saproling
 * creatures and other Treefolk creatures" is `subtype:Saproling|Treefolk`). When every
 * alternative narrows the object in its own way, one limit says each, joined by "|", an
 * alternative's own limits by "+": Icy Reception's "target creature or legendary spell" is
 * `type:creature|supertype:legendary`. One alternative that does not narrow it ("target
 * spell or ability") leaves the object whole.
 */
function altLimits(o: EffectObject): string[] {
  const alts = o.alts ?? [];
  if (alts.length < 2) return [];
  const joined = alts
    .map((a) => a.limits)
    .reduce(joinLimits)
    .filter((x) => !o.limits.includes(x));
  if (joined.length) return joined;
  const types = objectTypes(o);
  // A subtype names its type: "Mountain" is `subtype:Mountain`, no `type:land` beside it.
  const parts = alts.map((a) => [
    ...(types.includes(a.type) ||
    GENERIC_ALTERNATIVES.has(a.type) ||
    a.limits.some((l) => l.startsWith('subtype:'))
      ? []
      : [`type:${a.type}`]),
    ...a.limits.filter((l) => !o.limits.includes(l)),
  ]);
  if (parts.some((p) => p.length === 0)) return [];
  return [[...new Set(parts.map((p) => p.join('+')))].join('|')];
}

/**
 * Drafts of a `noGain` rule, less those whose ability also gains you something: another of its
 * labels helps you or harms an opponent ("You draw two cards and you lose 2 life"). A sacrifice
 * outlet is the harm itself, and a drawback no gain. An ability with words left unread may gain
 * what they say, so it has none.
 */
function withoutGain(drafts: Draft[], listOf: Map<Info, Info[]>): Draft[] {
  if (!drafts.some((d) => d.noGain)) return drafts;
  // Card counts copy the context, so the list a draft's records sit in names its ability.
  const ability = (d: Draft) => (d.infos[0] ? listOf.get(d.infos[0]) : undefined) ?? d.ctx;
  const gains = (d: Draft) => {
    if (d.def.reader === 'costSacrifice' || d.def.label === 'sacrifice-outlet' || d.noGain)
      return false;
    const side = d.ctx.both ? 'both' : d.ctx.flip ? FLIPPED[d.side] : d.side;
    return (d.aim ?? d.def.aim) === 'help' ? side !== 'opponents' : side !== 'yours';
  };
  // "If you don't, sacrifice this creature and draw a card": a card only on the harm's own branch
  // softens the harm and buys nothing (Lim-Dul's Paladin). Another gain there is what the harm
  // pays for (Fraying Line's sweep).
  // The gain's leading record says where it sits (a card count's first gain).
  const consolation = (x: Draft, d: Draft) =>
    CARD_GAINS.has(x.def.label) &&
    !!x.infos[0] &&
    BRANCH_RIDERS.some(
      (k) => hasRider(x.infos[0]!.rec, k) && d.infos.some((j) => hasRider(j.rec, k)),
    );
  return drafts.filter(
    (d) =>
      !d.noGain ||
      (!d.ctx.partial &&
        !drafts.some(
          (x) => x.def !== d.def && ability(x) === ability(d) && gains(x) && !consolation(x, d),
        )),
  );
}

/**
 * "Whenever a creature you control becomes blocked, you may exile it. You may play that card
 * from exile this turn" (Norin, Swift Survivalist): the card played was your permanent
 * already, so no card is gained.
 */
function exiledPermanent(info: Info, list: Info[]): boolean {
  const at = objectRef(objectOf(info.rec)!)?.at;
  if (!at || at.ability !== undefined) return false;
  const src = list.find(
    (x) => x.path[x.path.length - 2] === at.sentence && x.path[x.path.length - 1] === at.effect,
  );
  const so = src && objectOf(src.rec);
  // An opponent's creature exiled for you to cast is theirs gained (Hurl Through Hell).
  const whose = src?.object ? objectWhose(src.object) : 'any';
  return (
    !!so &&
    verbOf(src.rec) === 'exile' &&
    !/^card/.test(objectKind(so)) &&
    !isSelf(so) &&
    whose === 'yours'
  );
}

/** A fixed count, not "for each opponent" or X. */
const plainAmount = (a: CardLabel['amount']): boolean => !!a && !a.text && !a.each && !a.stat;

/** Two record paths in one sentence: the same path but for the last step. */
const sameSentence = (a: number[] | undefined, b: number[] | undefined): boolean =>
  !!a && !!b && a.length === b.length && a.slice(0, -1).every((x, i) => x === b[i]);

/** Grant durations that end before the card does: a quoted ability given for them is brief too. */
const BRIEF_GRANT = new Set(['end-of-turn', 'combat', 'next-turn']);

/** Labels of one ability, cost, kind, and condition that fall on the same side join into one. */
function merge(labels: CardLabel[]): CardLabel[] {
  const out: CardLabel[] = [];
  const byKey = new Map<string, CardLabel>();
  for (const l of labels) {
    // The cost keeps an overloaded spell apart from the same spell cast for one target.
    // A part on another condition stays apart: "deals 1 damage to any target. If that land is a
    // Mountain, ... 2 damage instead" is a sure 1 and a conditional 2, not a conditional 1.
    const key = `${l.label}|${l.ability}|${l.granted ? 1 : 0}|${l.keyword ?? ''}|${l.kind ?? ''}|${l.side}|${l.cost?.text ?? ''}|${l.condition ?? ''}`;
    const m = byKey.get(key);
    if (!m) {
      byKey.set(key, l);
      out.push(l);
      continue;
    }
    // "Create a 1/1 Dinosaur ... and a 1/1 Human Soldier": two tokens, not one. Only in one
    // sentence: a later one may replace the first ("If you're the monarch, ... instead").
    const [a, b] = [m.amount?.value, l.amount?.value];
    if (
      m.label === 'token-maker' &&
      typeof a === 'number' &&
      typeof b === 'number' &&
      plainAmount(m.amount) &&
      plainAmount(l.amount) &&
      sameSentence(m.records[0], l.records[0])
    )
      m.amount = { ...m.amount!, value: a + b };
    m.records.push(...l.records);
    if (l.object) m.object = [...new Set([...(m.object ?? []), ...l.object])];
    // "Gains trample if it's red, and gains vigilance if it's white": both keywords are given.
    if (l.keywords) m.keywords = [...new Set([...(m.keywords ?? []), ...l.keywords])];
    m.limits = joinLimits(m.limits, l.limits);
    if (SCOPE_RANK[l.scope] > SCOPE_RANK[m.scope]) m.scope = l.scope;
    if (l.choice && l.choice !== m.choice)
      m.choice = m.choice ? `${m.choice}; ${l.choice}` : l.choice;
    if (l.unless && !m.unless) m.unless = l.unless;
    if (!l.optional) delete m.optional;
  }
  return out;
}

/**
 * A grant to every permanent of a kind whose cost sacrifices its holder, not the card by name:
 * each holder brings its own (Mindlash Sliver's "Sacrifice this permanent").
 */
function holderSpent(ctx: Ctx): boolean {
  const cost = ctx.cost?.cost;
  return (
    !!ctx.granted &&
    !ctx.madeToken &&
    ctx.receiver !== undefined &&
    objectSelect(ctx.receiver) === 'each' &&
    (cost?.parts ?? []).includes('sacrifice-self') &&
    !(cost?.text ?? '').includes('~')
  );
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
  const ctxs = printedContexts(effects, card, rules);
  markGivenAway(effects, ctxs);
  const names = cardNames(card);
  const abs = abilitiesOf(effects);
  const views = attachedViews(effects, card, rules);
  const marks = counterMarks(effects);
  const tokenTypes = madeTokenTypes(effects);
  const recordAt = (at: RefAt): EffectRecord | undefined => {
    const a = abs[at.ability!];
    const s = a ? sentencesOf(a)[at.sentence] : undefined;
    return s ? recordsIn(s)[at.effect] : undefined;
  };
  const optsFor = (ctx: Ctx): InfoOptions => {
    const attached = views.get(ctx.face);
    return {
      trigger: ctx.trigger?.normalized ?? '',
      ...(attached ? { attached } : {}),
      marks,
      rules,
      tokenTypes,
      objectAt: (at) => {
        const rec = recordAt(at);
        return rec ? objectOf(rec) : undefined;
      },
      recordAt,
    };
  };
  const lists = abs.map((a, i) => infosOf(sentencesOf(a), optsFor(ctxs[i]!)));
  sagaDurations(effects, card, lists, names);
  const drafts: Draft[] = [];
  const pathOf = new Map<Info, number[]>();
  // A spell face's lines count their cards together; every other ability alone.
  const byKey = new Map<string, Member[]>();
  const keys = unitKeys(effects, ctxs);
  const recast = card.keywords.map((k) => k.toLowerCase()).find((k) => rules.castAgain.has(k));
  const reenters = card.keywords.some((k) => rules.entersAgain.has(k.toLowerCase()));
  ctxs.forEach((ctx, i) => {
    const k = keys[i]!;
    const spellFace = /\b(?:Instant|Sorcery)\b/.test(faceTypeLine(card, ctx.face));
    const m: Member = { ctx, list: lists[i]! };
    // One card, two casts or two entries: the cards it draws count twice (the guideline's count).
    if (recast !== undefined && spellFace && /^(?:spell|mode):/.test(k)) {
      m.times = 2;
      if (!byKey.has(k)) m.spends = rules.castAgain.get(recast)!;
    } else if (
      reenters &&
      !spellFace &&
      ctx.shape === 'triggered' &&
      /^~ enters\b/.test(ctx.trigger?.normalized ?? '')
    )
      m.times = 2;
    byKey.set(k, [...(byKey.get(k) ?? []), m]);
  });
  const units = [...byKey.values()];
  const listOf = new Map<Info, Info[]>();
  const visit = (ctx: Ctx, list: Info[], depth: number) => {
    for (const x of list) listOf.set(x, list);
    for (const def of rules.labels) {
      if (def.rules.length) drafts.push(...ruleDrafts(def, list, ctx, rules));
      const reader = def.reader ? READERS[def.reader] : undefined;
      if (reader && reader !== 'unit') drafts.push(...reader({ def, ctx, list, rules }));
    }
    // A quoted ability is read as one of the card's; given to an opponent, its sides turn round.
    if (depth > 2) return;
    list.forEach((info, at) => {
      const who = whoOf(info.rec);
      const made = tokenObject(info.rec);
      // Tokens are the creating player's: "its controller creates a Treasure token".
      const holder = made ? playerSide(who, { aim: 'help', ctx, list, at, rules }) : undefined;
      const theirs = holder
        ? holder === 'opponents'
        : // The holder of a quoted ability is its "~", already on the side the grant gave it to
          // (Mana Chains' "Cumulative upkeep {1}" on an opponent's creature).
          (info.object !== undefined &&
            objectWhose(info.object) === 'opponent' &&
            !(ctx.granted && objectLimits(info.object).includes('holder'))) ||
          (who !== undefined && OPPONENT_WHO.has(who)) ||
          // "The chosen permanents become Treasure artifacts with '...' and lose all other
          // abilities": an answer, so what they are given is their controller's.
          // Not what you put onto the battlefield as Food (Supper for Spiders): only an aimed one.
          (info.object !== undefined &&
            objectWhose(info.object) === 'any' &&
            aimed(info, list) &&
            list.some(
              (x) =>
                unmakes(x.rec) && x.object !== undefined && x.object.text === info.object!.text,
            ));
      const receiver =
        made ?? (info.object && !isPlayerObject(info.object) ? info.object : undefined);
      grantedOf(info.rec).forEach((g, gi) => {
        const inner = infosOf(sentencesOf(g), {
          ...(receiver ? { receiver } : {}),
          names,
          trigger: triggerOf(g)?.normalized ?? '',
          marks,
          rules,
        });
        for (const x of inner) pathOf.set(x, [...(pathOf.get(info) ?? info.path), gi, ...x.path]);
        const duration = durationOf(info.rec);
        const given = labelConditions(info, ctx);
        // "Until end of turn, target creature ... gain 'This creature can't block'": what the
        // quoted ability does lasts only as long as the grant.
        if (duration && BRIEF_GRANT.has(duration))
          for (const x of inner)
            if (!x.duration && durationOf(x.rec) === 'while') x.duration = duration;
        const gctx = grantedContext(ctx, g, {
          theirs,
          ...(receiver ? { receiver } : {}),
          ...(duration ? { duration } : {}),
          verb: verbOf(info.rec),
          ...(holder === 'both' ? { both: true } : {}),
          ...(given.length ? { conditions: given } : {}),
          // "Copy it ... the copy gains haste and 'At the beginning of the end step, sacrifice
          // this permanent'": the copy's own, as a token's is.
          ...(list.slice(0, at).some((x) => verbOf(x.rec) === 'copy' && pointsAt(info.rec, x))
            ? { copied: true }
            : {}),
        });
        // A token that uses itself up (a Clue, a Blood token), made by an ability that discards
        // for it, counts its cards with that ability: Resonance Technician's "you may discard a
        // card. If you do, investigate twice" pays for the two Clues' draws.
        const maker =
          made &&
          (readCost(costOf(g))?.cost.parts ?? []).includes('sacrifice-self') &&
          ((ctx.cost?.discards ?? 0) > 0 ||
            list.some((x) => verbOf(x.rec) === 'discard' && (whoOf(x.rec) ?? 'you') === 'you'))
            ? units.find((u) => u.some((m) => m.ctx === ctx))
            : undefined;
        if (maker) maker.push({ ctx: gctx, list: inner });
        else units.push([{ ctx: gctx, list: inner }]);
        visit(gctx, inner, depth + 1);
      });
    });
  };
  ctxs.forEach((ctx, i) => visit(ctx, lists[i]!, 0));
  // Overload: the same spell again with "each" for "target", for its overload cost.
  const overload = overloadCosts(effects);
  ctxs.forEach((ctx, i) => {
    const cost = overload.get(ctx.face);
    if (!cost || ctx.shape !== 'spell') return;
    const octx: Ctx = {
      ...ctx,
      cost: readCost(cost)!,
      condition: [ctx.condition, 'if cast for its overload cost'].filter(Boolean).join('; '),
    };
    visit(octx, infosOf(sentencesOf(abs[i]!), { ...optsFor(ctx), overload: true }), 0);
  });
  // What the keywords of a keyword line stand for, each an ability of the card's own.
  abs.forEach((a, i) =>
    keywordAbilitiesOf(a).forEach((k, ki) => {
      const list = infosOf(sentencesOf(k), {
        prefix: [-(ki + 1)],
        trigger: triggerOf(k)?.normalized ?? '',
        rules,
      });
      const kctx = keywordContext(ctxs[i]!, k, card);
      units.push([{ ctx: kctx, list }]);
      visit(kctx, list, 0);
    }),
  );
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
  const labels = merge(withoutGain(drafts, listOf).map((d) => finish(d, pathOf, card, listOf)));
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
