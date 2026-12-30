// Part A of the judge (docs/judge.md): checks that give a reason. Each finding
// names what is wrong in one line that holds a number, and the cards involved.
//
// The limits come from draw odds and from what real decks do (config/judge.json,
// fitted on the design half of the reference decks), never from the builder's
// land rules, role targets, or need thresholds. Two checks still read cards
// through the project's own readers, so they share those readers' mistakes:
// `needs` asks the card needs reader what a card depends on and what the other
// cards supply, and `few-answers` and the goldfish trust the labeller.

import {
  builderNeeds,
  cardSupply,
  deckSupply,
  needMet,
  pluralOf,
  refSupplies,
  type DeckSupply,
  type NeedRef,
} from '../card-needs.ts';
import type { BulkBrewConfig } from '../config.ts';
import type { CardIndex } from '../pack.ts';
import { cardLabelsOf } from '../reading.ts';
import { commanderCopies } from '../matchers.ts';
import { COLORS, type CardRecord, type Color, type Deck, type DeckSize } from '../types.ts';
import { sizeName, type CheckId, type JudgeConfig } from './config.ts';
import { goldfishDeck, playGames, type GoldfishReport } from './goldfish.ts';
import {
  castCosts,
  costTotal,
  isLandCard,
  isSpellLand,
  MANA_BITS,
  manaMaker,
  parseCost,
} from './mana.ts';
import { cardsSeen, drawChance, pipOdds, type SourceGroup } from './odds.ts';

export interface JudgeDeck {
  size: DeckSize;
  /** Every card but the commanders, basic lands included. */
  cards: { card: CardRecord; qty: number }[];
  /** The commander, or both partners; empty when a Commander deck has none yet. */
  commanders?: CardRecord[];
}

/**
 * illegal: the deck may not be played. serious: it often cannot play its cards.
 * weak: it works, with cards that do little in it.
 */
export type Severity = 'illegal' | 'serious' | 'weak';

export interface Finding {
  id: CheckId;
  severity: Severity;
  /**
   * One plain sentence or two for the person who owns the deck, with a number that says how much.
   * Cards are named by their front face, so an app can link the names of `cards`.
   */
  reason: string;
  /** Oracle ids of the cards it is about; empty when it is about the whole deck. */
  cards: string[];
}

/** A saved deck as the judge reads it: basics as cards, the commander apart. */
export function judgeDeckOf(deck: Deck, index: CardIndex, config: BulkBrewConfig): JudgeDeck {
  const cards: JudgeDeck['cards'] = [];
  for (const c of deck.cards) {
    const card = index.get(c.cardId);
    if (card && c.cardId !== deck.commander) cards.push({ card, qty: c.qty });
  }
  for (const color of COLORS) {
    const qty = deck.basics[color] ?? 0;
    const card = qty > 0 ? index.find(config.landRules.basics.names[color]) : undefined;
    if (card) cards.push({ card, qty });
  }
  const commander = deck.commander ? index.get(deck.commander) : undefined;
  return { size: deck.size, cards, commanders: commander ? [commander] : [] };
}

const percent = (p: number): string => `${Math.round(p * 100)}%`;
const nameOf = (card: CardRecord): string => card.name.split(' // ')[0]!;
/** "A", "A and B", "A, B, and C", or the first three "and 4 more". */
const listed = (list: readonly string[]): string => {
  if (list.length > 3) return `${list.slice(0, 3).join(', ')}, and ${list.length - 3} more`;
  if (list.length < 3) return list.join(' and ');
  return `${list[0]}, ${list[1]}, and ${list[2]}`;
};
const names = (cards: readonly CardRecord[]): string => listed(cards.map(nameOf));
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const isBasic = (card: CardRecord): boolean => /^Basic\b/.test(card.typeLine);

interface Context {
  deck: JudgeDeck;
  /** Every card, commanders included. */
  all: { card: CardRecord; qty: number }[];
  config: BulkBrewConfig;
  judge: JudgeConfig;
  goldfish(): GoldfishReport;
}

type Check = (x: Context) => Finding[];

