// Part B of the judge (docs/judge.md): one deck's score from weights fitted to
// the results of real draft games. It reads traits true of any card in any set
// (traits.ts) and weighs them with config/judge-results.json, which
// npm run judge:fit writes. The builder must never optimise this score.

import { cardTraits, isSpellSlot, shapeTraits, type DeckCards, type Traits } from './traits.ts';
import type { CardRecord, DeckSize } from '../types.ts';

/** What real decks of one size look like to the model. */
export interface JudgeReference {
  /** How many decks, and which. */
  decks: number;
  source: string;
  /** Their scores at 0%, 5%, ... 100%, rising. */
  scores: number[];
  /** Their median share of lands; `shapeTraits` reads a deck's lands against it. */
  landShare: number;
  /** Per trait: its mean as weighed (inside `ranges`), and the mean of the number a reason states. */
  traits: Record<string, [weighed: number, stated: number]>;
}

/** config/judge-results.json. */
export interface JudgeResultsConfig {
  version: string;
  provenance: Record<string, unknown>;
  /** Log-odds of winning a game per unit of a trait. */
  weights: Record<string, number>;
  /** The range a whole-deck trait has in the fitted decks; a deck outside it counts as its edge, since nothing was learned there. */
  ranges: Record<string, [number, number]>;
  reference: Record<`${DeckSize}`, JudgeReference>;
}

/**
 * How a reason states a trait: cards that have it, a flag of the deck, a
 * percentage, or a plain number. The words come before the number.
 */
type Shown = 'cards' | 'flag' | 'percent' | 'number';
type Phrase = string | readonly [string, Shown];

interface Family {
  id: string;
  traits: Readonly<Record<string, Phrase>>;
}

/**
 * Every trait, by family. Traits of a family overlap, so their weights mean
 * little one by one: a reason is picked by what its family adds, then stated
 * by the trait that adds most of it.
 */
