// Blind gold sets for the labeller's effects layer (PLAN-labeller.md, layer 2):
// cards whose correct readings were written by hand from their rules text and
// the verb definitions alone, before the reader was run on them
// (eval/labels/README.md). There are two sets of 200: the first, used to fix
// the reader, and a held-out set that stays a blind measure. The `--sample`
// mode picks a set's cards and prints only what a writer may see; it never
// runs the reader. With no flag it scores the reader against both sets: the
// summary goes to eval/labels/results.md (committed; counts only for the
// held-out set), every miss to data/review/labels/gold-misses.md and
// gold-misses-held-out.md (not committed).
//
// Usage: npm run labels:gold                 (score the reader)
//        npm run labels:gold -- --sample     (the cards, to write expectations for)
//        npm run labels:gold -- --sample --set held-out   (the held-out set's cards)
//        npm run labels:gold -- --sample --set final --structure   (with each ability's index)

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardEffects,
  cardLabels,
  cardWants,
  checkLabels,
  compileLabels,
  effectStructure,
  parsePack,
  selfNounPattern,
  type Amount,
  type CardLabel,
  type CardRecord,
  type CardWant,
  type CompiledLabelRules,
  type EffectObject,
  type EffectRecord,
  type Grammar,
  type LabellerConfig,
  type LabelsConfig,
  type SentenceEffects,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { ROOT } from './corpus.ts';
import { loadLabeller, table } from './labels-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const GOLD_DIR = path.join(ROOT, 'eval', 'labels');
const SUMMARY = path.join(GOLD_DIR, 'results.md');
const REVIEW_DIR = path.join(ROOT, 'data', 'review', 'labels');

/** A gold set: its files, the seed its cards were sampled with, and the sets it never repeats a card of. */
export interface GoldSet {
  /** The name `--set` takes. */
  name: string;
  title: string;
  dir: string;
  seed: number;
  excludes: string[];
  /** Its miss list (not committed). */
  misses: string;
  /**
   * Held out: its committed summary gives counts only, no card names, so it does not
   * show which cards miss (eval/labels/README.md).
   */
  heldOut: boolean;
  /** How many cards of each rarity band (`BANDS`) the sample takes. */
  take: Record<string, number>;
  /**
   * The sample also takes a card with no effect sentence whose keyword line holds a
   * keyword the keyword table reads as an ability (`text`, as cycling or prowess).
   */
  keywordLines?: true;
  /** Its gold also gives each card's labels and wants, which are scored too. */
  labelsAndWants?: true;
}

export const GOLD_SETS: GoldSet[] = [
  {
    name: 'first',
    title: 'First set (used to fix the reader)',
    dir: GOLD_DIR,
    seed: 771234,
    excludes: [],
    misses: path.join(REVIEW_DIR, 'gold-misses.md'),
    heldOut: false,
    take: { common: 80, uncommon: 70, rare: 50 },
  },
  {
    name: 'held-out',
    title: 'Held-out set',
    dir: path.join(GOLD_DIR, 'held-out'),
    seed: 882345,
    excludes: ['first'],
    misses: path.join(REVIEW_DIR, 'gold-misses-held-out.md'),
    heldOut: true,
    take: { common: 80, uncommon: 70, rare: 50 },
  },
  {
    name: 'final',
    title: 'Final set (records, labels and wants)',
    dir: path.join(GOLD_DIR, 'final'),
    seed: 440917,
    excludes: ['first', 'held-out'],
    misses: path.join(REVIEW_DIR, 'gold-misses-final.md'),
    heldOut: true,
    take: { common: 60, uncommon: 50, rare: 40 },
    keywordLines: true,
    labelsAndWants: true,
  },
];

function goldSet(name: string): GoldSet {
  const set = GOLD_SETS.find((s) => s.name === name);
  if (!set) throw new Error(`no gold set "${name}" (${GOLD_SETS.map((s) => s.name).join(', ')})`);
  return set;
}
/** The rarity bands a sample is spread over; each set says how many it takes of each. */
const BANDS: { name: string; rarities: string[] }[] = [
  { name: 'common', rarities: ['common'] },
  { name: 'uncommon', rarities: ['uncommon'] },
  { name: 'rare', rarities: ['rare', 'mythic'] },
];

// ---------------------------------------------------------------- the sample

/** mulberry32, as make-eval-pools.ts uses it: small, fast, and good enough for sampling. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The rarity band a card is sampled in, by its lowest printed rarity. */
export function bandOf(card: CardRecord): string | undefined {
  return BANDS.find((b) => card.rarity && b.rarities.includes(card.rarity))?.name;
}

/**
 * Whether a keyword line holds a keyword the keyword table reads as an ability
 * (`text`), found as the effects layer finds it: the longest entry the keyword
 * as printed is, or starts with before a space or a dash.
 */
export function keywordLineDoes(
  parts: { text: string }[],
  table: Pick<LabellerConfig['keywordAbilities'][number], 'keyword' | 'text'>[],
): boolean {
  const entries = [...table].sort((a, b) => b.keyword.length - a.keyword.length);
  return parts.some((p) => {
    const lower = p.text.toLowerCase();
    const e = entries.find(
      (k) =>
        lower === k.keyword ||
        lower.startsWith(`${k.keyword} `) ||
        lower.startsWith(`${k.keyword}—`),
    );
    return e?.text !== undefined;
  });
}

/**
 * A gold set's cards: not from Un-sets, with at least one effect sentence by
 * the structure layer (or, for a set with `keywordLines`, a keyword line that
 * stands for an ability), not in a set it excludes, and spread over the rarity
 * bands. Each band is shuffled in oracle id order with one generator seeded by
 * the set, so the pick is deterministic. The effects layer is never run: the
 * keyword table is read as data.
 */
