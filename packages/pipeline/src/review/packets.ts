// Blind judge packets for the review panel: sample stored decks, render each
// one, or two builds of one request side by side, with the cards' printed
// facts only, and keep the answer key outside the folder judges read. Every
// prompt carries eval/panel-rubric.md in full. Format, sampling, and
// commands: docs/evaluation.md.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {
  COLOR_LABELS,
  COLORS,
  isBasicLand,
  primaryGroup,
  type CardIndex,
  type CardRecord,
  type Color,
} from '@bulk-brew/core';
import { arg, flag, hash32, rng, ROOT } from '../corpus.ts';
import { loadReviewContext } from './card-facts.ts';
import { deckColorsOf, type ReviewDeck, type ReviewRequest } from './version.ts';

export const PACKETS_DIR = path.join(ROOT, 'data', 'review', 'packets');
export const KEYS_DIR = path.join(ROOT, 'data', 'review', 'keys');
export const JUDGMENTS_DIR = path.join(ROOT, 'data', 'review', 'judgments');
export const RUBRIC_FILE = path.join(ROOT, 'eval', 'panel-rubric.md');

/** The rubric's themed-requests section sits between these lines, each followed by a blank line. */
export const THEMED_START = '<!-- themed:start -->';
export const THEMED_END = '<!-- themed:end -->';

/**
 * The rubric a batch's judges get. Plain batches get the file with the themed
 * section cut out, byte for byte the rubric the plain calibration passed on;
 * themed batches (--themed) get the section without its marker lines.
 */
export function rubricFor(text: string, themed: boolean): string {
  const start = text.indexOf(`${THEMED_START}\n\n`);
  const end = text.indexOf(`${THEMED_END}\n\n`);
  if (start < 0 || end < start || text.indexOf(THEMED_START, start + 1) >= 0)
    throw new Error(
      `the rubric needs one "${THEMED_START}" line before one "${THEMED_END}" line, each followed by a blank line`,
    );
  const body = text.slice(start + THEMED_START.length + 2, end);
  const tail = text.slice(end + THEMED_END.length + 2);
  return text.slice(0, start) + (themed ? body : '') + tail;
}

/** eval/panel-rubric.md as a plain or a themed batch carries it. */
export function readRubric(themed = false, file: string = RUBRIC_FILE): string {
  return rubricFor(readFileSync(file, 'utf8'), themed);
}

/** A requested style that is a theme or a tribe: not best fit and not a plain shape. */
export function isThemedStyle(
  style: string | undefined,
  archetypes: readonly { id: string; kind: string }[],
): boolean {
  if (style === undefined) return false;
  if (style.startsWith('tribal:')) return true;
  return archetypes.some((a) => a.id === style && a.kind === 'synergy');
}

/** Versions whose decks have known answers; every one found joins a batch. */
export const ANCHOR_VERSIONS: readonly string[] = ['random', 'real'];

/** Anchor decks per anchor version and size in a batch, unless --anchors says otherwise. */
export const DEFAULT_ANCHORS = 25;

const DEFAULT_BASICS: Record<Color, string> = {
  W: 'Plains',
  U: 'Island',
  B: 'Swamp',
  R: 'Mountain',
  G: 'Forest',
};

const GROUP_ORDER = [
  'Commander',
  'Creatures',
  'Planeswalkers',
  'Instants',
  'Sorceries',
  'Artifacts',
  'Enchantments',
  'Battles',
  'Lands',
  'Other',
];

/** A stored deck file and its path relative to the repo root. */
export interface StoredDeck {
  file: string;
  deck: ReviewDeck;
}

export interface PlanEntry {
  version: string;
  size?: number;
  /** Pool kinds: plain, theme, tribe, public, owner, other. Absent means any. */
  kinds?: string[];
  /** Requested style ids, "bestfit" for none. Absent means any. */
  styles?: string[];
  /** The pool id must start with this, such as "h1-" for one seed prefix's pools. */
  poolPrefix?: string;
  /** True: only decks built in another style than requested; false: only decks that kept it. */
  substituted?: boolean;
  /**
   * 1-based index of an earlier entry: draw first the decks built for the same
   * requests (pool and request, seed aside) that entry drew, then top up at random.
   */
  sameAs?: number;
  /**
   * Spread the entry's own draw over pools and colors instead of drawing
   * uniformly (spreadPicks). A `sameAs` entry spreads only its top-up.
   */
  spread?: boolean;
  /**
   * With `sameAs`: show each deck beside the `sameAs` entry's deck for the same
   * request in one pair packet instead of alone. Two identical decks get no pair:
   * the earlier deck is judged alone and this version's pick shares its verdict.
   */
  pair?: boolean;
  /**
   * With `requests`: pick only requests where this version and the named one
   * both built a deck in the requested style and the two decks differ.
   */
  differsFrom?: string;
  /**
   * A jobs file (review:requests): pick `count` of its requests, whatever any
   * version built, and take this version's deck for each. A `sameAs` entry
   * naming this one takes the same picked requests. A picked request a version
   * declined, built in another style, or has no deck for is recorded and
   * counted as not decent, never replaced.
   */
  requests?: string;
  count: number;
}

/** A request as a jobs file lists it (requests.ts); the fields a plan reads. */
export interface PlanJob {
  pool: string;
  size: number;
  colors: string;
  style?: string;
  secondary?: string;
  commander?: string;
  commanderName?: string;
  /** The deck file the runner writes, `<version>/<file>`. */
  deck?: string;
}

/** What became of one picked request for one plan entry's version. */
export interface PickRecord {
  /** The plan entry, from 1. */
  entry: number;
  version: string;
  request: {
    pool: string;
    size: number;
    colors: string;
    style?: string;
    secondary?: string;
    commander?: string;
    commanderName?: string;
  };
  outcome: 'packet' | 'declined' | 'another style' | 'missing' | 'same deck';
  /** The version's deck file, when there is one. */
  file?: string;
  /** The style the version built, when it built a deck. */
  archetype?: string;
  /** The packet showing the deck, when the outcome is "packet" or "same deck". */
  packet?: string;
  /** Which side of a pair packet shows the deck; absent for a single packet. */
  side?: 'A' | 'B';
  /** "same deck": the paired entry's deck file, card for card the same. */
  identicalTo?: string;
}

/** What the key remembers about one deck, so collation never rereads a deck file that may have been rebuilt. */
export interface DeckRef {
  file: string;
  version: string;
  pool: { id: string; source: string; kind: string };
  request: ReviewRequest;
  /** The style the version built (`deck.archetype`); keys made before it have none. */
  archetype?: string;
  /** Copies per card name as the packet lists them, basics included. */
  copies: Record<string, number>;
}

export interface SingleKey extends DeckRef {
  kind: 'single';
  /** Set on the second copy of a packet, so two judges score one deck blind. */
  duplicateOf?: string;
  /**
   * The requested style the packet showed, or null for "none"; the answer's
   * `decent_of_style` must then be null. Keys made before it have none, and
   * their answers have no style fields.
   */
  styleShown?: string | null;
}

/** Two builds of one request, or two decks of one size (the calibration's real decks). */
export type PairMatch = 'same-request' | 'same-size';

export interface PairKey {
  kind: 'pair';
  pair: { A: DeckRef; B: DeckRef; match: PairMatch };
  /** Same-request pairs only: the requested style the packet showed, or null for "none". Other pairs show no style line. */
  styleShown?: string | null;
  /** Set on the second copy of a pair, so two judges compare one pair blind. */
  duplicateOf?: string;
}

export type KeyEntry = SingleKey | PairKey;

/** Decks the glob found, per version, size, requested style, and pool kind. */
export interface InventoryRow {
  version: string;
  size: number;
  style: string;
  kind: string;
  built: number;
  /** Errors plus decks built in another style than the one requested. */
  declined: number;
  /** Of `declined`, the decks built in another style; inventories made before it have none. */
  substituted?: number;
}

