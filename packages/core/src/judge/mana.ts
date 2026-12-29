// What a card costs and what mana it makes, as the judge counts them: colors
// as bits, a cost as colored pips plus generic mana, a mana source as the
// units one tap gives. Read from the pack's structured fields and the printed
// "Add" lines, apart from the builder's own mana rules (lands.ts), so the
// judge can disagree with it.

import { manaCostsOf } from '../matchers.ts';
import { cardLabelsOf } from '../reading.ts';
import type { CardRecord } from '../types.ts';

/** One bit per kind of mana; a mask is a set of them. */
export const MANA_BITS: Readonly<Record<string, number>> = { W: 1, U: 2, B: 4, R: 8, G: 16, C: 32 };
export const ANY_COLOR = 31;

const maskOf = (symbols: Iterable<string>): number => {
  let mask = 0;
  for (const s of symbols) mask |= MANA_BITS[s] ?? 0;
  return mask;
};

export interface ManaCost {
  /** One mask per colored pip: the kinds of mana that pay it. */
  pips: number[];
  /** Mana of any kind on top, X counted as 0. */
  generic: number;
  /** Number of X symbols. */
  x: number;
}

/** A mana cost such as "{1}{W}{B/G}". Phyrexian pips cost life and {2/W} pips generic mana. */
export function parseCost(cost: string): ManaCost {
  const out: ManaCost = { pips: [], generic: 0, x: 0 };
  for (const m of cost.matchAll(/\{([^}]+)\}/g)) {
    const parts = m[1]!.toUpperCase().split('/');
    if (parts.includes('P')) continue;
    const number = parts.find((p) => /^\d+$/.test(p));
    if (number) out.generic += Number(number);
    else if (/^[XYZ]$/.test(parts[0]!)) out.x++;
    else {
      const mask = maskOf(parts);
      if (mask) out.pips.push(mask);
      else out.generic++;
    }
  }
  return out;
}

export const costTotal = (c: ManaCost): number => c.pips.length + c.generic;

/** The ways to cast a card: its cost, or for a split, adventure, or modal card any face's. */
export function castCosts(card: CardRecord): ManaCost[] {
  if (['split', 'adventure', 'modal_dfc'].includes(card.layout)) {
    const faces = (card.faces ?? []).flatMap((f) => (f.manaCost ? [f.manaCost] : []));
    if (faces.length) return faces.map(parseCost);
  }
  return [parseCost(manaCostsOf(card)[0] ?? '')];
}

/** Whether the card is played as a land: its front face is one. */
export function isLandCard(card: CardRecord): boolean {
  return /\bLand\b/.test(card.typeLine.split('//')[0] ?? '');
}

/** Whether the card is a spell with a land on its back. */
export function isSpellLand(card: CardRecord): boolean {
  return card.layout === 'modal_dfc' && !isLandCard(card) && card.types.includes('land');
}

const WORDS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

/** The units of mana one "Add ..." gives: a mask for each. */
function unitsAdded(what: string): number[] {
  const first = what.split('. ')[0]!;
  const any = /\b(\w+) mana (?:of any|in any|of the chosen|of that)/i.exec(first);
  if (any) return Array.from({ length: WORDS[any[1]!.toLowerCase()] ?? 1 }, () => ANY_COLOR);
  // "{R}{R}, {R}{G}, or {G}{G}": one of them, each unit any kind an alternative gives there.
  const alts = first
    .split(/,? or |, /)
    .map((a) => [...a.matchAll(/\{([WUBRGC])\}/g)].map((m) => MANA_BITS[m[1]!]!))
    .filter((a) => a.length > 0);
  const most = Math.max(0, ...alts.map((a) => a.length));
  return Array.from({ length: most }, (_, i) => alts.reduce((mask, a) => mask | (a[i] ?? 0), 0));
}

/** The units of mana a permanent gives when tapped, net of mana the ability costs. */
export function tapMana(card: CardRecord): number[] {
  const single = { mask: 0 };
  let best: number[] = [];
  const text = card.text.replace(/\([^)]*\)/g, '');
  for (const line of text.split('\n')) {
    const m = /^([^:"]*\{T\}[^:"]*): Add (.+)$/i.exec(line.trim());
    if (!m || /sacrifice|exile|remove/i.test(m[1]!)) continue;
    const units = unitsAdded(m[2]!);
    const paid = costTotal(parseCost(m[1]!.replace(/\{[TQE]\}/g, '')));
    const all = units.reduce((a, b) => a | b, 0);
    if (units.length === 1) single.mask |= all;
    const net = paid > 0 ? Array.from({ length: units.length - paid }, () => all) : units;
    if (net.length > best.length) best = net;
  }
  const made = maskOf(card.produces ?? []);
  if (best.length > 1) return best;
  // Basic lands and lands whose text the lines above do not read: what the pack says they make.
  const mask = single.mask || best[0] || made;
  return mask ? [mask] : [];
}

/** The kinds of basic land a card can fetch, as the colors they make; 0 for a card that fetches none. */
function fetchMask(limits: readonly string[]): number {
  const types: Record<string, string> = {
    Plains: 'W',
    Island: 'U',
    Swamp: 'B',
    Mountain: 'R',
    Forest: 'G',
  };
  const named = limits.flatMap((l) =>
    l.startsWith('subtype:')
      ? l
          .slice(8)
          .split('|')
          .map((t) => types[t] ?? '')
      : [],
  );
  return named.length ? maskOf(named) : ANY_COLOR;
}

export interface ManaMaker {
  /** Colors of mana it can make or fetch a land for. */
  mask: number;
  kind: 'land' | 'fetch' | 'permanent' | 'landRamp' | 'token';
}

const makerCache = new WeakMap<CardRecord, ManaMaker | null>();

/** How a card gives mana, if it does: a land, a land that fetches one, a rock or creature, land ramp, or Treasure. */
export function manaMaker(card: CardRecord): ManaMaker | undefined {
  let out = makerCache.get(card);
  if (out === undefined) makerCache.set(card, (out = readMaker(card) ?? null));
  return out ?? undefined;
}

function readMaker(card: CardRecord): ManaMaker | undefined {
  const labels = cardLabelsOf(card).filter((l) => l.side !== 'opponents');
  if (isLandCard(card)) {
    const units = tapMana(card).reduce((a, b) => a | b, 0);
    const fetch = labels.find((l) => l.label === 'fetch');
    if (fetch) return { mask: units | fetchMask(fetch.limits), kind: units ? 'land' : 'fetch' };
    return { mask: units, kind: 'land' };
  }
  const has = (label: string, kind?: string) =>
    labels.find((l) => l.label === label && (kind === undefined || l.kind === kind));
  const tap = has('ramp', 'mana');
  if (tap?.repeatable) {
    const units = tapMana(card).reduce((a, b) => a | b, 0);
    if (units) return { mask: units, kind: 'permanent' };
  }
  const land = has('ramp', 'land');
  if (land) return { mask: fetchMask(land.limits), kind: 'landRamp' };
  if (has('mana-token')) return { mask: ANY_COLOR, kind: 'token' };
  return undefined;
}