export function sampleCards(cards: CardRecord[], setName = 'first'): CardRecord[] {
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const table = (
    JSON.parse(readFileSync(path.join(ROOT, 'config', 'labeller.json'), 'utf8')) as LabellerConfig
  ).keywordAbilities;
  const sorted = cards
    .filter((c) => !c.unset)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const hasSentence = new Set(
    sorted
      .filter((c) => effectStructure(c, config).abilities.some((a) => a.sentences.length > 0))
      .map((c) => c.id),
  );
  const keywordDoes = (c: CardRecord) =>
    effectStructure(c, config).abilities.some(
      (a) => a.shape === 'keyword' && keywordLineDoes(a.keywords ?? [], table),
    );
  const pick = (name: string): CardRecord[] => {
    const set = goldSet(name);
    const excluded = new Set(set.excludes.flatMap((n) => pick(n).map((c) => c.id)));
    const eligible = sorted.filter(
      (c) => hasSentence.has(c.id) || (set.keywordLines === true && keywordDoes(c)),
    );
    const rand = prng(set.seed);
    const out: CardRecord[] = [];
    for (const band of BANDS) {
      const pool = eligible.filter((c) => bandOf(c) === band.name && !excluded.has(c.id));
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pool[i], pool[j]] = [pool[j]!, pool[i]!];
      }
      out.push(...pool.slice(0, set.take[band.name] ?? 0));
    }
    return out;
  };
  return pick(setName);
}

/**
 * The sample as a writer sees it: name, oracle id, type line, mana cost and
 * rules text; with `structure`, also each ability as the structure layer splits
 * it (its index, which labels and wants name, its shape, and its sentences).
 */
function printSample(cards: CardRecord[], structure: boolean): void {
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const lines: string[] = [];
  cards.forEach((c, i) => {
    lines.push(`## ${i + 1}. ${c.name}`);
    lines.push(`- oracle id: ${c.id}`);
    lines.push(`- type line: ${c.typeLine}`);
    lines.push(`- mana cost: ${c.manaCost ?? ''}`);
    lines.push('');
    lines.push(c.text);
    lines.push('');
    if (!structure) return;
    effectStructure(c, config).abilities.forEach((a, ai) => {
      const head = [
        a.cost && `cost: ${a.cost.text}`,
        a.trigger && `trigger: ${a.trigger.text}`,
        a.condition && `if: ${a.condition.text}`,
        a.keywords && `keywords: ${a.keywords.map((k) => k.text).join(' | ')}`,
      ].filter(Boolean);
      lines.push(
        `- ability ${ai} (${a.shape}): ${a.text}${head.length ? ` [${head.join('; ')}]` : ''}`,
      );
      for (const s of a.sentences) lines.push(`  - ${s.text}`);
    });
    lines.push('');
  });
  console.log(lines.join('\n'));
}

// ---------------------------------------------------------------- the gold format

/** An expected object: only the fields the text makes certain. */
export interface GoldObject {
  kind?: string;
  types?: string[];
  whose?: string;
  select?: string;
  count?: number | 'X';
  upTo?: true;
}

/** An expected record: `verb`, and only the fields the text makes certain. */
export interface GoldRecord {
  verb: string;
  who?: string;
  amount?: number | 'X' | 'for-each';
  duration?: string;
  optional?: true;
  stats?: string;
  keywords?: string[];
  counter?: string;
  to?: string;
  from?: string;
  tapped?: true;
  /** A token created attacking, or a permanent put onto the battlefield attacking. */
  attacking?: true;
  object?: GoldObject;
  other?: GoldObject;
  source?: GoldObject;
}

export interface GoldSentence {
  text: string;
  /** null: the verb list cannot express the sentence. */
  effects: GoldRecord[] | null;
  why?: string;
  note?: string;
  /** What a triage correction changed, and why (eval/labels/README.md). */
  corrected?: string;
}

export interface GoldAbility {
  shape: string;
  sentences: GoldSentence[];
}

/**
 * An expected label (docs/guides/labels.md): the label, the ability it sits on
 * (its index in `cardEffects(card).abilities`), and only the attributes the
 * writer is sure of.
 */
export interface GoldLabel {
  label: string;
  ability: number;
  repeatable?: boolean;
  scope?: string;
  side?: string;
  kind?: string;
  note?: string;
  corrected?: string;
}

/** A label the card must not carry: on that ability, or anywhere when `ability` is left out. */
export interface GoldNotLabel {
  label: string;
  ability?: number;
  why: string;
  corrected?: string;
}

/** An expected want's object: only its kind, card types and subtypes. */
export interface GoldWantObject {
  kind?: string;
  types?: string[];
  subtypes?: string[];
}

/**
 * An expected want (docs/guides/wants.md): ability, place, event or state and
 * strength, which a reader want must share, and only the other fields the
 * writer is sure of.
 */
export interface GoldWant {
  ability: number;
  from: string;
  event?: string;
  state?: string;
  strength: string;
  who?: string;
  self?: true;
  opponents?: true;
  object?: GoldWantObject;
  note?: string;
  corrected?: string;
}

export interface GoldCard {
  name: string;
  oracleId: string;
  abilities: GoldAbility[];
  /** Expected labels and wants: only sets that measure them (`GoldSet.labelsAndWants`) have them. */
  labels?: GoldLabel[];
  notLabels?: GoldNotLabel[];
  wants?: GoldWant[];
  /** The card wants nothing from the rest of the deck: a reader want it does not meet itself is false. */
  noWants?: true;
  /** Cases the guidelines did not settle, left out of the expectations. */
  notes?: string[];
}

// ---------------------------------------------------------------- comparing

export type Outcome = 'match' | 'unread' | 'wrong' | 'over-read' | 'agreed-unread' | 'missing';
export const OUTCOMES: Outcome[] = [
  'match',
  'unread',
  'wrong',
  'over-read',
  'agreed-unread',
  'missing',
];

const lower = (xs: string[] | undefined) => (xs ?? []).map((x) => x.toLowerCase()).sort();
const sameSet = (a: string[], b: string[] | undefined) =>
  JSON.stringify(lower(a)) === JSON.stringify(lower(b));
const statsOf = (s: string | undefined) => s?.replace(/\s+/g, '');

/** What a token or a "becomes" gives, for the fields a create-token or become-type record may leave to it. */
function made(r: EffectRecord) {
  const spec =
    r.verb === 'create-token' ? r.token : r.verb === 'become-type' ? r.becomes : undefined;
  return {
    count: r.token?.count,
    stats:
      spec?.power !== undefined && spec.toughness !== undefined
        ? `${spec.power}/${spec.toughness}`
        : undefined,
    keywords: spec?.keywords,
    tapped: r.token?.tapped,
    attacking: r.token?.attacking,
  };
}