export interface BatchOptions {
  decks: string;
  /** More deck specs (--also), for anchors and hand-built decks outside the --decks glob. */
  also?: string[];
  seed: number;
  quota?: number;
  plan?: PlanEntry[];
  twoJudges: number;
  /** Anchor decks per anchor version and size, drawn seeded; 0 leaves anchors to the plan. */
  anchors: number;
  /** A calibration ladder's scope (review:calibrate); its packets are the ladder's pairs. */
  ladder?: { prefix?: string; sizes: number[]; perSize: number; themed?: boolean };
  /** The judges got the rubric's themed-requests section (--themed). */
  themed?: boolean;
}

export interface BatchKey {
  batch: string;
  options: BatchOptions;
  dataVersion?: string;
  /** FNV-1a of the rubric text the prompt carried. */
  rubricHash?: string;
  packets: Record<string, KeyEntry>;
  inventory: InventoryRow[];
  /** Plan entries with `requests`: every picked request per version and what became of it. */
  picks?: PickRecord[];
  /** Shortfalls and skipped files, in plain words. */
  notes: string[];
}

export interface Packet {
  id: string;
  kind: 'single' | 'pair';
  text: string;
}

export interface Batch {
  packets: Packet[];
  key: BatchKey;
  index: { id: string; kind: 'single' | 'pair' }[];
}

// ---------------------------------------------------------------- helpers

export function styleOf(r: ReviewRequest): string {
  return r.style ?? 'bestfit';
}

/**
 * A styled request answered with another style, such as a Graveyard request
 * built as Midrange. Collation counts it as declined: packets hide the request,
 * so a decent plain deck would otherwise pass for the theme. Ids compare whole,
 * "tribal:<Type>" included; best fit has no style and never substitutes.
 */
export function builtAnotherStyle(
  request: Pick<ReviewRequest, 'style'>,
  archetype: string | undefined,
): boolean {
  return request.style !== undefined && archetype !== undefined && archetype !== request.style;
}

export function isAnchor(version: string): boolean {
  return ANCHOR_VERSIONS.includes(version);
}

/** The pool kind from where the pool file lives; owner pools must be recognizable so examples skip them. */
export function poolKindOf(source: string): string {
  const s = source.replace(/\\/g, '/');
  const m = /(?:^|\/)data\/review\/pools\/(plain|theme|tribe|public|owner|known)\//.exec(s);
  if (m) return m[1]!;
  if (/(?:^|\/)eval\/pools\//.test(s)) return 'public';
  if (/(?:^|\/)test-bulk\//.test(s)) return 'owner';
  return 'other';
}

/** A seeded Fisher-Yates shuffle; the same items and seed text give the same order. */
export function shuffled<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const next = rng(hash32(seed));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const t = out[i]!;
    out[i] = out[j]!;
    out[j] = t;
  }
  return out;
}

function byFile(a: StoredDeck, b: StoredDeck): number {
  return a.file < b.file ? -1 : a.file > b.file ? 1 : 0;
}

function colorKey(colors: readonly Color[]): string {
  return colors.join('');
}

/** The pool and request without the seed, so a one-seed version matches either seed of another. */
function requestKeyNoSeed(d: ReviewDeck): string {
  const r = d.request;
  return [
    d.pool.id,
    d.pool.hash,
    r.size,
    colorKey(r.colors),
    r.style ?? '',
    r.secondary ?? '',
    r.commander ?? '',
  ].join('|');
}

