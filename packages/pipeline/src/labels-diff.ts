// What a reader or grammar edit changed: the labeller's effects layer
// (`cardEffects`, config/labeller.json) over the whole pack, compared with a
// saved snapshot. A snapshot keeps, per card, a short hash of the full reading
// and one text line per effect sentence (verb and main fields, no spans), so
// it stays small; the hash catches anything the lines leave out.
//
// Usage: npm run labels:diff -- --save [name]     (snapshot, default name "base")
//        npm run labels:diff [-- --against <name>] [--fail-on-regress]
//
// Snapshots go to data/review/labels/snapshots/, the report to
// data/review/labels/diff.md (neither committed).

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardEffects,
  parsePack,
  type Amount,
  type CardEffects,
  type CardRecord,
  type EffectNote,
  type EffectObject,
  type EffectRecord,
  type Grammar,
  type LabellerConfig,
  type SentenceEffects,
  type TokenSpec,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { ROOT } from './corpus.ts';
import { loadLabeller, table } from './labels-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const GRAMMAR_PATH = path.join(ROOT, 'config', 'labeller.json');
const SNAP_DIR = path.join(ROOT, 'data', 'review', 'labels', 'snapshots');
const REPORT = path.join(ROOT, 'data', 'review', 'labels', 'diff.md');
/** Raise when the line format changes: old snapshots then no longer compare. */
const FORMAT = 1;
/** Example cards shown per kind of change. */
const EXAMPLES = 30;

// ---------------------------------------------------------------- rendering

/** One card in a snapshot: its name, a hash of its full reading, one line per sentence. */
export interface CardReading {
  name: string;
  hash: string;
  lines: string[];
}

export interface Snapshot {
  format: number;
  pack: string;
  grammar: string;
  /** Keyed on oracle id. */
  cards: Record<string, CardReading>;
}