export const FAMILIES: readonly Family[] = [
  {
    id: 'rarity',
    traits: {
      uncommon: 'uncommons',
      rare: 'rares',
      mythic: 'mythics',
      legendary: 'legendary cards',
    },
  },
  {
    id: 'answers',
    traits: {
      kills: 'cards that destroy or exile a creature',
      burnsCreature: 'damage spells and effects that can kill a creature',
      pings: 'cards that deal one damage to a creature',
      killsIf: 'removal with strings attached',
      killsOnBody: 'creatures that remove another creature',
      killsCheaply: 'removal for two mana or less',
      killsDearly: 'removal for five mana or more',
      killsAgain: 'removal that works every turn',
      answersOther: 'answers to things other than creatures',
      fights: 'fight and bite spells',
      sweeps: 'board sweepers',
      edict: 'cards that make an opponent sacrifice',
      locksDown: 'cards that steal or lock down a creature',
      tempo: 'spells that bounce, tap, or freeze',
      tempoOnBody: 'creatures that bounce, tap, or freeze another',
      counters: 'counterspells',
      discards: 'cards that make an opponent discard',
      narrow: 'cards aimed only at graveyards or lands',
      stax: 'cards that tax or restrict players',
      goad: 'cards that force attacks',
    },
  },
  {
    id: 'cards',
    traits: {
      cardsGained: 'cards that put you a card ahead',
      cardsOnBody: 'creatures that put you a card ahead',
      cardsAgain: 'cards that draw every turn',
      cardsIf: 'card advantage with a condition',
      replacesItself: 'cards that replace themselves',
      cantrip: 'cheap spells that draw a card',
      filters: 'cards that sort through your library',
      tutors: 'cards that search your library',
      returns: 'cards that come back from the graveyard',
      reanimates: 'cards that bring others back from the graveyard',
      twoSpells: 'cards that are two spells in one',
      cycling: 'cards with cycling',
      millsYou: 'cards that fill your own graveyard',
    },
  },
  {
    id: 'bodies',
    traits: {
      creature: 'creatures',
      power: ['power of the creatures against their cost, per spell', 'number'],
      toughness: ['toughness of the creatures against their cost, per spell', 'number'],
      noPower: 'creatures with no power',
      variableBody: 'creatures whose size varies',
      vanilla: 'creatures with no abilities',
      firstStrike: 'creatures with first strike',
      doubleStrike: 'creatures with double strike',
      deathtouch: 'creatures with deathtouch',
      lifelink: 'creatures with lifelink',
      haste: 'creatures with haste',
      vigilance: 'creatures with vigilance',
      reach: 'creatures with reach',
      ward: 'creatures with ward',
      hexproof: 'creatures with hexproof',
      indestructible: 'indestructible creatures',
      defender: 'creatures that cannot attack',
      prowess: 'creatures with prowess',
      creatureShare: ['percent of spells that are creatures', 'percent'],
      creatureShareSquared: 'creatures',
    },
  },
  {
    id: 'evasion',
    traits: {
      flying: 'flyers',
      flyingPower: 'flyers',
      menace: 'creatures with menace',
      trample: 'creatures with trample',
      tramplePower: 'creatures with trample',
      slipsPast: 'creatures that slip past blockers',
      grantsEvasion: 'cards that make others hard to block',
    },
  },
  {
    id: 'effects',
    traits: {
      effects: ['different effects per spell', 'number'],
      words: ['how much the cards do, by length of text', 'number'],
      entersWithEffect: 'creatures that do something when they enter',
      manaSink: 'cards to spend spare mana on',
      xCost: 'spells with X in their cost',
    },
  },
  {
    id: 'tokens',
    traits: {
      tokenBodies: 'cards that make creature tokens',
      tokenStats: 'cards that make creature tokens',
      tokensAgain: 'cards that keep making creature tokens',
      tokensFly: 'cards that make flying tokens',
      otherTokens: 'cards that make other tokens',
      copyTokens: 'cards that make token copies',
      copy: 'cards that copy',
      blink: 'cards that blink a permanent',
      sacrifices: 'cards that ask you to sacrifice',
    },
  },
  {
    id: 'boosts',
    traits: {
      grows: 'cards that add +1/+1 counters once',
      growsAgain: 'cards that keep adding +1/+1 counters',
      growsTeam: 'cards that add counters to several creatures',
      pumpsTeam: 'cards that boost several creatures',
      pumpsSelf: 'creatures that boost themselves',
      pumpsOne: 'cards that boost one creature',
      trick: 'combat tricks',
      protects: 'cards that protect your own',
      minusCounters: 'cards that shrink your own creatures',
    },
  },
  {
    id: 'kinds',
    traits: {
      instant: 'instants',
      sorcery: 'sorceries',
      planeswalker: 'planeswalkers',
      aura: 'Auras',
      equipment: 'Equipment',
      vehicle: 'Vehicles',
      saga: 'Sagas',
      enchantment: 'other enchantments',
      artifact: 'other artifacts',
      flash: 'cards with flash',
    },
  },
  {
    id: 'life',
    traits: {
      gainsLife: 'cards that gain life',
      drains: 'cards that drain life',
      burnsPlayer: 'cards that hurt an opponent once',
      drainsAgain: 'cards that keep hurting an opponent',
      hurtsYou: 'cards that cost you life',
      millsThem: 'cards that mill an opponent',
      drawback: 'cards with a drawback',
    },
  },
  {
    id: 'mana',
    traits: {
      ramps: 'cards that make extra mana',
      manaOnce: 'cards that make mana once',
      costReducer: 'cards that make others cheaper',
    },
  },
  {
    id: 'curve',
    traits: {
      cost1: 'spells for one mana or less',
      cost2: 'spells for two mana',
      cost3: 'spells for three mana',
      cost4: 'spells for four mana',
      cost5: 'spells for five mana',
      cost6: 'spells for six mana',
      cost7: 'spells for seven mana or more',
      meanCost: ['average mana value', 'number'],
      meanCostSquared: ['average mana value', 'number'],
      cheapShare: ['percent of spells for two mana or less', 'percent'],
      cheapShareSquared: ['percent of spells for two mana or less', 'percent'],
      dearShare: ['percent of spells for five mana or more', 'percent'],
      dearShareSquared: ['percent of spells for five mana or more', 'percent'],
    },
  },
  {
    id: 'lands',
    traits: {
      landsUnder: 'lands',
      landsOver: 'lands',
      landsFar: 'lands',
      landsOverCheap: 'lands',
      nonbasics: ['percent of lands that are not basic', 'percent'],
    },
  },
  {
    id: 'colors',
    traits: {
      colors1: ['a single main color', 'flag'],
      colors3: ['three or more main colors', 'flag'],
      splash: ['a splash color', 'flag'],
      colorShort: ['percent of spells short of a color on their turn', 'percent'],
      extraPips: 'spells that ask for two or more colored mana',
      gold: 'cards of two or more colors',
      colorless: 'colorless cards',
    },
  },
  {
    id: 'repeats',
    traits: { distinctShare: ['different spells per hundred', 'percent'] },
  },
];

export interface JudgeReason {
  family: string;
  trait: string;
  /** Log-odds against the mean real deck of the size: above zero helps. */
  points: number;
  text: string;
}

export interface JudgeResult {
  /** Log-odds of winning a game, up to a constant. */
  score: number;
  /** Real decks of this size out of 100 that score lower. */
  place: number;
  /** What moves the score most against real decks of this size, largest first. */
  reasons: JudgeReason[];
}

const cached = new WeakMap<CardRecord, Traits>();
const traitsOf = (card: CardRecord): Traits => {
  let t = cached.get(card);
  if (!t) cached.set(card, (t = cardTraits(card)));
  return t;
};