// ---------------------------------------------------------------- legality

const deckSize: Check = ({ deck, all }) => {
  const have = all.reduce((n, c) => n + c.qty, 0);
  if (have === deck.size) return [];
  const reason = `The deck has ${plural(have, 'card')}, and a ${deck.size}-card deck needs exactly ${deck.size}.`;
  return [{ id: 'deck-size', severity: 'illegal', reason, cards: [] }];
};

const copies: Check = ({ deck, all, judge }) => {
  const limit = judge.maxCopies[sizeName(deck.size)];
  if (limit === null) return [];
  const count = new Map<CardRecord, number>();
  for (const { card, qty } of all) count.set(card, (count.get(card) ?? 0) + qty);
  return [...count].flatMap(([card, qty]): Finding[] => {
    const own = commanderCopies(card);
    if (isBasic(card) || qty <= Math.max(limit, own)) return [];
    const reason = `${qty} copies of ${card.name}, where a ${deck.size}-card deck may hold ${Math.max(limit, own)}.`;
    return [{ id: 'copies', severity: 'illegal', reason, cards: [card.id] }];
  });
};

const banned: Check = ({ deck, all }) => {
  const out = all
    .filter(({ card }) =>
      deck.size === 100
        ? card.commanderLegality !== undefined || card.unset
        : card.unset || /playing for ante/i.test(card.text),
    )
    .map((c) => c.card);
  if (!out.length) return [];
  const where = deck.size === 100 ? 'in Commander' : 'in a regular game';
  const reason = `${plural(out.length, 'card is', 'cards are')} not allowed ${where}: ${names(out)}.`;
  return [{ id: 'banned', severity: 'illegal', reason, cards: out.map((c) => c.id) }];
};

const identity: Check = ({ deck }) => {
  const commanders = deck.commanders ?? [];
  if (deck.size !== 100 || !commanders.length) return [];
  const own = new Set(commanders.flatMap((c) => c.identity));
  const out = deck.cards.map((c) => c.card).filter((c) => c.identity.some((i) => !own.has(i)));
  if (!out.length) return [];
  const reason = `${plural(out.length, 'card is', 'cards are')} outside the commander's colors: ${names(out)}.`;
  return [{ id: 'identity', severity: 'illegal', reason, cards: out.map((c) => c.id) }];
};

// ---------------------------------------------------------------- lands

export interface LandCount {
  lands: number;
  /** Average mana value of the spells. */
  averageMv: number;
  /** Rocks, mana creatures, and land ramp cheap enough to help early. */
  sources: number;
}

/** What the land line is read from. The commander is a spell the deck always has. */
export function countLands(
  cards: readonly { card: CardRecord; qty: number }[],
  rules: Pick<JudgeConfig['lands'], 'maxMv' | 'sourceMaxMv' | 'spellLand'>,
): LandCount {
  let lands = 0;
  let spells = 0;
  let mv = 0;
  let sources = 0;
  for (const { card, qty } of cards) {
    if (isLandCard(card)) {
      lands += qty;
      continue;
    }
    if (isSpellLand(card)) lands += qty * rules.spellLand;
    spells += qty;
    mv += Math.min(card.mv, rules.maxMv) * qty;
    const kind = manaMaker(card)?.kind;
    if (card.mv <= rules.sourceMaxMv && (kind === 'permanent' || kind === 'landRamp'))
      sources += qty;
  }
  return { lands, averageMv: spells ? mv / spells : 0, sources };
}

/** Lands a real deck of this size, average mana value, and mana sources would run. */
export function usualLands(size: DeckSize, count: LandCount, judge: JudgeConfig): number {
  const line = judge.lands[sizeName(size)];
  return line.base + line.perMv * count.averageMv - line.perSource * count.sources;
}

function landContext({ deck, all, judge }: Context) {
  const count = countLands(all, judge.lands);
  const usual = usualLands(deck.size, count, judge);
  return { count, usual, off: count.lands - usual, line: judge.lands[sizeName(deck.size)] };
}

