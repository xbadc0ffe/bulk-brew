// Automatic deck quality metrics for the evaluation harness. Pure: no Node
// APIs, so tests can feed hand-made decks. The numbers approximate the
// rubric in eval/rubric.md; they catch regressions, they do not judge taste.

import {
  COLORS,
  commanderCopies,
  countTheme,
  curveProfileFor,
  curveTargets,
  effectiveCurveProfile,
  effectiveQuotas,
  quotasOnLabels,
  effectiveTypeMix,
  factsFor,
  fitsColors,
  isFillerPick,
  manaCostsOf,
  maxCopiesFor,
  templateFor,
  themeStyleOf,
  unsupportedCards,
  type BulkBrewConfig,
  type CardIndex,
  type CardRecord,
  type Color,
  type Deck,
  type FloorCount,
  type Settings,
  type ThemeSize,
} from '@bulk-brew/core';

export interface RoleMetric {
  have: number;
  min: number;
  target: number;
}

export interface DeckMetrics {
  /** Cards in the deck including basics. */
  total: number;
  exactSize: boolean;
  copyLimitOk: boolean;
  colorLegal: boolean;
  spells: number;
  lands: number;
  nonbasics: number;
  landMin: number;
  landMax: number;
  landsInClamp: boolean;
  averageMv: number;
  /** Spell copies per mana value bucket 0 through 7-plus. */
  curve: number[];
  /** Targets per bucket 1 through 7 from the effective curve profile (index 0 unused). */
  curveTargets: number[];
  /** Sum of absolute bucket differences beyond the template tolerance. */
  curveDeviation: number;
  creatureShare: number;
  instantSorceryShare: number;
  noncreaturePermanentShare: number;
  typeMixOk: boolean;
  roles: Record<string, RoleMetric>;
  rolesBelowMin: number;
  rolesBelowTarget: number;
  /** Sum over synergy rules of min(enablers, payoffs). */
  synergyPairs: number;
  /** Rule weight times pairs, divided by spell count. */
  synergyDensity: number;
  /** Copies picked as filler, or for the curve without filling a role (see isFillerPick). */
  filler: number;
  /** Average card strength over spell copies. */
  strength: number;
  /** The classic builder's deck score, 0 to 100; absent on grow decks, which rank by the plan picker's score. */
  score?: number;
  /** Spell copies the deck does not support: a drawback it does not meet, no credit earned, or a reason not earned. */
  unsupported: number;
  /**
   * Whether the deck misses the theme floors of its own style at its size, counted from its
   * cards with the theme rules (`countTheme`, as review:check counts); false for a style with
   * no floors there. Absent in results recorded before it existed.
   */
  themeShort?: boolean;
  /** The floors missed, for the alternative that missed the fewest; present when short. */
  themeShortBy?: FloorCount[];
  castable: boolean;
  /** Names of spells whose pips cannot be paid with basics of the deck color. */
  offenders: string[];
}

/**
 * Whether every cost on the card, on every face, can be paid by basics of the
 * deck colors. Hybrid symbols pass when one side fits; Phyrexian symbols can
 * be paid with life; generic and X costs always pass. {C} never passes.
 */
export function castableWith(card: CardRecord, colors: readonly Color[]): boolean {
  return manaCostsOf(card).every((cost) => {
    for (const m of cost.matchAll(/\{([^}]+)\}/g)) {
      const sym = m[1]!.toUpperCase();
      if (sym === 'C') return false;
      if (sym.includes('/')) {
        const parts = sym.split('/');
        if (parts.includes('P')) continue;
        if (parts.some((p) => (colors as readonly string[]).includes(p) || /^\d+$/.test(p)))
          continue;
        return false;
      }
      if (
        (COLORS as readonly string[]).includes(sym) &&
        !(colors as readonly string[]).includes(sym)
      )
        return false;
    }
    return true;
  });
}

/** Single-color form kept for callers that check one color. */
export function castableIn(card: CardRecord, color: Color): boolean {
  return castableWith(card, [color]);
}

function round(n: number, places = 3): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/** The floors of the deck's own style it misses, every card and basic counted; [] when met or none. */
export function themeFloorsMissed(
  deck: Deck,
  index: CardIndex,
  config: BulkBrewConfig,
): FloorCount[] {
  const style = themeStyleOf(config, deck.archetype);
  if (!style) return [];
  const cards: { card: CardRecord; qty: number }[] = [];
  for (const dc of deck.cards) {
    const card = index.get(dc.cardId);
    if (card) cards.push({ card, qty: dc.qty });
  }
  for (const c of COLORS) {
    const qty = deck.basics[c] ?? 0;
    const card = qty > 0 ? index.find(config.landRules.basics.names[c]) : undefined;
    if (card) cards.push({ card, qty });
  }
  const check = countTheme(cards, style, deck.size as ThemeSize).minimums;
  return check && !check.met ? check.short : [];
}