function amountMatches(want: number | 'X' | 'for-each', got: Amount | undefined): boolean {
  if (!got) return false;
  if (want === 'for-each') return got.each !== undefined;
  return got.value === want;
}

/** The stated fields of an expected object the reader's object differs on, prefixed by `at`. */
function objectDiffs(at: string, want: GoldObject, got: EffectObject | undefined): string[] {
  const out: string[] = [];
  if (!got) return [at];
  if (want.kind !== undefined && want.kind !== got.kind) out.push(`${at}.kind`);
  if (want.types !== undefined && !sameSet(want.types, got.types)) out.push(`${at}.types`);
  if (want.whose !== undefined && want.whose !== got.whose) out.push(`${at}.whose`);
  if (want.select !== undefined && want.select !== got.select) out.push(`${at}.select`);
  if (want.count !== undefined && got.count?.value !== want.count) out.push(`${at}.count`);
  if (want.upTo !== undefined && got.upTo !== true) out.push(`${at}.upTo`);
  return out;
}

/** An attacking flag on the record itself, for a permanent put onto the battlefield attacking. */
const attackingOf = (r: EffectRecord): true | undefined =>
  (r as EffectRecord & { attacking?: true }).attacking;

/**
 * The fields a gold record states that the reader's record differs on; empty
 * when it matches. Fields the gold leaves out are not checked. A create-token
 * or become-type record may give its count, stats, keywords, tapped and
 * attacking flags in its token or `becomes`.
 */
export function recordDiffs(want: GoldRecord, got: EffectRecord): string[] {
  const out: string[] = [];
  const m = made(got);
  if (want.verb !== got.verb) out.push('verb');
  if (want.who !== undefined && want.who !== got.who) out.push('who');
  if (want.amount !== undefined && !amountMatches(want.amount, got.amount ?? m.count))
    out.push('amount');
  if (want.duration !== undefined && want.duration !== got.duration?.kind) out.push('duration');
  if (want.optional !== undefined && got.optional !== true) out.push('optional');
  if (want.stats !== undefined && statsOf(want.stats) !== statsOf(got.stats ?? m.stats))
    out.push('stats');
  if (want.keywords !== undefined && !sameSet(want.keywords, got.keywords ?? m.keywords))
    out.push('keywords');
  if (want.counter !== undefined && want.counter.toLowerCase() !== got.counter?.toLowerCase())
    out.push('counter');
  if (want.to !== undefined && want.to !== got.to) out.push('to');
  if (want.from !== undefined && want.from !== got.from) out.push('from');
  if (want.tapped !== undefined && (got.tapped ?? m.tapped) !== true) out.push('tapped');
  if (want.attacking !== undefined && (attackingOf(got) ?? m.attacking) !== true)
    out.push('attacking');
  if (want.object) out.push(...objectDiffs('object', want.object, got.object));
  if (want.other) out.push(...objectDiffs('other', want.other, got.other));
  if (want.source) out.push(...objectDiffs('source', want.source, got.source));
  return out;
}

export interface SentenceResult {
  outcome: Outcome;
  /** For a wrong sentence: the differing fields ("count" for the number of records). */
  fields: string[];
}

/**
 * One gold sentence against the reader's reading of it (undefined when no
 * reader sentence aligned). Records are compared in order; an extra or a
 * missing record is a miss.
 */
export function compareSentence(
  want: GoldSentence,
  got: Pick<SentenceEffects, 'effects' | 'unread'> | undefined,
): SentenceResult {
  if (!got) return { outcome: 'missing', fields: [] };
  if (want.effects === null)
    return {
      outcome: got.unread === undefined && got.effects.length > 0 ? 'over-read' : 'agreed-unread',
      fields: [],
    };
  if (got.unread !== undefined) return { outcome: 'unread', fields: [] };
  const fields = new Set<string>();
  if (want.effects.length !== got.effects.length) fields.add('count');
  want.effects.forEach((w, i) => {
    const g = got.effects[i];
    if (g) for (const f of recordDiffs(w, g)) fields.add(f);
  });
  return fields.size
    ? { outcome: 'wrong', fields: [...fields].sort() }
    : { outcome: 'match', fields: [] };
}

// ---------------------------------------------------------------- labels and wants

/** The reader's label fields a gold label may state. */
export type ReaderLabel = Pick<
  CardLabel,
  'label' | 'ability' | 'repeatable' | 'scope' | 'side' | 'kind'
>;

const LABEL_ATTRIBUTES = ['repeatable', 'scope', 'side', 'kind'] as const;

/** The attributes a gold label states that the reader's label differs on. */
export function labelDiffs(want: GoldLabel, got: ReaderLabel): string[] {
  return LABEL_ATTRIBUTES.filter((a) => want[a] !== undefined && want[a] !== got[a]);
}

export interface LabelResult {
  /** Expected labels, each found, missing, or found with a stated attribute wrong (`fields`). */
  expected: {
    want: GoldLabel;
    outcome: 'found' | 'missing' | 'attribute';
    fields: string[];
    got?: ReaderLabel;
  }[];
  /** `notLabels` the reader gave. */
  falseLabels: { want: GoldNotLabel; got: ReaderLabel }[];
  /** Reader labels no expected label took and no `notLabels` entry names: not errors. */
  extra: ReaderLabel[];
}

/**
 * One card's expected labels against the reader's. A gold label takes a reader
 * label of the same name on the same ability, each reader label once: first
 * those whose stated attributes all agree (found), then any left (an attribute
 * wrong); none left is missing. Labels the gold does not list are extra, not
 * errors, unless a `notLabels` entry names them.
 */