/** One finding for too few lands, under the check that asked. */
function shortOfLands(x: Context, id: CheckId): Finding[] {
  const { count, usual } = landContext(x);
  const reason =
    `${plural(Math.round(count.lands), 'land')} is low: real decks with costs like these run about ` +
    `${Math.round(usual)}. You will often be short of mana.`;
  return [{ id, severity: 'serious', reason, cards: [] }];
}

function floodedWithLands(x: Context, id: CheckId): Finding[] {
  const { count, usual } = landContext(x);
  const reason =
    `${plural(Math.round(count.lands), 'land')} is a lot: real decks with costs like these run about ` +
    `${Math.round(usual)}. You will often draw a land when you want a spell.`;
  return [{ id, severity: 'serious', reason, cards: [] }];
}

const fewLands: Check = (x) => {
  const { off, line } = landContext(x);
  return off < -line.under ? shortOfLands(x, 'few-lands') : [];
};

const manyLands: Check = (x) => {
  const { off, line } = landContext(x);
  return off > line.over ? floodedWithLands(x, 'many-lands') : [];
};

/** Real decks at 60 and 100 differ too much to call three lands wrong; a quarter of them is. */
const farTooFewLands: Check = (x) => {
  const { off, line } = landContext(x);
  return off < -line.broken ? shortOfLands(x, 'far-too-few-lands') : [];
};

const farTooManyLands: Check = (x) => {
  const { off, line } = landContext(x);
  return off > line.broken ? floodedWithLands(x, 'far-too-many-lands') : [];
};

// ---------------------------------------------------------------- colors

/** Colors of mana the deck's own basic land types give: what a fetch land or land ramp can find. */
function fetchable(all: Context['all']): number {
  let mask = 0;
  for (const { card } of all)
    if (isLandCard(card) && /\b(Plains|Island|Swamp|Mountain|Forest)\b/.test(card.typeLine))
      mask |= manaMaker(card)?.mask ?? 0;
  return mask;
}

/**
 * For each spell with colored mana in its cost: the chance that its colors are
 * there a few turns after its mana value, once the mana is. Every land counts,
 * and mana sources that cost less than the spell; a source of several colors
 * pays one pip. A card with several faces is read by the easiest.
 */
export function colorOdds(
  deck: JudgeDeck,
  judge: JudgeConfig,
): { card: CardRecord; qty: number; chance: number }[] {
  const all = [...deck.cards, ...(deck.commanders ?? []).map((card) => ({ card, qty: 1 }))];
  const found = fetchable(all);
  const sources = all.flatMap(({ card, qty }) => {
    const m = manaMaker(card);
    if (!m) return [];
    const mask = m.kind === 'fetch' || m.kind === 'landRamp' ? m.mask & found : m.mask;
    return [{ card, qty, mask, mv: isLandCard(card) ? -1 : card.mv }];
  });
  const memo = new Map<string, number>();
  const out: { card: CardRecord; qty: number; chance: number }[] = [];
  for (const { card, qty } of all) {
    if (isLandCard(card)) continue;
    let best = 0;
    for (const cost of castCosts(card)) {
      if (!cost.pips.length) {
        best = 1;
        break;
      }
      const mana = Math.max(1, costTotal(cost));
      const groups = new Map<number, number>();
      for (const s of sources)
        if (s.card !== card && s.mv < mana) groups.set(s.mask, (groups.get(s.mask) ?? 0) + s.qty);
      const list: SourceGroup[] = [...groups].map(([mask, n]) => ({ mask, copies: n }));
      const key = `${mana}|${cost.pips.join()}|${list.map((g) => `${g.mask}:${g.copies}`).join()}`;
      let chance = memo.get(key);
      if (chance === undefined) {
        const seen = cardsSeen(mana + judge.colors.turnsLate, deck.size, deck.size === 100);
        chance = pipOdds(deck.size, list, cost.pips, Math.min(mana, 8), seen).colors;
        memo.set(key, chance);
      }
      best = Math.max(best, chance);
    }
    out.push({ card, qty, chance: best });
  }
  return out;
}

