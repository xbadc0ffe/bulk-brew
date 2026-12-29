// What a deck's cards do, as numbers that are true of a card in any set: cost,
// body, keywords, answers, cards gained, tokens, rarity, mana. Never a card's
// name, its set, its popularity, a theme rule, or the builder's own strength
// score. results.ts weighs them. A card's traits are averaged over the deck's
// nonland cards, so a deck of any size reads on the same scale.

import { coloredPips } from '../strength.ts';
import { isCreature, isLand, isMdfcLand, manaCostsOf } from '../matchers.ts';
import { lnChoose } from '../colors.ts';
import { cardLabelsOf, type ReadLabel } from '../reading.ts';
import { COLORS, type CardRecord, type Color } from '../types.ts';

export type Traits = Record<string, number>;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function fixed(v: string | undefined): number | undefined {
  return v !== undefined && /^-?\d+$/.test(v) ? Number(v) : undefined;
}

const num = (v: number | 'X' | undefined, x: number) => (v === undefined || v === 'X' ? x : v);

/** Takes a spell slot: anything but a land; a modal card with a land back face is a spell. */
export function isSpellSlot(card: CardRecord): boolean {
  return !isLand(card) || isMdfcLand(card);
}

const KEYWORDS: readonly [string, string][] = [
  ['Flying', 'flying'],
  ['First strike', 'firstStrike'],
  ['Double strike', 'doubleStrike'],
  ['Deathtouch', 'deathtouch'],
  ['Lifelink', 'lifelink'],
  ['Trample', 'trample'],
  ['Haste', 'haste'],
  ['Vigilance', 'vigilance'],
  ['Menace', 'menace'],
  ['Reach', 'reach'],
  ['Ward', 'ward'],
  ['Hexproof', 'hexproof'],
  ['Indestructible', 'indestructible'],
  ['Defender', 'defender'],
  ['Prowess', 'prowess'],
];

const TWO_PERMANENT_FACES = new Set(['transform', 'modal_dfc', 'flip', 'meld']);
const TWO_SPELLS = new Set(['split', 'adventure', 'modal_dfc', 'aftermath', 'prepare']);

/** Hits an opposing creature with no strings beyond an ordinary target. */
const hitsCreatures = (l: ReadLabel) =>
  !l.object || l.object.some((o) => ['creature', 'permanent', 'any', 'planeswalker'].includes(o));
const LOOSE_LIMIT = /^(?:not-type:land|another|nontoken|among|not-self)$/;
const conditional = (l: ReadLabel) =>
  l.condition || l.choice || l.limits.some((x) => !LOOSE_LIMIT.test(x)) || !!l.needs?.length;