/** "Black and Green (BG)", or "Colorless". */
export function colorsText(colors: readonly Color[]): string {
  const ordered = COLORS.filter((c) => colors.includes(c));
  if (!ordered.length) return 'Colorless';
  const labels = ordered.map((c) => COLOR_LABELS[c]);
  const words =
    labels.length <= 2
      ? labels.join(' and ')
      : `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
  return `${words} (${ordered.join('')})`;
}

/** Labels and descriptions from config/archetypes.json, for the requested style line. */
export type StyleTexts = ReadonlyMap<string, { label: string; description: string }>;

export function styleTexts(
  archetypes: readonly { id: string; label: string; description: string }[],
): StyleTexts {
  return new Map(archetypes.map((a) => [a.id, { label: a.label, description: a.description }]));
}

/**
 * What the judge is told was asked for. Only the request's style shows, in
 * the config's words, never what the builder made of it.
 */
export function requestedStyleLine(style: string | undefined, styles?: StyleTexts): string {
  if (style === undefined) return '- Requested style: none (the builder picked)';
  const tribe = /^tribal:(.+)$/.exec(style)?.[1];
  if (tribe)
    return `- Requested style: ${tribe} tribe. ${tribe} creatures and the cards that reward them.`;
  const s = styles?.get(style);
  return s ? `- Requested style: ${s.label}. ${s.description}` : `- Requested style: ${style}.`;
}

/**
 * A pair shows the requested style only when both decks answer the same
 * request: the style, or null for best fit. Other pairs may answer different
 * requests, so they show no style line at all (undefined).
 */
export function pairStyleShown(
  match: PairMatch | undefined,
  a: Pick<ReviewDeck, 'request'>,
): string | null | undefined {
  return match === 'same-request' ? (a.request.style ?? null) : undefined;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

// ---------------------------------------------------------------- deck files

function globToRegExp(glob: string): RegExp {
  let re = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slash = glob[i + 2] === '/';
        re += slash ? '(?:.*/)?' : '.*';
        i += slash ? 2 : 1;
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      depth++;
      re += '(?:';
    } else if (c === '}' && depth > 0) {
      depth--;
      re += ')';
    } else if (c === ',' && depth > 0) re += '|';
    else re += c.replace(/[.+^$()|[\]{}\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

function walk(dir: string, out: string[]): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile() && e.name.endsWith('.json')) out.push(p);
  }
}

/** Deck files under a folder, or matching a glob (`*`, `**`, `?`, `{a,b}`), relative to the root, sorted. */
export function findDeckFiles(spec: string, root: string = ROOT): string[] {
  const rel = (p: string) => path.relative(root, p).replace(/\\/g, '/');
  const abs = path.resolve(root, spec);
  if (existsSync(abs)) {
    if (statSync(abs).isFile()) return [rel(abs)];
    const out: string[] = [];
    walk(abs, out);
    return out.map(rel).sort();
  }
  // path.resolve leaves wildcards alone, so the pattern is the spec relative to the root.
  const pattern = rel(path.resolve(root, spec));
  const fixed: string[] = [];
  for (const p of pattern.split('/')) {
    if (/[*?{]/.test(p)) break;
    fixed.push(p);
  }
  const base = path.resolve(root, fixed.join('/') || '.');
  if (!existsSync(base) || !statSync(base).isDirectory()) return [];
  const re = globToRegExp(pattern);
  const out: string[] = [];
  walk(base, out);
  return out
    .map(rel)
    .filter((f) => re.test(f))
    .sort();
}

/** Parse deck files; anything that is not a ReviewDeck is skipped with a note. */
export function readDecks(
  files: readonly string[],
  root: string = ROOT,
): {
  decks: StoredDeck[];
  skipped: string[];
} {
  const decks: StoredDeck[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    try {
      const d = JSON.parse(readFileSync(path.resolve(root, file), 'utf8')) as Partial<ReviewDeck>;
      if (typeof d.version !== 'string' || !d.request || !d.deck || !d.pool) {
        skipped.push(`${file}: not a review deck`);
        continue;
      }
      decks.push({ file, deck: d as ReviewDeck });
    } catch (err) {
      skipped.push(`${file}: ${(err as Error).message}`);
    }
  }
  return { decks, skipped };
}

// ---------------------------------------------------------------- what a judge may see

export interface PacketFace {
  name: string;
  manaCost?: string;
  typeLine: string;
  text: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
}

export interface PacketCard {
  name: string;
  manaCost?: string;
  mv: number;
  typeLine: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  text: string;
  faces?: PacketFace[];
  keywords: string[];
}

function opt<K extends string>(key: K, v: string | undefined): { [P in K]?: string } {
  return v === undefined ? {} : ({ [key]: v } as { [P in K]?: string });
}

/**
 * The printed facts a judge may see, copied field by field so nothing else
 * leaks: no tags, rarity, rank, roles, styles, or strength.
 */
export function packetCard(card: CardRecord): PacketCard {
  const faces = card.faces?.map((f): PacketFace => ({
    name: f.name,
    ...opt('manaCost', f.manaCost),
    typeLine: f.typeLine,
    text: f.text ?? '',
    ...opt('power', f.power),
    ...opt('toughness', f.toughness),
    ...opt('loyalty', f.loyalty),
  }));
  return {
    name: card.name,
    ...opt('manaCost', card.manaCost),
    mv: card.mv,
    typeLine: card.typeLine,
    ...opt('power', card.power),
    ...opt('toughness', card.toughness),
    ...opt('loyalty', card.loyalty),
    text: card.text,
    ...(faces?.length ? { faces } : {}),
    keywords: [...card.keywords],
  };
}

export interface ListedCard {
  name: string;
  qty: number;
  group: string;
  card?: PacketCard;
}

const READS_SNOW = /\bsnow\b|\{S\}/i;

function readsSnow(rec: CardRecord): boolean {
  const faces = rec.faces ?? [];
  return [rec.text, rec.manaCost, ...faces.flatMap((f) => [f.text, f.manaCost])].some(
    (s) => s !== undefined && READS_SNOW.test(s),
  );
}

/**
 * The deck's cards with copies and type groups, basics included; the commander gets its own group.
 * A name listed twice shows once. Builders never play snow basics, so in a deck where no card
 * reads snow they would only mark a real deck; they show as the plain basic, which plays the same.
 */
export function listDeck(
  d: ReviewDeck,
  index: Pick<CardIndex, 'get' | 'find'>,
  basicNames: Record<Color, string> = DEFAULT_BASICS,
): ListedCard[] {
  const recs = d.deck.cards.map((c) => index.get(c.id));
  // A card missing from the pack might read snow, so it keeps snow basics as they are.
  const keepSnow = recs.some((r) => !r || (!isBasicLand(r) && readsSnow(r)));
  const colorOfType = new Map(COLORS.map((c) => [basicNames[c], c] as const));
  const extraBasics: Partial<Record<Color, number>> = {};
  const listed = new Map<string, ListedCard>();
  d.deck.cards.forEach((c, i) => {
    const rec = recs[i];
    if (rec && isBasicLand(rec)) {
      // Plain basics a version lists as cards join the basics too.
      const m = /^Basic (Snow )?Land — (\w+)$/.exec(rec.typeLine);
      const color = m ? colorOfType.get(m[2]!) : undefined;
      const snow = m?.[1] !== undefined;
      if (color && (!snow || !keepSnow)) {
        extraBasics[color] = (extraBasics[color] ?? 0) + c.qty;
        return;
      }
    }
    const name = rec?.name ?? c.name;
    const seen = listed.get(name);
    if (seen) {
      seen.qty += c.qty;
      return;
    }
    const group = c.id === d.deck.commander ? 'Commander' : rec ? primaryGroup(rec) : 'Other';
    listed.set(name, { name, qty: c.qty, group, ...(rec ? { card: packetCard(rec) } : {}) });
  });
  const out = [...listed.values()];
  for (const color of COLORS) {
    const qty = (d.deck.basics[color] ?? 0) + (extraBasics[color] ?? 0);
    if (qty <= 0) continue;
    const name = basicNames[color];
    const rec = index.find(name);
    out.push({ name, qty, group: 'Lands', ...(rec ? { card: packetCard(rec) } : {}) });
  }
  return out;
}

export function copiesOf(cards: readonly ListedCard[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cards) out[c.name] = (out[c.name] ?? 0) + c.qty;
  return out;
}

function total(cards: readonly ListedCard[]): number {
  return cards.reduce((n, c) => n + c.qty, 0);
}

function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function deckListLines(cards: readonly ListedCard[], level: string): string[] {
  const lines: string[] = [];
  for (const g of GROUP_ORDER) {
    const inGroup = cards.filter((c) => c.group === g).sort(byName);
    if (!inGroup.length) continue;
    lines.push(`${level} ${g} (${total(inGroup)})`, '');
    for (const c of inGroup) lines.push(`${c.qty} ${c.name}`);
    lines.push('');
  }
  return lines;
}

function statsText(p?: string, t?: string, l?: string): string | undefined {
  if (p !== undefined || t !== undefined) return `Power/toughness: ${p ?? '?'}/${t ?? '?'}`;
  return l !== undefined ? `Loyalty: ${l}` : undefined;
}

function textLines(text: string): string[] {
  if (!text.trim()) return ['Text: none'];
  return ['Text:', ...text.split('\n').map((l) => (l ? `> ${l}` : '>'))];
}

/** One card's block: copies, cost, type, stats, keywords, and every face's text. */
export function cardBlock(name: string, card: PacketCard | undefined, copies: string): string[] {
  const lines = [`### ${name}`, '', copies];
  if (!card) {
    lines.push('Text missing from the data pack.', '');
    return lines;
  }
  if (card.faces?.length) {
    lines.push(`Mana value: ${card.mv}`);
    lines.push(`Keywords: ${card.keywords.join(', ') || 'none'}`);
    card.faces.forEach((f, i) => {
      lines.push('', `Face ${i + 1}: ${f.name}`);
      lines.push(`Cost: ${f.manaCost || 'none'}`);
      lines.push(`Type: ${f.typeLine}`);
      const st = statsText(f.power, f.toughness, f.loyalty);
      if (st) lines.push(st);
      lines.push(...textLines(f.text));
    });
  } else {
    lines.push(`Cost: ${card.manaCost || 'none'} (mana value ${card.mv})`);
    lines.push(`Type: ${card.typeLine}`);
    const st = statsText(card.power, card.toughness, card.loyalty);
    if (st) lines.push(st);
    lines.push(`Keywords: ${card.keywords.join(', ') || 'none'}`);
    lines.push(...textLines(card.text));
  }
  lines.push('');
  return lines;
}

function commanderName(d: ReviewDeck, cards: readonly ListedCard[]): string | undefined {
  return d.deck.commander ? cards.find((c) => c.group === 'Commander')?.name : undefined;
}

const CARDS_INTRO =
  'One block per distinct card, sorted by name: copies, cost, type, stats, keywords, and the oracle text of every face.';

/**
 * A packet with one deck: size, colors, the requested style, commander, the
 * list, and the cards. Nothing from the builder.
 */
export function renderSinglePacket(
  id: string,
  d: ReviewDeck,
  index: Pick<CardIndex, 'get' | 'find'>,
  basicNames?: Record<Color, string>,
  styles?: StyleTexts,
): string {
  const cards = listDeck(d, index, basicNames);
  const cmd = commanderName(d, cards);
  const lines = [
    `# Packet ${id}`,
    '',
    'One deck. Judge it by the rubric and answer with the one-deck shape.',
    '',
    `- Size: ${d.request.size} cards`,
    `- Colors: ${colorsText(deckColorsOf(d))}`,
    requestedStyleLine(d.request.style, styles),
  ];
  if (cmd) lines.push(`- Commander: ${cmd}`);
  lines.push('', `## Deck list (${total(cards)} cards)`, '', ...deckListLines(cards, '###'));
  lines.push('## Cards', '', CARDS_INTRO, '');
  for (const c of [...cards].sort(byName))
    lines.push(...cardBlock(c.name, c.card, `Copies: ${c.qty}`));
  return lines.join('\n').replace(/\n+$/, '\n');
}

/** Decks sharing at least this share of their copies get a list of the cards that differ. */
export const DIFFERENCES_MIN_SHARED = 0.5;

/**
 * The cards whose copies differ between A and B, sorted by name, when the decks
 * share most of their cards; a judge then weighs the few cards that matter.
 */
