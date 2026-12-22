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
  effectStructure,
  parsePack,
  selfNounPattern,
  type Amount,
  type CardRecord,
  type EffectObject,
  type EffectRecord,
  type Grammar,
  type LabellerConfig,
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

export interface GoldCard {
  name: string;
  oracleId: string;
  abilities: GoldAbility[];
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
  set: Pick<GoldSet, 'title' | 'heldOut' | 'misses'>,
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
      ? `Held out: counts only, no card names. Its misses are in \`${shown(set.misses)}\` (not committed), which is not read while the reader or its grammar is being changed.`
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

function writeSummary(
  parts: { set: GoldSet; rows: Scored[] }[],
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
    'Precision is match / (match + wrong + over-read). The sets are scored apart and never added together: the first is used to fix the reader, so only the held-out set stays a blind measure.',
  );
  lines.push('');
  for (const p of parts) lines.push(...setSummary(p.set, p.rows));
  return lines.join('\n');
}

function writeMisses(set: GoldSet, rows: Scored[]): string {
  const lines: string[] = [`# Labeller gold set misses: ${set.title}`, ''];
  lines.push(
    'Every gold sentence the reader did not match, by outcome, in gold order. Written by `npm run labels:gold`.',
  );
  if (set.heldOut)
    lines.push(
      '',
      'Held out: do not read this while changing the reader or its grammar (eval/labels/README.md).',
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
  return lines.join('\n');
}

function score(): number {
  const grammar = loadLabeller();
  const grammarVersion = (
    JSON.parse(readFileSync(path.join(ROOT, 'config', 'labeller.json'), 'utf8')) as LabellerConfig
  ).version;
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const byId = new Map(pack.cards.map((c) => [c.id, c]));
  const parts = GOLD_SETS.map((set) => {
    const rows: Scored[] = [];
    for (const gold of loadGold(set.dir)) {
      const card = byId.get(gold.oracleId);
      if (!card) {
        console.error(`${gold.name}: oracle id ${gold.oracleId} is not in the pack; skipped`);
        continue;
      }
      rows.push(...scoreCard(card, gold, grammar, bandOf(card) ?? 'none'));
    }
    mkdirSync(path.dirname(set.misses), { recursive: true });
    writeFileSync(set.misses, writeMisses(set, rows));
    const c = countsOf(rows);
    console.log(
      `${set.title}: ${rows.length} gold sentences: ${OUTCOMES.map((o) => `${c[o]} ${o}`).join(', ')}; precision ${precision(c)}`,
    );
    return { set, rows };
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