/** A value as one token: bare when it has no space, quote, semicolon, or bracket. */
function val(v: string): string {
  return /^[^\s"[\];]+$/.test(v) ? v : JSON.stringify(v);
}

function amount(a: Amount): string {
  return [
    a.value !== undefined ? String(a.value) : '',
    a.each ? `per(${object(a.each)})` : '',
    a.text ?? '',
  ]
    .filter(Boolean)
    .join('+');
}

/** select.whose.kind, then (types), {limits}, and a count; "x<=" for "up to". */
function object(o: EffectObject): string {
  let s = `${o.select}.${o.whose}.${o.kind}`;
  if (o.who) s += `:${o.who}`;
  if (o.types?.length) s += `(${o.types.join('|')})`;
  if (o.limits.length) s += `{${o.limits.join(',')}}`;
  if (o.count) s += `x${o.upTo ? '<=' : ''}${amount(o.count)}`;
  else if (o.upTo) s += 'x<=';
  return s;
}

function token(t: Omit<TokenSpec, 'count'> & { count?: Amount }): string {
  const parts = [
    t.count ? amount(t.count) : '',
    t.power !== undefined || t.toughness !== undefined
      ? `${t.power ?? ''}/${t.toughness ?? ''}`
      : '',
    t.colors?.join('') ?? '',
    ...(t.supertypes ?? []),
    ...t.subtypes,
    ...t.types,
    t.keywords?.length ? `with:${t.keywords.join(',')}` : '',
    t.name !== undefined ? `named:${t.name}` : '',
    t.tapped ? 'tapped' : '',
    t.attacking ? 'attacking' : '',
    t.copyOf ? `copy-of:${object(t.copyOf)}` : '',
    t.except !== undefined ? `except:${t.except}` : '',
  ];
  return parts.filter(Boolean).join(' ');
}

/** A record as "verb key=value ...", fields in a fixed order; flags are bare words. */
function record(r: EffectRecord): string {
  const f: string[] = [r.verb];
  const add = (k: string, v: string | undefined) => {
    if (v !== undefined && v !== '') f.push(`${k}=${val(v)}`);
  };
  add('object', r.object && object(r.object));
  add('other', r.other && object(r.other));
  add('source', r.source && object(r.source));
  add('who', r.who);
  add('amount', r.amount && amount(r.amount));
  add('stats', r.stats);
  add('counter', r.counter);
  add('keywords', r.keywords?.join(','));
  add('mana', r.mana && (r.mana.symbols?.join('|') ?? (r.mana.any ? 'any' : r.mana.text)));
  add('token', r.token && token(r.token));
  add('becomes', r.becomes && token(r.becomes));
  add('colors', r.colors?.join(''));
  add('from', r.from);
  add('to', r.to);
  if (r.tapped) f.push('tapped');
  add(
    'duration',
    r.duration && `${r.duration.kind}${r.duration.text ? `:${r.duration.text}` : ''}`,
  );
  if (r.optional) f.push('optional');
  add('detail', r.detail);
  add('words', r.words);
  add('conditions', r.conditions?.map((c) => c.kind).join(','));
  add('riders', r.riders?.map((c) => c.kind).join(','));
  // Granted abilities nest whole: [shape: sentence / sentence], one bracket each.
  if (r.granted?.length)
    f.push(
      `granted=${r.granted.map((g) => `[${g.shape}: ${g.sentences.map(body).join(' / ')}]`).join('')}`,
    );
  return f.join(' ');
}

function note(n: EffectNote): string {
  const c = n.conditions?.map((x) => x.kind).join(',');
  return c ? `note:${n.kind} conditions=${val(c)}` : `note:${n.kind}`;
}

const UNREAD = 'unread: ';

/** A sentence's reading: its records and notes joined by " ; ", or "unread: <shape>". */
function body(s: SentenceEffects): string {
  if (s.unread !== undefined) return UNREAD + s.unread;
  const items = [...s.effects.map(record), ...(s.notes ?? []).map(note)];
  return items.length ? items.join(' ; ') : '-';
}

/** One line per effect sentence: "<ability>.<sentence> <reading>". */
export function effectLines(e: CardEffects): string[] {
  const lines: string[] = [];
  e.abilities.forEach((a, ai) =>
    a.sentences.forEach((s, si) => lines.push(`${ai}.${si} ${body(s)}`)),
  );
  return lines;
}

/**
 * A card as it is stored and compared: a hash of its whole reading (spans and
 * kept text included) and its sentence lines.
 */
export function readCard(card: CardRecord, g: Grammar): CardReading {
  const e = cardEffects(card, g);
  const lines = effectLines(e);
  const hash = createHash('sha256').update(JSON.stringify(e)).digest('hex').slice(0, 12);
  // Labels (a future `cardLabels` in @bulk-brew/core) would join here: one more line and the hash.
  return { name: card.name, hash, lines };
}

/** The sentence texts of a card's current reading, by line key, for the report. */
function sentenceTexts(card: CardRecord, g: Grammar): Map<string, string> {
  const out = new Map<string, string>();
  cardEffects(card, g).abilities.forEach((a, ai) =>
    a.sentences.forEach((s, si) => out.set(`${ai}.${si}`, s.text)),
  );
  return out;
}

// ---------------------------------------------------------------- parsing a line

/** Splits at `sep` outside quotes and brackets. */
function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '[') depth++;
    else if (c === ']') depth--;
    else if (depth === 0 && s.startsWith(sep, i)) {
      out.push(s.slice(from, i));
      from = i + sep.length;
      i += sep.length - 1;
    }
  }
  out.push(s.slice(from));
  return out;
}

interface ParsedRecord {
  verb: string;
  fields: Map<string, string>;
}

/** A rendered record back into its verb and fields (flags have the value "true"). */
function parseRecord(s: string): ParsedRecord {
  const [verb = '', ...rest] = splitTop(s, ' ');
  const fields = new Map<string, string>();
  for (const t of rest) {
    const eq = t.indexOf('=');
    if (eq < 0) fields.set(t, 'true');
    else fields.set(t.slice(0, eq), t.slice(eq + 1));
  }
  return { verb, fields };
}

/** A line's key and reading. */
function splitLine(line: string): [string, string] {
  const sp = line.indexOf(' ');
  return sp < 0 ? [line, ''] : [line.slice(0, sp), line.slice(sp + 1)];
}

const isUnread = (b: string) => b.startsWith(UNREAD);