export function differenceLines(
  ca: readonly ListedCard[],
  cb: readonly ListedCard[],
): string[] | undefined {
  const qa = copiesOf(ca);
  const qb = copiesOf(cb);
  const names = [...new Set([...Object.keys(qa), ...Object.keys(qb)])].sort();
  const shared = names.reduce((n, k) => n + Math.min(qa[k] ?? 0, qb[k] ?? 0), 0);
  if (shared < DIFFERENCES_MIN_SHARED * Math.max(total(ca), total(cb))) return undefined;
  return names
    .filter((k) => (qa[k] ?? 0) !== (qb[k] ?? 0))
    .map((k) => `- A ${qa[k] ?? 0}, B ${qb[k] ?? 0}: ${k}`);
}

/** A packet with decks A and B of one size and colors, and one card block per distinct card in either. */
export function renderPairPacket(
  id: string,
  a: ReviewDeck,
  b: ReviewDeck,
  index: Pick<CardIndex, 'get' | 'find'>,
  basicNames?: Record<Color, string>,
  opts: { match?: PairMatch; styles?: StyleTexts } = {},
): string {
  const ca = listDeck(a, index, basicNames);
  const cb = listDeck(b, index, basicNames);
  // Two builds of one request can differ in colors when a best fit drops one.
  const [colorsA, colorsB] = [colorsText(deckColorsOf(a)), colorsText(deckColorsOf(b))];
  const same = colorsA === colorsB;
  const what =
    opts.match === 'same-request'
      ? 'Two builds for the same request'
      : `Two decks of the same size${same ? ' and colors' : ''}`;
  const lines = [
    `# Packet ${id}`,
    '',
    `${what}, labeled A and B; which one is A means nothing. Run the rubric's tests on each, pick the better one, and answer with the pair shape.`,
    '',
    `- Size: ${a.request.size} cards`,
    same ? `- Colors: ${colorsA}` : `- Colors: Deck A ${colorsA}; Deck B ${colorsB}`,
  ];
  const shown = pairStyleShown(opts.match, a);
  if (shown !== undefined) lines.push(requestedStyleLine(shown ?? undefined, opts.styles));
  lines.push('');
  const diff = differenceLines(ca, cb);
  if (diff)
    lines.push(
      '## Differences',
      '',
      'The decks share most of their cards. These are the cards whose copies differ:',
      '',
      ...diff,
      '',
    );
  // Each list opens with its own Commander group when it has one.
  for (const [label, cards] of [
    ['A', ca],
    ['B', cb],
  ] as const) {
    lines.push(`## Deck ${label} (${total(cards)} cards)`, '', ...deckListLines(cards, '###'));
  }
  const qa = copiesOf(ca);
  const qb = copiesOf(cb);
  const seen = new Map<string, PacketCard | undefined>();
  for (const c of [...ca, ...cb]) if (!seen.has(c.name) || c.card) seen.set(c.name, c.card);
  lines.push('## Cards', '', CARDS_INTRO, '');
  for (const name of [...seen.keys()].sort()) {
    const copies = `Copies: A ${qa[name] ?? 0}, B ${qb[name] ?? 0}`;
    lines.push(...cardBlock(name, seen.get(name), copies));
  }
  return lines.join('\n').replace(/\n+$/, '\n');
}

/** What each judge gets: the full rubric, then the task. `{{packetId}}` is filled in per judge. */
export function judgePrompt(batch: string, rubric: string): string {
  return (
    [
      rubric.trimEnd(),
      '',
      '---',
      '',
      '# Your task',
      '',
      'You are one judge on a blind panel. The text above is the rubric. Judge by it alone.',
      '',
      `1. Read your packet: \`data/review/packets/${batch}/{{packetId}}.md\`. It holds the deck list and every card's oracle text.`,
      '2. A packet whose id starts with `p-` holds one deck: answer with the one-deck shape. A packet whose id starts with `pair-` holds decks A and B: answer with the pair shape only.',
      `3. Write your answer, one JSON object and nothing else, to \`data/review/judgments/${batch}/{{packetId}}.json\`. Create the folder if it is missing.`,
      '4. Reply with the one word "done".',
      '',
      'Rules:',
      '',
      '- Read only your packet and the rubric. Do not open any other file in the repository: not other packets, not other judgments, not the card data, the decks, the results, or the review tools.',
      '- Never open `data/review/keys/`. It holds the answer keys, and reading it breaks the blind test.',
      "- Do not run any repo command. The card tools show a builder's view of each card, which you must not see.",
      '- Every card you need is in the packet. If one is missing, say so in `reason`; do not recall it from memory or look it up.',
    ].join('\n') + '\n'
  );
}

// ---------------------------------------------------------------- sampling

function matchesPlan(s: StoredDeck, e: PlanEntry): boolean {
  const d = s.deck;
  if (d.version !== e.version) return false;
  if (e.size !== undefined && d.request.size !== e.size) return false;
  if (e.kinds && !e.kinds.includes(poolKindOf(d.pool.source))) return false;
  if (e.styles && !e.styles.includes(styleOf(d.request))) return false;
  if (e.poolPrefix !== undefined && !d.pool.id.startsWith(e.poolPrefix)) return false;
  if (
    e.substituted !== undefined &&
    builtAnotherStyle(d.request, d.deck.archetype) !== e.substituted
  )
    return false;
  return true;
}

/**
 * The plan as drawn: a `sameAs` entry takes the size, kinds, styles, and pool
 * prefix of the entry it pairs with unless it gives its own, so its top-up and
 * the pairs drawn from the plan's scope stay on that entry's pools and requests.
 */
export function resolvePlan(plan: readonly PlanEntry[]): PlanEntry[] {
  const out: PlanEntry[] = [];
  plan.forEach((e, i) => {
    if (e.sameAs === undefined) {
      out.push(e);
      return;
    }
    const n = e.sameAs;
    const t = Number.isInteger(n) && n >= 1 && n <= i ? out[n - 1] : undefined;
    if (!t) throw new Error(`plan entry ${i + 1}: "sameAs" must name an earlier entry (1 to ${i})`);
    out.push({
      ...(t.size !== undefined ? { size: t.size } : {}),
      ...(t.kinds ? { kinds: t.kinds } : {}),
      ...(t.styles ? { styles: t.styles } : {}),
      ...(t.poolPrefix !== undefined ? { poolPrefix: t.poolPrefix } : {}),
      ...e,
    });
  });
  return out;
}

/** How spreadPicks sees an item: its pool and its requested color letters. */
export interface SpreadKeys<T> {
  poolOf: (x: T) => string;
  colorsOf: (x: T) => readonly string[];
}

const DECK_KEYS: SpreadKeys<StoredDeck> = {
  poolOf: (s) => `${s.deck.pool.id}|${s.deck.pool.hash}`,
  colorsOf: (s) => s.deck.request.colors,
};

export const JOB_KEYS: SpreadKeys<PlanJob> = {
  poolOf: (j) => j.pool.replace(/\\/g, '/'),
  colorsOf: (j) => [...j.colors],
};

/**
 * Up to `n` items from `order` (a seeded shuffle), spread over pools and colors.
 * Each pick is the first item left in `order` whose pool has the fewest picks so
 * far, and among those, whose most-picked color letter has the fewest (a request
 * with no colors counts as C). Only the pool and the requested colors count,
 * never what a version built, so every version is judged on requests chosen
 * the same way. Items in `already` count as picked.
 */
export function spreadPicks<T>(
  order: readonly T[],
  n: number,
  keys: SpreadKeys<T>,
  already: readonly T[] = [],
): T[] {
  const poolUses = new Map<string, number>();
  const colorUses = new Map<string, number>();
  const poolOf = keys.poolOf;
  const lettersOf = (s: T): readonly string[] => {
    const c = keys.colorsOf(s);
    return c.length ? c : ['C'];
  };
  const pick = (s: T) => {
    poolUses.set(poolOf(s), (poolUses.get(poolOf(s)) ?? 0) + 1);
    for (const c of lettersOf(s)) colorUses.set(c, (colorUses.get(c) ?? 0) + 1);
  };
  already.forEach(pick);
  const left = [...order];
  const out: T[] = [];
  while (out.length < n && left.length) {
    let best = 0;
    let bestPool = Infinity;
    let bestColor = Infinity;
    left.forEach((s, j) => {
      const p = poolUses.get(poolOf(s)) ?? 0;
      const c = Math.max(...lettersOf(s).map((l) => colorUses.get(l) ?? 0));
      if (p < bestPool || (p === bestPool && c < bestColor)) {
        best = j;
        bestPool = p;
        bestColor = c;
      }
    });
    const s = left.splice(best, 1)[0]!;
    out.push(s);
    pick(s);
  }
  return out;
}