export function compareLabels(
  wants: GoldLabel[],
  notLabels: GoldNotLabel[],
  got: ReaderLabel[],
): LabelResult {
  const used = new Set<number>();
  const slot = new Map<number, number>();
  const take = (i: number, exact: boolean) => {
    const w = wants[i]!;
    const j = got.findIndex(
      (g, k) =>
        !used.has(k) &&
        g.label === w.label &&
        g.ability === w.ability &&
        (!exact || labelDiffs(w, g).length === 0),
    );
    if (j >= 0) {
      used.add(j);
      slot.set(i, j);
    }
  };
  wants.forEach((_, i) => take(i, true));
  wants.forEach((_, i) => slot.has(i) || take(i, false));
  const expected = wants.map((want, i) => {
    const j = slot.get(i);
    if (j === undefined) return { want, outcome: 'missing' as const, fields: [] };
    const g = got[j]!;
    const fields = labelDiffs(want, g);
    return {
      want,
      outcome: fields.length ? ('attribute' as const) : ('found' as const),
      fields,
      got: g,
    };
  });
  const falseLabels = notLabels.flatMap((want) =>
    got
      .filter(
        (g) => g.label === want.label && (want.ability === undefined || g.ability === want.ability),
      )
      .map((g) => ({ want, got: g })),
  );
  const named = new Set(falseLabels.map((f) => f.got));
  const extra = got.filter((g, k) => !used.has(k) && !named.has(g));
  return { expected, falseLabels, extra };
}

/** The reader's want fields a gold want may state. */
export type ReaderWant = Pick<
  CardWant,
  | 'ability'
  | 'from'
  | 'event'
  | 'state'
  | 'strength'
  | 'who'
  | 'self'
  | 'opponents'
  | 'object'
  | 'unread'
>;

/** The subtypes an object names, from its `subtype:` limits and its alternatives'. */
export function subtypesOf(o: EffectObject | undefined): string[] {
  if (!o) return [];
  const limits = [...o.limits, ...(o.alts ?? []).flatMap((a) => a.limits)];
  return [
    ...new Set(
      limits
        .filter((l) => l.startsWith('subtype:'))
        .flatMap((l) => l.slice('subtype:'.length).split('|')),
    ),
  ];
}

const sameWantKey = (w: GoldWant, g: ReaderWant) =>
  g.unread === undefined &&
  g.ability === w.ability &&
  g.from === w.from &&
  g.event === w.event &&
  g.state === w.state &&
  g.strength === w.strength;

/** The fields a gold want states beyond its key that the reader's want differs on. */
export function wantDiffs(want: GoldWant, got: ReaderWant): string[] {
  const out: string[] = [];
  if (want.who !== undefined && want.who !== got.who) out.push('who');
  if (want.self !== undefined && got.self !== true) out.push('self');
  if (want.opponents !== undefined && got.opponents !== true) out.push('opponents');
  const o = want.object;
  if (o) {
    if (o.kind !== undefined && o.kind !== got.object?.kind) out.push('object.kind');
    if (o.types !== undefined && !sameSet(o.types, got.object?.types)) out.push('object.types');
    if (o.subtypes !== undefined && !sameSet(o.subtypes, subtypesOf(got.object)))
      out.push('object.subtypes');
  }
  return out;
}

export interface WantResult {
  expected: {
    want: GoldWant;
    outcome: 'found' | 'missing' | 'field';
    fields: string[];
    got?: ReaderWant;
  }[];
  /** On a `noWants` card: reader wants the card does not meet by itself. */
  falseWants: ReaderWant[];
  /** Read reader wants no expected want took (not errors), and pieces the reader left unread. */
  extra: ReaderWant[];
  unread: ReaderWant[];
}

/**
 * One card's expected wants against the reader's. A gold want takes a read
 * reader want with the same ability, place, event or state, and strength,
 * each reader want once: first those whose stated fields all agree (found),
 * then any left (a field wrong); none left is missing. On a `noWants` card
 * every read reader want that is not `self` is a false want.
 */
export function compareWants(wants: GoldWant[], noWants: boolean, got: ReaderWant[]): WantResult {
  const used = new Set<number>();
  const slot = new Map<number, number>();
  const take = (i: number, exact: boolean) => {
    const w = wants[i]!;
    const j = got.findIndex(
      (g, k) => !used.has(k) && sameWantKey(w, g) && (!exact || wantDiffs(w, g).length === 0),
    );
    if (j >= 0) {
      used.add(j);
      slot.set(i, j);
    }
  };
  wants.forEach((_, i) => take(i, true));
  wants.forEach((_, i) => slot.has(i) || take(i, false));
  const expected = wants.map((want, i) => {
    const j = slot.get(i);
    if (j === undefined) return { want, outcome: 'missing' as const, fields: [] };
    const g = got[j]!;
    const fields = wantDiffs(want, g);
    return {
      want,
      outcome: fields.length ? ('field' as const) : ('found' as const),
      fields,
      got: g,
    };
  });
  const falseWants = noWants ? got.filter((g) => g.unread === undefined && g.self !== true) : [];
  return {
    expected,
    falseWants,
    extra: got.filter((g, k) => g.unread === undefined && !used.has(k) && !falseWants.includes(g)),
    unread: got.filter((g) => g.unread !== undefined),
  };
}

// ---------------------------------------------------------------- aligning

