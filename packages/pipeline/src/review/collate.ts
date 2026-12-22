// Collate the blind panel's answers for one batch: check each answer against
// the shapes eval/panel-rubric.md asks for, join it with the answer key, and
// tabulate decent rates, failures, anchors, judge agreement, and head-to-head
// pairs with a sign test. Usage: docs/evaluation.md.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { arg, ROOT } from '../corpus.ts';
import {
  ANCHOR_VERSIONS,
  argAll,
  builtAnotherStyle,
  findAllDeckFiles,
  inventoryOf,
  JUDGMENTS_DIR,
  KEYS_DIR,
  readDecks,
  styleOf,
  type BatchKey,
  type DeckRef,
  type InventoryRow,
  type PairKey,
  type PairMatch,
  type PickRecord,
  type SingleKey,
} from './packets.ts';

export const RESULTS_DIR = path.join(ROOT, 'data', 'review', 'results');

/** The rubric's six tests, as a deck's `failures` name them. */
export const FAILURES = ['mana', 'curve', 'answers', 'win', 'cuts', 'plan'] as const;
export type Failure = (typeof FAILURES)[number];

export const CUT_WHY = [
  'overcosted',
  'situational',
  'off-plan',
  'uncastable',
  'does nothing',
] as const;

/** Cut copies above which the rubric fails a deck on cuts: about one spell in four. */
export const CUT_LIMIT: Record<number, number> = { 100: 15, 60: 9, 40: 6, 20: 3 };

export interface Cut {
  card: string;
  why: (typeof CUT_WHY)[number];
  note: string;
}

export interface SingleAnswer {
  plan: string;
  lands: number;
  curve: { two_or_less: number; three: number; four: number; five_plus: number };
  answers: string[];
  threats: string[];
  cut: Cut[];
  failures: Failure[];
  decent: boolean;
  score: 1 | 2 | 3 | 4 | 5;
  reason: string;
  /** A decent deck of the requested style; null when the packet showed none. */
  decent_of_style: boolean | null;
  /** One sentence; empty when decent_of_style is null. */
  style_reason: string;
}

/** One side of a pair answer: the same verdict as one deck, without the notes. */
export interface SideAnswer {
  cut: string[];
  failures: Failure[];
  decent: boolean;
  score: 1 | 2 | 3 | 4 | 5;
  decent_of_style: boolean | null;
}

export interface PairAnswer {
  A: SideAnswer;
  B: SideAnswer;
  better: 'A' | 'B';
  margin: 'clear' | 'slight';
  reason: string;
}

/** What the tables read about one judged deck, from its own packet or one side of a pair. */
export interface Verdict {
  decent: boolean;
  score: number;
  failures: Failure[];
  /** Card names to cut. */
  cut: string[];
  decent_of_style: boolean | null;
  /** Empty for a deck judged in a pair. */
  plan: string;
  /** The single's reason, or the pair's. */
  reason: string;
  style_reason: string;
}

/** Errors make an answer unusable; warnings break a consistency rule but the answer still counts. */
export interface Check {
  errors: string[];
  warnings: string[];
}

const SINGLE_KEYS = [
  'plan',
  'lands',
  'curve',
  'answers',
  'threats',
  'cut',
  'failures',
  'decent',
  'score',
  'reason',
  'decent_of_style',
  'style_reason',
];
const CURVE_KEYS = ['two_or_less', 'three', 'four', 'five_plus'];
const SIDE_KEYS = ['cut', 'failures', 'decent', 'score', 'decent_of_style'];
const PAIR_KEYS = ['A', 'B', 'better', 'margin', 'reason'];

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function exactKeys(a: Record<string, unknown>, keys: readonly string[], errors: string[]): void {
  for (const k of keys) if (!(k in a)) errors.push(`missing "${k}"`);
  for (const k of Object.keys(a)) if (!keys.includes(k)) errors.push(`extra key "${k}"`);
}

function oneOf(
  a: Record<string, unknown>,
  k: string,
  values: readonly unknown[],
  errors: string[],
): void {
  if (k in a && !values.includes(a[k]))
    errors.push(`"${k}" must be one of ${values.map((v) => JSON.stringify(v)).join(', ')}`);
}

function text(a: Record<string, unknown>, k: string, errors: string[]): void {
  if (k in a && (typeof a[k] !== 'string' || !(a[k] as string).trim()))
    errors.push(`"${k}" must be a non-empty string`);
}

function count(a: Record<string, unknown>, k: string, errors: string[]): void {
  if (k in a && !(Number.isInteger(a[k]) && (a[k] as number) >= 0))
    errors.push(`"${k}" must be a whole number`);
}

function names(a: Record<string, unknown>, k: string, errors: string[]): void {
  if (k in a && (!Array.isArray(a[k]) || (a[k] as unknown[]).some((d) => typeof d !== 'string')))
    errors.push(`"${k}" must be an array of card names`);
}

/** Card name match the way a judge may write it: the full name or one face's name, any case. */
function nameKey(copies: Record<string, number>): Map<string, string> {
  const out = new Map<string, string>();
  for (const name of Object.keys(copies)) {
    out.set(name.toLowerCase(), name);
    for (const face of name.split(' // ')) out.set(face.toLowerCase(), name);
  }
  return out;
}

/**
 * The verdict fields one deck and one side of a pair share: failures, score,
 * decent, and the style answer against what the packet showed (null for none,
 * undefined for a pair that shows no style line).
 */
function checkVerdict(
  a: Record<string, unknown>,
  styleShown: string | null | undefined,
  errors: string[],
): void {
  if ('decent' in a && typeof a.decent !== 'boolean') errors.push('"decent" must be true or false');
  oneOf(a, 'score', [1, 2, 3, 4, 5], errors);
  if (typeof a.score === 'number' && typeof a.decent === 'boolean' && a.decent !== a.score >= 3)
    errors.push(`"decent" is ${a.decent} but the score is ${a.score}; decent means 3 or more`);
  if ('failures' in a) {
    if (!Array.isArray(a.failures)) errors.push('"failures" must be an array (empty when none)');
    else {
      for (const f of a.failures)
        if (!(FAILURES as readonly unknown[]).includes(f))
          errors.push(`unknown failure ${JSON.stringify(f)}`);
      if (new Set(a.failures).size !== a.failures.length) errors.push('"failures" repeats a value');
    }
  }
  if ('decent_of_style' in a) {
    const showsStyle = typeof styleShown === 'string';
    if (!showsStyle && a.decent_of_style !== null)
      errors.push('"decent_of_style" must be null: the packet showed no requested style');
    if (showsStyle && typeof a.decent_of_style !== 'boolean')
      errors.push('"decent_of_style" must be true or false: the packet showed a requested style');
  }
}