const colors: Check = ({ deck, judge }) => {
  const size = sizeName(deck.size);
  const odds = colorOdds(deck, judge).sort((a, b) => a.chance - b.chance);
  const late = odds.filter((c) => c.chance < judge.colors.minChance[size]);
  if (late.length) {
    const one = late.length === 1;
    const what = one
      ? `${nameOf(late[0]!.card)} is hard to cast`
      : `${late.length} cards are hard to cast: ${names(late.map((c) => c.card))}`;
    const chance = late[0]!.chance;
    const often = chance < 0.05 ? 'almost no games' : `only about ${percent(chance)} of games`;
    const reason =
      `${what}. The deck has the colors for ${one ? 'it' : 'the first'} in ${often}, ` +
      'even with time to spare.';
    return [{ id: 'colors', severity: 'serious', reason, cards: late.map((c) => c.card.id) }];
  }
  // No single card is hopeless, but too many wait at once.
  const spells = odds.reduce((n, c) => n + c.qty, 0);
  const lack = odds.reduce((n, c) => n + c.qty * (1 - c.chance), 0) / Math.max(1, spells);
  if (lack <= judge.colors.maxLack[size]) return [];
  const worst = odds.filter((c) => 1 - c.chance > lack);
  const reason =
    `The lands do not fit the colors of the spells well: about ${percent(lack)} of your spells would ` +
    `wait for a color. The hardest to cast: ${names(worst.map((c) => c.card))}.`;
  return [{ id: 'colors', severity: 'serious', reason, cards: worst.map((c) => c.card.id) }];
};

// ---------------------------------------------------------------- needs

/** Colors the deck's costs and basic lands name, for the supply count. */
function deckColors(all: Context['all']): Color[] {
  const mask = all.reduce((m, { card }) => {
    if (isLandCard(card)) return isBasic(card) ? m | (manaMaker(card)?.mask ?? 0) : m;
    return parseCost(card.manaCost ?? '').pips.reduce((a, b) => a | b, m);
  }, 0);
  return COLORS.filter((c) => mask & MANA_BITS[c]!);
}

const familyOf = (resource: string): string => resource.split(':')[0]!;

const isPermanent = (card: CardRecord): boolean =>
  !/\b(Instant|Sorcery)\b/.test(card.typeLine.split('//')[0]!);

/**
 * Matches an ability that can only point at the tribe the card counts others of: "Target Merfolk
 * creature can't be blocked", on a Merfolk lord, is no use of its own beside the need.
 */
function aimsAtKin(refs: readonly NeedRef[]): RegExp | undefined {
  const kin = refs
    .filter((r) => r.other || r.notSelf)
    .flatMap((r) => r.anyOf)
    .filter((resource) => /^tribe:\w+$/.test(resource))
    .map((resource) => resource.split(':')[1]!);
  return kin.length ? new RegExp(`\\b[Tt]arget (?:${kin.join('|')})\\b`) : undefined;
}

/** A card already in play is not in the hand or library its own ability takes from. */
const ELSEWHERE = /\bfrom your hand\b|\bsearch your library\b/i;

/**
 * Cards in the deck that supply a need, itself left out: Infinity when the
 * deck always has it. A card that can be its own supply (an Elf that counts
 * your Elves) is met, unless the text asks for more than one, for another, or
 * for a spell cast after it.
 */
function supplied(
  ref: NeedRef,
  supply: DeckSupply,
  card: CardRecord,
  x: Context,
  text: string,
): number {
  if (ref.self) return Infinity;
  let best = 0;
  for (const resource of ref.anyOf) {
    const one: NeedRef = { ...ref, anyOf: [resource], self: false };
    const from = new Set(refSupplies(one));
    // The deck's colors, its lands, its format: there or not, whatever is drawn.
    if (!from.size) {
      if (needMet(one, supply, card, x.config)) return Infinity;
      continue;
    }
    let n = 0;
    for (const r of from) n += supply.counts.get(r) ?? 0;
    if (cardSupply(card, x.config, supply.size).some((r) => from.has(r))) {
      const itself =
        !ref.other &&
        !ref.notSelf &&
        (ref.count ?? 1) <= 1 &&
        isPermanent(card) &&
        !(ref.place === 'selection' && ELSEWHERE.test(text));
      if (itself && !resource.startsWith('cast:')) return Infinity;
      n--;
    }
    best = Math.max(best, n);
  }
  return best;
}