/** The card's own names, as the structure layer reads them: full, faces, before a comma, before " the ". */
function ownNames(card: CardRecord): RegExp[] {
  const names = new Set<string>();
  for (const n of [card.name, ...(card.faces ?? []).map((f) => f.name)]) {
    for (const part of n.split(' // ')) {
      names.add(part);
      const short = part.split(', ')[0]!;
      if (short.length >= 3) names.add(short);
      const the = / the /.exec(part);
      if (the && the.index >= 3) names.add(part.slice(0, the.index));
    }
  }
  return [...names]
    .filter((n) => n.length >= 3)
    .sort((a, b) => b.length - a.length)
    .map((n) => new RegExp(`(?<![\\w'])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'g'));
}

/**
 * A sentence as compared: the card's names and self nouns as "~", straight
 * quotes, a plain minus, single spaces, no space before punctuation, lower case.
 */
export function alignText(text: string, names: RegExp[], selfNoun: RegExp): string {
  let t = text
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/−/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  for (const re of names) t = t.replace(re, '~');
  t = t.replace(selfNoun, '~');
  return t.replace(/ ([.,;:])/g, '$1').toLowerCase();
}

const noStop = (t: string) => t.replace(/\.$/, '');

interface ReaderSentence {
  ability: number;
  shape: string;
  key: string;
  sentence: SentenceEffects;
}

/** The reader's sentences of a group, read as one: the records joined, unread when any part is. */
function joined(group: ReaderSentence[]): Pick<SentenceEffects, 'effects' | 'unread'> {
  const unread = group.find((s) => s.sentence.unread !== undefined)?.sentence.unread;
  return {
    effects: group.flatMap((s) => s.sentence.effects),
    ...(unread !== undefined ? { unread } : {}),
  };
}

/**
 * Align each gold sentence with the first unused reader sentence, in card order
 * from the last one aligned, whose text equals it or ends with it after a
 * trigger or cost written out (", " or ": "), or with a run of consecutive reader sentences that make it
 * up (the reader split it where the structure did not).
 */
export function alignSentences(
  gold: string[],
  reader: { key: string }[],
): (number[] | undefined)[] {
  const used = new Set<number>();
  let from = 0;
  const one = (g: string, i: number) => {
    const r = noStop(reader[i]!.key);
    // A written-out trigger or cost ends in ", " or ": " before the effect.
    const after = (long: string, end: string) =>
      long.endsWith(`, ${end}`) || long.endsWith(`: ${end}`);
    return r === g || after(g, r) || after(r, g);
  };
  const all = reader.map((_, i) => i);
  return gold.map((full) => {
    const g = noStop(full);
    const order = [...all.filter((i) => i >= from), ...all.filter((i) => i < from)].filter(
      (i) => !used.has(i),
    );
    for (const i of order)
      if (one(g, i)) {
        used.add(i);
        from = i + 1;
        return [i];
      }
    for (const i of order) {
      let text = reader[i]!.key;
      const run = [i];
      for (let j = i + 1; j < reader.length && !used.has(j) && full.startsWith(text); j++) {
        text = `${text} ${reader[j]!.key}`;
        run.push(j);
        if (noStop(text) === g) {
          for (const k of run) used.add(k);
          from = j + 1;
          return run;
        }
      }
    }
    return undefined;
  });
}

// ---------------------------------------------------------------- scoring

export interface Scored {
  card: GoldCard;
  band: string;
  ability: number;
  shape: string;
  readerShape?: string;
  sentence: GoldSentence;
  result: SentenceResult;
  got?: Pick<SentenceEffects, 'effects' | 'unread'>;
}

function loadGold(dir: string): GoldCard[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^gold-\d+\.json$/.test(f))
    .sort()
    .flatMap(
      (f) => (JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as { cards: GoldCard[] }).cards,
    );
}

function scoreCard(card: CardRecord, gold: GoldCard, g: Grammar, band: string): Scored[] {
  const names = ownNames(card);
  const selfNoun = selfNounPattern(g.structure);
  const reader: ReaderSentence[] = cardEffects(card, g).abilities.flatMap((a, ai) =>
    a.sentences.map((s) => ({
      ability: ai,
      shape: a.shape,
      key: alignText(s.text, names, selfNoun),
      sentence: s,
    })),
  );
  const wanted = gold.abilities.flatMap((a, ai) =>
    a.sentences.map((s) => ({ ability: ai, shape: a.shape, sentence: s })),
  );
  const aligned = alignSentences(
    wanted.map((w) => alignText(w.sentence.text, names, selfNoun)),
    reader,
  );
  return wanted.map((w, i) => {
    const group = aligned[i]?.map((k) => reader[k]!);
    const got = group ? joined(group) : undefined;
    return {
      card: gold,
      band,
      ability: w.ability,
      shape: w.shape,
      ...(group ? { readerShape: group[0]!.shape } : {}),
      sentence: w.sentence,
      result: compareSentence(w.sentence, got),
      ...(got ? { got } : {}),
    };
  });
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '-');

type Counts = Record<Outcome, number>;
const zero = (): Counts => ({
  match: 0,
  unread: 0,
  wrong: 0,
  'over-read': 0,
  'agreed-unread': 0,
  missing: 0,
});

function countsOf(rows: Scored[]): Counts {
  const c = zero();
  for (const r of rows) c[r.result.outcome]++;
  return c;
}

const precision = (c: Counts) => pct(c.match, c.match + c.wrong + c['over-read']);

/** Cards whose every gold sentence agrees with the reader (match or agreed-unread). */
function cardsAgreeing(rows: Scored[]): { agree: number; total: number } {
  const byCard = new Map<string, boolean>();
  for (const r of rows) {
    const ok = r.result.outcome === 'match' || r.result.outcome === 'agreed-unread';
    byCard.set(r.card.oracleId, (byCard.get(r.card.oracleId) ?? true) && ok);
  }
  return { agree: [...byCard.values()].filter(Boolean).length, total: byCard.size };
}

/** The reader's records cut to the fields the gold format names, for the miss list. */
function brief(r: EffectRecord): Record<string, unknown> {
  const obj = (o: EffectObject | undefined) =>
    o && {
      kind: o.kind,
      ...(o.types ? { types: o.types } : {}),
      whose: o.whose,
      select: o.select,
      ...(o.count ? { count: o.count.value ?? o.count.text } : {}),
      ...(o.upTo ? { upTo: true } : {}),
    };
  const m = made(r);
  const amount = r.amount ?? m.count;
  const out: Record<string, unknown> = {
    verb: r.verb,
    who: r.who,
    amount: amount && (amount.each ? 'for-each' : (amount.value ?? amount.text)),
    duration: r.duration?.kind,
    optional: r.optional,
    stats: r.stats ?? m.stats,
    keywords: r.keywords ?? m.keywords,
    counter: r.counter,
    to: r.to,
    from: r.from,
    tapped: r.tapped ?? m.tapped,
    attacking: attackingOf(r) ?? m.attacking,
    object: obj(r.object),
    other: obj(r.other),
    source: obj(r.source),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/** A path under the repo as the summary writes it, the same on every machine. */
const shown = (p: string) => path.relative(ROOT, p).split(path.sep).join('/');

/**
 * One set's part of the summary: counts, shares, precision, per rarity, and
 * wrong sentences by field. A held-out set gets counts only, never a card name,
 * so the committed file does not show which of its cards miss.
 */
export function setSummary(
  set: Pick<GoldSet, 'title' | 'heldOut' | 'misses' | 'labelsAndWants'>,
  rows: Scored[],
): string[] {
  const lines: string[] = [`## ${set.title}`, ''];
  if (!rows.length) return [...lines, 'No gold files.', ''];
  const all = countsOf(rows);
  const cards = cardsAgreeing(rows);
  lines.push(
    `Precision ${precision(all)}. Cards whose every gold sentence agrees (match or agreed-unread): ${cards.agree} of ${cards.total} (${pct(cards.agree, cards.total)}).`,
  );
  lines.push('');
  lines.push(
    set.heldOut
      ? `Held out: counts only, no card names. Its misses are in \`${shown(set.misses)}\` (not committed), which is not read while the reader or its grammar${set.labelsAndWants ? ', the label rules, the wants grammar or the guidelines are' : ' is'} being changed.`
      : `Every miss, with expected and got, is in \`${shown(set.misses)}\` (not committed).`,
  );
  lines.push('');
  lines.push('### Sentences');
  lines.push('');
  const head = ['Population', 'Sentences', ...OUTCOMES, 'Precision', 'Cards agreeing'];
  const row = (name: string, part: Scored[]) => {
    const c = countsOf(part);
    const n = part.length;
    const a = cardsAgreeing(part);
    return [
      name,
      n,
      ...OUTCOMES.map((o) => `${c[o]} (${pct(c[o], n)})`),
      precision(c),
      `${a.agree} of ${a.total}`,
    ];
  };
  lines.push(
    table(head, [
      row('All', rows),
      ...BANDS.map((b) =>
        row(
          b.rarities.join(' or '),
          rows.filter((r) => r.band === b.name),
        ),
      ),
    ]),
  );
  lines.push('');
  lines.push('### Wrong sentences by field');
  lines.push('');
  lines.push(
    `A wrong sentence counts once under each field that differed; \`count\` is the number of records.${set.heldOut ? '' : ' Examples are card names.'}`,
  );
  lines.push('');
  const byField = new Map<string, Scored[]>();
  for (const r of rows.filter((x) => x.result.outcome === 'wrong'))
    for (const f of r.result.fields) byField.set(f, [...(byField.get(f) ?? []), r]);
  const fields = [...byField.entries()].sort(
    (a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1),
  );
  lines.push(
    set.heldOut
      ? table(
          ['Field', 'Sentences'],
          fields.map(([f, rs]) => [f, rs.length]),
        )
      : table(
          ['Field', 'Sentences', 'Examples'],
          fields.map(([f, rs]) => [
            f,
            rs.length,
            [...new Set(rs.map((r) => r.card.name))].slice(0, 3).join('; '),
          ]),
        ),
  );
  lines.push('');
  const shapeDiffs = rows.filter((r) => r.readerShape !== undefined && r.readerShape !== r.shape);
  const shapeExamples =
    shapeDiffs.length && !set.heldOut
      ? ` (${[...new Set(shapeDiffs.map((r) => `${r.card.name}: ${r.shape} vs ${r.readerShape}`))].slice(0, 5).join('; ')})`
      : '';
  lines.push('### Ability shapes');
  lines.push('');
  lines.push(
    `Aligned sentences whose ability shape differs from the gold's (not part of the counts above): ${shapeDiffs.length}${shapeExamples}.`,
  );
  lines.push('');
  return lines;
}

/** One card's labels and wants against its gold. */
export interface CardLW {
  card: GoldCard;
  labels: LabelResult;
  wants: WantResult;
  /** Reader labels and wants, for the miss list. */
  gotLabels: ReaderLabel[];
  gotWants: ReaderWant[];
}

const count = <T>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length;

/** Whether a card's every expected label is found and no `notLabels` label is present. */
const labelsAgree = (c: CardLW) =>
  c.labels.expected.every((e) => e.outcome === 'found') && c.labels.falseLabels.length === 0;
/** Whether a card's every expected want is found and it has no false want. */
const wantsAgree = (c: CardLW) =>
  c.wants.expected.every((e) => e.outcome === 'found') && c.wants.falseWants.length === 0;

/** Rows of counts by a key of the expected item, the `top` largest by expected count. */
function byKey<T extends { outcome: string }>(
  items: T[],
  key: (x: T) => string,
  top: number,
): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const x of items) groups.set(key(x), [...(groups.get(key(x)) ?? []), x]);
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
    .slice(0, top);
}