/** A job's request without the seed, in the shape requestKeyOf reads from a deck. */
function jobKey(j: PlanJob): string {
  return [
    j.pool.replace(/\\/g, '/'),
    j.size,
    j.colors,
    j.style ?? '',
    j.secondary ?? '',
    j.commander ?? '',
  ].join('|');
}

/** A deck's pool file and request without the seed, to find the deck a job asked for. */
function deckJobKey(d: ReviewDeck): string {
  const r = d.request;
  return [
    d.pool.source.replace(/\\/g, '/'),
    r.size,
    colorKey(r.colors),
    r.style ?? '',
    r.secondary ?? '',
    r.commander ?? '',
  ].join('|');
}

/** Whether a job is in a plan entry's scope; the pool id leads its deck file's name. */
function jobMatches(j: PlanJob, e: PlanEntry): boolean {
  if (e.size !== undefined && j.size !== e.size) return false;
  if (e.kinds && !e.kinds.includes(poolKindOf(j.pool))) return false;
  if (e.styles && !e.styles.includes(j.style ?? 'bestfit')) return false;
  const name = path.basename(j.deck ?? j.pool);
  if (e.poolPrefix !== undefined && !name.startsWith(e.poolPrefix)) return false;
  return true;
}

/** Group decks by a key, keys sorted, each group in the given order. */
function groupBy(decks: readonly StoredDeck[], keyOf: (s: StoredDeck) => string) {
  const groups = new Map<string, StoredDeck[]>();
  for (const s of decks) {
    const k = keyOf(s);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(s);
  }
  return [...groups.keys()].sort().map((k) => [k, groups.get(k)!] as const);
}

/** Cards, basics, and commander: two decks with the same signature are the same deck. */
export function deckSignature(d: Pick<ReviewDeck, 'deck'>): string {
  const qty = new Map<string, number>();
  for (const c of d.deck.cards) qty.set(c.id, (qty.get(c.id) ?? 0) + c.qty);
  const cards = [...qty].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, n]) => `${id}:${n}`);
  const basics = COLORS.map((c) => `${c}${d.deck.basics[c] ?? 0}`);
  return [d.deck.commander ?? '', ...cards, ...basics].join('|');
}

/** Two decks shown side by side; A is the earlier plan entry's until the coin decides. */
export interface PlannedPair {
  A: StoredDeck;
  B: StoredDeck;
  match: PairMatch;
}

/**
 * The decks to judge: up to `anchors` decks per anchor version and size, plus a
 * seeded draw without replacement by quota (per version, size, and pool kind) or
 * by plan. Decks with `error` are never drawn; the inventory counts them as declined.
 * Plan entries with `requests` pick from `jobs` (the jobs files by the plan's
 * names) and record every picked request in `picks`. A `pair` entry's decks
 * come back in `pairs` beside the decks they pair with.
 */