/** The rubric's consistency rules between failures, score, cuts, and style. */
function verdictWarnings(
  a: { failures: Failure[]; score: number; decent: boolean; decent_of_style: boolean | null },
  cutNames: readonly string[],
  copies: Record<string, number> | undefined,
  size: number | undefined,
  warnings: string[],
): void {
  const n = a.failures.length;
  if (a.score >= 3 && n > 0) warnings.push(`score ${a.score} with failures (decent fails none)`);
  if (a.score === 2 && n !== 1) warnings.push(`score 2 with ${n} failures (it means one)`);
  if (a.score === 1 && n < 2) warnings.push(`score 1 with ${n} failures (it means two or more)`);
  if (a.decent_of_style === true && !a.decent)
    warnings.push('"decent_of_style" true for a deck that is not decent');
  const seen = new Set<string>();
  for (const c of cutNames) {
    if (seen.has(c.toLowerCase())) warnings.push(`"${c}" is cut more than once`);
    seen.add(c.toLowerCase());
  }
  if (!copies) return;
  const known = nameKey(copies);
  for (const c of cutNames)
    if (!known.has(c.toLowerCase())) warnings.push(`"${c}" is not a card in the deck`);
  const limit = size !== undefined ? CUT_LIMIT[size] : undefined;
  const cut = cutCopies(cutNames, copies);
  if (limit !== undefined && cut > limit && !a.failures.includes('cuts'))
    warnings.push(`${cut} cut copies without "cuts" (the limit is ${limit})`);
}

/**
 * Check a one-deck answer against the rubric's shape and consistency rules.
 * Pass the deck's copies to check card names and count cut copies, and the
 * style the packet showed (null for none).
 */
export function checkSingle(
  raw: unknown,
  copies?: Record<string, number>,
  size?: number,
  styleShown: string | null = null,
): Check {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObject(raw)) return { errors: ['not a JSON object'], warnings };
  const a = raw;
  exactKeys(a, SINGLE_KEYS, errors);
  text(a, 'plan', errors);
  text(a, 'reason', errors);
  count(a, 'lands', errors);
  if ('curve' in a) {
    if (!isObject(a.curve)) errors.push('"curve" must be an object');
    else {
      const e: string[] = [];
      exactKeys(a.curve, CURVE_KEYS, e);
      for (const k of CURVE_KEYS) count(a.curve, k, e);
      for (const x of e) errors.push(`"curve": ${x}`);
    }
  }
  names(a, 'answers', errors);
  names(a, 'threats', errors);
  if ('cut' in a) {
    if (!Array.isArray(a.cut)) errors.push('"cut" must be an array');
    else
      a.cut.forEach((item, i) => {
        if (!isObject(item)) {
          errors.push(`"cut"[${i}] must be an object`);
          return;
        }
        const e: string[] = [];
        exactKeys(item, ['card', 'why', 'note'], e);
        text(item, 'card', e);
        oneOf(item, 'why', CUT_WHY, e);
        if ('note' in item && typeof item.note !== 'string') e.push('"note" must be a string');
        for (const x of e) errors.push(`"cut"[${i}]: ${x}`);
      });
  }
  checkVerdict(a, styleShown, errors);
  if ('style_reason' in a && typeof a.style_reason !== 'string')
    errors.push('"style_reason" must be a string');
  if (errors.length) return { errors, warnings };

  const s = a as unknown as SingleAnswer;
  verdictWarnings(
    s,
    s.cut.map((c) => c.card),
    copies,
    size,
    warnings,
  );
  const said = s.style_reason.trim();
  if (styleShown !== null && !said)
    warnings.push('"style_reason" is empty though the packet showed a requested style');
  if (styleShown === null && said)
    warnings.push('"style_reason" should be empty when the packet showed no requested style');
  if (copies) {
    const known = nameKey(copies);
    for (const n of [...s.answers, ...s.threats])
      if (!known.has(n.toLowerCase())) warnings.push(`"${n}" is not a card in the deck`);
  }
  return { errors, warnings };
}

/**
 * Check a pair answer: both sides as verdicts, the pick, and its margin. Pass
 * each deck's copies and the size to check cut names and counts, and the style
 * the packet showed (undefined when it showed no style line).
 */
export function checkPair(
  raw: unknown,
  copies?: { A: Record<string, number>; B: Record<string, number> },
  size?: number,
  styleShown?: string | null,
): Check {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObject(raw)) return { errors: ['not a JSON object'], warnings };
  exactKeys(raw, PAIR_KEYS, errors);
  oneOf(raw, 'better', ['A', 'B'], errors);
  oneOf(raw, 'margin', ['clear', 'slight'], errors);
  text(raw, 'reason', errors);
  for (const side of ['A', 'B'] as const) {
    if (!(side in raw)) continue;
    const s = raw[side];
    if (!isObject(s)) {
      errors.push(`"${side}" must be an object`);
      continue;
    }
    const e: string[] = [];
    exactKeys(s, SIDE_KEYS, e);
    names(s, 'cut', e);
    checkVerdict(s, styleShown, e);
    for (const x of e) errors.push(`"${side}": ${x}`);
  }
  if (errors.length) return { errors, warnings };
  for (const side of ['A', 'B'] as const) {
    const s = raw[side] as unknown as SideAnswer;
    const w: string[] = [];
    verdictWarnings(s, s.cut, copies?.[side], size, w);
    for (const x of w) warnings.push(`"${side}": ${x}`);
  }
  return { errors, warnings };
}

/** Copies of the named cards, read from the deck list the packet showed. */
export function cutCopies(cut: readonly string[], copies: Record<string, number>): number {
  const known = nameKey(copies);
  const counted = new Set<string>();
  let n = 0;
  for (const d of cut) {
    const name = known.get(d.toLowerCase());
    if (!name || counted.has(name)) continue;
    counted.add(name);
    n += copies[name] ?? 0;
  }
  return n;
}

/** Parse an answer file. A fenced code block around the JSON is tolerated with a warning. */
export function parseAnswer(source: string): { value?: unknown; error?: string; warning?: string } {
  let s = source.trim();
  let warning: string | undefined;
  const fence = /^```[a-z]*\s*\n([\s\S]*?)\n```$/i.exec(s);
  if (fence) {
    s = fence[1]!.trim();
    warning = 'answer was wrapped in a code fence';
  }
  try {
    return { value: JSON.parse(s) as unknown, ...(warning ? { warning } : {}) };
  } catch (err) {
    return { error: `not valid JSON: ${(err as Error).message}` };
  }
}

/**
 * Two-sided exact sign test: the chance of a split at least this uneven
 * between wins and losses if either side were equally likely to win.
 */
export function signTestP(wins: number, losses: number): number | null {
  const n = wins + losses;
  if (n === 0) return null;
  const k = Math.min(wins, losses);
  let tail = 0;
  let c = 1;
  for (let i = 0; i <= k; i++) {
    if (i > 0) c = (c * (n - i + 1)) / i;
    tail += c;
  }
  const p = Math.min(1, (2 * tail) / 2 ** n);
  // One significant digit below 0.001, so a very uneven split never reads as 0.
  return p < 0.001 ? Number(p.toPrecision(1)) : round(p);
}

// ---------------------------------------------------------------- collation

export interface Stat {
  judged: number;
  decent: number;
  /** Over judged built decks. */
  decentRate: number | null;
  /** Over all requests, counting a declined request as not decent: decentRate times builtShare. */
  decentRateAll: number | null;
  /** built / (built + declined), from the deck files. */
  builtShare: number | null;
  /** Judged built decks whose packet showed a requested style. */
  styleJudged: number;
  /** Of those, judged a decent deck of that style. */
  decentOfStyle: number;
  /** decentOfStyle / styleJudged. */
  decentOfStyleRate: number | null;
  /**
   * Over every styled request, counting a declined or substituted one as not
   * decent of its style: decentOfStyleRate times the styled requests' built share.
   */
  decentOfStyleRateAll: number | null;
  meanScore: number | null;
  /** Mean cut copies per judged deck, from the judges' cut lists and the packet's copies. */
  meanCutCopies: number | null;
  failures: Partial<Record<Failure, number>>;
  /** Deck files for this row, built and declined (the version's error, or another style built). */
  built: number;
  declined: number;
  /** Of `declined`, styled requests the version answered with another style. */
  substituted: number;
}

