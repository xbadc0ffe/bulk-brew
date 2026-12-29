// A one-player game of Magic: shuffle, mulligan, play lands, cast what the
// mana allows, attack an empty board. It tells whether a deck works, never
// whether its cards are good: removal, blockers and tricks do nothing here,
// so it must not rank decks.
//
// Three layers, so a person can later play the same game by hand:
// - `goldfishDeck` compiles a deck's cards from the pack's structured data;
// - `newGame`, `legalActions` and `applyAction` are the game: a state in, an
//   action, a new state out. A state is plain data, its random numbers
//   included, and is never changed in place;
// - `autoAction` is the automatic player, and `playGames` runs it many times.
//
// Lands, mana sources, land ramp, creatures, card draw and tokens work as
// printed, as far as the labeller read them. Every other spell only costs its
// mana; `GoldfishDeck.simplified` and `blank` count those cards.

import { cardLabelsOf, cardReadWhole, type ReadLabel } from '../reading.ts';
import type { CardRecord, DeckSize } from '../types.ts';
import { ANY_COLOR, isLandCard, manaMaker, parseCost, tapMana, type ManaCost } from './mana.ts';

// ---------------------------------------------------------------- the cards

/** Creatures a card or ability makes. */
export interface GoldfishToken {
  count: number;
  power: number;
  haste: boolean;
}

/** What an ability does when it happens. Absent parts do nothing. */
export interface GoldfishEffect {
  draw?: number;
  /** Cards put from hand into the graveyard, or on the library, after drawing. */
  discard?: number;
  /** Lands searched for: straight onto the battlefield, and into the hand. */
  lands?: number;
  landsToHand?: number;
  /** Colors of the lands it can find. */
  finds?: number;
  landsTapped?: boolean;
  treasures?: number;
  tokens?: GoldfishToken;
}

export interface GoldfishCard {
  id: string;
  name: string;
  copies: number;
  land: boolean;
  basic: boolean;
  cost: ManaCost;
  /** Mana value as cast, X counted as 0. */
  mv: number;
  /** Stays on the battlefield. */
  permanent: boolean;
  creature: boolean;
  power: number;
  haste: boolean;
  /** Cannot attack. */
  defender: boolean;
  /** Units of mana one tap gives, a mask each. */
  mana: number[];
  tapped: boolean;
  /** A land that trades itself for a basic: the colors it can find. */
  fetches: number;
  /** When it is cast, or enters. */
  once?: GoldfishEffect;
  /** At the beginning of each of your turns. */
  each?: GoldfishEffect;
  /** Some of what the card does is left out. */
  simplified: boolean;
  /** Nothing of what it does is played: it only costs its mana. */
  blank: boolean;
}

export interface GoldfishDeck {
  cards: GoldfishCard[];
  /** Indexes into `cards` of what starts in the command zone. */
  command: number[];
  size: number;
  /** Mulligans to seven cards before they start to cost one. */
  freeMulligans: number;
  /** Share of the nonland cards some part of whose text is left out. */
  simplified: number;
  /** Share of the nonland cards that only cost their mana. */
  blank: number;
}

const HASTE = /(^|\n)[^\n(]*\bhaste\b/i;
const numberOf = (v: string | undefined): number => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? n : 0;
};

/** Whether a label is a one-time effect of casting the card, or of its entering. */
function onEnter(l: ReadLabel, permanent: boolean): boolean {
  if (l.repeatable || l.granted || l.cost?.length || l.condition || l.choice) return false;
  if (l.trigger) return l.trigger.own && l.trigger.events.includes('enters');
  return !permanent;
}

/** Whether a label happens each turn by itself. */
function eachTurn(l: ReadLabel): boolean {
  return (
    l.repeatable && !l.granted && !l.condition && !l.cost?.length && l.trigger?.events[0] === 'step'
  );
}

const amountOf = (l: ReadLabel): number => {
  const v = l.amount?.value;
  return typeof v === 'number' ? v : 1;
};

/** Lands a search puts onto the battlefield: "up to two basic land cards", unless one goes to the hand. */
function landsFound(card: CardRecord, toHand: boolean): number {
  const m = /up to (two|three|four) (?:\w+ )*?(?:land|plains|island|swamp|mountain|forest)/i.exec(
    card.text,
  );
  const n = m ? { two: 2, three: 3, four: 4 }[m[1]!.toLowerCase()]! : 1;
  return toHand ? Math.max(1, n - 1) : n;
}