export function selectDecks(
  decks: readonly StoredDeck[],
  opts: Pick<BatchOptions, 'seed' | 'quota' | 'plan' | 'anchors'> & {
    jobs?: Readonly<Record<string, readonly PlanJob[]>>;
  },
): {
  selected: StoredDeck[];
  pairs: PlannedPair[];
  notes: string[];
  picks: PickRecord[];
} {
  const built = decks.filter((s) => !s.deck.error).sort(byFile);
  const notes: string[] = [];
  const picks: PickRecord[] = [];
  const pairs: PlannedPair[] = [];
  const taken = new Set<string>();
  const selected: StoredDeck[] = [];
  const take = (s: StoredDeck) => {
    if (taken.has(s.file)) return;
    taken.add(s.file);
    selected.push(s);
  };
  if (opts.anchors > 0) {
    const anchors = built.filter((s) => isAnchor(s.deck.version));
    for (const [k, g] of groupBy(anchors, (s) => `${s.deck.version}|${s.deck.request.size}`)) {
      shuffled(g, `review:packets:${opts.seed}:anchors:${k}`).slice(0, opts.anchors).forEach(take);
      if (g.length < opts.anchors)
        notes.push(`anchors ${k}: ${g.length} of ${opts.anchors} decks found`);
    }
  }

  if (opts.plan) {
    const plan = resolvePlan(opts.plan);
    const drawnBy: StoredDeck[][] = [];
    // Fixed picks per entry: the requests an entry with `requests` picked, or took through sameAs.
    const pickedBy: (PlanJob[] | undefined)[] = [];
    // Per entry, its deck for each picked request it showed, so a pair entry finds its partner.
    const deckByJob: Map<string, StoredDeck>[] = [];
    // Every deck file by version and request, declined ones included, first file first.
    const byJob = new Map<string, StoredDeck[]>();
    for (const s of [...decks].sort(byFile)) {
      const k = `${s.deck.version}|${deckJobKey(s.deck)}`;
      byJob.set(k, [...(byJob.get(k) ?? []), s]);
    }
    const usableFor = (version: string, job: PlanJob) => {
      const s = byJob.get(`${version}|${jobKey(job)}`)?.[0];
      return s && !s.deck.error && !builtAnotherStyle(s.deck.request, s.deck.deck.archetype)
        ? s
        : undefined;
    };
    plan.forEach((e, i) => {
      const fixedFrom = e.sameAs !== undefined ? pickedBy[e.sameAs - 1] : undefined;
      const partnerOf = e.pair && e.sameAs !== undefined ? deckByJob[e.sameAs - 1] : undefined;
      const mine = new Map<string, StoredDeck>();
      deckByJob.push(mine);
      if (e.requests !== undefined || fixedFrom) {
        let chosen: PlanJob[];
        let from: string;
        if (e.requests !== undefined) {
          const all = opts.jobs?.[e.requests];
          if (!all) throw new Error(`plan entry ${i + 1}: no jobs loaded from ${e.requests}`);
          // One candidate per request, seeds aside, in a fixed order before the shuffle.
          const byKey = new Map<string, PlanJob>();
          for (const j of all)
            if (jobMatches(j, e) && !byKey.has(jobKey(j))) byKey.set(jobKey(j), j);
          let candidates = [...byKey.keys()].sort().map((k) => byKey.get(k)!);
          if (e.differsFrom !== undefined) {
            const other = e.differsFrom;
            const scope = candidates.length;
            candidates = candidates.filter((j) => {
              const a = usableFor(e.version, j);
              const b = usableFor(other, j);
              return a && b && deckSignature(a.deck) !== deckSignature(b.deck);
            });
            notes.push(
              `plan entry ${i + 1} (${e.version}): ${candidates.length} of ${scope} requests differ from ${other}`,
            );
          }
          const order = shuffled(candidates, `review:packets:${opts.seed}:plan:${i}`);
          chosen = e.spread ? spreadPicks(order, e.count, JOB_KEYS) : order.slice(0, e.count);
          from = `of ${candidates.length} in ${e.requests}`;
        } else {
          chosen = fixedFrom!.slice(0, e.count);
          from = `the first of entry ${e.sameAs}'s`;
        }
        pickedBy.push(chosen);
        const drawn: StoredDeck[] = [];
        const tally = { packet: 0, declined: 0, 'another style': 0, missing: 0, 'same deck': 0 };
        for (const job of chosen) {
          const s = byJob.get(`${e.version}|${jobKey(job)}`)?.[0];
          const partner = s && partnerOf?.get(jobKey(job));
          let outcome: PickRecord['outcome'] = !s
            ? 'missing'
            : s.deck.error
              ? 'declined'
              : builtAnotherStyle(s.deck.request, s.deck.deck.archetype)
                ? 'another style'
                : 'packet';
          if (
            outcome === 'packet' &&
            partner &&
            deckSignature(partner.deck) === deckSignature(s!.deck)
          )
            outcome = 'same deck';
          tally[outcome]++;
          if (outcome === 'packet') {
            drawn.push(s!);
            mine.set(jobKey(job), s!);
            if (partner) pairs.push({ A: partner, B: s!, match: 'same-request' });
          }
          picks.push({
            entry: i + 1,
            version: e.version,
            request: {
              pool: job.pool.replace(/\\/g, '/'),
              size: job.size,
              colors: job.colors,
              ...(job.style ? { style: job.style } : {}),
              ...(job.secondary ? { secondary: job.secondary } : {}),
              ...(job.commander ? { commander: job.commander } : {}),
              ...(job.commanderName ? { commanderName: job.commanderName } : {}),
            },
            outcome,
            ...(s ? { file: s.file } : {}),
            ...(s && !s.deck.error ? { archetype: s.deck.deck.archetype } : {}),
            ...(outcome === 'same deck' ? { identicalTo: partner!.file } : {}),
          });
        }
        drawn.forEach(take);
        drawnBy.push(drawn);
        notes.push(
          `plan entry ${i + 1} (${e.version}): ${chosen.length} requests, ${from}: ${tally.packet} with a packet, ` +
            `${tally.declined} declined, ${tally['another style']} built another style, ${tally.missing} with no deck file` +
            (partnerOf ? `, ${tally['same deck']} the same deck as entry ${e.sameAs}'s` : ''),
        );
        if (chosen.length < e.count)
          notes.push(
            `plan entry ${i + 1} (${e.version}): ${chosen.length} of ${e.count} requests found`,
          );
        return;
      }
      pickedBy.push(undefined);
      const pool = built.filter((s) => matchesPlan(s, e) && !taken.has(s.file));
      const drawn: StoredDeck[] = [];
      let paired: string | undefined;
      if (e.sameAs !== undefined) {
        const earlier = drawnBy[e.sameAs - 1]!;
        const byRequest = new Map<string, StoredDeck[]>();
        for (const s of pool) {
          const k = requestKeyNoSeed(s.deck);
          const list = byRequest.get(k);
          if (list) list.push(s);
          else byRequest.set(k, [s]);
        }
        // Every deck file of this version, declined ones included, to say why a request found no match.
        const all = new Map<string, StoredDeck[]>();
        for (const s of decks) {
          if (s.deck.version !== e.version) continue;
          const k = requestKeyNoSeed(s.deck);
          const list = all.get(k);
          if (list) list.push(s);
          else all.set(k, [s]);
        }
        // A deck built in another style is a declined request in collation, so it breaks the pairing.
        const usable = (s: StoredDeck) =>
          e.substituted === true || !builtAnotherStyle(s.deck.request, s.deck.deck.archetype);
        let declined = 0;
        let other = 0;
        let missing = 0;
        let same = 0;
        let tried = 0;
        // The decks for the earlier entry's requests, in the order it drew them.
        for (const ref of earlier) {
          if (drawn.length >= e.count) break;
          tried++;
          const k = requestKeyNoSeed(ref.deck);
          const list = byRequest.get(k) ?? [];
          const at = list.findIndex(usable);
          if (at >= 0) {
            const s = list.splice(at, 1)[0]!;
            if (e.pair && deckSignature(s.deck) === deckSignature(ref.deck)) {
              same++;
              continue;
            }
            drawn.push(s);
            if (e.pair) pairs.push({ A: ref, B: s, match: 'same-request' });
            continue;
          }
          const mineAll = all.get(k) ?? [];
          if (mineAll.some((s) => s.deck.error)) declined++;
          else if (mineAll.some((s) => builtAnotherStyle(s.deck.request, s.deck.deck.archetype)))
            other++;
          else missing++;
        }
        paired =
          `plan entry ${i + 1} (${e.version}): ${drawn.length} of ${tried} requests of entry ${e.sameAs} matched` +
          ` (${declined} declined, ${other} built another style, ${missing} with no deck left to draw` +
          (e.pair ? `, ${same} the same deck` : '') +
          ')';
      }
      const matched = drawn.length;
      const taking = new Set(drawn.map((s) => s.file));
      const order = shuffled(
        pool.filter((s) => !taking.has(s.file)),
        `review:packets:${opts.seed}:plan:${i}`,
      );
      // A pair entry shows only decks it can pair; it draws no top-up.
      const want = e.pair ? 0 : e.count - drawn.length;
      drawn.push(...(e.spread ? spreadPicks(order, want, DECK_KEYS, drawn) : order.slice(0, want)));
      if (paired) notes.push(`${paired}, ${drawn.length - matched} more drawn at random`);
      drawn.forEach(take);
      drawnBy.push(drawn);
      if (drawn.length < e.count)
        notes.push(`plan entry ${i + 1} (${e.version}): ${drawn.length} of ${e.count} decks found`);
    });
  } else {
    const quota = opts.quota ?? 0;
    const scope = built.filter((s) => !isAnchor(s.deck.version));
    const groups = groupBy(
      scope,
      (s) => `${s.deck.version}|${s.deck.request.size}|${poolKindOf(s.deck.pool.source)}`,
    );
    for (const [k, g] of groups) {
      const drawn = shuffled(g, `review:packets:${opts.seed}:quota:${k}`).slice(0, quota);
      drawn.forEach(take);
      if (drawn.length < quota) notes.push(`quota ${k}: ${drawn.length} of ${quota} decks found`);
    }
  }
  return { selected: selected.sort(byFile), pairs, notes, picks };
}

export function inventoryOf(decks: readonly StoredDeck[]): InventoryRow[] {
  const rows = new Map<string, InventoryRow>();
  for (const { deck: d } of decks) {
    const kind = poolKindOf(d.pool.source);
    const style = styleOf(d.request);
    const k = [d.version, d.request.size, style, kind].join('|');
    const row = rows.get(k) ?? {
      version: d.version,
      size: d.request.size,
      style,
      kind,
      built: 0,
      declined: 0,
      substituted: 0,
    };
    if (d.error) row.declined++;
    else if (builtAnotherStyle(d.request, d.deck.archetype)) {
      row.declined++;
      row.substituted = (row.substituted ?? 0) + 1;
    } else row.built++;
    rows.set(k, row);
  }
  return [...rows.keys()].sort().map((k) => rows.get(k)!);
}

function deckRef(s: StoredDeck, cards: readonly ListedCard[]): DeckRef {
  const d = s.deck;
  return {
    file: s.file,
    version: d.version,
    pool: { id: d.pool.id, source: d.pool.source, kind: poolKindOf(d.pool.source) },
    request: d.request,
    archetype: d.deck.archetype,
    copies: copiesOf(cards),
  };
}

export interface MakeBatchInput extends Omit<BatchOptions, 'decks'> {
  batch: string;
  decks: StoredDeck[];
  /** The decks spec, recorded in the key. */
  decksSpec: string;
  index: Pick<CardIndex, 'get' | 'find'>;
  basicNames?: Record<Color, string>;
  /** The config's style labels and descriptions; without them a requested style shows as its id. */
  styles?: StyleTexts;
  dataVersion?: string;
  rubric?: string;
  /** The jobs files plan entries name in `requests`, by those names. */
  jobs?: Readonly<Record<string, readonly PlanJob[]>>;
  /** Pairs chosen outside the plan, such as the calibration ladder's. */
  extraPairs?: PlannedPair[];
}