/** One nonland card's traits. Every one is zero for a card it does not fit. */
export function cardTraits(card: CardRecord): Traits {
  const t: Traits = {};
  const put = (name: string, value = 1) => {
    if (value !== 0) t[name] = value;
  };
  const most = (name: string, value: number) => {
    if (value > (t[name] ?? 0)) t[name] = value;
  };
  const mv = clamp(Math.floor(card.mv), 0, 7);
  put(`cost${Math.max(1, mv)}`);
  const creature = isCreature(card);
  const front = card.typeLine.split('//')[0]!;

  if (creature) {
    put('creature');
    const p = fixed(card.power);
    const h = fixed(card.toughness);
    // A plain creature has about its cost in power and in toughness.
    const plain = Math.max(1, mv);
    if (p !== undefined) {
      put('power', clamp(p - plain, -4, 4));
      if (p === 0) put('noPower');
    }
    if (h !== undefined) put('toughness', clamp(h - plain, -4, 4));
    if (p === undefined) put('variableBody');
    const text = TWO_PERMANENT_FACES.has(card.layout)
      ? (card.faces?.[0]?.text ?? '').toLowerCase()
      : undefined;
    for (const [keyword, name] of KEYWORDS)
      if (
        card.keywords.includes(keyword) &&
        (text === undefined || text.includes(keyword.toLowerCase()))
      )
        put(name);
    if (t.flying && p !== undefined) put('flyingPower', clamp(p, 0, 6));
    if (t.trample && p !== undefined) put('tramplePower', clamp(p, 0, 8));
  } else {
    for (const type of ['instant', 'sorcery', 'planeswalker'] as const)
      if (card.types.includes(type)) put(type);
    if (/\bAura\b/.test(front)) put('aura');
    else if (/\bEquipment\b/.test(front)) put('equipment');
    else if (/\bVehicle\b/.test(front)) put('vehicle');
    else if (/\bSaga\b/.test(front)) put('saga');
    else if (card.types.includes('enchantment')) put('enchantment');
    else if (card.types.includes('artifact')) put('artifact');
  }
  if (card.keywords.includes('Flash')) put('flash');

  const labels = cardLabelsOf(card).filter((l) => !l.granted);
  for (const l of labels) {
    const n = l.amount ? num(l.amount.value, 3) : 0;
    const again = l.repeatable && !l.trigger?.own;
    switch (l.label) {
      case 'removal': {
        if (l.side !== 'opponents' || !hitsCreatures(l)) {
          most('answersOther', 1);
          break;
        }
        const small = l.kind === 'burn' || l.kind === 'shrink' || l.kind === 'minus-counters';
        if (small && l.amount && !l.amount.varies && n < 2) most('pings', 1);
        else if (small) most('burnsCreature', clamp(n, 2, 5) / 3);
        else most('kills', 1);
        if (conditional(l)) most('killsIf', 1);
        else if (creature) most('killsOnBody', 1);
        else {
          most('killsCheaply', mv <= 2 ? 1 : 0);
          most('killsDearly', mv >= 5 ? 1 : 0);
        }
        if (again) most('killsAgain', 1);
        break;
      }
      case 'fight':
        most('fights', 1);
        break;
      case 'sweeper':
        most('sweeps', l.kind === 'burn' && n < 3 ? 0.5 : 1);
        break;
      case 'edict':
        most('edict', 1);
        break;
      case 'steal':
      case 'lockdown':
        most('locksDown', 1);
        break;
      case 'tempo':
        most(creature ? 'tempoOnBody' : 'tempo', 1);
        break;
      case 'counterspell':
        most('counters', 1);
        break;
      case 'discard':
        most('discards', 1);
        break;
      case 'card-advantage': {
        const net = l.cards ? l.cards.gained - l.cards.spent : 1;
        most('cardsGained', clamp(net, 0, 3));
        if (creature) most('cardsOnBody', 1);
        if (l.repeatable) most('cardsAgain', 1);
        if (l.condition || l.trigger?.narrow) most('cardsIf', 1);
        break;
      }
      case 'card-flow':
        // A body that also replaces itself is a card up.
        if (l.cards && l.cards.gained > 0 && l.cards.gained > l.cards.spent)
          most(creature || mv > 2 ? 'replacesItself' : 'cantrip', 1);
        else most('filters', 1);
        break;
      case 'token-maker': {
        if (l.side !== 'yours') break;
        if (l.kind !== 'creature') {
          most(l.kind === 'copy' ? 'copyTokens' : 'otherTokens', 1);
          break;
        }
        const many = clamp(num(l.token?.count.value, 2), 1, 4);
        const size = (fixed(l.token?.power) ?? 1) + (fixed(l.token?.toughness) ?? 1);
        most('tokenBodies', many);
        most('tokenStats', clamp(many * size, 0, 12) / 4);
        if (l.repeatable) most('tokensAgain', 1);
        if (l.token?.keywords?.includes('flying')) most('tokensFly', 1);
        break;
      }
      case 'pump':
        if (l.scope !== 'one') most('pumpsTeam', 1);
        else if (l.object?.includes('self')) most('pumpsSelf', 1);
        else if (!creature && card.types.includes('instant')) most('trick', 1);
        else most('pumpsOne', 1);
        break;
      case 'counters':
        most(l.repeatable ? 'growsAgain' : 'grows', 1);
        if (l.scope !== 'one') most('growsTeam', 1);
        break;
      case 'player-damage':
        if (l.side === 'yours') most('hurtsYou', 1);
        else most(l.repeatable ? 'drainsAgain' : 'burnsPlayer', 1);
        break;
      case 'drain':
        most('drains', 1);
        break;
      case 'lifegain':
        if (l.side === 'yours' && l.kind !== 'lifelink') most('gainsLife', 1);
        break;
      case 'evasion-grant':
        most(l.object?.includes('self') ? 'slipsPast' : 'grantsEvasion', 1);
        break;
      case 'ramp':
        most('ramps', 1);
        break;
      case 'mana-token':
      case 'ritual':
        most('manaOnce', 1);
        break;
      case 'protection':
        most('protects', 1);
        break;
      case 'reanimation':
        most('reanimates', 1);
        break;
      case 'recursion':
        most('returns', 1);
        break;
      case 'tutor':
        most('tutors', 1);
        break;
      case 'sacrifice-outlet':
        most('sacrifices', 1);
        break;
      case 'mill':
        most(l.side === 'yours' ? 'millsYou' : 'millsThem', 1);
        break;
      case 'cost-reducer':
      case 'copy':
      case 'blink':
      case 'minus-counters':
      case 'drawback':
      case 'stax':
      case 'goad':
        most(
          l.label.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()),
          1,
        );
        break;
      case 'graveyard-hate':
      case 'land-destruction':
        most('narrow', 1);
        break;
      default:
        break;
    }
    if (l.repeatable && (l.costMana ?? 0) >= 2) most('manaSink', 1);
    if (creature && !l.repeatable && l.trigger?.own && l.trigger.events.includes('enters'))
      most('entersWithEffect', 1);
  }
  if (labels.length === 0 && creature && card.text.length < 40) put('vanilla');
  put('effects', clamp(new Set(labels.map((l) => l.label)).size, 0, 5));

  put('extraPips', Math.max(0, coloredPips(card) - 1));
  if (card.colors.length > 1 && !/\{[WUBRG]\/[WUBRG]\}/.test(card.manaCost ?? '')) put('gold');
  if (card.colors.length === 0) put('colorless');
  if (TWO_SPELLS.has(card.layout) && manaCostsOf(card).length > 2) put('twoSpells');
  if (card.keywords.some((k) => /cycling$/i.test(k))) put('cycling');
  if (/\{X\}/.test(card.manaCost ?? '')) put('xCost');
  put('words', clamp(card.text.split(/\s+/).filter(Boolean).length, 0, 90) / 30);
  if (/^(?:\w+ )*Legendary\b/.test(front)) put('legendary');
  if (card.rarity && card.rarity !== 'common') put(card.rarity);
  return t;
}

