// How the judge's language models see a deck: every card with its printed
// facts, plus counts a reader would get wrong by hand (lands, curve, color
// sources). Nothing the project thinks about a card is shown: no roles, no
// themes, no scores, no set, no source, no record. Card names can be hidden,
// to test whether a model judges cards or remembers them.

import type { CardFace, CardIndex, CardRecord } from '@bulk-brew/core';
import { hash32, rng } from '../corpus.ts';

export interface DeckCard {
  name: string;
  id: string;
  count: number;
}

export interface JudgeDeck {
  cards: DeckCard[];
  /** Commander oracle ids at 100 cards. They may also be in `cards`; they are shown once. */
  commander?: string[];
}

export type CardSource = Pick<CardIndex, 'get' | 'find'>;

/** What the model reads in place of a card's name, and its text with names taken out. */
export interface NameView {
  name(card: CardRecord, face?: number): string;
  text(card: CardRecord, text: string): string;
  type(typeLine: string): string;
}

/** Names as printed. */
export const SHOWN: NameView = {
  name: (card, face) => (face === undefined ? card.name : (card.faces?.[face]?.name ?? card.name)),
  text: (_card, text) => text,
  type: (typeLine) => typeLine,
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-name match: not inside a longer word. */
const nameRegExp = (s: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(s)}(?![\\p{L}\\p{N}])`, 'gu');

const TYPE_WORDS = new Set(
  'Legendary Basic Snow World Artifact Creature Enchantment Instant Sorcery Land Planeswalker Battle Kindred Token'.split(
    ' ',
  ),
);

/**
 * The shorter names rules text uses for a card: "Aang" for "Aang, the Last
 * Airbender". Creature types are left alone, because "Goblin" in the text of
 * "Goblin King" is the type.
 */
export function shortNames(name: string, typeLine: string): string[] {
  const out: string[] = [];
  const head = name.split(',')[0]!;
  if (head !== name) out.push(head);
  if (/\bLegendary\b/.test(typeLine)) {
    const words = head.split(' ');
    const cut = words.findIndex((w) => /^(of|the|and|&|from|in|to)$/.test(w));
    if (cut > 0) out.push(words.slice(0, cut).join(' '));
    if (words.length > 1) out.push(words[0]!, words.at(-1)!);
  }
  const subtypes = new Set(typeLine.split(/[\s—/]+/));
  return [...new Set(out)].filter(
    (s) => s.length > 2 && !subtypes.has(s) && !TYPE_WORDS.has(s) && !/^(The|[a-z].*)$/.test(s),
  );
}

/** Words before a dash that carry no rules and appear on hardly any other card, such as "Particle Beam". */
export function rareFlavorWords(cards: Iterable<CardRecord>, most = 2): Set<string> {
  const seen = new Map<string, number>();
  for (const c of cards) {
    const words = new Set<string>();
    for (const line of c.text.split('\n')) {
      const m = FLAVOR.exec(line);
      if (m) words.add(m[1]!);
    }
    for (const w of words) seen.set(w, (seen.get(w) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, n]) => n <= most).map(([w]) => w));
}
const FLAVOR =
  /^(?:• )?((?!(?:Choose|If|When|Whenever|At|As|You|Each)\b)[A-Z][^—{}.:"\d]{2,45}) — /;

/**
 * Names hidden: every card in the given decks gets a neutral stand-in, also
 * inside rules text. The numbers follow a hash, so they say nothing about the
 * alphabet, and a card in both decks has one stand-in.
 */
export function hiddenNames(
  cards: readonly CardRecord[],
  salt: string,
  flavor: ReadonlySet<string> = new Set(),
): NameView {
  const byId = new Map(cards.filter((c) => !isBasic(c)).map((c) => [c.id, c]));
  const order = [...byId.keys()].sort((a, b) => hash32(salt + a) - hash32(salt + b));
  const number = new Map(order.map((id, i) => [id, i + 1]));
  const standIn = (c: CardRecord) => `Card ${number.get(c.id) ?? '?'}`;
  const others: [RegExp, string][] = [];
  for (const c of byId.values()) {
    others.push([nameRegExp(c.name), standIn(c)]);
    // A one-word name ("Shock") is often an ordinary word in another card's text.
    for (const f of c.faces ?? [])
      if (f.name.includes(' ')) others.push([nameRegExp(f.name), standIn(c)]);
  }
  const multiWord = others.filter(([r]) => r.source.includes(' '));
  return {
    name: (card, face) => {
      if (isBasic(card)) return card.name;
      return face ? `${standIn(card)}, second face` : standIn(card);
    },
    text: (card, text) => {
      if (isBasic(card)) return text;
      let t = text
        .split('\n')
        .map((line) => {
          const m = FLAVOR.exec(line);
          return m && flavor.has(m[1]!) ? line.replace(`${m[1]!} — `, '') : line;
        })
        .join('\n');
      const own = [
        card.name,
        ...(card.faces ?? []).map((f) => f.name),
        ...(card.faces ?? [card]).flatMap((f) => shortNames(f.name, f.typeLine)),
      ].sort((a, b) => b.length - a.length);
      for (const n of own) t = t.replace(nameRegExp(n), 'this card');
      for (const [r, s] of multiWord) t = t.replace(r, s);
      // Cards and tokens named in the text but not in the decks.
      t = t.replace(
        /\b(named|[Pp]artner with|[Mm]eld them into) (?!Card \d|this card)[A-Z][\p{L}'’-]*(?:,? (?:(?:of|the|and|to|in|from|for) )*[A-Z][\p{L}'’-]*)*/gu,
        '$1 [name hidden]',
      );
      return t;
    },
    type: (typeLine) => typeLine.replace(/(Planeswalker) — [^/]+?(?= \/\/|$)/g, '$1'),
  };
}

export function isBasic(card: CardRecord): boolean {
  return /^Basic\b/.test(card.typeLine);
}

const frontType = (card: CardRecord) =>
  card.faces?.[0]?.typeLine ?? card.typeLine.split(' // ')[0]!;
export const isLand = (card: CardRecord) => /\bLand\b/.test(frontType(card));
const hasLandBack = (card: CardRecord) =>
  !isLand(card) && (card.faces ?? []).slice(1).some((f) => /\bLand\b/.test(f.typeLine));

const GROUPS = ['Creatures', 'Planeswalkers', 'Instants and sorceries', 'Other spells'] as const;
function groupOf(card: CardRecord): (typeof GROUPS)[number] {
  const t = frontType(card);
  if (/\bCreature\b/.test(t)) return 'Creatures';
  if (/\bPlaneswalker\b/.test(t)) return 'Planeswalkers';
  if (/\b(Instant|Sorcery)\b/.test(t)) return 'Instants and sorceries';
  return 'Other spells';
}

const stats = (f: Pick<CardFace, 'power' | 'toughness' | 'loyalty'>) =>
  f.power !== undefined && f.toughness !== undefined
    ? `${f.power}/${f.toughness}`
    : f.loyalty !== undefined
      ? `loyalty ${f.loyalty}`
      : '';

const oneLine = (s: string | undefined) => (s ?? '').split('\n').join(' / ');

function faceLine(card: CardRecord, view: NameView, i?: number): string {
  const f = i === undefined ? card : card.faces![i]!;
  const cost = f.manaCost ? `${f.manaCost} ` : '';
  const st = stats(f);
  const text = oneLine(view.text(card, f.text ?? ''));
  return `${view.name(card, i)} | ${cost}${view.type(f.typeLine)}${st ? ` ${st}` : ''}${text ? ` | ${text}` : ''}`;
}

/** One card on one line; each face of a two-faced card after "//". */
export function cardLine(card: CardRecord, view: NameView = SHOWN): string {
  if (!card.faces?.length) return faceLine(card, view);
  return card.faces.map((_, i) => faceLine(card, view, i)).join(' // ');
}

export interface ShownCard {
  card: CardRecord;
  count: number;
}

/** The deck's cards from the pack, by id and then by name. A card the pack lacks is an error. */
export function resolveDeck(
  deck: JudgeDeck,
  source: CardSource,
): { cards: ShownCard[]; commanders: CardRecord[] } {
  const find = (c: { id: string; name?: string }) => {
    const card = source.get(c.id) ?? (c.name ? source.find(c.name) : undefined);
    if (!card) throw new Error(`no card ${c.name ?? c.id} in the data pack`);
    return card;
  };
  const commanders = (deck.commander ?? []).map((id) =>
    find(deck.cards.find((c) => c.id === id) ?? { id }),
  );
  const left = new Map(commanders.map((c) => [c.id, 1]));
  const byId = new Map<string, ShownCard>();
  for (const c of deck.cards) {
    const card = find(c);
    const count = c.count - (left.get(card.id) ?? 0);
    left.delete(card.id);
    if (count <= 0) continue;
    const have = byId.get(card.id);
    if (have) have.count += count;
    else byId.set(card.id, { card, count });
  }
  return { cards: [...byId.values()], commanders };
}

const COLOR_WORD = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' } as const;
type Letter = keyof typeof COLOR_WORD;
const LETTERS = Object.keys(COLOR_WORD) as Letter[];

/** Counts only: nothing here says what is good. */
export function factLines(
  cards: readonly ShownCard[],
  commanders: readonly CardRecord[],
): string[] {
  const sum = (test: (c: CardRecord) => boolean) =>
    cards.reduce((n, c) => n + (test(c.card) ? c.count : 0), 0);
  const lands = sum(isLand);
  const total = sum(() => true) + commanders.length;
  const creatures = sum((c) => groupOf(c) === 'Creatures' && !isLand(c));
  const spells = total - commanders.length - lands;
  const backs = sum(hasLandBack);
  const curve: string[] = [];
  for (let mv = 0; mv <= 7; mv++) {
    const n = sum((c) => !isLand(c) && (mv === 7 ? c.mv >= 7 : Math.floor(c.mv) === mv));
    if (n) curve.push(`${mv === 7 ? '7+' : mv}: ${n}`);
  }
  const mvSum = cards.reduce((n, c) => n + (isLand(c.card) ? 0 : c.count * c.card.mv), 0);
  const out = [
    `${total} cards${commanders.length ? ' with the commander' : ''}: ${lands} lands, ${creatures} creatures, ${spells - creatures} other spells.` +
      (backs ? ` ${backs} of the spells can be played as a land instead.` : ''),
    `Spells by mana value: ${curve.join(', ')}. Average ${spells ? (mvSum / spells).toFixed(1) : '0'}.`,
  ];
  const colors: string[] = [];
  for (const l of LETTERS) {
    const need = sum((c) => !isLand(c) && (c.manaCost ?? c.faces?.[0]?.manaCost ?? '').includes(l));
    const from = sum((c) => isLand(c) && !!c.produces?.includes(l));
    const other = sum((c) => !isLand(c) && !!c.produces?.includes(l));
    if (need || from)
      colors.push(
        `${COLOR_WORD[l]} ${need} spells, ${from} lands make it${other ? ` (and ${other} other cards)` : ''}`,
      );
  }
  if (colors.length) out.push(`Colors: ${colors.join('; ')}.`);
  return out;
}

export interface ShowOptions {
  view?: NameView;
  /** Lists the cards of each group in another order, for the clone test. */
  orderSeed?: string;
  /** Leaves the commander out, for the commander question. */
  hideCommander?: boolean;
}

/** The whole deck as the model reads it. */
export function showDeck(deck: JudgeDeck, source: CardSource, opts: ShowOptions = {}): string {
  const view = opts.view ?? SHOWN;
  const { cards, commanders } = resolveDeck(deck, source);
  const shown = opts.hideCommander ? [] : commanders;
  const ordered = [...cards].sort((a, b) =>
    opts.orderSeed === undefined
      ? a.card.mv - b.card.mv || (a.card.id < b.card.id ? -1 : 1)
      : hash32(opts.orderSeed + a.card.id) - hash32(opts.orderSeed + b.card.id),
  );
  const lines = factLines(cards, shown);
  if (shown.length) lines.push('', 'Commander:', ...shown.map((c) => cardLine(c, view)));
  const line = (c: ShownCard) =>
    `${c.count}x ${isBasic(c.card) ? c.card.name : cardLine(c.card, view)}`;
  for (const g of GROUPS) {
    const list = ordered.filter((c) => !isLand(c.card) && groupOf(c.card) === g);
    if (!list.length) continue;
    lines.push('', `${g} (${list.reduce((n, c) => n + c.count, 0)}):`, ...list.map(line));
  }
  const lands = ordered.filter((c) => isLand(c.card));
  lines.push('', `Lands (${lands.reduce((n, c) => n + c.count, 0)}):`, ...lands.map(line));
  return lines.join('\n');
}

/** A view for these decks: names as printed, or one set of stand-ins across all of them. */
export function viewFor(
  decks: readonly JudgeDeck[],
  source: CardSource,
  hide: boolean,
  salt: string,
  flavor?: ReadonlySet<string>,
): NameView {
  if (!hide) return SHOWN;
  const all = decks.flatMap((d) => {
    const r = resolveDeck(d, source);
    return [...r.commanders, ...r.cards.map((c) => c.card)];
  });
  return hiddenNames(all, salt, flavor);
}

/** Seeded opening hands: seven cards and the draws that follow. */
export function openingHands(
  deck: JudgeDeck,
  source: CardSource,
  view: NameView,
  seed: string,
  hands: number,
  draws: number,
): { hand: string[]; draws: string[] }[] {
  const library = resolveDeck(deck, source).cards.flatMap((c) =>
    Array.from({ length: c.count }, () => c.card),
  );
  return Array.from({ length: hands }, (_, h) => {
    const next = rng(hash32(`hand:${seed}:${h}`));
    const order = [...library];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const names = order.map((c) => view.name(c));
    return { hand: names.slice(0, 7), draws: names.slice(7, 7 + draws) };
  });
}