/**
 * The labels and wants part of a set's summary: counts only, never a card name
 * (the set that has them is held out).
 */
export function labelsWantsSummary(cards: CardLW[]): string[] {
  const lines: string[] = [];
  if (!cards.length) return lines;
  const exp = cards.flatMap((c) => c.labels.expected);
  const found = count(exp, (e) => e.outcome === 'found');
  const falseLabels = cards.flatMap((c) => c.labels.falseLabels);
  // Agreement is counted over the cards that state something to check.
  const labelled = cards.filter((c) => c.labels.expected.length || c.card.notLabels?.length);
  const labelAgree = count(labelled, labelsAgree);
  lines.push('### Labels', '');
  lines.push(
    `Expected labels ${exp.length}: found ${found}, missing ${count(exp, (e) => e.outcome === 'missing')}, a stated attribute wrong ${count(exp, (e) => e.outcome === 'attribute')}. Recall ${pct(found, exp.length)}. False labels (a \`notLabels\` label the reader gave): ${falseLabels.length}, on ${count(cards, (c) => c.labels.falseLabels.length > 0)} cards. Cards with every expected label found and no false label: ${labelAgree} of the ${labelled.length} cards that expect a label or rule one out (${pct(labelAgree, labelled.length)}). Reader labels the gold does not list (not errors): ${cards.reduce((n, c) => n + c.labels.extra.length, 0)}.`,
    '',
    'All labels, then the ten labels the gold expects most:',
    '',
  );
  const labelRow = (name: string, part: typeof exp, falses: number) => {
    const f = count(part, (e) => e.outcome === 'found');
    return [
      name,
      part.length,
      f,
      count(part, (e) => e.outcome === 'missing'),
      count(part, (e) => e.outcome === 'attribute'),
      falses,
      pct(f, part.length),
    ];
  };
  lines.push(
    table(
      ['Label', 'Expected', 'Found', 'Missing', 'Attribute wrong', 'False labels', 'Recall'],
      [
        labelRow('All', exp, falseLabels.length),
        ...byKey(exp, (e) => e.want.label, 10).map(([label, part]) =>
          labelRow(
            label,
            part,
            count(falseLabels, (f) => f.want.label === label),
          ),
        ),
      ],
    ),
  );
  lines.push('');
  lines.push(
    'Labels with a stated attribute wrong, by attribute (a label counts once under each attribute that differed):',
    '',
  );
  const attrs = byKey(
    exp
      .filter((e) => e.outcome === 'attribute')
      .flatMap((e) => e.fields.map((f) => ({ f, outcome: '' }))),
    (x) => x.f,
    20,
  );
  lines.push(
    table(
      ['Attribute', 'Labels'],
      attrs.map(([a, part]) => [a, part.length]),
    ),
  );
  lines.push('');

  const wexp = cards.flatMap((c) => c.wants.expected);
  const wfound = count(wexp, (e) => e.outcome === 'found');
  const noWantCards = cards.filter((c) => c.card.noWants);
  const falseWants = cards.reduce((n, c) => n + c.wants.falseWants.length, 0);
  const wanting = cards.filter((c) => c.wants.expected.length || c.card.noWants);
  const wantAgree = count(wanting, wantsAgree);
  lines.push('### Wants', '');
  lines.push(
    `Expected wants ${wexp.length}: found ${wfound}, missing ${count(wexp, (e) => e.outcome === 'missing')}, a stated field wrong ${count(wexp, (e) => e.outcome === 'field')}. Recall ${pct(wfound, wexp.length)}. False wants (a want the card does not meet by itself, on a card the gold says wants nothing): ${falseWants}, on ${count(noWantCards, (c) => c.wants.falseWants.length > 0)} of ${noWantCards.length} such cards. Cards with every expected want found and no false want: ${wantAgree} of the ${wanting.length} cards that expect a want or want nothing (${pct(wantAgree, wanting.length)}). Read reader wants the gold does not list (not errors): ${cards.reduce((n, c) => n + c.wants.extra.length, 0)}; pieces the reader left unread: ${cards.reduce((n, c) => n + c.wants.unread.length, 0)}.`,
    '',
    'All wants, then by place, by strength, and the ten events and states the gold expects most:',
    '',
  );
  const wantRow = (name: string, part: typeof wexp) => {
    const f = count(part, (e) => e.outcome === 'found');
    return [
      name,
      part.length,
      f,
      count(part, (e) => e.outcome === 'missing'),
      count(part, (e) => e.outcome === 'field'),
      pct(f, part.length),
    ];
  };
  const head = ['Wants', 'Expected', 'Found', 'Missing', 'Field wrong', 'Recall'];
  lines.push(
    table(head, [
      wantRow('All', wexp),
      ...byKey(wexp, (e) => `from ${e.want.from}`, 4).map(([k, part]) => wantRow(k, part)),
      ...byKey(wexp, (e) => `strength ${e.want.strength}`, 4).map(([k, part]) => wantRow(k, part)),
      ...byKey(wexp, (e) => e.want.event ?? `state ${e.want.state}`, 10).map(([k, part]) =>
        wantRow(k, part),
      ),
    ]),
  );
  lines.push('');
  lines.push(
    'Wants with a stated field wrong, by field (a want counts once under each field that differed):',
    '',
  );
  const fields = byKey(
    wexp
      .filter((e) => e.outcome === 'field')
      .flatMap((e) => e.fields.map((f) => ({ f, outcome: '' }))),
    (x) => x.f,
    20,
  );
  lines.push(
    table(
      ['Field', 'Wants'],
      fields.map(([a, part]) => [a, part.length]),
    ),
  );
  lines.push('');
  return lines;
}