export function deckMetrics(
  deck: Deck,
  index: CardIndex,
  config: BulkBrewConfig,
  settings: Settings,
): DeckMetrics {
  const template = templateFor(config, deck.size);
  const archetype = config.archetypes.archetypes.find((a) => a.id === deck.archetype);
  const quotas = effectiveQuotas(
    template,
    archetype,
    quotasOnLabels(config, index.pack.labeller !== undefined),
  );
  const typeMix = effectiveTypeMix(template, archetype);
  const shape = curveProfileFor(config, effectiveCurveProfile(template, archetype)).shape;
  const limit = maxCopiesFor(settings, config, deck.size);
  const quotaRoles = new Set(Object.keys(quotas));
  const deckColors = deck.colors ?? [deck.color];

  let spells = 0;
  let nonbasics = 0;
  let mvTotal = 0;
  let creatures = 0;
  let instSorc = 0;
  let ncPerm = 0;
  let filler = 0;
  let strengthTotal = 0;
  let copyLimitOk = true;
  let colorLegal = true;
  const curve = [0, 0, 0, 0, 0, 0, 0, 0];
  const roleHave = new Map<string, number>();
  const ruleE = new Map<string, number>();
  const ruleP = new Map<string, number>();
  const offenders: string[] = [];
  let total = 0;

  for (const dc of deck.cards) {
    const card = index.get(dc.cardId);
    if (!card) continue;
    total += dc.qty;
    if (dc.qty > (deck.commander ? commanderCopies(card) : limit)) copyLimitOk = false;
    if (!fitsColors(card, deckColors, deck.size)) colorLegal = false;
    const f = factsFor(index, config, card);
    if (f.spell) {
      spells += dc.qty;
      mvTotal += card.mv * dc.qty;
      strengthTotal += f.strength * dc.qty;
      curve[f.bucket]! += dc.qty;
      if (f.creature) creatures += dc.qty;
      if (f.instantOrSorcery) instSorc += dc.qty;
      if (f.noncreaturePermanent) ncPerm += dc.qty;
      if (
        isFillerPick(
          dc.why,
          f.roles.some((r) => quotaRoles.has(r)),
        )
      )
        filler += dc.qty;
      for (const r of f.roles) roleHave.set(r, (roleHave.get(r) ?? 0) + dc.qty);
      for (const r of f.ruleEnabler) ruleE.set(r, (ruleE.get(r) ?? 0) + dc.qty);
      for (const r of f.rulePayoff) ruleP.set(r, (ruleP.get(r) ?? 0) + dc.qty);
      if (!castableWith(card, deckColors)) offenders.push(card.name);
    } else if (f.land) {
      nonbasics += dc.qty;
    }
  }
  const basics = Object.values(deck.basics).reduce((n, q) => n + (q ?? 0), 0);
  total += basics;
  const lands = nonbasics + basics;

  const targets = curveTargets(shape, spells);
  let curveDeviation = 0;
  for (let b = 1; b <= 7; b++) {
    const have = curve[b]! + (b === 1 ? curve[0]! : 0);
    curveDeviation += Math.max(0, Math.abs(have - targets[b]!) - template.tolerances.curve);
  }

  const share = (n: number) => (spells > 0 ? n / spells : 0);
  const tol = template.tolerances.typeMix;
  const creatureShare = share(creatures);
  const instantSorceryShare = share(instSorc);
  const noncreaturePermanentShare = share(ncPerm);
  const typeMixOk =
    creatureShare >= typeMix.creatureMin - tol &&
    creatureShare <= typeMix.creatureMax + tol &&
    instantSorceryShare >= typeMix.instantSorceryMin - tol &&
    noncreaturePermanentShare <= typeMix.noncreaturePermanentMax + tol;

  const roles: Record<string, RoleMetric> = {};
  let rolesBelowMin = 0;
  let rolesBelowTarget = 0;
  for (const [id, q] of Object.entries(quotas)) {
    const have = roleHave.get(id) ?? 0;
    roles[id] = { have, min: q.min, target: q.target };
    if (have < q.min) rolesBelowMin++;
    if (have < q.target) rolesBelowTarget++;
  }

  let synergyPairs = 0;
  let weighted = 0;
  for (const rule of config.synergyRules.rules) {
    const pairs = Math.min(ruleE.get(rule.id) ?? 0, ruleP.get(rule.id) ?? 0);
    synergyPairs += pairs;
    weighted += rule.weight * pairs;
  }
  const themeShortBy = themeFloorsMissed(deck, index, config);

  return {
    total,
    exactSize: total === deck.size,
    copyLimitOk,
    colorLegal,
    spells,
    lands,
    nonbasics,
    landMin: template.landFormula.min,
    landMax: template.landFormula.max,
    landsInClamp: lands >= template.landFormula.min && lands <= template.landFormula.max,
    averageMv: round(spells > 0 ? mvTotal / spells : 0, 2),
    curve,
    curveTargets: targets,
    curveDeviation,
    creatureShare: round(creatureShare),
    instantSorceryShare: round(instantSorceryShare),
    noncreaturePermanentShare: round(noncreaturePermanentShare),
    typeMixOk,
    roles,
    rolesBelowMin,
    rolesBelowTarget,
    synergyPairs,
    synergyDensity: round(spells > 0 ? weighted / spells : 0),
    filler,
    strength: round(spells > 0 ? strengthTotal / spells : 0, 2),
    ...(deck.explanation?.score ? { score: deck.explanation.score.total } : {}),
    unsupported: unsupportedCards(deck, index, config).reduce((n, u) => n + u.qty, 0),
    themeShort: themeShortBy.length > 0,
    ...(themeShortBy.length ? { themeShortBy } : {}),
    castable: offenders.length === 0,
    offenders,
  };
}