/** Everything a batch writes, computed without touching the disk. */
export function makeBatch(input: MakeBatchInput): Batch {
  const { seed } = input;
  const { selected, pairs: planned, notes, picks } = selectDecks(input.decks, input);
  const allPairs = [...planned, ...(input.extraPairs ?? [])];
  const lists = new Map<string, ListedCard[]>();
  const listFor = (s: StoredDeck) => {
    let l = lists.get(s.file);
    if (!l) lists.set(s.file, (l = listDeck(s.deck, input.index, input.basicNames)));
    return l;
  };
  // A deck shown in a pair is judged there; only the rest get a packet of their own.
  const inPair = new Set(allPairs.flatMap((p) => [p.A.file, p.B.file]));
  const alone = selected.filter((s) => !inPair.has(s.file));

  // The same share of every version's decks gets a second judge, so agreement is not mostly anchors.
  const dupOf = groupBy(alone, (s) => s.deck.version).flatMap(([v, g]) =>
    shuffled(g, `review:packets:${seed}:two-judges:${v}`).slice(
      0,
      Math.round(g.length * input.twoJudges),
    ),
  );
  // Singles and their second copies share one shuffled numbering, so neither order nor number gives a deck away.
  const singles = shuffled(
    [...alone.map((s) => ({ s, dup: false })), ...dupOf.map((s) => ({ s, dup: true }))],
    `review:packets:${seed}:single-numbers`,
  );
  const width = Math.max(4, String(singles.length).length);
  const primaryId = new Map<string, string>();
  singles.forEach((x, i) => {
    if (!x.dup) primaryId.set(x.s.file, `p-${pad(i + 1, width)}`);
  });

  const packets: Packet[] = [];
  const keyed: Record<string, KeyEntry> = {};
  singles.forEach((x, i) => {
    const id = `p-${pad(i + 1, width)}`;
    const entry: SingleKey = { kind: 'single', ...deckRef(x.s, listFor(x.s)) };
    if (x.dup) entry.duplicateOf = primaryId.get(x.s.file)!;
    entry.styleShown = x.s.deck.request.style ?? null;
    keyed[id] = entry;
    packets.push({
      id,
      kind: 'single',
      text: renderSinglePacket(id, x.s.deck, input.index, input.basicNames, input.styles),
    });
  });

  // A seeded coin per pair decides which deck is A, and the same share of every
  // version pair gets a second judge, under one shuffled numbering.
  const flipped = allPairs.map((p) =>
    rng(hash32(`review:packets:${seed}:ab:${p.A.file}|${p.B.file}`))() < 0.5
      ? { ...p, A: p.B, B: p.A }
      : p,
  );
  const pairKey = (p: PlannedPair) => `${p.A.file}|${p.B.file}`;
  const byVersions = new Map<string, PlannedPair[]>();
  for (const p of flipped) {
    const v = [p.A.deck.version, p.B.deck.version].sort().join(' vs ');
    byVersions.set(v, [...(byVersions.get(v) ?? []), p]);
  }
  const dupPairs = [...byVersions.keys()].sort().flatMap((v) => {
    const g = byVersions.get(v)!;
    return shuffled(g, `review:packets:${seed}:two-judges:pair:${v}`).slice(
      0,
      Math.round(g.length * input.twoJudges),
    );
  });
  const numbered = shuffled(
    [...flipped.map((p) => ({ p, dup: false })), ...dupPairs.map((p) => ({ p, dup: true }))],
    `review:packets:${seed}:pair-numbers`,
  );
  const pw = Math.max(4, String(numbered.length).length);
  const primaryPair = new Map<string, string>();
  numbered.forEach((x, i) => {
    if (!x.dup) primaryPair.set(pairKey(x.p), `pair-${pad(i + 1, pw)}`);
  });
  // Where each deck is judged when it has no single packet: its first pair by number.
  const sideOf = new Map<string, { packet: string; side: 'A' | 'B' }>();
  numbered.forEach((x, i) => {
    const id = `pair-${pad(i + 1, pw)}`;
    const { A, B, match } = x.p;
    const shown = pairStyleShown(match, A.deck);
    keyed[id] = {
      kind: 'pair',
      pair: { A: deckRef(A, listFor(A)), B: deckRef(B, listFor(B)), match },
      ...(shown !== undefined ? { styleShown: shown } : {}),
      ...(x.dup ? { duplicateOf: primaryPair.get(pairKey(x.p))! } : {}),
    };
    if (!x.dup)
      for (const [side, s] of [
        ['A', A],
        ['B', B],
      ] as const)
        if (!sideOf.has(s.file)) sideOf.set(s.file, { packet: id, side });
    packets.push({
      id,
      kind: 'pair',
      text: renderPairPacket(id, A.deck, B.deck, input.index, input.basicNames, {
        match,
        ...(input.styles ? { styles: input.styles } : {}),
      }),
    });
  });
  const where = (file: string): Pick<PickRecord, 'packet' | 'side'> => {
    const single = primaryId.get(file);
    if (single) return { packet: single };
    const pair = sideOf.get(file);
    return pair ? { packet: pair.packet, side: pair.side } : {};
  };

  const options: BatchOptions = {
    decks: input.decksSpec,
    ...(input.also?.length ? { also: input.also } : {}),
    seed,
    ...(input.quota !== undefined ? { quota: input.quota } : {}),
    ...(input.plan ? { plan: input.plan } : {}),
    twoJudges: input.twoJudges,
    anchors: input.anchors,
  };
  const key: BatchKey = {
    batch: input.batch,
    options,
    ...(input.dataVersion ? { dataVersion: input.dataVersion } : {}),
    ...(input.rubric !== undefined
      ? { rubricHash: hash32(input.rubric).toString(16).padStart(8, '0') }
      : {}),
    packets: keyed,
    inventory: inventoryOf(input.decks),
    ...(picks.length
      ? {
          picks: picks.map((p) =>
            p.outcome === 'packet'
              ? { ...p, ...where(p.file!) }
              : p.outcome === 'same deck'
                ? { ...p, ...where(p.identicalTo!) }
                : p,
          ),
        }
      : {}),
    notes,
  };
  return { packets, key, index: packets.map((p) => ({ id: p.id, kind: p.kind })) };
}

/** Write packets, the folder index, the judge prompt, and the key (outside the packet folder). */
export function writeBatch(
  b: Batch,
  opts: { packetsDir?: string; keysDir?: string; rubric: string; force?: boolean },
): { dir: string; keyFile: string } {
  const dir = path.join(opts.packetsDir ?? PACKETS_DIR, b.key.batch);
  const keyFile = path.join(opts.keysDir ?? KEYS_DIR, `${b.key.batch}.json`);
  if (existsSync(dir) || existsSync(keyFile)) {
    if (!opts.force)
      throw new Error(`batch "${b.key.batch}" exists; pick another name or pass --force`);
    // Only files this tool writes go, so a stray file in the folder survives.
    if (existsSync(dir))
      for (const f of readdirSync(dir))
        if (/^(p|pair)-\d+\.md$/.test(f) || f === 'index.json' || f === 'PROMPT.md')
          rmSync(path.join(dir, f));
  }
  mkdirSync(dir, { recursive: true });
  mkdirSync(path.dirname(keyFile), { recursive: true });
  for (const p of b.packets) writeFileSync(path.join(dir, `${p.id}.md`), p.text);
  writeFileSync(path.join(dir, 'index.json'), JSON.stringify(b.index, null, 2) + '\n');
  writeFileSync(path.join(dir, 'PROMPT.md'), judgePrompt(b.key.batch, opts.rubric));
  writeFileSync(keyFile, JSON.stringify(b.key, null, 2) + '\n');
  return { dir, keyFile };
}

// ---------------------------------------------------------------- command line

const USAGE = `Usage: npm run review:packets -- --batch <name> (--quota <n> | --plan <plan.json>)
  [--decks data/review/decks] [--also <folder or glob>]... [--seed 1]
  [--two-judges 0.25] [--anchors 25 | --no-anchors] [--themed] [--out data/review/packets] [--force]`;