const HOLDS_BACK = /^This creature can't (?:attack|block)|\bIf you can't\b/;

/** The keywords a card always has: those on lines of its text that hold nothing else. */
export function standingKeywords(text: string): string[] {
  return text
    .replace(/\([^)]*\)/g, '')
    .split('\n')
    .flatMap((line) => {
      const parts = line.split(/[,;]/).map((part) => part.trim().toLowerCase());
      return parts.every((part) => KEYWORD.test(part)) ? parts : [];
    });
}
const KEYWORD =
  /^(?:flying|first strike|double strike|deathtouch|lifelink|trample|vigilance|haste|reach|menace|hexproof|indestructible|flash|defender|prowess|shroud|fear|intimidate|skulk|shadow|horsemanship|(?:ward|protection|hexproof from|cycling|equip|toxic|\w+walk)\b.*)$/;

/**
 * Power and toughness, with its keywords priced in the same points, above what a
 * plain creature gives for the mana: how good a card is while the rest of its text does nothing.
 */
export function bodyOverPlain(
  card: CardRecord,
  body: JudgeConfig['needs']['body'],
): number | undefined {
  const front = card.faces?.[0];
  const { typeLine, text = '' } = front ?? card;
  const power = Number(front?.power ?? card.power ?? NaN);
  const toughness = Number(front?.toughness ?? card.toughness ?? NaN);
  if (!/\bCreature\b/.test(typeLine) || Number.isNaN(power + toughness)) return undefined;
  const keywords = standingKeywords(text).reduce((sum, k) => sum + (body.keywords[k] ?? 0), 0);
  return power + toughness + keywords - body.base - body.perMv * card.mv;
}

/** Whether a creature is a sound play with nothing to help it: it hits, and it beats a plain one. */
export function soundAlone(card: CardRecord, body: JudgeConfig['needs']['body']): boolean {
  const over = bodyOverPlain(card, body);
  const power = Number(card.faces?.[0]?.power ?? card.power);
  return over !== undefined && over >= body.margin && power >= body.minPower;
}

/** Plurals the card needs vocabulary lacks; a word added there would change every deck's config version. */
const PLURALS = { Hero: 'Heroes', Kavu: 'Kavu', Myr: 'Myr' };
const TOKEN_WORDS = ['Food', 'Treasure', 'Clue', 'Blood', 'Equipment'];
const TYPE_WORDS: Record<string, string> = {
  'type:artifact': 'artifacts',
  'type:enchantment': 'enchantments',
  'type:instant-sorcery': 'instants and sorceries',
  'type:legendary': 'legendary cards',
  'type:snow': 'snow cards',
  'type:historic': 'historic cards',
  spells: 'instants and sorceries',
  discard: 'a way to discard',
  lifegain: 'a way to gain life',
};

/** A resource in plain words, for "wants ..."; undefined for one with no short name. */
function wantText(resource: string, plurals: Record<string, string>): string | undefined {
  const cast = resource.startsWith('cast:');
  const [family, name, more] = (cast ? resource.slice(5) : resource).split(':');
  if (more !== undefined || /&/.test(resource)) return undefined;
  if (family === 'tribe' || family === 'subtype' || family === 'land') {
    if (cast) return `${name} spells`;
    if (family === 'subtype') return TOKEN_WORDS.includes(name!) ? name : `${name} cards`;
    return pluralOf(name!, { ...PLURALS, ...plurals });
  }
  if (family === 'keyword') return `cards with ${name}`;
  if (!cast) return TYPE_WORDS[resource];
  return name === undefined &&
    /^(?:noncreature|artifact|enchantment|planeswalker|legendary|historic)$/.test(family!)
    ? `${family} spells`
    : undefined;
}