/** The deck's traits: card traits per nonland card, then the whole-deck ones. */
export function deckTraits(cards: DeckCards, landShare?: number): Traits {
  // A fixed order, so the same deck listed another way adds up to the same number.
  const sorted = [...cards].sort((a, b) => (a[0].id < b[0].id ? -1 : a[0].id > b[0].id ? 1 : 0));
  const out: Traits = {};
  let spells = 0;
  for (const [card, n] of sorted) {
    if (!isSpellSlot(card)) continue;
    spells += n;
    const t = traitsOf(card);
    for (const k in t) out[k] = (out[k] ?? 0) + t[k]! * n;
  }
  for (const k in out) out[k]! /= Math.max(1, spells);
  return Object.assign(out, shapeTraits(sorted, landShare));
}

type Model = Pick<JudgeResultsConfig, 'weights' | 'ranges'>;

/** A trait inside the range the model learned. */
export function inRange(trait: string, value: number, ranges: Model['ranges']): number {
  const r = ranges[trait];
  return r ? Math.min(r[1], Math.max(r[0], value)) : value;
}

export function scoreOf(traits: Traits, model: Model): number {
  let score = 0;
  for (const [t, w] of Object.entries(model.weights))
    score += w * inRange(t, traits[t] ?? 0, model.ranges);
  return Math.round(score * 1e9) / 1e9;
}

/** The number a reason states for a trait. */
export function statedValue(
  trait: string,
  phrase: Phrase,
  cards: DeckCards,
  traits: Traits,
): number {
  const shown = typeof phrase === 'string' ? 'cards' : phrase[1];
  if (shown === 'cards') {
    const lands = phrase === 'lands';
    const of = trait === 'creatureShareSquared' ? 'creature' : trait;
    return cards.reduce(
      (n, [card, q]) =>
        n + ((lands ? !isSpellSlot(card) : isSpellSlot(card) && !!traitsOf(card)[of]) ? q : 0),
      0,
    );
  }
  // The squared traits state the plain one they come from.
  const value = traits[trait.replace(/Squared$/, '')] ?? 0;
  return shown === 'number' ? value : 100 * value;
}

function sentence(phrase: Phrase, mine: number, real: number, good: boolean) {
  const start = good ? 'Helps' : 'Hurts';
  if (typeof phrase !== 'string' && phrase[1] === 'flag')
    return `${start}: ${mine > 0 ? '' : 'without '}${phrase[0]}, which ${Math.round(real)} of 100 real decks have.`;
  const [words, shown] = typeof phrase === 'string' ? [phrase, 'cards'] : phrase;
  const places = shown === 'number' ? 1 : 0;
  // A small mean needs its decimal, or "0 against about 0" would explain nothing.
  const about = real.toFixed(real < 10 && places === 0 ? 1 : places);
  return `${start}: ${words} ${mine.toFixed(places)}, in real decks about ${about}.`;
}

/** Share of `scores` (its 0% to 100% points, evenly spaced) below a score, in percent. */
function placeOf(score: number, scores: readonly number[]): number {
  const last = scores.length - 1;
  if (score <= scores[0]!) return 0;
  if (score >= scores[last]!) return 100;
  const hi = scores.findIndex((s) => s > score);
  const lo = scores[hi - 1]!;
  return Math.round((100 * (hi - 1 + (score - lo) / (scores[hi]! - lo))) / last);
}

/** Score one deck, commander included in `cards`, with the two or three things that move it most. */
export function judgeByResults(
  cards: DeckCards,
  size: DeckSize,
  config: JudgeResultsConfig,
): JudgeResult {
  const ref = config.reference[`${size}`];
  const traits = deckTraits(cards, ref.landShare);
  const score = scoreOf(traits, config);
  const moves = FAMILIES.map((f) => {
    const each = Object.keys(f.traits).map((trait) => {
      const x = inRange(trait, traits[trait] ?? 0, config.ranges);
      return { trait, points: (config.weights[trait] ?? 0) * (x - (ref.traits[trait]?.[0] ?? 0)) };
    });
    const points = each.reduce((n, e) => n + e.points, 0);
    const lead = each.reduce((a, b) => (b.points * points > a.points * points ? b : a));
    return { f, points, trait: lead.trait };
  }).sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || (a.f.id < b.f.id ? -1 : 1));
  const reasons = moves
    .slice(0, 3)
    // The third only when it is more than a footnote to the first.
    .filter((m, i) => i < 2 || Math.abs(m.points) >= Math.abs(moves[0]!.points) / 4)
    .map(({ f, points, trait }) => {
      const phrase = f.traits[trait]!;
      const mine = statedValue(trait, phrase, cards, traits);
      const real = ref.traits[trait]?.[1] ?? 0;
      return { family: f.id, trait, points, text: sentence(phrase, mine, real, points > 0) };
    });
  return { score, place: placeOf(score, ref.scores), reasons };
}