/** A deck as the judge reads it: card records with copies, the commander among them. */
export type DeckCards = readonly (readonly [CardRecord, number])[];

/** The colors a land can make, a fetch land's by its search. */
function landColors(card: CardRecord): Color[] {
  if (cardLabelsOf(card).some((l) => l.label === 'fetch')) return [...COLORS];
  return COLORS.filter((c) => (card.produces ?? []).includes(c));
}

/** Colored pips of a cost, each as the colors that pay it; pips payable another way are left out. */
function pipsOf(cost: string): Color[][] {
  const out: Color[][] = [];
  for (const m of cost.matchAll(/\{([^}]+)\}/g)) {
    const parts = m[1]!.toUpperCase().split('/');
    if (parts.includes('P') || parts.some((p) => /^\d+$/.test(p))) continue;
    const colors = COLORS.filter((c) => parts.includes(c));
    if (colors.length) out.push(colors);
  }
  return out;
}

/** Chance of `need` or more of `hits` cards among `seen` from `deck`. */
function atLeast(deck: number, hits: number, seen: number, need: number): number {
  if (need <= 0) return 1;
  const lo = Math.floor(hits);
  const whole = (h: number) => {
    let miss = 0;
    for (let k = 0; k < need; k++)
      if (seen - k <= deck - h)
        miss += Math.exp(lnChoose(h, k) + lnChoose(deck - h, seen - k) - lnChoose(deck, seen));
    return clamp(1 - miss, 0, 1);
  };
  const part = hits - lo;
  return part > 0 ? whole(lo) * (1 - part) + whole(lo + 1) * part : whole(lo);
}

/** Lands of a 40-card draft deck as played; other sizes are read against their own real decks. */
export const DRAFT_LANDS = 17;
const LANDS_LEARNED = [15, 18] as const;

/**
 * Traits of the deck as a whole: lands, colors, and how well the lands pay
 * the spells. `landShare` is the share of lands in real decks of the size, so
 * that a Commander deck with 38 lands reads as a draft deck with 17.
 */