export interface SizeRow extends Stat {
  version: string;
  size: number;
}

export interface StyleRow extends Stat {
  version: string;
  style: string;
}

/** What a request asked for: nothing (best fit), a plain shape by name, or a themed style. */
export type RequestKind = 'bestfit' | 'shape' | 'themed';

// The shapes' ids never change (SPEC.md "Decisions"), so the collator needs no config.
const SHAPE_STYLES: ReadonlySet<string> = new Set(['aggro', 'midrange', 'control']);
const KIND_ORDER: readonly RequestKind[] = ['themed', 'shape', 'bestfit'];

export function requestKindOf(style: string): RequestKind {
  if (style === 'bestfit') return 'bestfit';
  return SHAPE_STYLES.has(style) ? 'shape' : 'themed';
}

/** One version at one size for one kind of request: the rows the ship rule reads. */
export interface KindRow extends Stat {
  version: string;
  size: number;
  kind: RequestKind;
}

export interface AnchorRow {
  version: string;
  judged: number;
  /** Decks scored 3 or more. */
  passed: number;
  passShare: number | null;
  expected: 'fail most' | 'pass most';
  /** Whether the panel did what the anchor expects; null when none were judged. */
  ok: boolean | null;
}

export interface Agreement {
  /** Duplicated single packets where both copies have a valid answer. */
  pairs: number;
  decentAgree: number;
  decentAgreeShare: number | null;
  meanAbsScoreDiff: number | null;
  exactScore: number;
  exactScoreShare: number | null;
  /** Duplicated pair packets where both copies have a valid answer. */
  pairPackets: number;
  /** Of those, both judges picked the same deck. */
  pickAgree: number;
  pickAgreeShare: number | null;
  /** Both picked the same deck by the same margin. */
  marginAgree: number;
}

/**
 * One version pair at one size (null: every size) and match, from `a`'s side,
 * pooled over which deck was shown as A. Pair answers have no tie.
 */
export interface HeadToHead {
  a: string;
  b: string;
  size: number | null;
  match: PairMatch;
  games: number;
  wins: number;
  losses: number;
  /** Wins and losses the judge called clear. */
  clearWins: number;
  clearLosses: number;
  /** wins / games. */
  winShare: number | null;
  /** Two-sided exact sign test on wins against losses. */
  p: number | null;
  /** Picked requests where the two versions built the same deck, so no pair was judged. */
  same: number;
}

export interface Example {
  version: string;
  size: number;
  which: 'lowest' | 'highest';
  packet: string;
  file: string;
  pool: string;
  poolKind: string;
  style: string;
  colors: string;
  score: number;
  /** Empty for a deck judged in a pair. */
  plan: string;
  reason: string;
  /** Null when no style was shown. */
  decentOfStyle: boolean | null;
  styleReason: string;
  cut: string[];
  failures: Failure[];
}

export interface FileProblem {
  file: string;
  problems: string[];
}

/** Per version: styled requests answered with another style, counted as declined in every table. */
export interface AnotherStyleRow {
  version: string;
  /** Deck files with a requested style, built or declined. */
  styled: number;
  /** Of those, built in another style. */
  substituted: number;
  /** Judged decks left out of the tables because they built another style. */
  judgedSetAside: number;
  /** Of those, judged decent: how good the nearest deck was, kept apart from the request it missed. */
  setAsideDecent: number;
}

/**
 * One version at one size and request kind over the requests a plan picked
 * (`requests` entries), so best fit and tribe requests at one size stay apart.
 */
export interface PickedRow {
  version: string;
  size: number;
  kind: RequestKind;
  picked: number;
  /** Packets with a valid answer. */
  judged: number;
  decent: number;
  declined: number;
  anotherStyle: number;
  /** No deck file for the request. */
  missing: number;
  /** Packets with no valid answer yet; left out of the rate. */
  unanswered: number;
  /**
   * decent / (picked - unanswered): a declined request, a deck in another style,
   * or a missing deck counts as not decent.
   */
  decentRate: number | null;
  meanScore: number | null;
  /** Styles built on the picked requests, by style id, plus "declined" and "no deck". */
  styles: Record<string, number>;
}

/** One picked request and what each version made of it. */
export interface PickedRequestRow {
  size: number;
  request: string;
  /** By version: the style built and the verdict, or what became of the request. */
  cells: Record<string, string>;
  /** By version: decent or not (a decline or no deck is not); absent while unanswered. */
  decent: Record<string, boolean>;
}

/**
 * The requests every version in the plan took (such as a 12-deck version's
 * picks inside a 40-deck one's), with a verdict for each version: per size,
 * and pooled over the sizes (size null).
 */
export interface PickedCommonRow {
  size: number | null;
  requests: number;
  /** By version: decent decks on those requests. */
  decent: Record<string, number>;
}

export interface Collation {
  batch: string;
  seed: number;
  dataVersion?: string;
  /** Where the built and declined counts came from. */
  countsFrom: string;
  packets: {
    singles: number;
    duplicates: number;
    pairs: number;
    pairDuplicates: number;
    /** Singles and pairs (second copies aside) with a valid answer from any of their copies. */
    answered: number;
  };
  answered: number;
  unanswered: string[];
  invalid: FileProblem[];
  warnings: FileProblem[];
  /** Plan entries with `requests`: every picked request counts, declines as not decent. */
  picked: PickedRow[];
  pickedRequests: PickedRequestRow[];
  pickedCommon: PickedCommonRow[];
  /** Versions in plan order, for the per-request table. */
  pickedVersions: string[];
  bySize: SizeRow[];
  /** Per version, size, and request kind (themed, shape, best fit). */
  byKind: KindRow[];
  byStyle: StyleRow[];
  anotherStyle: AnotherStyleRow[];
  anchors: AnchorRow[];
  agreement: Agreement;
  headToHead: HeadToHead[];
  /** Pairs left out of head to head because a deck in them built another style. */
  pairsSetAside: number;
  /** How often the judges picked the deck shown as A, to spot an order bias. */
  position: { games: number; pickedA: number; pickedB: number };
  examples: Example[];
}

export interface AnswerFile {
  /** Packet id, from the file name. */
  id: string;
  file: string;
  text: string;
}

function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}

function share(n: number, d: number): number | null {
  return d ? round(n / d) : null;
}

interface Judged {
  /** The packet whose answer counts for this deck. */
  id: string;
  ref: DeckRef;
  answer: Verdict;
  cut: number;
}

/** A styled request the version answered with another style; see builtAnotherStyle. */
function substitute(ref: Pick<DeckRef, 'request' | 'archetype'>): boolean {
  return builtAnotherStyle(ref.request, ref.archetype);
}