/** Adds what a label does to an effect; false when the game does not play it. */
function addEffect(e: GoldfishEffect, l: ReadLabel, card: CardRecord, all: ReadLabel[]): boolean {
  if (l.side === 'opponents') return false;
  switch (l.label) {
    case 'card-advantage':
    case 'card-flow': {
      if (l.kind === 'search' && l.object?.includes('land')) {
        e.landsToHand = (e.landsToHand ?? 0) + (l.cards?.gained ?? 1);
        e.finds = (e.finds ?? 0) | (manaMaker(card)?.mask || ANY_COLOR);
        return true;
      }
      if (l.kind !== 'draw' && l.kind !== 'look') return false;
      if (l.amount?.varies || typeof l.amount?.value === 'string') return false;
      // `cards` counts every use of the card (flashback's too); one use is its amount.
      const all = l.cards?.gained ?? amountOf(l);
      const gained = Math.min(all, l.amount ? amountOf(l) : all);
      const spent = Math.round((l.cards?.spent ?? 0) * (all ? gained / all : 1));
      if (gained) e.draw = (e.draw ?? 0) + gained;
      if (spent) e.discard = (e.discard ?? 0) + spent;
      return true;
    }
    case 'ramp': {
      if (l.kind !== 'land') return false;
      const toHand = all.some((o) => o.kind === 'search' && o.object?.includes('land'));
      e.lands = (e.lands ?? 0) + landsFound(card, toHand);
      e.finds = (e.finds ?? 0) | (manaMaker(card)?.mask || ANY_COLOR);
      if (/battlefield tapped/i.test(card.text)) e.landsTapped = true;
      return true;
    }
    case 'mana-token': {
      e.treasures = (e.treasures ?? 0) + amountOf(l);
      return true;
    }
    case 'token-maker': {
      const t = l.token;
      // Treasure is played through its own label, and other artifact tokens do nothing here.
      if (l.kind !== 'creature') return !!t?.subtypes.includes('Treasure');
      if (!t || t.count.varies || typeof t.count.value === 'string') return false;
      if (e.tokens) return false;
      e.tokens = {
        count: t.count.value ?? amountOf(l),
        power: numberOf(t.power),
        haste: !!t.keywords?.includes('haste'),
      };
      return true;
    }
    default:
      return false;
  }
}

/** Whether a line of rules text holds only keywords and costs, such as "Flying, trample" or "Equip {2}". */
function keywordLine(line: string, card: CardRecord): boolean {
  const words = line
    .replace(/\{[^}]+\}/g, '')
    .split(/,\s*|;\s*/)
    .map((w) => w.trim().toLowerCase());
  return words.every((w) => card.keywords.some((k) => w === k.toLowerCase()));
}

/** Keywords that change nothing against an empty board, or that the game plays. */
const PLAYED_KEYWORDS = new Set(
  (
    'flying,reach,vigilance,first strike,deathtouch,lifelink,trample,menace,haste,defender,' +
    'hexproof,shroud,indestructible,ward,flash,fear,intimidate,shadow,skulk,horsemanship'
  ).split(','),
);

/** One card as the game plays it. */
export function goldfishCard(card: CardRecord, copies: number): GoldfishCard {
  const land = isLandCard(card);
  const face = card.faces?.[0];
  const typeLine = card.typeLine.split('//')[0]!;
  const creature = /\bCreature\b/.test(typeLine);
  const permanent = !/\b(Instant|Sorcery)\b/.test(typeLine);
  const cost = parseCost(
    (card.layout === 'normal' ? card.manaCost : face?.manaCost) ?? card.manaCost ?? '',
  );
  const front = (card.text.split(/\n\/\/\n/)[0] ?? '').replace(/\([^)]*\)/g, '');
  const maker = manaMaker(card);
  const labels = cardLabelsOf(card).filter((l) => !l.face);
  const once: GoldfishEffect = {};
  const each: GoldfishEffect = {};
  const played = new Set<number>();
  const missed = new Set<number>();
  for (const l of labels) {
    let done = false;
    if (onEnter(l, permanent)) done = addEffect(once, l, card, labels);
    else if (permanent && eachTurn(l)) done = addEffect(each, l, card, labels);
    else if (l.label === 'ramp' && l.kind === 'mana') done = l.repeatable && !!maker;
    else if (l.label === 'fetch') done = true;
    (done ? played : missed).add(l.ability);
  }
  const lines = front.split('\n').filter((x) => x.trim());
  const other = lines.filter((x) => !keywordLine(x.trim(), card)).length;
  const keywordsPlayed = card.keywords.every(
    (k) =>
      PLAYED_KEYWORDS.has(k.toLowerCase()) ||
      !lines.some((x) => keywordLine(x.trim(), { ...card, keywords: [k] })),
  );
  const simplified =
    !land &&
    (missed.size > 0 ||
      !cardReadWhole(card).effects ||
      !keywordsPlayed ||
      other > played.size ||
      (card.faces?.length ?? 0) > 1);
  const does = creature || played.size > 0;
  const mana = land || maker?.kind === 'permanent' ? tapMana(card) : [];
  const out: GoldfishCard = {
    id: card.id,
    name: card.name,
    copies,
    land,
    basic: /^Basic\b/.test(card.typeLine),
    cost,
    mv: cost.pips.length + cost.generic,
    permanent,
    creature,
    power: creature ? numberOf(card.power ?? face?.power) : 0,
    haste: card.keywords.includes('Haste') && HASTE.test(front),
    defender: card.keywords.includes('Defender'),
    mana,
    // "Unless" and "you may pay" lands enter untapped here: the kinder reading.
    tapped: !!card.entersTapped && !/\bunless\b|you may (?:pay|reveal)/i.test(front),
    fetches: maker?.kind === 'fetch' ? maker.mask : 0,
    simplified,
    blank: !land && !does,
  };
  if (Object.keys(once).length) out.once = once;
  if (Object.keys(each).length) out.each = each;
  return out;
}