/** A plan file, checked as the command checks it; exported for dry runs of a plan. */
export function readPlan(file: string): PlanEntry[] {
  const raw = JSON.parse(readFileSync(path.resolve(ROOT, file), 'utf8')) as unknown;
  if (!Array.isArray(raw)) throw new Error(`${file}: a plan is an array of entries`);
  return raw.map((e, i) => {
    const x = e as Partial<PlanEntry>;
    if (typeof x.version !== 'string' || typeof x.count !== 'number' || x.count < 0)
      throw new Error(`${file}: entry ${i + 1} needs "version" and a "count" of 0 or more`);
    if (x.poolPrefix !== undefined && typeof x.poolPrefix !== 'string')
      throw new Error(`${file}: entry ${i + 1}: "poolPrefix" must be a string`);
    if (x.substituted !== undefined && typeof x.substituted !== 'boolean')
      throw new Error(`${file}: entry ${i + 1}: "substituted" must be true or false`);
    if (x.spread !== undefined && typeof x.spread !== 'boolean')
      throw new Error(`${file}: entry ${i + 1}: "spread" must be true or false`);
    if (x.requests !== undefined && typeof x.requests !== 'string')
      throw new Error(`${file}: entry ${i + 1}: "requests" must be a jobs file path`);
    if (x.requests !== undefined && x.sameAs !== undefined)
      throw new Error(`${file}: entry ${i + 1}: give "requests" or "sameAs", not both`);
    if (x.sameAs !== undefined && !(Number.isInteger(x.sameAs) && x.sameAs >= 1 && x.sameAs <= i))
      throw new Error(`${file}: entry ${i + 1}: "sameAs" must name an earlier entry (1 to ${i})`);
    if (x.pair !== undefined && (typeof x.pair !== 'boolean' || x.sameAs === undefined))
      throw new Error(`${file}: entry ${i + 1}: "pair" is true or false, on a "sameAs" entry`);
    if (x.differsFrom !== undefined && (typeof x.differsFrom !== 'string' || !x.requests))
      throw new Error(
        `${file}: entry ${i + 1}: "differsFrom" names a version, on a "requests" entry`,
      );
    return x as PlanEntry;
  });
}

/** Every value of a flag that may repeat, such as --also. */
export function argAll(name: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    const v = process.argv[i + 1];
    if (a === `--${name}` && v !== undefined) out.push(v);
  });
  return out;
}

/** Deck files from several specs, each file once, sorted. */
export function findAllDeckFiles(specs: readonly string[], root: string = ROOT): string[] {
  return [...new Set(specs.flatMap((s) => findDeckFiles(s, root)))].sort();
}

function wholeNumber(name: string, fallback: number): number {
  const v = arg(name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} must be a whole number`);
  return n;
}

function main(): number {
  const batch = arg('batch');
  if (!batch || !/^[A-Za-z0-9._-]+$/.test(batch)) {
    console.error(`${USAGE}\n--batch takes letters, digits, dots, dashes, and underscores.`);
    return 2;
  }
  let seed: number, quota: number | undefined, plan: PlanEntry[] | undefined;
  let twoJudges: number, anchors: number;
  const jobs: Record<string, PlanJob[]> = {};
  try {
    seed = wholeNumber('seed', 1);
    anchors = flag('no-anchors') ? 0 : wholeNumber('anchors', DEFAULT_ANCHORS);
    quota = arg('quota') !== undefined ? wholeNumber('quota', 0) : undefined;
    const planFile = arg('plan');
    plan = planFile ? readPlan(planFile) : undefined;
    for (const f of new Set((plan ?? []).flatMap((e) => (e.requests ? [e.requests] : [])))) {
      const raw = JSON.parse(readFileSync(path.resolve(ROOT, f), 'utf8')) as unknown;
      if (!Array.isArray(raw)) throw new Error(`${f}: a jobs file is an array of jobs`);
      jobs[f] = raw as PlanJob[];
    }
    twoJudges = Number(arg('two-judges') ?? 0.25);
    if (!(twoJudges >= 0 && twoJudges <= 1)) throw new Error('--two-judges is a share from 0 to 1');
  } catch (err) {
    console.error(`${(err as Error).message}\n${USAGE}`);
    return 2;
  }
  if ((quota === undefined) === (plan === undefined)) {
    console.error(`Give exactly one of --quota and --plan.\n${USAGE}`);
    return 2;
  }
  const decksSpec = arg('decks') ?? 'data/review/decks';
  const also = argAll('also');
  const found = [decksSpec, ...also].map((s) => findDeckFiles(s));
  const empty = also.find((_, i) => !found[i + 1]!.length);
  if (empty !== undefined) {
    console.error(`no deck files match --also ${empty}`);
    return 1;
  }
  const files = [...new Set(found.flat())].sort();
  if (!files.length) {
    console.error(`no deck files match ${decksSpec}`);
    return 1;
  }
  const { decks, skipped } = readDecks(files);
  const ctx = loadReviewContext();
  const themed = flag('themed');
  let rubric: string;
  try {
    rubric = readRubric(themed);
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
  const b = makeBatch({
    batch,
    decks,
    decksSpec,
    ...(also.length ? { also } : {}),
    index: ctx.index,
    basicNames: ctx.config.landRules.basics.names,
    styles: styleTexts(ctx.config.archetypes.archetypes),
    dataVersion: ctx.pack.version,
    rubric,
    seed,
    ...(quota !== undefined ? { quota } : {}),
    ...(plan ? { plan } : {}),
    jobs,
    twoJudges,
    anchors,
  });
  b.key.notes.push(...skipped.map((s) => `skipped ${s}`));
  if (themed) b.key.options.themed = true;
  else {
    // Plain batches keep the rubric plain calibration passed on; say when a themed request goes without test 7.
    const shown = Object.values(b.key.packets).filter(
      (e) =>
        !e.duplicateOf &&
        typeof e.styleShown === 'string' &&
        isThemedStyle(e.styleShown, ctx.config.archetypes.archetypes),
    ).length;
    if (shown)
      b.key.notes.push(
        `${shown} packets show a themed request without the theme test; pass --themed to give judges it`,
      );
  }
  let where: { dir: string; keyFile: string };
  try {
    const out = arg('out');
    where = writeBatch(b, {
      rubric,
      force: flag('force'),
      ...(out ? { packetsDir: path.resolve(ROOT, out) } : {}),
    });
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }

  const singles = Object.values(b.key.packets).filter((e): e is SingleKey => e.kind === 'single');
  const pairKeys = Object.values(b.key.packets).filter((e): e is PairKey => e.kind === 'pair');
  // Every deck shown, alone or in a pair, once.
  const shown = new Map<string, string>();
  for (const e of singles) if (!e.duplicateOf) shown.set(e.file, e.version);
  for (const e of pairKeys)
    if (!e.duplicateOf) for (const r of [e.pair.A, e.pair.B]) shown.set(r.file, r.version);
  const versions = [...new Set(decks.map((s) => s.deck.version))].sort();
  for (const v of versions) {
    const rows = b.key.inventory.filter((r) => r.version === v);
    const built = rows.reduce((n, r) => n + r.built, 0);
    const declined = rows.reduce((n, r) => n + r.declined, 0);
    const other = rows.reduce((n, r) => n + (r.substituted ?? 0), 0);
    const picked = [...shown.values()].filter((x) => x === v).length;
    console.log(
      `${v}: ${built + declined} found, ${declined} declined${other ? ` (${other} built another style)` : ''}, ${picked} picked`,
    );
  }
  const dups = singles.filter((e) => e.duplicateOf).length;
  const pairDups = pairKeys.filter((e) => e.duplicateOf).length;
  console.log(
    `${b.packets.length} packets: ${singles.length - dups} decks alone, ${dups} second copies; ` +
      `${pairKeys.length - pairDups} pairs, ${pairDups} second copies`,
  );
  for (const n of b.key.notes) console.log(`note: ${n}`);
  const rel = (p: string) => path.relative(ROOT, p).replace(/\\/g, '/');
  console.log(`wrote ${rel(where.dir)}/ (packets, index.json, PROMPT.md)`);
  console.log(`wrote ${rel(where.keyFile)} (answer key; judges never read it)`);
  return 0;
}

// Run only as a script, so tests and the collator can import the pieces.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('/review/packets.ts')) {
  process.exitCode = main();
}