function stat(
  judged: readonly Judged[],
  rows: readonly Pick<InventoryRow, 'style' | 'built' | 'declined' | 'substituted'>[],
): Stat {
  const built = rows.reduce((n, r) => n + r.built, 0);
  const declined = rows.reduce((n, r) => n + r.declined, 0);
  const substituted = rows.reduce((n, r) => n + (r.substituted ?? 0), 0);
  const failures: Partial<Record<Failure, number>> = {};
  for (const j of judged) for (const f of j.answer.failures) failures[f] = (failures[f] ?? 0) + 1;
  const decent = judged.filter((j) => j.answer.decent).length;
  const mean = (f: (j: Judged) => number) =>
    judged.length ? round(judged.reduce((n, j) => n + f(j), 0) / judged.length) : null;
  const requests = built + declined;
  // Only styled requests can be decent of their style; best fit shows none.
  const ofStyle = judged.filter((j) => typeof j.answer.decent_of_style === 'boolean');
  // The rubric's "decent of its style" is a decent deck first; a true on a deck below 3 is a warning and counts as no.
  const decentOfStyle = ofStyle.filter((j) => j.answer.decent_of_style && j.answer.decent).length;
  const styledRows = rows.filter((r) => r.style !== 'bestfit');
  const styledBuilt = styledRows.reduce((n, r) => n + r.built, 0);
  const styledRequests = styledRows.reduce((n, r) => n + r.built + r.declined, 0);
  return {
    judged: judged.length,
    decent,
    decentRate: share(decent, judged.length),
    decentRateAll:
      judged.length && requests ? round((decent / judged.length) * (built / requests)) : null,
    builtShare: share(built, requests),
    styleJudged: ofStyle.length,
    decentOfStyle,
    decentOfStyleRate: share(decentOfStyle, ofStyle.length),
    decentOfStyleRateAll:
      ofStyle.length && styledRequests
        ? round((decentOfStyle / ofStyle.length) * (styledBuilt / styledRequests))
        : null,
    meanScore: mean((j) => j.answer.score),
    meanCutCopies: mean((j) => j.cut),
    failures,
    built,
    declined,
    substituted,
  };
}

const SIZE_ORDER = [100, 60, 40, 20];
const MATCH_ORDER: readonly PairMatch[] = ['same-request', 'same-size'];