const needs: Check = (x) => {
  const { deck, all, config, judge } = x;
  const rule = judge.needs;
  const commanders = deck.commanders ?? [];
  const supply = deckSupply(
    {
      cards: all,
      ...(commanders[0] ? { commander: commanders[0] } : {}),
      colors: deckColors(all),
      size: deck.size,
    },
    config,
  );
  const brought = (resource: string) =>
    rule.families.includes(familyOf(resource)) && !rule.except.includes(resource);
  const seen = cardsSeen(rule.turn, deck.size, deck.size === 100);
  const lone: { card: CardRecord; chance: number; wants: string }[] = [];
  for (const { card } of deck.cards) {
    if (isLandCard(card)) continue;
    // The best chance among the abilities that wait on cards the deck must bring; undefined
    // when one of the others works anyway.
    let best: number | undefined;
    let works = false;
    // An ability that hurts or stops the card itself while its need is not met.
    let held = false;
    // What the first ability left waiting asks for, in words.
    let wants = '';
    const { abilities } = builderNeeds(card, config);
    const aimsAt = aimsAtKin(abilities.flatMap((a) => a.refs));
    for (const a of abilities) {
      // A spell with a bonus works without it; a creature that only grows with your Auras does not.
      const waits = a.kind === 'need' || (a.kind === 'bonus' && a.shape === 'static');
      const asked = waits
        ? a.refs.filter((r) => r.kind !== 'drawback' && r.anyOf.every(brought))
        : [];
      // A need the reader could not place in its sentence is a guess, and no ground for a finding.
      const refs = asked.filter((r) => r.place !== 'unparsed');
      if (asked.length && !refs.length) {
        works = true;
        continue;
      }
      if (!refs.length) {
        // A trigger any game brings (a death) neither saves the card nor counts against it.
        const event = a.shape === 'triggered' && a.kind === 'need' && a.refs.length > 0;
        if (a.shape !== 'keyword' && !event && !aimsAt?.test(a.text)) works = true;
        continue;
      }
      // "Skeletons and other Zombies": any thing it counts will do. A condition, trigger, or cost
      // must hold beside that.
      const counts = refs.filter((r) => r.place === 'count' || r.place === 'selection');
      const musts = refs.filter((r) => !counts.includes(r));
      const have = (r: NeedRef) => supplied(r, supply, card, x, a.text);
      const n = Math.min(
        ...(counts.length ? [Math.max(...counts.map(have))] : []),
        ...musts.map(have),
      );
      const chance = n === Infinity ? 1 : drawChance(deck.size, Math.max(0, n), seen);
      if (!wants && chance < rule.minChance) {
        const missing = musts.find((r) => have(r) <= n);
        const asks = (missing ? [missing] : counts).flatMap((r) => r.anyOf);
        const plurals = config.cardNeeds.vocabulary.plurals ?? {};
        const words = [...new Set(asks.map((r) => wantText(r, plurals)))];
        if (words.length <= 3 && words.every((w) => w !== undefined)) wants = words.join(' or ');
      }
      // A cost the deck cannot pay stops the whole card, whatever else it does.
      if (a.shape === 'additionalCost' && a.kind === 'need' && chance < rule.minChance) {
        best = chance;
        works = false;
        held = true;
        break;
      }
      if (chance < rule.minChance && (a.refs.some((r) => r.harm) || HOLDS_BACK.test(a.text)))
        held = true;
      best = Math.max(best ?? 0, chance);
    }
    if (works || best === undefined || best >= rule.minChance) continue;
    if (held || !soundAlone(card, rule.body)) lone.push({ card, chance: best, wants });
  }
  if (!lone.length) return [];
  lone.sort((a, b) => a.chance - b.chance);
  const help = lone.some((c) => c.chance > 0) ? 'little' : 'nothing';
  const reason =
    `${plural(lone.length, 'card has', 'cards have')} ${help} to work with in this deck: ` +
    `${listed(lone.map((c) => nameOf(c.card) + (c.wants ? ` (wants ${c.wants})` : '')))}.`;
  return [{ id: 'needs', severity: 'weak', reason, cards: lone.map((c) => c.card.id) }];
};