export interface GoldfishList {
  size: DeckSize;
  /** Every card but the commanders, basic lands included. */
  cards: readonly { card: CardRecord; qty: number }[];
  commanders?: readonly CardRecord[];
}

export function goldfishDeck(list: GoldfishList): GoldfishDeck {
  const cards = list.cards.filter((c) => c.qty > 0).map((c) => goldfishCard(c.card, c.qty));
  // The same deck listed in another order is the same deck, and plays the same games.
  cards.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const command = (list.commanders ?? []).map((c) => cards.push(goldfishCard(c, 1)) - 1);
  const spells = cards.filter((c) => !c.land);
  const copies = spells.reduce((n, c) => n + c.copies, 0) || 1;
  const share = (of: (c: GoldfishCard) => boolean) =>
    spells.reduce((n, c) => n + (of(c) ? c.copies : 0), 0) / copies;
  return {
    cards,
    command,
    size: cards.reduce((n, c) => n + c.copies, 0),
    freeMulligans: list.size === 100 ? 1 : 0,
    simplified: share((c) => c.simplified),
    blank: share((c) => c.blank),
  };
}

// ---------------------------------------------------------------- the game

/** Something on the battlefield. `card` is an index into the deck, or -1 for a token. */
export interface Permanent {
  card: number;
  tapped: boolean;
  /** The turn it came in: a creature waits a turn to attack or tap for mana, unless it has haste. */
  since: number;
  power: number;
  creature: boolean;
  haste: boolean;
  defender: boolean;
  mana: readonly number[];
  /** Treasure: gone once its mana is used. */
  spends: boolean;
}

/** A choice the player must make before anything else. */
export type Owed =
  | { kind: 'bottom' | 'discard'; count: number }
  /** Down to seven cards at the end of the turn; the next turn starts after it. */
  | { kind: 'cleanup'; count: number }
  | { kind: 'find'; count: number; to: 'battlefield' | 'hand'; tapped: boolean; mask: number };

export interface GoldfishState {
  phase: 'opening' | 'main' | 'over';
  turn: number;
  onDraw: boolean;
  /** Cards left, the top one last; indexes into the deck's cards. */
  library: readonly number[];
  hand: readonly number[];
  command: readonly number[];
  battlefield: readonly Permanent[];
  graveyard: readonly number[];
  owed: readonly Owed[];
  mulligans: number;
  landPlayed: boolean;
  attacked: boolean;
  /** Damage dealt to the empty chair so far. */
  damage: number;
  manaSpent: number;
  /** The random number generator's state. */
  random: number;
}

export type GoldfishAction =
  | { type: 'keep' | 'mulligan' | 'attack' | 'end' }
  /** `card` is an index into the deck's cards. */
  | { type: 'land' | 'cast' | 'bottom' | 'discard'; card: number }
  /** Pick a land out of the library; -1 finds none. */
  | { type: 'find'; card: number };