function versionOrder(a: string, b: string): number {
  const aa = ANCHOR_VERSIONS.includes(a);
  const bb = ANCHOR_VERSIONS.includes(b);
  if (aa !== bb) return aa ? 1 : -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The picked request a pick names, the same for every version that took it. */
function pickKey(p: PickRecord): string {
  const r = p.request;
  return [r.pool, r.size, r.colors, r.style ?? '', r.secondary ?? '', r.commander ?? ''].join('|');
}

function pickLabel(p: PickRecord): string {
  const r = p.request;
  const pool = r.pool.replace(/^.*\//, '').replace(/\.json$/, '');
  return (
    `${pool} ${r.colors || 'C'}` +
    (r.style ? ` ${r.style}` : '') +
    (r.secondary ? `+${r.secondary}` : '') +
    (r.commander ? ` under ${r.commanderName ?? r.commander.slice(0, 8)}` : '')
  );
}

/**
 * Per version and size over every picked request, and per request across the
 * versions: a declined request, a deck in another style, or no deck counts as
 * not decent; a packet without a valid answer is left out of the rate.
 */
function pickedTables(
  picks: readonly PickRecord[],
  answerOf: (p: PickRecord) => Verdict | undefined,
): {
  picked: PickedRow[];
  pickedRequests: PickedRequestRow[];
  pickedCommon: PickedCommonRow[];
  pickedVersions: string[];
} {
  const versions: string[] = [];
  for (const p of [...picks].sort((a, b) => a.entry - b.entry))
    if (!versions.includes(p.version)) versions.push(p.version);
  const rows = new Map<string, PickedRow & { scores: number[] }>();
  const requests = new Map<string, PickedRequestRow>();
  for (const p of picks) {
    const size = p.request.size;
    const kind = requestKindOf(p.request.style ?? 'bestfit');
    const k = `${p.version}|${size}|${kind}`;
    let row = rows.get(k);
    if (!row) {
      row = {
        version: p.version,
        size,
        kind,
        picked: 0,
        judged: 0,
        decent: 0,
        declined: 0,
        anotherStyle: 0,
        missing: 0,
        unanswered: 0,
        decentRate: null,
        meanScore: null,
        styles: {},
        scores: [],
      };
      rows.set(k, row);
    }
    row.picked++;
    const style =
      p.outcome === 'declined' ? 'declined' : p.outcome === 'missing' ? 'no deck' : p.archetype!;
    row.styles[style] = (row.styles[style] ?? 0) + 1;
    let cell: string;
    let decent: boolean | undefined = false;
    if (p.outcome === 'declined') {
      row.declined++;
      cell = 'declined';
    } else if (p.outcome === 'missing') {
      row.missing++;
      cell = 'no deck';
    } else if (p.outcome === 'another style') {
      row.anotherStyle++;
      cell = `${p.archetype}, another style`;
    } else {
      const answer = answerOf(p);
      if (!answer) {
        row.unanswered++;
        decent = undefined;
        cell = `${p.archetype}, unanswered`;
      } else {
        row.judged++;
        row.scores.push(answer.score);
        if (answer.decent) row.decent++;
        decent = answer.decent;
        const same = p.outcome === 'same deck' ? ', same deck' : '';
        cell = `${p.archetype}${same}, ${answer.decent ? 'decent' : 'not decent'} (${answer.score})`;
      }
    }
    const rk = `${size}|${pickKey(p)}`;
    const req = requests.get(rk) ?? { size, request: pickLabel(p), cells: {}, decent: {} };
    req.cells[p.version] = cell;
    if (decent !== undefined) req.decent[p.version] = decent;
    requests.set(rk, req);
  }
  const bySize = (a: number, b: number) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b);
  const picked = [...rows.values()]
    .sort(
      (a, b) =>
        versions.indexOf(a.version) - versions.indexOf(b.version) ||
        bySize(a.size, b.size) ||
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
    )
    .map(({ scores, ...r }) => ({
      ...r,
      decentRate: share(r.decent, r.picked - r.unanswered),
      meanScore: scores.length ? round(scores.reduce((n, s) => n + s, 0) / scores.length) : null,
    }));
  const pickedRequests = [...requests.values()].sort(
    (a, b) =>
      bySize(a.size, b.size) || (a.request < b.request ? -1 : a.request > b.request ? 1 : 0),
  );
  // Requests every version took and has a verdict on, so the versions compare on equal terms.
  const common = pickedRequests.filter((r) => versions.every((v) => v in r.decent));
  const commonRow = (size: number | null): PickedCommonRow => {
    const rows = common.filter((r) => size === null || r.size === size);
    return {
      size,
      requests: rows.length,
      decent: Object.fromEntries(versions.map((v) => [v, rows.filter((r) => r.decent[v]).length])),
    };
  };
  const sizes = SIZE_ORDER.filter((s) => common.some((r) => r.size === s));
  const pickedCommon =
    versions.length > 1 && common.length
      ? [...sizes.map(commonRow), ...(sizes.length > 1 ? [commonRow(null)] : [])]
      : [];
  return { picked, pickedRequests, pickedCommon, pickedVersions: versions };
}

/** A single's answer as the tables read it. */
function singleVerdict(a: SingleAnswer): Verdict {
  return {
    decent: a.decent,
    score: a.score,
    failures: a.failures,
    cut: a.cut.map((c) => c.card),
    decent_of_style: a.decent_of_style,
    plan: a.plan,
    reason: a.reason,
    style_reason: a.style_reason,
  };
}

/** One side of a pair answer as the tables read it. */
function sideVerdict(a: PairAnswer, side: 'A' | 'B'): Verdict {
  const s = a[side];
  return {
    decent: s.decent,
    score: s.score,
    failures: s.failures,
    cut: s.cut,
    decent_of_style: s.decent_of_style,
    plan: '',
    reason: a.reason,
    style_reason: '',
  };
}

/**
 * Collate answers against a batch key. Pure, so the final report can reuse it.
 * Built and declined counts come from `counts` when given (every deck file, as
 * collateFromDisk reads them), else from the key's inventory.
 */
export function collate(
  key: BatchKey,
  answers: readonly AnswerFile[],
  counts?: { inventory: InventoryRow[]; from: string },
): Collation {
  const inventory = counts?.inventory ?? key.inventory;
  const invalid: FileProblem[] = [];
  const warnings: FileProblem[] = [];
  const singles = new Map<string, SingleAnswer>();
  const pairs = new Map<string, PairAnswer>();
  for (const f of [...answers].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const entry = Object.hasOwn(key.packets, f.id) ? key.packets[f.id] : undefined;
    if (!entry) {
      invalid.push({ file: f.file, problems: ['no packet with this id in the key'] });
      continue;
    }
    const parsed = parseAnswer(f.text);
    if (parsed.error) {
      invalid.push({ file: f.file, problems: [parsed.error] });
      continue;
    }
    const check =
      entry.kind === 'single'
        ? checkSingle(parsed.value, entry.copies, entry.request.size, entry.styleShown ?? null)
        : checkPair(
            parsed.value,
            { A: entry.pair.A.copies, B: entry.pair.B.copies },
            entry.pair.A.request.size,
            entry.styleShown,
          );
    if (parsed.warning) check.warnings.unshift(parsed.warning);
    if (check.errors.length) {
      invalid.push({ file: f.file, problems: check.errors });
      continue;
    }
    if (check.warnings.length) warnings.push({ file: f.file, problems: check.warnings });
    if (entry.kind === 'single') singles.set(f.id, parsed.value as SingleAnswer);
    else pairs.set(f.id, parsed.value as PairAnswer);
  }

  const ids = Object.keys(key.packets).sort();
  const entries = ids.map((id) => [id, key.packets[id]!] as const);
  const single = entries.filter((e): e is readonly [string, SingleKey] => e[1].kind === 'single');
  const pairEntries = entries.filter((e): e is readonly [string, PairKey] => e[1].kind === 'pair');
  const given = new Set(answers.map((a) => a.id));
  const unanswered = ids.filter((id) => !given.has(id));

  // One verdict per deck: its own packet's first valid answer (a second copy's when the first
  // is missing), else its first pair by number. Second copies otherwise feed only agreement.
  const copiesOf = <K extends { duplicateOf?: string }>(
    list: readonly (readonly [string, K])[],
  ) => {
    const out = new Map<string, string[]>();
    for (const [id, e] of list)
      if (e.duplicateOf) out.set(e.duplicateOf, [...(out.get(e.duplicateOf) ?? []), id]);
    return out;
  };
  const singleSeconds = copiesOf(single);
  const pairSeconds = copiesOf(pairEntries);
  const verdictOf = new Map<string, { id: string; ref: DeckRef; answer: Verdict }>();
  for (const [id, e] of single) {
    if (e.duplicateOf) continue;
    const useId = [id, ...(singleSeconds.get(id) ?? [])].find((x) => singles.has(x));
    if (useId)
      verdictOf.set(e.file, { id: useId, ref: e, answer: singleVerdict(singles.get(useId)!) });
  }
  // The pair answer that counts for each primary pair, by its id.
  const pairAnswerOf = new Map<string, PairAnswer>();
  for (const [id, e] of pairEntries) {
    if (e.duplicateOf) continue;
    const useId = [id, ...(pairSeconds.get(id) ?? [])].find((x) => pairs.has(x));
    if (!useId) continue;
    const ans = pairs.get(useId)!;
    pairAnswerOf.set(id, ans);
    for (const side of ['A', 'B'] as const) {
      const ref = e.pair[side];
      if (!verdictOf.has(ref.file))
        verdictOf.set(ref.file, { id: useId, ref, answer: sideVerdict(ans, side) });
    }
  }

  const judged: Judged[] = [];
  const setAside = new Map<string, number>();
  const setAsideDecent = new Map<string, number>();
  for (const v of [...verdictOf.values()].sort((a, b) => (a.ref.file < b.ref.file ? -1 : 1))) {
    // Another style built counts as declined, so its judgment stays out of every table.
    if (substitute(v.ref)) {
      setAside.set(v.ref.version, (setAside.get(v.ref.version) ?? 0) + 1);
      if (v.answer.decent)
        setAsideDecent.set(v.ref.version, (setAsideDecent.get(v.ref.version) ?? 0) + 1);
      continue;
    }
    judged.push({ ...v, cut: cutCopies(v.answer.cut, v.ref.copies) });
  }

  // Rows for the versions the batch knew; versions built since get no row.
  const versions = [
    ...new Set([
      ...judged.map((j) => j.ref.version),
      ...setAside.keys(),
      ...key.inventory.map((r) => r.version),
    ]),
  ].sort(versionOrder);

  const bySize: SizeRow[] = [];
  const byKind: KindRow[] = [];
  const byStyle: StyleRow[] = [];
  const anotherStyle: AnotherStyleRow[] = [];
  for (const version of versions) {
    const inv = inventory.filter((r) => r.version === version);
    const mine = judged.filter((j) => j.ref.version === version);
    const sizes = new Set([...inv.map((r) => r.size), ...mine.map((j) => j.ref.request.size)]);
    for (const size of SIZE_ORDER.filter((s) => sizes.has(s))) {
      const atSize = mine.filter((j) => j.ref.request.size === size);
      const invAtSize = inv.filter((r) => r.size === size);
      bySize.push({ version, size, ...stat(atSize, invAtSize) });
      for (const kind of KIND_ORDER) {
        const j = atSize.filter((x) => requestKindOf(styleOf(x.ref.request)) === kind);
        const rows = invAtSize.filter((r) => requestKindOf(r.style) === kind);
        if (j.length === 0 && rows.length === 0) continue;
        byKind.push({ version, size, kind, ...stat(j, rows) });
      }
    }
    const styles = new Set([
      ...inv.map((r) => r.style),
      ...mine.map((j) => styleOf(j.ref.request)),
    ]);
    for (const style of [...styles].sort()) {
      byStyle.push({
        version,
        style,
        ...stat(
          mine.filter((j) => styleOf(j.ref.request) === style),
          inv.filter((r) => r.style === style),
        ),
      });
    }
    const styled = inv.filter((r) => r.style !== 'bestfit');
    const row: AnotherStyleRow = {
      version,
      styled: styled.reduce((n, r) => n + r.built + r.declined, 0),
      substituted: styled.reduce((n, r) => n + (r.substituted ?? 0), 0),
      judgedSetAside: setAside.get(version) ?? 0,
      setAsideDecent: setAsideDecent.get(version) ?? 0,
    };
    if (row.styled || row.judgedSetAside) anotherStyle.push(row);
  }

  const byFile = new Map(judged.map((j) => [j.ref.file, j.answer]));
  const { picked, pickedRequests, pickedCommon, pickedVersions } = pickedTables(
    key.picks ?? [],
    (p) => {
      const file = p.outcome === 'same deck' ? p.identicalTo : p.file;
      return file ? byFile.get(file) : undefined;
    },
  );

  const anchors: AnchorRow[] = ANCHOR_VERSIONS.map((version) => {
    const mine = judged.filter((j) => j.ref.version === version);
    const passed = mine.filter((j) => j.answer.score >= 3).length;
    const passShare = share(passed, mine.length);
    const expected = version === 'random' ? 'fail most' : 'pass most';
    const ok =
      passShare === null ? null : expected === 'fail most' ? passShare < 0.5 : passShare > 0.5;
    return { version, judged: mine.length, passed, passShare, expected, ok };
  });

  let agreePairs = 0;
  let decentAgree = 0;
  let exactScore = 0;
  let absDiff = 0;
  for (const [id, e] of single) {
    if (!e.duplicateOf) continue;
    const a = singles.get(e.duplicateOf);
    const b = singles.get(id);
    if (!a || !b) continue;
    agreePairs++;
    if (a.decent === b.decent) decentAgree++;
    if (a.score === b.score) exactScore++;
    absDiff += Math.abs(a.score - b.score);
  }
  // Second copies of a pair may show the decks the other way round; compare picks by file.
  let pairPackets = 0;
  let pickAgree = 0;
  let marginAgree = 0;
  const winnerFile = (e: PairKey, a: PairAnswer) => e.pair[a.better].file;
  for (const [id, e] of pairEntries) {
    if (!e.duplicateOf) continue;
    const first = key.packets[e.duplicateOf] as PairKey | undefined;
    const a = pairs.get(e.duplicateOf);
    const b = pairs.get(id);
    if (!first || !a || !b) continue;
    pairPackets++;
    if (winnerFile(first, a) === winnerFile(e, b)) {
      pickAgree++;
      if (a.margin === b.margin) marginAgree++;
    }
  }
  const agreement: Agreement = {
    pairs: agreePairs,
    decentAgree,
    decentAgreeShare: share(decentAgree, agreePairs),
    meanAbsScoreDiff: agreePairs ? round(absDiff / agreePairs) : null,
    exactScore,
    exactScoreShare: share(exactScore, agreePairs),
    pairPackets,
    pickAgree,
    pickAgreeShare: share(pickAgree, pairPackets),
    marginAgree,
  };

  const h2h = new Map<string, Omit<HeadToHead, 'winShare' | 'p'>>();
  const position = { games: 0, pickedA: 0, pickedB: 0 };
  let pairsSetAside = 0;
  const row = (x: string, y: string, size: number | null, match: PairMatch) => {
    const k = `${x}|${y}|${size === null ? 0 : 1000 - size}|${MATCH_ORDER.indexOf(match)}`;
    const r = h2h.get(k) ?? {
      a: x,
      b: y,
      size,
      match,
      games: 0,
      wins: 0,
      losses: 0,
      clearWins: 0,
      clearLosses: 0,
      same: 0,
    };
    h2h.set(k, r);
    return r;
  };
  for (const [id, e] of pairEntries) {
    if (e.duplicateOf) continue;
    const ans = pairAnswerOf.get(id);
    if (!ans) continue;
    position.games++;
    if (ans.better === 'A') position.pickedA++;
    else position.pickedB++;
    const va = e.pair.A.version;
    const vb = e.pair.B.version;
    if (va === vb) continue;
    // A deck built in another style is a declined request, and declined builds never enter pairs.
    if (substitute(e.pair.A) || substitute(e.pair.B)) {
      pairsSetAside++;
      continue;
    }
    const [x, y] = [va, vb].sort() as [string, string];
    const winner = ans.better === 'A' ? va : vb;
    for (const size of [e.pair.A.request.size, null]) {
      const r = row(x, y, size, e.pair.match);
      r.games++;
      if (winner === x) {
        r.wins++;
        if (ans.margin === 'clear') r.clearWins++;
      } else {
        r.losses++;
        if (ans.margin === 'clear') r.clearLosses++;
      }
    }
  }
  // Picked requests two versions answered with one deck are counted, never judged.
  for (const p of key.picks ?? []) {
    if (p.outcome !== 'same deck') continue;
    const other = (key.picks ?? []).find((q) => q.file === p.identicalTo);
    if (!other) continue;
    const [x, y] = [p.version, other.version].sort() as [string, string];
    for (const size of [p.request.size, null]) row(x, y, size, 'same-request').same++;
  }
  const headToHead = [...h2h.keys()].sort().map((k) => {
    const r = h2h.get(k)!;
    return { ...r, winShare: share(r.wins, r.games), p: signTestP(r.wins, r.losses) };
  });

  const examples: Example[] = [];
  for (const sr of bySize) {
    // Public and plain pools only: owner pools are personal and never quoted.
    const pool = judged.filter(
      (j) =>
        j.ref.version === sr.version &&
        j.ref.request.size === sr.size &&
        (j.ref.pool.kind === 'public' || j.ref.pool.kind === 'plain'),
    );
    const byId = (a: Judged, b: Judged) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : a.ref.file < b.ref.file ? -1 : 1;
    // The highest first, so a row with only two or three decks still shows its best one.
    const high = [...pool].sort((a, b) => b.answer.score - a.answer.score || byId(a, b))[0];
    const low = pool
      .filter((j) => j !== high)
      .sort((a, b) => a.answer.score - b.answer.score || byId(a, b))
      .slice(0, 2);
    const pick = (j: Judged, which: Example['which']): Example => ({
      version: sr.version,
      size: sr.size,
      which,
      packet: j.id,
      file: j.ref.file,
      pool: j.ref.pool.id,
      poolKind: j.ref.pool.kind,
      style: styleOf(j.ref.request),
      colors: j.ref.request.colors.join(''),
      score: j.answer.score,
      plan: j.answer.plan,
      reason: j.answer.reason,
      decentOfStyle: j.answer.decent_of_style,
      styleReason: j.answer.style_reason,
      cut: j.answer.cut,
      failures: j.answer.failures,
    });
    for (const j of low) examples.push(pick(j, 'lowest'));
    if (high) examples.push(pick(high, 'highest'));
  }

  const duplicates = single.filter(([, e]) => e.duplicateOf).length;
  const pairDuplicates = pairEntries.filter(([, e]) => e.duplicateOf).length;
  const primaryAnswered =
    single.filter(
      ([id, e]) =>
        !e.duplicateOf && [id, ...(singleSeconds.get(id) ?? [])].some((x) => singles.has(x)),
    ).length + pairEntries.filter(([id, e]) => !e.duplicateOf && pairAnswerOf.has(id)).length;
  return {
    batch: key.batch,
    seed: key.options.seed,
    ...(key.dataVersion ? { dataVersion: key.dataVersion } : {}),
    countsFrom: counts?.from ?? "the batch key's inventory, taken when the packets were made",
    packets: {
      singles: single.length - duplicates,
      duplicates,
      pairs: pairEntries.length - pairDuplicates,
      pairDuplicates,
      answered: primaryAnswered,
    },
    answered: singles.size + pairs.size,
    unanswered,
    invalid,
    warnings,
    picked,
    pickedRequests,
    pickedCommon,
    pickedVersions,
    bySize,
    byKind,
    byStyle,
    anotherStyle,
    anchors,
    agreement,
    headToHead,
    pairsSetAside,
    position,
    examples,
  };
}

/**
 * Read the key and every answer file of a batch, count built and declined decks
 * over every deck file under `decks` and `also` (default: the specs the batch
 * was drawn from), then collate. With no deck files there, the key's inventory is used.
 */
export function collateFromDisk(
  batch: string,
  opts: { keysDir?: string; judgmentsDir?: string; decks?: string; also?: string[] } = {},
): Collation {
  const keyFile = path.join(opts.keysDir ?? KEYS_DIR, `${batch}.json`);
  if (!existsSync(keyFile)) throw new Error(`no key for batch "${batch}" at ${keyFile}`);
  const key = JSON.parse(readFileSync(keyFile, 'utf8')) as BatchKey;
  const specs = [opts.decks ?? key.options.decks, ...(opts.also ?? key.options.also ?? [])];
  const files = findAllDeckFiles(specs);
  const counts = files.length
    ? {
        inventory: inventoryOf(readDecks(files).decks),
        from: `${files.length} deck files under ${specs.join(', ')}, read when collating`,
      }
    : undefined;
  const dir = path.join(opts.judgmentsDir ?? JUDGMENTS_DIR, batch);
  const answers: AnswerFile[] = [];
  if (existsSync(dir))
    for (const name of readdirSync(dir).sort()) {
      if (!name.endsWith('.json')) continue;
      const file = path.join(dir, name);
      answers.push({
        id: name.slice(0, -'.json'.length),
        file: path.relative(ROOT, file).replace(/\\/g, '/'),
        text: readFileSync(file, 'utf8'),
      });
    }
  return collate(key, answers, counts);
}

// ---------------------------------------------------------------- report

function pct(x: number | null): string {
  return x === null ? '-' : `${Math.round(x * 100)}%`;
}

function num(x: number | null): string {
  return x === null ? '-' : String(x);
}

function failureText(f: Stat['failures']): string {
  return (
    FAILURES.filter((k) => f[k])
      .map((k) => `${k} ${f[k]}`)
      .join(', ') || '-'
  );
}

function statCells(s: Stat): string[] {
  return [
    String(s.judged),
    s.judged ? `${pct(s.decentRate)} (${s.decent})` : '-',
    pct(s.decentRateAll),
    s.styleJudged ? `${pct(s.decentOfStyleRate)} (${s.decentOfStyle} of ${s.styleJudged})` : '-',
    pct(s.decentOfStyleRateAll),
    num(s.meanScore),
    num(s.meanCutCopies),
    failureText(s.failures),
    `${s.declined} of ${s.built + s.declined}` +
      (s.substituted ? ` (${s.substituted} another style)` : ''),
  ];
}

function table(head: string[], rows: string[][]): string[] {
  const esc = (c: string) => c.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`),
  ];
}

const STAT_HEAD = [
  'Judged',
  'Decent, built',
  'Decent, all requests',
  'Of style, built',
  'Of style, all requests',
  'Mean score',
  'Cut copies',
  'Failures',
  'Declined',
];

/** The collation as Markdown, for data/review/results/<batch>.md. */
export function renderCollation(c: Collation): string {
  const L: string[] = [`# Judging results: ${c.batch}`, ''];
  L.push(
    `Seed ${c.seed}${c.dataVersion ? `, data ${c.dataVersion}` : ''}. Packets: ${c.packets.singles} decks alone, ${c.packets.duplicates} second copies, ${c.packets.pairs} pairs, ${c.packets.pairDuplicates} second copies of pairs. Valid answers: ${c.answered}. Invalid: ${c.invalid.length}. Unanswered: ${c.unanswered.length}.`,
    '',
    "Each deck counts once: its own packet's first valid judgment, or else its side of its first pair by number. Second copies feed only the agreement table.",
    '',
    `"Declined" counts deck files with an error (the version could not build the request) or built in another style than the one requested, out of all deck files for the row, from ${c.countsFrom}. "Decent, built" is over judged built decks. "Decent, all requests" counts a declined request as not decent: the built rate times the share of requests the version built.`,
    '',
    '"Of style, built" is the share of judged built decks with a requested style that the judge called a decent deck of that style. "Of style, all requests" is over every styled request, counting a declined or substituted one as not decent of its style.',
    '',
  );
  if (c.picked.length) {
    L.push(
      '## Picked requests',
      '',
      'The plan picked these requests from a jobs file, whatever any version built, and every version that takes them is judged on the same ones. Rows are per request kind, so a tribe request never pools with best fit. "Decent, all picked" counts a declined request, a deck in another style, or a request with no deck file as not decent; packets with no valid answer yet are left out of it.',
      '',
      ...table(
        [
          'Version',
          'Size',
          'Kind',
          'Picked',
          'Judged',
          'Decent, all picked',
          'Mean score',
          'Declined',
          'Another style',
          'No deck',
          'Unanswered',
        ],
        c.picked.map((r) => [
          r.version,
          String(r.size),
          r.kind,
          String(r.picked),
          String(r.judged),
          r.picked - r.unanswered ? `${pct(r.decentRate)} (${r.decent})` : '-',
          num(r.meanScore),
          String(r.declined),
          String(r.anotherStyle),
          String(r.missing),
          String(r.unanswered),
        ]),
      ),
      '',
    );
    if (c.pickedCommon.length)
      L.push(
        '### On the requests every version took',
        '',
        'Only requests every version in the plan took and has a verdict on, so a version judged on fewer decks (a 12 inside a 40) compares on the same requests. A decline or a missing deck counts as not decent. "All" pools the sizes.',
        '',
        ...table(
          ['Size', 'Requests', ...c.pickedVersions],
          c.pickedCommon.map((r) => [
            r.size === null ? 'all' : String(r.size),
            String(r.requests),
            ...c.pickedVersions.map(
              (v) => `${pct(share(r.decent[v] ?? 0, r.requests))} (${r.decent[v] ?? 0})`,
            ),
          ]),
        ),
        '',
      );
    L.push(
      '### Styles built on the picked requests',
      '',
      ...table(
        ['Version', 'Size', 'Kind', 'Styles'],
        c.picked.map((r) => [
          r.version,
          String(r.size),
          r.kind,
          Object.entries(r.styles)
            .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
            .map(([s, n]) => `${s} ${n}`)
            .join(', '),
        ]),
      ),
      '',
    );
    for (const size of SIZE_ORDER) {
      const rows = c.pickedRequests.filter((r) => r.size === size);
      if (!rows.length) continue;
      L.push(
        `### Each picked request at ${size}`,
        '',
        ...table(
          ['Request', ...c.pickedVersions],
          rows.map((r) => [r.request, ...c.pickedVersions.map((v) => r.cells[v] ?? '-')]),
        ),
        '',
      );
    }
  }
  L.push('## By version and size', '');
  L.push(
    ...table(
      ['Version', 'Size', ...STAT_HEAD],
      c.bySize.map((r) => [r.version, String(r.size), ...statCells(r)]),
    ),
    '',
  );
  L.push(
    '## By version, size, and request kind',
    '',
    'Themed means a request for a synergy style; shape means Aggro, Midrange, or Control by name.',
    '',
  );
  L.push(
    ...table(
      ['Version', 'Size', 'Kind', ...STAT_HEAD],
      c.byKind.map((r) => [r.version, String(r.size), r.kind, ...statCells(r)]),
    ),
    '',
  );
  L.push('## By version and requested style', '');
  L.push(
    ...table(
      ['Version', 'Style', ...STAT_HEAD],
      c.byStyle.map((r) => [r.version, r.style, ...statCells(r)]),
    ),
    '',
  );
  L.push(
    '## Built another style',
    '',
    'A styled request the version answered with another style, such as a Graveyard request built as Midrange. Each counts as declined in every table above, and its judgment, if any, is left out. Best fit has no style and never counts here. "Set aside, decent" says how many of the judged ones were decent decks all the same.',
    '',
  );
  if (c.anotherStyle.length)
    L.push(
      ...table(
        [
          'Version',
          'Styled requests',
          'Built another style',
          'Judged decks set aside',
          'Set aside, decent',
        ],
        c.anotherStyle.map((r) => [
          r.version,
          String(r.styled),
          `${r.substituted}${r.styled ? ` (${pct(r.substituted / r.styled)})` : ''}`,
          String(r.judgedSetAside),
          r.judgedSetAside
            ? `${r.setAsideDecent} (${pct(r.setAsideDecent / r.judgedSetAside)})`
            : '-',
        ]),
      ),
      '',
    );
  else L.push('No styled requests.', '');
  L.push(
    '## Anchors',
    '',
    'Before trusting the panel: judges must fail most random piles and pass most real decks.',
    '',
  );
  L.push(
    ...table(
      ['Anchor', 'Judged', 'Scored 3 or more', 'Expected', 'As expected'],
      c.anchors.map((a) => [
        a.version,
        String(a.judged),
        a.judged ? `${pct(a.passShare)} (${a.passed})` : '-',
        a.expected,
        a.ok === null ? 'none judged' : a.ok ? 'yes' : 'no',
      ]),
    ),
    '',
  );
  const g = c.agreement;
  L.push('## Judge agreement', '');
  L.push(
    g.pairs
      ? `${g.pairs} decks judged twice alone. Agreed on decent: ${pct(g.decentAgreeShare)} (${g.decentAgree}). Same score: ${pct(g.exactScoreShare)} (${g.exactScore}). Mean score difference: ${g.meanAbsScoreDiff}.`
      : 'No deck has two valid judgments alone.',
    '',
    g.pairPackets
      ? `${g.pairPackets} pairs judged twice. Picked the same deck: ${pct(g.pickAgreeShare)} (${g.pickAgree}), ${g.marginAgree} of them by the same margin.`
      : 'No pair has two valid judgments.',
    '',
  );
  L.push(
    '## Head to head',
    '',
    'Declined builds never enter pairs, so a version that declines a request skips that comparison; read these rows beside the declined counts above.' +
      (c.pairsSetAside
        ? ` ${c.pairsSetAside} judged pair${c.pairsSetAside === 1 ? '' : 's'} with a deck built in another style ${c.pairsSetAside === 1 ? 'is' : 'are'} left out.`
        : ''),
    '',
  );
  if (c.headToHead.length) {
    L.push(
      ...table(
        [
          'Version',
          'Against',
          'Size',
          'Match',
          'Pairs',
          'Wins (clear)',
          'Losses (clear)',
          'Win share',
          'Sign test p',
          'Same deck',
        ],
        c.headToHead.map((h) => [
          h.a,
          h.b,
          h.size === null ? 'all' : String(h.size),
          h.match,
          String(h.games),
          `${h.wins} (${h.clearWins})`,
          `${h.losses} (${h.clearLosses})`,
          pct(h.winShare),
          h.p === null ? '-' : String(h.p),
          String(h.same),
        ]),
      ),
      '',
      'Each pair is one judge picking the better of two decks side by side, with no tie, pooled over which deck was shown as A. The sign test is two-sided and exact. "Same deck" counts picked requests where both versions built the same deck, so no pair was judged. Same-request rows compare two versions on one pool and request; same-size rows pair decks of one size across requests.',
      '',
    );
  } else L.push('No valid pair answers.', '');
  const p = c.position;
  if (p.games)
    L.push(
      `Order check: of ${p.games} pairs, A was picked ${p.pickedA} times, B ${p.pickedB}.`,
      '',
    );
  L.push(
    '## Example decks',
    '',
    'Per version and size: the two lowest scored and the highest scored deck from public and plain pools.',
    '',
  );
  // Judges' words stay on their bullet: a newline could start a heading or a table.
  const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();
  for (const e of c.examples) {
    L.push(
      `### ${e.version} ${e.size}, ${e.which}: score ${e.score} (${e.packet})`,
      '',
      `- Deck: \`${e.file}\` (pool ${e.pool}, ${e.colors}, ${e.style})`,
      e.plan ? `- Plan: ${oneLine(e.plan)}` : '- Plan: judged in a pair',
      `- Reason: ${oneLine(e.reason)}`,
      e.decentOfStyle === null
        ? '- Of its style: no style shown'
        : `- Of its style: ${e.decentOfStyle ? 'yes' : 'no'}. ${oneLine(e.styleReason)}`.trimEnd(),
      `- Cut: ${e.cut.join(', ') || 'none'}`,
      `- Failures: ${e.failures.join(', ')}`,
      '',
    );
  }
  if (!c.examples.length) L.push('None judged yet.', '');
  if (c.invalid.length) {
    L.push('## Invalid answers', '');
    for (const f of c.invalid) L.push(`- \`${f.file}\`: ${f.problems.join('; ')}`);
    L.push('');
  }
  if (c.warnings.length) {
    L.push('## Answers with consistency warnings (still counted)', '');
    for (const f of c.warnings) L.push(`- \`${f.file}\`: ${f.problems.join('; ')}`);
    L.push('');
  }
  if (c.unanswered.length) {
    // The JSON keeps the full list; a long one would bury the tables here.
    const shown = c.unanswered.slice(0, 40).join(', ');
    const more = c.unanswered.length > 40 ? `, and ${c.unanswered.length - 40} more` : '';
    L.push(`## Unanswered packets (${c.unanswered.length})`, '', shown + more, '');
  }
  return L.join('\n').replace(/\n+$/, '\n');
}

// ---------------------------------------------------------------- command line

function main(): number {
  const batch = arg('batch');
  if (!batch) {
    console.error(
      'Usage: npm run review:collate -- --batch <name> [--decks <folder or glob>] [--also <folder or glob>]... [--out data/review/results]',
    );
    return 2;
  }
  let c: Collation;
  try {
    const decks = arg('decks');
    const also = argAll('also');
    c = collateFromDisk(batch, { ...(decks ? { decks } : {}), ...(also.length ? { also } : {}) });
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
  const out = path.resolve(ROOT, arg('out') ?? RESULTS_DIR);
  mkdirSync(out, { recursive: true });
  const json = path.join(out, `${batch}.json`);
  const md = path.join(out, `${batch}.md`);
  writeFileSync(json, JSON.stringify(c, null, 2) + '\n');
  writeFileSync(md, renderCollation(c));
  console.log(
    `${c.answered} valid answers, ${c.invalid.length} invalid, ${c.warnings.length} with warnings, ${c.unanswered.length} packets unanswered`,
  );
  for (const f of c.invalid) console.log(`invalid ${f.file}: ${f.problems.join('; ')}`);
  for (const a of c.anchors)
    if (a.judged)
      console.log(
        `anchor ${a.version}: ${pct(a.passShare)} scored 3+ of ${a.judged} (${a.expected})`,
      );
  const rel = (p: string) => path.relative(ROOT, p).replace(/\\/g, '/');
  console.log(`wrote ${rel(json)} and ${rel(md)}`);
  return 0;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/review/collate.ts')) {
  process.exitCode = main();
}