// ---------------------------------------------------------------- answers

/** Whether a card deals with an opposing creature or spell, by its labels. */
export function isAnswer(card: CardRecord, judge: JudgeConfig): boolean {
  if (isLandCard(card)) return false;
  return cardLabelsOf(card).some(
    (l) =>
      l.side !== 'yours' &&
      judge.answers.labels.includes(l.label) &&
      !(l.object?.length && l.object.every((o) => judge.answers.notObjects.includes(o))),
  );
}

const fewAnswers: Check = ({ deck, all, judge }) => {
  const count = all.reduce((n, c) => n + (isAnswer(c.card, judge) ? c.qty : 0), 0);
  const min = judge.answers.min[sizeName(deck.size)];
  if (count >= min) return [];
  const reason = `Only ${plural(count, 'card')} to deal with an opponent's cards. Nearly all real ${deck.size}-card decks run ${min} or more.`;
  return [{ id: 'few-answers', severity: 'weak', reason, cards: [] }];
};

// ---------------------------------------------------------------- goldfish

const hands: Check = ({ deck, judge, goldfish }) => {
  const { badHands } = goldfish();
  if (badHands <= judge.hands[sizeName(deck.size)]) return [];
  const reason = `About 1 opening hand in ${Math.round(1 / badHands)} has too few or too many lands to keep.`;
  return [{ id: 'hands', severity: 'serious', reason, cards: [] }];
};

const stuck: Check = ({ deck, judge, goldfish }) => {
  const r = goldfish();
  if (r.stuck <= judge.stuck[sizeName(deck.size)]) return [];
  const cards = plural(Math.round(r.stuck), 'card');
  const reason = `The costs are high for the lands: by turn ${r.turns} you would still hold about ${cards} you cannot pay for.`;
  return [{ id: 'stuck', severity: 'serious', reason, cards: [] }];
};

const CHECKS: Record<CheckId, Check> = {
  'deck-size': deckSize,
  copies,
  banned,
  identity,
  'few-lands': fewLands,
  'many-lands': manyLands,
  'far-too-few-lands': farTooFewLands,
  'far-too-many-lands': farTooManyLands,
  colors,
  needs,
  'few-answers': fewAnswers,
  hands,
  stuck,
};

export interface JudgeOptions {
  /** Run every check, also at sizes where it did not pass its exam. */
  all?: boolean;
}

/** The deck as the goldfish plays it, with the judge's number of games. */
export function goldfishReport(deck: JudgeDeck, judge: JudgeConfig): GoldfishReport {
  const list = { size: deck.size, cards: deck.cards, commanders: deck.commanders ?? [] };
  return playGames(goldfishDeck(list), judge.goldfish);
}

/** What is wrong with a deck: findings with reasons, the worst kind first. */
export function checkDeck(
  deck: JudgeDeck,
  config: BulkBrewConfig,
  judge: JudgeConfig,
  options: JudgeOptions = {},
): Finding[] {
  let report: GoldfishReport | undefined;
  // One entry a card, in card order, so the same deck listed otherwise reads the same.
  const copies = new Map<CardRecord, number>();
  for (const { card, qty } of deck.cards)
    if (qty > 0) copies.set(card, (copies.get(card) ?? 0) + qty);
  const cards = [...copies]
    .map(([card, qty]) => ({ card, qty }))
    .sort((a, b) => (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : 0));
  const x: Context = {
    deck: { ...deck, cards },
    all: [...cards, ...(deck.commanders ?? []).map((card) => ({ card, qty: 1 }))],
    config,
    judge,
    goldfish: () => (report ??= goldfishReport({ ...deck, cards }, judge)),
  };
  const order: Severity[] = ['illegal', 'serious', 'weak'];
  return (Object.keys(CHECKS) as CheckId[])
    .filter((id) => options.all || judge.checks[id].includes(deck.size))
    .flatMap((id) => CHECKS[id](x))
    .sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}