/** One Mulberry32 step: the next generator state and a number from 0 up to 1. */
function step(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

function shuffled(cards: readonly number[], random: number): [number[], number] {
  const out = [...cards];
  let state = random;
  for (let i = out.length - 1; i > 0; i--) {
    const [next, roll] = step(state);
    state = next;
    const j = Math.floor(roll * (i + 1));
    const x = out[i]!;
    out[i] = out[j]!;
    out[j] = x;
  }
  return [out, state];
}

const without = (list: readonly number[], card: number): number[] => {
  const at = list.indexOf(card);
  return at < 0 ? [...list] : [...list.slice(0, at), ...list.slice(at + 1)];
};

function dealt(deck: GoldfishDeck, base: GoldfishState): GoldfishState {
  const all: number[] = [];
  deck.cards.forEach((c, i) => {
    if (!deck.command.includes(i)) for (let n = 0; n < c.copies; n++) all.push(i);
  });
  const [library, random] = shuffled(all, base.random);
  const hand = library.splice(-Math.min(7, library.length));
  return { ...base, library, hand, random };
}

/** A new game, seven cards in hand and the choice to keep them open. */
export function newGame(deck: GoldfishDeck, seed: number, onDraw = false): GoldfishState {
  return dealt(deck, {
    phase: 'opening',
    turn: 0,
    onDraw,
    library: [],
    hand: [],
    command: deck.command,
    battlefield: [],
    graveyard: [],
    owed: [],
    mulligans: 0,
    landPlayed: false,
    attacked: false,
    damage: 0,
    manaSpent: 0,
    random: seed >>> 0,
  });
}

/** Whether a permanent can tap this turn. */
const ready = (p: Permanent, turn: number): boolean =>
  !p.tapped && (!p.creature || p.haste || p.since < turn);

const bitCount = (mask: number): number => {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
};

interface Unit {
  mask: number;
  /** Index of the permanent on the battlefield. */
  from: number;
  /** What is worth keeping: more colors, a creature that could attack, a Treasure. */
  worth: number;
}

function manaUnits(s: GoldfishState): Unit[] {
  const out: Unit[] = [];
  s.battlefield.forEach((p, from) => {
    if (p.mana.length === 0 || !ready(p, s.turn)) return;
    const worth = (p.spends ? 200 : 0) + (p.creature ? 20 + p.power : 0);
    for (const mask of p.mana) out.push({ mask, from, worth: worth + bitCount(mask) });
  });
  return out.sort((a, b) => a.worth - b.worth);
}

/**
 * The permanents to tap for a cost, or undefined when it cannot be paid. The
 * colored pips are matched to units so that one pip never blocks another when
 * some assignment pays them all; the rest is paid with the least useful mana.
 */
function payment(cost: ManaCost, units: readonly Unit[]): number[] | undefined {
  const total = cost.pips.length + cost.generic + cost.x;
  if (units.length < total) return undefined;
  const paidBy: number[] = new Array<number>(units.length).fill(-1);
  const assign = (pip: number, tried: boolean[]): boolean => {
    for (let u = 0; u < units.length; u++) {
      if (tried[u] || !(units[u]!.mask & cost.pips[pip]!)) continue;
      tried[u] = true;
      if (paidBy[u] === -1 || assign(paidBy[u]!, tried)) {
        paidBy[u] = pip;
        return true;
      }
    }
    return false;
  };
  for (let pip = 0; pip < cost.pips.length; pip++) if (!assign(pip, [])) return undefined;
  const used = new Set<number>();
  units.forEach((u, i) => {
    if (paidBy[i] !== -1) used.add(u.from);
  });
  let generic = cost.generic + cost.x;
  // The second mana of a source already tapped is free to use.
  for (let i = 0; i < units.length && generic > 0; i++)
    if (paidBy[i] === -1 && used.has(units[i]!.from)) generic--;
  for (let i = 0; i < units.length && generic > 0; i++) {
    if (paidBy[i] !== -1 || used.has(units[i]!.from)) continue;
    used.add(units[i]!.from);
    for (let j = i; j < units.length && generic > 0; j++)
      if (paidBy[j] === -1 && units[j]!.from === units[i]!.from) generic--;
  }
  return generic > 0 ? undefined : [...used];
}

/** Whether a card in hand or the command zone can be cast now; X is at least 1. */
export function canCast(deck: GoldfishDeck, s: GoldfishState, card: number): boolean {
  const c = deck.cards[card]!;
  return !c.land && payment(c.cost, manaUnits(s)) !== undefined;
}

/** Whether a mulligan would still leave a card in hand. */
const canMulligan = (deck: GoldfishDeck, s: GoldfishState): boolean =>
  s.hand.length + deck.freeMulligans > s.mulligans + 1;

/** Everything the player may do now. */
export function legalActions(deck: GoldfishDeck, s: GoldfishState): GoldfishAction[] {
  if (s.phase === 'over') return [];
  const owed = s.owed[0];
  if (owed) {
    if (owed.kind === 'find') {
      const found = [...new Set(s.library)].filter((i) => canFind(deck.cards[i]!, owed.mask));
      return [
        ...found.sort((a, b) => a - b).map((card) => ({ type: 'find' as const, card })),
        { type: 'find', card: -1 },
      ];
    }
    const type = owed.kind === 'bottom' ? 'bottom' : 'discard';
    return [...new Set(s.hand)].map((card) => ({ type, card }));
  }
  if (s.phase === 'opening')
    return canMulligan(deck, s) ? [{ type: 'keep' }, { type: 'mulligan' }] : [{ type: 'keep' }];
  const out: GoldfishAction[] = [];
  const hand = [...new Set(s.hand)];
  if (!s.landPlayed)
    for (const card of hand) if (deck.cards[card]!.land) out.push({ type: 'land', card });
  const units = manaUnits(s);
  for (const card of [...hand, ...s.command]) {
    const c = deck.cards[card]!;
    if (!c.land && payment(c.cost, units)) out.push({ type: 'cast', card });
  }
  if (!s.attacked && s.battlefield.some((p) => canAttack(p, s.turn))) out.push({ type: 'attack' });
  out.push({ type: 'end' });
  return out;
}

const canAttack = (p: Permanent, turn: number): boolean =>
  p.creature && !p.defender && p.power > 0 && ready(p, turn);

const canFind = (c: GoldfishCard, mask: number): boolean =>
  c.basic && c.land && c.mana.some((m) => m & mask);

function enters(c: GoldfishCard, card: number, turn: number, tapped = c.tapped): Permanent {
  return {
    card,
    tapped,
    since: turn,
    power: c.power,
    creature: c.creature,
    haste: c.haste,
    defender: c.defender,
    mana: c.mana,
    spends: false,
  };
}

const TREASURE: readonly number[] = [ANY_COLOR];

function drawCards(s: GoldfishState, count: number): GoldfishState {
  const n = Math.min(count, s.library.length);
  if (n <= 0) return s;
  const at = s.library.length - n;
  return { ...s, library: s.library.slice(0, at), hand: [...s.hand, ...s.library.slice(at)] };
}

function resolve(s: GoldfishState, e: GoldfishEffect): GoldfishState {
  let out = e.draw ? drawCards(s, e.draw) : s;
  const owed: Owed[] = [];
  const mask = e.finds ?? ANY_COLOR;
  if (e.lands)
    owed.push({ kind: 'find', count: e.lands, to: 'battlefield', tapped: !!e.landsTapped, mask });
  if (e.landsToHand)
    owed.push({ kind: 'find', count: e.landsToHand, to: 'hand', tapped: false, mask });
  if (e.discard) owed.push({ kind: 'discard', count: e.discard });
  if (owed.length) out = settle({ ...out, owed: [...out.owed, ...owed] });
  const made: Permanent[] = [];
  for (let i = 0; i < (e.treasures ?? 0); i++)
    made.push({
      card: -1,
      tapped: false,
      since: s.turn,
      power: 0,
      creature: false,
      haste: false,
      defender: false,
      mana: TREASURE,
      spends: true,
    });
  for (let i = 0; i < (e.tokens?.count ?? 0); i++)
    made.push({
      card: -1,
      tapped: false,
      since: s.turn,
      power: e.tokens!.power,
      creature: true,
      haste: e.tokens!.haste,
      defender: false,
      mana: [],
      spends: false,
    });
  return made.length ? { ...out, battlefield: [...out.battlefield, ...made] } : out;
}

/** Drops choices that ask for nothing more. */
function settle(s: GoldfishState): GoldfishState {
  const owed = s.owed.filter((o) => o.count > 0 && (o.kind === 'find' || s.hand.length > 0));
  return owed.length === s.owed.length ? s : { ...s, owed };
}

/** One choice of the first owed kind is made. */
function choose(s: GoldfishState): GoldfishState {
  const [first, ...rest] = s.owed;
  return settle({ ...s, owed: [{ ...first!, count: first!.count - 1 }, ...rest] });
}

function startTurn(deck: GoldfishDeck, s: GoldfishState): GoldfishState {
  const turn = s.turn + 1;
  let out: GoldfishState = {
    ...s,
    phase: 'main',
    turn,
    landPlayed: false,
    attacked: false,
    battlefield: s.battlefield.map((p) => (p.tapped ? { ...p, tapped: false } : p)),
  };
  for (const p of s.battlefield) {
    const each = p.card >= 0 ? deck.cards[p.card]!.each : undefined;
    if (each) out = resolve(out, each);
  }
  return turn > 1 || s.onDraw ? drawCards(out, 1) : out;
}

/** The next turn, or the end of the game: drawing from an empty library loses it. */
function nextTurn(deck: GoldfishDeck, s: GoldfishState): GoldfishState {
  return s.library.length === 0 ? { ...s, phase: 'over' } : startTurn(deck, s);
}

/**
 * The state after an action. The action must be one of `legalActions`; one
 * that is not leaves the state as it was.
 */
export function applyAction(
  deck: GoldfishDeck,
  s: GoldfishState,
  a: GoldfishAction,
): GoldfishState {
  if (s.phase === 'over') return s;
  const owed = s.owed[0];
  switch (a.type) {
    case 'mulligan': {
      if (s.phase !== 'opening' || owed || !canMulligan(deck, s)) return s;
      return dealt(deck, { ...s, mulligans: s.mulligans + 1 });
    }
    case 'keep': {
      if (s.phase !== 'opening' || owed) return s;
      const count = Math.min(s.hand.length, Math.max(0, s.mulligans - deck.freeMulligans));
      if (count === 0) return startTurn(deck, s);
      return { ...s, owed: [{ kind: 'bottom', count }] };
    }
    case 'bottom': {
      if (owed?.kind !== 'bottom' || !s.hand.includes(a.card)) return s;
      const out = choose({
        ...s,
        hand: without(s.hand, a.card),
        library: [a.card, ...s.library],
      });
      return out.owed.length ? out : startTurn(deck, out);
    }
    case 'discard': {
      if (owed?.kind !== 'discard' && owed?.kind !== 'cleanup') return s;
      if (!s.hand.includes(a.card)) return s;
      const out = choose({
        ...s,
        hand: without(s.hand, a.card),
        graveyard: [...s.graveyard, a.card],
      });
      return owed.kind === 'cleanup' && !out.owed.length ? nextTurn(deck, out) : out;
    }
    case 'find': {
      if (owed?.kind !== 'find') return s;
      const c = deck.cards[a.card];
      if (a.card === -1) return settle({ ...s, owed: s.owed.slice(1) });
      if (!c || !s.library.includes(a.card) || !canFind(c, owed.mask)) return s;
      const [library, random] = shuffled(without(s.library, a.card), s.random);
      const out = choose({ ...s, library, random });
      return owed.to === 'hand'
        ? { ...out, hand: [...out.hand, a.card] }
        : {
            ...out,
            battlefield: [...out.battlefield, enters(c, a.card, s.turn, owed.tapped || c.tapped)],
          };
    }
    case 'land': {
      const c = deck.cards[a.card];
      if (s.phase !== 'main' || owed || s.landPlayed || !c?.land || !s.hand.includes(a.card))
        return s;
      const out = { ...s, landPlayed: true, hand: without(s.hand, a.card) };
      if (c.fetches)
        return {
          ...out,
          graveyard: [...s.graveyard, a.card],
          owed: [{ kind: 'find', count: 1, to: 'battlefield', tapped: true, mask: c.fetches }],
        };
      return { ...out, battlefield: [...s.battlefield, enters(c, a.card, s.turn)] };
    }
    case 'cast': {
      const c = deck.cards[a.card];
      const fromCommand = s.command.includes(a.card);
      if (s.phase !== 'main' || owed || !c || c.land) return s;
      if (!fromCommand && !s.hand.includes(a.card)) return s;
      const taps = payment(c.cost, manaUnits(s));
      if (!taps) return s;
      let out: GoldfishState = {
        ...s,
        manaSpent: s.manaSpent + c.mv + c.cost.x,
        hand: fromCommand ? s.hand : without(s.hand, a.card),
        command: fromCommand ? without(s.command, a.card) : s.command,
        battlefield: s.battlefield.flatMap((p, i) =>
          taps.includes(i) ? (p.spends ? [] : [{ ...p, tapped: true }]) : [p],
        ),
      };
      out = c.permanent
        ? { ...out, battlefield: [...out.battlefield, enters(c, a.card, s.turn)] }
        : { ...out, graveyard: [...out.graveyard, a.card] };
      return c.once ? resolve(out, c.once) : out;
    }
    case 'attack': {
      if (s.phase !== 'main' || owed || s.attacked) return s;
      let damage = 0;
      const battlefield = s.battlefield.map((p) => {
        if (!canAttack(p, s.turn)) return p;
        damage += p.power;
        return { ...p, tapped: true };
      });
      return { ...s, battlefield, attacked: true, damage: s.damage + damage };
    }
    case 'end': {
      if (s.phase !== 'main' || owed) return s;
      if (s.hand.length > 7) return { ...s, owed: [{ kind: 'cleanup', count: s.hand.length - 7 }] };
      return nextTurn(deck, s);
    }
  }
}

// ---------------------------------------------------------------- the player

/** Whether the automatic player keeps a hand: from two to five lands, or any hand once down to five cards. */
export function keepsHand(deck: GoldfishDeck, s: GoldfishState): boolean {
  if (s.mulligans - deck.freeMulligans >= 2 || !canMulligan(deck, s)) return true;
  const lands = s.hand.filter((i) => deck.cards[i]!.land).length;
  return lands >= 2 && lands <= 5;
}

/** Colors the cards in hand still need that no permanent makes: pips no source pays. */
function missingColors(deck: GoldfishDeck, s: GoldfishState): number {
  let have = 0;
  for (const p of s.battlefield) for (const m of p.mana) have |= m;
  let miss = 0;
  for (const i of [...s.hand, ...s.command])
    for (const pip of deck.cards[i]!.cost.pips) if (!(pip & have)) miss |= pip;
  return miss;
}

/** The card a player gives up first: lands past the fourth, then the costliest spell. */
function worstCard(deck: GoldfishDeck, s: GoldfishState): number {
  const lands =
    s.hand.filter((i) => deck.cards[i]!.land).length +
    s.battlefield.filter((p) => p.card >= 0 && deck.cards[p.card]!.land).length;
  let worst = s.hand[0]!;
  let score = -Infinity;
  for (const i of s.hand) {
    const c = deck.cards[i]!;
    const v = c.land ? (lands > 4 ? 20 + lands : -1) : c.mv;
    if (v > score) {
      worst = i;
      score = v;
    }
  }
  return worst;
}

/**
 * The automatic player's next action: keep a hand of two to five lands, play
 * the land that brings a missing color or is needed untapped, cast mana
 * sources first in the early turns and then the most expensive spell it can,
 * and attack with everything.
 */
export function autoAction(deck: GoldfishDeck, s: GoldfishState): GoldfishAction {
  const owed = s.owed[0];
  if (owed?.kind === 'find') {
    const miss = missingColors(deck, s);
    let pick = -1;
    let score = -1;
    const seen = new Set<number>();
    for (const i of s.library) {
      if (seen.has(i)) continue;
      seen.add(i);
      const c = deck.cards[i]!;
      if (!canFind(c, owed.mask)) continue;
      const v = c.mana.some((m) => m & miss) ? 1 : 0;
      if (v > score || (v === score && i < pick)) {
        pick = i;
        score = v;
      }
    }
    return { type: 'find', card: pick };
  }
  if (owed)
    return { type: owed.kind === 'bottom' ? 'bottom' : 'discard', card: worstCard(deck, s) };
  if (s.phase === 'opening') return { type: keepsHand(deck, s) ? 'keep' : 'mulligan' };
  if (!s.landPlayed) {
    const miss = missingColors(deck, s);
    const next = s.battlefield.reduce((n, p) => n + (p.creature ? 0 : p.mana.length), 0) + 1;
    // Mana short of a spell that an untapped land would pay for this turn.
    const wantsUntapped = s.hand.some((i) => !deck.cards[i]!.land && deck.cards[i]!.mv === next);
    let pick = -1;
    let score = -Infinity;
    for (const i of s.hand) {
      const c = deck.cards[i]!;
      if (!c.land) continue;
      const makes = c.fetches || c.mana.reduce((a, b) => a | b, 0);
      const slow = c.tapped || c.fetches > 0;
      const v = (makes & miss ? 4 : 0) + (slow === wantsUntapped ? 0 : 2) + c.mana.length;
      if (v > score) {
        pick = i;
        score = v;
      }
    }
    if (pick >= 0) return { type: 'land', card: pick };
  }
  const units = manaUnits(s);
  if (units.length > 0) {
    let pick = -1;
    let score = -1;
    const look = (i: number) => {
      const c = deck.cards[i]!;
      if (c.land || c.mv + c.cost.x > units.length) return;
      const ramps = s.turn <= 4 && (c.mana.length > 0 || !!c.once?.lands);
      const v = c.mv + (ramps ? 20 : 0);
      if (v > score && payment(c.cost, units)) {
        pick = i;
        score = v;
      }
    };
    s.hand.forEach(look);
    s.command.forEach(look);
    if (pick >= 0) return { type: 'cast', card: pick };
  }
  if (!s.attacked && s.battlefield.some((p) => canAttack(p, s.turn))) return { type: 'attack' };
  return { type: 'end' };
}

// ---------------------------------------------------------------- many games

export interface GoldfishReport {
  games: number;
  turns: number;
  /** Share of opening sevens with fewer than two or more than five lands. */
  badHands: number;
  /** Cards given up to mulligans, on average. */
  mulligans: number;
  /** Lands in play at the end of each turn, on average. */
  lands: number[];
  /** Mana spent by the end of each turn, on average. */
  mana: number[];
  /** Damage dealt by the end of each turn, on average. */
  damage: number[];
  /** Share of games with no spell cast by the end of turn 4. */
  slowStarts: number;
  /** Spells in hand at the end that the mana in play could not pay for, on average. */
  stuck: number;
  /** Of those, the ones with mana enough but not the colors. */
  stuckOnColor: number;
  /** Lands left in hand at the end, on average. */
  spareLands: number;
  /** For each card (by id): how often it ended a game in hand for want of its colors, per game it was drawn. */
  colorStuck: Map<string, number>;
  simplified: number;
  blank: number;
}

/** Plays seeded games with the automatic player, half of them on the draw. */
export function playGames(
  deck: GoldfishDeck,
  { games, turns, seed = 1 }: { games: number; turns: number; seed?: number },
): GoldfishReport {
  const zeros = () => new Array<number>(turns).fill(0);
  const lands = zeros();
  const mana = zeros();
  const damage = zeros();
  const drawn = new Array<number>(deck.cards.length).fill(0);
  const stuckOn = new Array<number>(deck.cards.length).fill(0);
  let badHands = 0;
  let mulligans = 0;
  let slowStarts = 0;
  let stuck = 0;
  let stuckOnColor = 0;
  let spareLands = 0;
  for (let g = 0; g < games; g++) {
    let s = newGame(deck, Math.imul(seed + g, 0x9e3779b1) >>> 0, g % 2 === 1);
    const first = s.hand.filter((i) => deck.cards[i]!.land).length;
    if (first < 2 || first > 5) badHands++;
    let cast = false;
    for (;;) {
      const a = autoAction(deck, s);
      if (a.type === 'cast' && s.turn <= 4) cast = true;
      if (a.type === 'end') {
        const t = s.turn - 1;
        lands[t]! += s.battlefield.filter((p) => p.card >= 0 && deck.cards[p.card]!.land).length;
        mana[t]! += s.manaSpent;
        damage[t]! += s.damage;
        if (s.turn >= turns || s.library.length === 0) break;
      }
      s = applyAction(deck, s, a);
    }
    mulligans += Math.max(0, s.mulligans - deck.freeMulligans);
    if (!cast) slowStarts++;
    // Everything untapped: what the mana in play could pay for, one card at a time.
    const units = manaUnits({
      ...s,
      turn: s.turn + 1,
      battlefield: s.battlefield.map((p) => ({ ...p, tapped: false })),
    });
    const seen = new Set<number>([...s.hand, ...s.graveyard]);
    for (const p of s.battlefield) if (p.card >= 0) seen.add(p.card);
    for (const i of seen) drawn[i]!++;
    const counted = new Set<number>();
    for (const i of s.hand) {
      const c = deck.cards[i]!;
      if (c.land) {
        spareLands++;
        continue;
      }
      if (payment(c.cost, units)) continue;
      stuck++;
      if (units.length < c.mv + c.cost.x) continue;
      stuckOnColor++;
      if (!counted.has(i)) {
        counted.add(i);
        stuckOn[i]!++;
      }
    }
  }
  const per = (n: number) => n / Math.max(1, games);
  return {
    games,
    turns,
    badHands: per(badHands),
    mulligans: per(mulligans),
    lands: lands.map(per),
    mana: mana.map(per),
    damage: damage.map(per),
    slowStarts: per(slowStarts),
    stuck: per(stuck),
    stuckOnColor: per(stuckOnColor),
    spareLands: per(spareLands),
    colorStuck: new Map(
      deck.cards.flatMap((c, i) =>
        stuckOn[i] ? [[c.id, stuckOn[i]! / Math.max(1, drawn[i]!)] as const] : [],
      ),
    ),
    simplified: deck.simplified,
    blank: deck.blank,
  };
}