/** The labels and wants part of a set's miss list. */
function labelsWantsMisses(cards: CardLW[]): string[] {
  const lines: string[] = [];
  if (!cards.length) return lines;
  const sections: [string, string[]][] = [];
  const at = (c: CardLW, ability: number) =>
    `  - reader labels on ability ${ability}: ${JSON.stringify(c.gotLabels.filter((g) => g.ability === ability))}`;
  const wantsAt = (c: CardLW, ability: number) =>
    `  - reader wants on ability ${ability}: ${JSON.stringify(
      c.gotWants
        .filter((g) => g.ability === ability)
        .map((g) => ({
          ...g,
          object: g.object && {
            kind: g.object.kind,
            types: g.object.types,
            subtypes: subtypesOf(g.object),
          },
        })),
    )}`;
  for (const [outcome, title] of [
    ['missing', 'Labels missing'],
    ['attribute', 'Labels with a stated attribute wrong'],
  ] as const) {
    const out: string[] = [];
    for (const c of cards)
      for (const e of c.labels.expected.filter((x) => x.outcome === outcome)) {
        out.push(
          `- ${c.card.name}: expected ${JSON.stringify(e.want)}${e.fields.length ? `; differs: ${e.fields.join(', ')}` : ''}`,
        );
        out.push(at(c, e.want.ability));
      }
    sections.push([title, out]);
  }
  const fl: string[] = [];
  for (const c of cards)
    for (const f of c.labels.falseLabels)
      fl.push(
        `- ${c.card.name}: not expected ${JSON.stringify(f.want)}; got ${JSON.stringify(f.got)}`,
      );
  sections.push(['False labels', fl]);
  for (const [outcome, title] of [
    ['missing', 'Wants missing'],
    ['field', 'Wants with a stated field wrong'],
  ] as const) {
    const out: string[] = [];
    for (const c of cards)
      for (const e of c.wants.expected.filter((x) => x.outcome === outcome)) {
        out.push(
          `- ${c.card.name}: expected ${JSON.stringify(e.want)}${e.fields.length ? `; differs: ${e.fields.join(', ')}` : ''}`,
        );
        out.push(wantsAt(c, e.want.ability));
      }
    sections.push([title, out]);
  }
  const fw: string[] = [];
  for (const c of cards)
    for (const w of c.wants.falseWants)
      fw.push(
        `- ${c.card.name}: the gold says it wants nothing; got ${JSON.stringify({ ...w, object: w.object && { kind: w.object.kind, types: w.object.types, subtypes: subtypesOf(w.object) } })}`,
      );
  sections.push(['False wants', fw]);
  for (const [title, out] of sections) {
    lines.push(`## ${title} (${out.filter((l) => l.startsWith('- ')).length})`, '', ...out, '');
  }
  return lines;
}