// ---------------------------------------------------------------- comparing

/** The kinds of change, in report order when sizes tie. */
export const KIND_NAMES: Record<string, string> = {
  'read-to-unread': 'Read sentence became unread',
  'unread-to-read': 'Unread sentence became read',
  'unread-shape': 'Unread shape changed',
  records: 'Record count changed',
  verb: 'Verb changed',
  sentences: 'Sentences added or removed',
  hidden: 'Changed outside the lines (spans, kept text, condition text)',
};

export function kindName(kind: string): string {
  return kind.startsWith('field:') ? `Field changed: ${kind.slice(6)}` : (KIND_NAMES[kind] ?? kind);
}

/** The kinds of change between two renderings of one sentence. */
export function sentenceKinds(before: string, after: string): string[] {
  if (before === after) return [];
  if (isUnread(before) !== isUnread(after))
    return [isUnread(before) ? 'unread-to-read' : 'read-to-unread'];
  if (isUnread(before)) return ['unread-shape'];
  const b = splitTop(before, ' ; ').map(parseRecord);
  const a = splitTop(after, ' ; ').map(parseRecord);
  if (b.length !== a.length) return ['records'];
  const kinds = new Set<string>();
  b.forEach((rb, i) => {
    const ra = a[i]!;
    if (rb.verb !== ra.verb) {
      kinds.add('verb');
      return;
    }
    for (const k of new Set([...rb.fields.keys(), ...ra.fields.keys()]))
      if (rb.fields.get(k) !== ra.fields.get(k)) kinds.add(`field:${k}`);
  });
  return [...kinds].sort();
}

export interface SentenceChange {
  key: string;
  before?: string;
  after?: string;
  kinds: string[];
}

export interface CardChange {
  id: string;
  name: string;
  sentences: SentenceChange[];
  kinds: string[];
}

export interface Group {
  kind: string;
  cards: CardChange[];
  sentences: number;
}