export function shapeTraits(cards: DeckCards, landShare = DRAFT_LANDS / 40): Traits {
  let size = 0;
  let lands = 0;
  let spells = 0;
  let mv = 0;
  let cheap = 0;
  let dear = 0;
  let creatures = 0;
  let nonbasic = 0;
  let distinct = 0;
  const pips: Record<string, number> = {};
  const makes: Record<string, number> = {};
  for (const [card, n] of cards) {
    size += n;
    if (!isSpellSlot(card)) {
      lands += n;
      const colors = landColors(card);
      if (!/^Basic\b/.test(card.typeLine)) nonbasic += n;
      for (const c of colors) makes[c] = (makes[c] ?? 0) + n;
      continue;
    }
    spells += n;
    distinct++;
    mv += Math.min(card.mv, 8) * n;
    if (card.mv <= 2) cheap += n;
    if (card.mv >= 5) dear += n;
    if (isCreature(card)) creatures += n;
    for (const p of pipsOf(manaCostsOf(card)[0] ?? ''))
      if (p.length === 1) pips[p[0]!] = (pips[p[0]!] ?? 0) + n;
    // A mana creature or rock pays for colors less surely than a land.
    if (cardLabelsOf(card).some((l) => ['ramp', 'mana-token'].includes(l.label)))
      for (const c of COLORS)
        if ((card.produces ?? []).includes(c)) makes[c] = (makes[c] ?? 0) + n / 2;
  }
  const per = 1 / Math.max(1, spells);
  const total = Object.values(pips).reduce((a, b) => a + b, 0);
  const main = COLORS.filter((c) => (pips[c] ?? 0) >= 0.12 * total);
  const splash = COLORS.filter((c) => (pips[c] ?? 0) > 0 && !main.includes(c));
  // Chance that the colors of a spell are there on its turn (turn 2 to 6), averaged over the spells.
  let short = 0;
  const memo = new Map<string, number>();
  for (const [card, n] of cards) {
    if (!isSpellSlot(card)) continue;
    const cost = manaCostsOf(card)[0] ?? '';
    const turn = clamp(Math.ceil(card.mv), 2, 6);
    const need = new Map<string, { own: number; pips: number }>();
    for (const p of pipsOf(cost)) {
      const key = p.join('');
      const own = Math.max(...p.map((c) => makes[c] ?? 0));
      const e = need.get(key) ?? {
        own: p.length > 1 ? Math.min(lands, sum(p, makes)) : own,
        pips: 0,
      };
      e.pips++;
      need.set(key, e);
    }
    let miss = 0;
    for (const { own, pips: k } of need.values()) {
      const key = `${own}:${turn}:${k}`;
      let chance = memo.get(key);
      if (chance === undefined)
        memo.set(key, (chance = atLeast(size, Math.min(own, size), Math.min(size, 7 + turn), k)));
      miss = Math.max(miss, 1 - chance);
    }
    short += miss * n;
  }
  const share = size ? (lands / size / landShare) * DRAFT_LANDS : 0;
  return {
    // Lands on the scale of a draft deck, either side of 16.5, and against what its curve asks.
    landsUnder: clamp(16.5 - share, 0, 6),
    landsOver: clamp(share - 16.5, 0, 6),
    // Draft decks outside 15 to 18 lands are too few to learn from (see LANDS_FAR in judge/fit.ts).
    landsFar: Math.max(0, LANDS_LEARNED[0] - share, share - LANDS_LEARNED[1]),
    landsOverCheap: clamp(share - 16.5, -3, 3) * (mv * per - 3),
    nonbasics: lands ? nonbasic / lands : 0,
    meanCost: mv * per,
    meanCostSquared: (mv * per - 3) ** 2,
    cheapShare: cheap * per,
    cheapShareSquared: (cheap * per - 0.45) ** 2,
    dearShare: dear * per,
    dearShareSquared: (dear * per) ** 2,
    creatureShare: creatures * per,
    creatureShareSquared: (creatures * per - 0.65) ** 2,
    colors1: main.length <= 1 ? 1 : 0,
    colors3: main.length >= 3 ? 1 : 0,
    splash: splash.length > 0 ? 1 : 0,
    colorShort: short * per,
    distinctShare: distinct * per,
  };
}

const sum = (colors: readonly Color[], of: Record<string, number>) =>
  colors.reduce((n, c) => n + (of[c] ?? 0), 0);