function writeSummary(
  parts: { set: GoldSet; rows: Scored[]; lw: CardLW[] }[],
  packVersion: string,
  grammarVersion: string,
): string {
  const lines: string[] = [];
  lines.push('# Labeller gold set results');
  lines.push('');
  lines.push(
    `Written by \`npm run labels:gold\` (packages/pipeline/src/labels-gold.ts) from the blind gold sets in \`eval/labels/\` (how they were written, what held out means, and the matching rule: \`eval/labels/README.md\`). Pack ${packVersion}; grammar \`config/labeller.json\` version ${grammarVersion}.`,
  );
  lines.push('');
  lines.push(
    'Precision is match / (match + wrong + over-read). The sets are scored apart and never added together: the first is used to fix the reader, so only the held-out set and the final set stay blind measures. The final set also scores labels and wants, and is the acceptance measure before a consumer of labels moves.',
  );
  lines.push('');
  for (const p of parts) lines.push(...setSummary(p.set, p.rows), ...labelsWantsSummary(p.lw));
  return lines.join('\n');
}

function writeMisses(set: GoldSet, rows: Scored[], lw: CardLW[]): string {
  const lines: string[] = [`# Labeller gold set misses: ${set.title}`, ''];
  lines.push(
    'Every gold sentence the reader did not match, by outcome, in gold order. Written by `npm run labels:gold`.',
  );
  if (set.heldOut)
    lines.push(
      '',
      `Held out: do not read this while changing the reader or its grammar${set.labelsAndWants ? ', the label rules, the wants grammar or the guidelines' : ''} (eval/labels/README.md).`,
    );
  lines.push('');
  for (const o of OUTCOMES.filter((x) => x !== 'match' && x !== 'agreed-unread')) {
    const part = rows.filter((r) => r.result.outcome === o);
    lines.push(`## ${o} (${part.length})`);
    lines.push('');
    for (const r of part) {
      lines.push(`### ${r.card.name}: ${r.sentence.text}`);
      lines.push('');
      if (r.result.fields.length) lines.push(`- differs: ${r.result.fields.join(', ')}`);
      if (r.got?.unread !== undefined) lines.push(`- unread shape: ${r.got.unread}`);
      lines.push(`- expected: ${JSON.stringify(r.sentence.effects)}`);
      if (r.got && r.got.unread === undefined)
        lines.push(`- got: ${JSON.stringify(r.got.effects.map(brief))}`);
      lines.push('');
    }
  }
  lines.push(...labelsWantsMisses(lw));
  return lines.join('\n');
}

/** The label rules, checked against the grammar's verbs, as labels:compare loads them. */
function loadLabelRules(): CompiledLabelRules {
  const cfg = JSON.parse(
    readFileSync(path.join(ROOT, 'config', 'labels.json'), 'utf8'),
  ) as LabelsConfig;
  const labeller = JSON.parse(
    readFileSync(path.join(ROOT, 'config', 'labeller.json'), 'utf8'),
  ) as LabellerConfig;
  const problems = checkLabels(cfg, labeller);
  if (problems.length)
    throw new Error(`config/labels.json has ${problems.length} problem(s): ${problems.join('; ')}`);
  return compileLabels(cfg, labeller);
}

function score(): number {
  const grammar = loadLabeller();
  const grammarVersion = (
    JSON.parse(readFileSync(path.join(ROOT, 'config', 'labeller.json'), 'utf8')) as LabellerConfig
  ).version;
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const byId = new Map(pack.cards.map((c) => [c.id, c]));
  const rules = loadLabelRules();
  const parts = GOLD_SETS.map((set) => {
    const rows: Scored[] = [];
    const lw: CardLW[] = [];
    for (const gold of loadGold(set.dir)) {
      const card = byId.get(gold.oracleId);
      if (!card) {
        console.error(`${gold.name}: oracle id ${gold.oracleId} is not in the pack; skipped`);
        continue;
      }
      rows.push(...scoreCard(card, gold, grammar, bandOf(card) ?? 'none'));
      if (set.labelsAndWants) {
        const effects = cardEffects(card, grammar);
        const gotLabels = cardLabels(effects, rules, card);
        const gotWants = cardWants(card, effects, grammar);
        lw.push({
          card: gold,
          labels: compareLabels(gold.labels ?? [], gold.notLabels ?? [], gotLabels),
          wants: compareWants(gold.wants ?? [], gold.noWants === true, gotWants),
          gotLabels,
          gotWants,
        });
      }
    }
    mkdirSync(path.dirname(set.misses), { recursive: true });
    writeFileSync(set.misses, writeMisses(set, rows, lw));
    const c = countsOf(rows);
    console.log(
      `${set.title}: ${rows.length} gold sentences: ${OUTCOMES.map((o) => `${c[o]} ${o}`).join(', ')}; precision ${precision(c)}`,
    );
    if (set.labelsAndWants) {
      const le = lw.flatMap((x) => x.labels.expected);
      const we = lw.flatMap((x) => x.wants.expected);
      console.log(
        `  labels: ${count(le, (e) => e.outcome === 'found')} of ${le.length} found, ${lw.reduce((n, x) => n + x.labels.falseLabels.length, 0)} false; wants: ${count(we, (e) => e.outcome === 'found')} of ${we.length} found, ${lw.reduce((n, x) => n + x.wants.falseWants.length, 0)} false`,
      );
    }
    return { set, rows, lw };
  });
  writeFileSync(SUMMARY, writeSummary(parts, pack.version, grammarVersion));
  console.log(`wrote ${shown(SUMMARY)}, ${GOLD_SETS.map((s) => shown(s.misses)).join(' and ')}`);
  return 0;
}

function main(): number {
  const args = process.argv.slice(2);
  if (args.includes('--sample')) {
    const at = args.indexOf('--set');
    const set = at >= 0 ? args[at + 1] : 'first';
    if (!set) throw new Error('--set needs a name');
    printSample(
      sampleCards(parsePack(readFileSync(PACK_PATH, 'utf8')).cards, set),
      args.includes('--structure'),
    );
    return 0;
  }
  return score();
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/labels-gold.ts')) {
  process.exitCode = main();
}