export interface Diff {
  unchanged: number;
  changed: CardChange[];
  /** Had an unread sentence before; every sentence read now. */
  newlyFullyRead: number;
  /** Every sentence read before; one unread now. */
  newlyUnread: number;
  readToUnread: number;
  unreadToRead: number;
  /** Oracle ids in one snapshot only (a different pack). */
  added: string[];
  removed: string[];
  groups: Group[];
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Line keys "<ability>.<sentence>" in reading order. */
function byKey(a: string, b: string): number {
  const [aa = 0, as = 0] = a.split('.').map(Number);
  const [ba = 0, bs = 0] = b.split('.').map(Number);
  // A key that is not two numbers sorts by its text (NaN falls through).
  return aa - ba || as - bs || byId(a, b);
}

/** One card's change, or undefined when its hash and lines are the same. */
export function compareCard(id: string, b: CardReading, a: CardReading): CardChange | undefined {
  const same = b.hash === a.hash && b.lines.join('\n') === a.lines.join('\n');
  if (same) return undefined;
  const before = new Map(b.lines.map(splitLine));
  const after = new Map(a.lines.map(splitLine));
  const sentences: SentenceChange[] = [];
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort(byKey);
  for (const key of keys) {
    const bs = before.get(key);
    const as = after.get(key);
    if (bs === as) continue;
    const kinds = bs === undefined || as === undefined ? ['sentences'] : sentenceKinds(bs, as);
    sentences.push({
      key,
      ...(bs !== undefined ? { before: bs } : {}),
      ...(as !== undefined ? { after: as } : {}),
      kinds,
    });
  }
  const kinds = [...new Set(sentences.flatMap((s) => s.kinds))].sort();
  return { id, name: a.name, sentences, kinds: kinds.length ? kinds : ['hidden'] };
}

const fullyRead = (c: CardReading) => !c.lines.some((l) => isUnread(splitLine(l)[1]));

/** Compares two snapshots card by card and groups the changes by kind, largest group first. */
export function compareSnapshots(before: Snapshot, after: Snapshot): Diff {
  const ids = Object.keys(after.cards).sort(byId);
  const d: Diff = {
    unchanged: 0,
    changed: [],
    newlyFullyRead: 0,
    newlyUnread: 0,
    readToUnread: 0,
    unreadToRead: 0,
    added: [],
    removed: Object.keys(before.cards)
      .filter((id) => !after.cards[id])
      .sort(byId),
    groups: [],
  };
  const groups = new Map<string, Group>();
  for (const id of ids) {
    const a = after.cards[id]!;
    const b = before.cards[id];
    if (!b) {
      d.added.push(id);
      continue;
    }
    const c = compareCard(id, b, a);
    if (!c) {
      d.unchanged++;
      continue;
    }
    d.changed.push(c);
    const fb = fullyRead(b);
    const fa = fullyRead(a);
    if (!fb && fa) d.newlyFullyRead++;
    if (fb && !fa) d.newlyUnread++;
    for (const s of c.sentences) {
      if (s.kinds.includes('read-to-unread')) d.readToUnread++;
      if (s.kinds.includes('unread-to-read')) d.unreadToRead++;
    }
    for (const k of c.kinds) {
      let g = groups.get(k);
      if (!g) groups.set(k, (g = { kind: k, cards: [], sentences: 0 }));
      g.cards.push(c);
      g.sentences += c.sentences.filter((s) => s.kinds.includes(k)).length;
    }
  }
  const order = Object.keys(KIND_NAMES);
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  d.groups = [...groups.values()].sort(
    (x, y) =>
      y.cards.length - x.cards.length || rank(x.kind) - rank(y.kind) || byId(x.kind, y.kind),
  );
  return d;
}

// ---------------------------------------------------------------- the report

function header(name: string, before: Snapshot, after: Snapshot): string[] {
  const lines = [
    `Snapshot \`${name}\`: pack ${before.pack}, grammar version ${before.grammar}. Now: pack ${after.pack}, grammar version ${after.grammar}.`,
  ];
  if (before.pack !== after.pack)
    lines.push(
      '',
      'The pack differs from the snapshot, so card text updates show as changes too. Save a new snapshot on this pack to see only reader changes.',
    );
  return lines;
}

/** The summary rows, shared by the report and the console. */
function summaryRows(d: Diff): [string, number][] {
  return [
    ['Cards unchanged', d.unchanged],
    ['Cards changed', d.changed.length],
    ['Cards newly fully read', d.newlyFullyRead],
    ['Cards newly with an unread sentence', d.newlyUnread],
    ['Sentences read to unread', d.readToUnread],
    ['Sentences unread to read', d.unreadToRead],
    ['Cards only in the snapshot', d.removed.length],
    ['Cards only in the pack now', d.added.length],
  ];
}

/** The markdown report; `texts` gives a changed card's current sentence text by line key. */
export function diffReport(
  name: string,
  before: Snapshot,
  after: Snapshot,
  d: Diff,
  texts: (id: string) => Map<string, string>,
): string {
  const out: string[] = ['# Labeller diff', ''];
  out.push(
    'Written by `npm run labels:diff` (packages/pipeline/src/labels-diff.ts). Each sentence is shown as `<ability>.<sentence> <reading>`: records joined by ` ; `, each its verb and main fields.',
  );
  out.push('', ...header(name, before, after), '');
  out.push('## Summary', '');
  out.push(table(['Count', 'Number'], summaryRows(d)), '');
  if (!d.changed.length) {
    out.push('No card changed.', '');
    return out.join('\n');
  }
  out.push('## Kinds of change', '');
  out.push(
    'A card is in every kind it shows; the cards counts are per kind. Examples are the first cards by oracle id.',
    '',
  );
  out.push(
    table(
      ['Kind', 'Cards', 'Sentences'],
      d.groups.map((g) => [kindName(g.kind), g.cards.length, g.sentences]),
    ),
    '',
  );
  for (const g of d.groups) {
    out.push(`## ${kindName(g.kind)} (${g.cards.length} cards)`, '');
    for (const c of g.cards.slice(0, EXAMPLES)) {
      out.push(`- ${c.name} (\`${c.id}\`)`);
      const t = texts(c.id);
      const shown = g.kind === 'hidden' ? [] : c.sentences.filter((s) => s.kinds.includes(g.kind));
      for (const s of shown) {
        const text = t.get(s.key);
        out.push(`  - ${s.key}: ${text !== undefined ? text : '(no longer a sentence)'}`);
        out.push(`    - before: \`${s.before ?? '(none)'}\``);
        out.push(`    - after: \`${s.after ?? '(none)'}\``);
      }
    }
    if (g.cards.length > EXAMPLES) out.push(`- and ${g.cards.length - EXAMPLES} more`);
    out.push('');
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- snapshots on disk

/** One card per line, so a snapshot can be searched by name or id. */
function writeSnapshot(file: string, s: Snapshot): void {
  const ids = Object.keys(s.cards).sort(byId);
  const lines = [
    '{',
    `"format": ${s.format},`,
    `"pack": ${JSON.stringify(s.pack)},`,
    `"grammar": ${JSON.stringify(s.grammar)},`,
    '"cards": {',
    ...ids.map(
      (id, i) =>
        `${JSON.stringify(id)}: ${JSON.stringify(s.cards[id])}${i < ids.length - 1 ? ',' : ''}`,
    ),
    '}',
    '}',
    '',
  ];
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, lines.join('\n'));
}

function snapshotFile(name: string): string {
  return path.join(SNAP_DIR, `${name}.json`);
}

/** The current reading of every card in the pack. */
function current(): { snap: Snapshot; cards: Map<string, CardRecord>; grammar: Grammar } {
  const grammar = loadLabeller();
  const version = (JSON.parse(readFileSync(GRAMMAR_PATH, 'utf8')) as LabellerConfig).version;
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const cards = new Map<string, CardRecord>();
  const snap: Snapshot = {
    format: FORMAT,
    pack: pack.version,
    grammar: String(version),
    cards: {},
  };
  for (const card of [...pack.cards].sort((a, b) => byId(a.id, b.id))) {
    cards.set(card.id, card);
    snap.cards[card.id] = readCard(card, grammar);
  }
  return { snap, cards, grammar };
}

/** The value after a flag, when it is not another flag. */
function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v && !v.startsWith('--') ? v : undefined;
}

function main(): number {
  const saving = process.argv.includes('--save');
  const name = (saving ? arg('save') : arg('against')) ?? 'base';
  if (!/^[\w.-]+$/.test(name)) {
    console.error(`labels:diff: snapshot names are letters, digits, ".", "-", "_": ${name}`);
    return 1;
  }
  const file = snapshotFile(name);
  if (!saving && !existsSync(file)) {
    console.error(
      `labels:diff: no snapshot ${path.relative(ROOT, file)}; save one first with npm run labels:diff -- --save ${name}`,
    );
    return 1;
  }
  const t0 = performance.now();
  let now: ReturnType<typeof current>;
  try {
    now = current();
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  if (saving) {
    writeSnapshot(file, now.snap);
    const n = Object.keys(now.snap.cards).length;
    console.log(`saved ${n} cards to ${path.relative(ROOT, file)} (read in ${secs} s)`);
    return 0;
  }
  const before = JSON.parse(readFileSync(file, 'utf8')) as Snapshot;
  if (before.format !== FORMAT) {
    console.error(
      `labels:diff: ${path.relative(ROOT, file)} has line format ${before.format}, this tool writes ${FORMAT}; save it again on the old code`,
    );
    return 1;
  }
  const d = compareSnapshots(before, now.snap);
  const texts = (id: string) => {
    const card = now.cards.get(id);
    return card ? sentenceTexts(card, now.grammar) : new Map<string, string>();
  };
  mkdirSync(path.dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, diffReport(name, before, now.snap, d, texts));
  for (const l of header(name, before, now.snap)) if (l) console.log(l);
  for (const [k, v] of summaryRows(d)) console.log(`${k}: ${v}`);
  for (const g of d.groups) console.log(`  ${kindName(g.kind)}: ${g.cards.length} cards`);
  console.log(`read in ${secs} s; wrote ${path.relative(ROOT, REPORT)}`);
  return process.argv.includes('--fail-on-regress') && d.readToUnread > 0 ? 1 : 0;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/labels-diff.ts')) {
  process.exitCode = main();
}
