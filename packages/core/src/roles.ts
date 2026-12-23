// Which roles a card has (config/roles.json). A role reads the labeller's
// reading where the pack carries it (CardRecord.L, decoded in reading.ts)
// and the role gives label clauses; it reads the Tagger tags otherwise: in a
// pack without the reading, and for a role with no label clauses. A card the
// labeller did not read whole keeps what its labels give and takes the tags'
// word for each role they did not give, since the unread sentence may hold it.
// A clause may also read the card's wants (what it rewards); a definition that
// does falls back the same way for a card whose wants were not read whole.

import type {
  BulkBrewConfig,
  LabelClause,
  Matcher,
  MatcherClause,
  RoleDef,
  UnlessClause,
  WantClause,
} from './config.ts';
import { cardMatches, clauseMatches } from './matchers.ts';
import {
  cardIsRead,
  cardLabelsOf,
  cardReadWhole,
  cardWantsOf,
  type ReadLabel,
  type ReadWant,
  type ReadWantObject,
} from './reading.ts';
import type { CardRecord } from './types.ts';

/** The fields of a label clause that read a label, not the card. */
const LABEL_FIELDS = new Set([
  'anyLabels',
  'kinds',
  'notKinds',
  'sides',
  'scopes',
  'speeds',
  'repeatable',
  'objects',
  'notObjects',
  'limits',
  'notLimits',
  'notCost',
  'costs',
  'tokenTypes',
  'tokenSubtypes',
  'tokenKeywords',
  'tokenTemporary',
  'tokenCapped',
  'minUses',
  'durations',
  'stats',
  'maxCostMana',
  'maxCostLife',
  'unless',
  'minAmount',
  'maxAmount',
  'minSpent',
  'varies',
  'amountX',
  'notNeeds',
  'condition',
  'faces',
  'keywords',
  'notKeywords',
  'sameAbility',
  'notSameAbility',
  'notSameCard',
  'want',
  'abilityWant',
  'notAbilityWant',
]);

interface CompiledClause {
  /** The card fields, as a tag matcher clause reads them; undefined when there are none. */
  card?: MatcherClause;
  limits: RegExp[];
  notLimits: RegExp[];
  stats: RegExp[];
  wantLimits: RegExp[];
  wantNotLimits: RegExp[];
}

const compiled = new WeakMap<LabelClause, CompiledClause>();

function compile(c: LabelClause): CompiledClause {
  let out = compiled.get(c);
  if (!out) {
    const card = Object.fromEntries(
      Object.entries(c).filter(([k]) => !LABEL_FIELDS.has(k)),
    ) as MatcherClause;
    const res = (list: string[] | undefined) => (list ?? []).map((re) => new RegExp(re));
    out = {
      limits: res(c.limits),
      notLimits: res(c.notLimits),
      stats: res(c.stats),
      wantLimits: res(c.want?.limits),
      wantNotLimits: res(c.want?.notLimits),
    };
    if (Object.keys(card).length) out.card = card;
    compiled.set(c, out);
  }
  return out;
}

/**
 * Whether a label's way out meets a clause's `unless`: none or one, or one whose generic mana
 * is within the bounds. X is the caster's to raise, so it meets a lower bound and no upper one.
 */
function unlessMeets(have: ReadLabel['unless'], want: boolean | UnlessClause): boolean {
  if (typeof want === 'boolean') return (have !== undefined) === want;
  const mana = have?.mana;
  if (mana === undefined) return false;
  if (want.minMana !== undefined && mana !== 'X' && mana < want.minMana) return false;
  if (want.maxMana !== undefined && (mana === 'X' || mana > want.maxMana)) return false;
  return true;
}

/** Whether one label meets a clause's label fields. */
function labelMeets(l: ReadLabel, c: LabelClause): boolean {
  if (c.anyLabels && !c.anyLabels.includes(l.label)) return false;
  if (c.kinds && (l.kind === undefined || !c.kinds.includes(l.kind))) return false;
  if (c.notKinds && l.kind !== undefined && c.notKinds.includes(l.kind)) return false;
  if (c.sides && !c.sides.includes(l.side)) return false;
  if (c.scopes && !c.scopes.includes(l.scope)) return false;
  if (c.speeds && (l.speed === undefined || !c.speeds.includes(l.speed))) return false;
  if (c.repeatable !== undefined && l.repeatable !== c.repeatable) return false;
  if (c.objects && !(l.object ?? []).some((o) => c.objects!.includes(o))) return false;
  if (c.notObjects && (l.object ?? []).some((o) => c.notObjects!.includes(o))) return false;
  if (c.durations && (l.duration === undefined || !c.durations.includes(l.duration))) return false;
  if (c.stats) {
    const st = l.stats;
    if (st === undefined || !compile(c).stats.some((re) => re.test(st))) return false;
  }
  if (c.notCost && l.cost?.some((p) => c.notCost!.includes(p))) return false;
  if (c.costs && !l.cost?.some((p) => c.costs!.includes(p))) return false;
  if (c.tokenTypes && !l.token?.types?.some((t) => c.tokenTypes!.includes(t))) return false;
  if (c.tokenSubtypes && !l.token?.subtypes?.some((t) => c.tokenSubtypes!.includes(t)))
    return false;
  if (c.tokenKeywords && !l.token?.keywords?.some((k) => c.tokenKeywords!.includes(k)))
    return false;
  if (c.tokenTemporary !== undefined && !!l.token?.temporary !== c.tokenTemporary) return false;
  if (c.tokenCapped !== undefined && (l.token?.most !== undefined) !== c.tokenCapped) return false;
  if (c.minUses !== undefined && l.uses !== undefined && l.uses < c.minUses) return false;
  if (c.maxCostMana !== undefined && (l.costMana ?? 0) > c.maxCostMana) return false;
  // A life cost of X is the payer's to choose, so it passes.
  if (c.maxCostLife !== undefined && typeof l.costLife === 'number' && l.costLife > c.maxCostLife)
    return false;
  if (c.unless !== undefined && !unlessMeets(l.unless, c.unless)) return false;
  const n = l.amount?.value;
  if (c.minAmount !== undefined && typeof n === 'number' && n < c.minAmount) return false;
  if (c.maxAmount !== undefined && (typeof n !== 'number' || n > c.maxAmount)) return false;
  if (c.varies !== undefined && !!l.amount?.varies !== c.varies) return false;
  if (c.amountX !== undefined && (n === 'X' && !l.amount?.varies) !== c.amountX) return false;
  // Cards put back on the library or exiled are spent but fill no graveyard (Brainstorm).
  const discarded = l.cards?.discarded ?? l.cards?.spent ?? 0;
  if (c.minSpent !== undefined && discarded < c.minSpent) return false;
  if (c.notNeeds && l.needs?.some((n) => c.notNeeds!.includes(n))) return false;
  if (c.condition !== undefined && l.condition !== c.condition) return false;
  if (c.faces && !c.faces.includes(l.face ?? 0)) return false;
  if (c.keywords && !l.keywords?.some((k) => c.keywords!.includes(k))) return false;
  if (c.notKeywords && l.keywords?.some((k) => c.notKeywords!.includes(k))) return false;
  if (c.limits) {
    const res = compile(c).limits;
    if (!l.limits.some((x) => res.some((re) => re.test(x)))) return false;
  }
  if (c.notLimits) {
    const res = compile(c).notLimits;
    if (l.limits.some((x) => res.some((re) => re.test(x)))) return false;
  }
  return true;
}

/**
 * The ways a want's object can be met, each with its card type and limits: its
 * alternatives, else each type it may be, else its kind. Shared limits go with each.
 */
function objectWays(o: ReadWantObject): { type: string; limits: string[] }[] {
  if (o.alts?.length)
    return o.alts.map((a) => ({ type: a.type, limits: [...o.limits, ...a.limits] }));
  if (o.types?.length) return o.types.map((type) => ({ type, limits: o.limits }));
  return [{ type: o.kind, limits: o.limits }];
}

/** Whether one want meets a clause's `want`, given its compiled limits. */
function wantMeets(w: ReadWant, c: WantClause, limits: RegExp[], notLimits: RegExp[]): boolean {
  // Met by the card alone, or only by the opponents: no reward for the rest of the deck.
  if (w.self && !c.self) return false;
  if (w.opponents && !c.opponents) return false;
  const named =
    (w.event !== undefined && c.events?.includes(w.event)) ||
    (w.state !== undefined && c.states?.includes(w.state));
  if ((c.events || c.states) && !named) return false;
  const o = w.object;
  if (c.kinds && (!o || !c.kinds.includes(o.kind))) return false;
  // The object must be what the clause names whichever way it is met: "a creature or a
  // token" wants no token, since any creature meets it.
  const ways = o ? objectWays(o) : [];
  const every = (test: (way: { type: string; limits: string[] }) => boolean) =>
    ways.length > 0 && ways.every(test);
  if (c.types && !every((x) => c.types!.includes(x.type))) return false;
  if (c.anyTypes && !ways.some((x) => c.anyTypes!.includes(x.type))) return false;
  const subtypesOf = (x: { limits: string[] }) =>
    x.limits.filter((l) => l.startsWith('subtype:')).map((l) => l.slice(8).split('|'));
  if (
    c.subtypes &&
    !every((x) => subtypesOf(x).some((s) => s.every((t) => c.subtypes!.includes(t))))
  )
    return false;
  if (c.limits && !every((x) => x.limits.some((l) => limits.some((re) => re.test(l)))))
    return false;
  if (c.notLimits && ways.some((x) => x.limits.some((l) => notLimits.some((re) => re.test(l)))))
    return false;
  if (c.counters && (w.counter === undefined || !c.counters.includes(w.counter))) return false;
  if (c.strengths && !c.strengths.includes(w.strength)) return false;
  if (c.who && (w.who === undefined || !c.who.includes(w.who))) return false;
  if (c.from && !c.from.includes(w.from)) return false;
  if (c.atMost !== undefined && !!w.atMost !== c.atMost) return false;
  if (c.spends && (w.spends === undefined || !c.spends.includes(w.spends))) return false;
  if (
    c.maxThreshold !== undefined &&
    (w.threshold === 'each' || (w.threshold ?? 1) > c.maxThreshold)
  )
    return false;
  if (c.minThreshold !== undefined && w.threshold !== 'each' && (w.threshold ?? 1) < c.minThreshold)
    return false;
  return true;
}

/** Whether one want meets a want clause (its self and opponents defaults included). */
export function wantClauseMatches(w: ReadWant, c: WantClause): boolean {
  const k = compileWant(c);
  return wantMeets(w, c, k.limits, k.notLimits);
}

const wantCompiled = new WeakMap<WantClause, { limits: RegExp[]; notLimits: RegExp[] }>();

function compileWant(c: WantClause): { limits: RegExp[]; notLimits: RegExp[] } {
  let out = wantCompiled.get(c);
  if (!out) {
    const res = (list: string[] | undefined) => (list ?? []).map((re) => new RegExp(re));
    out = { limits: res(c.limits), notLimits: res(c.notLimits) };
    wantCompiled.set(c, out);
  }
  return out;
}

/**
 * The card's labels that meet a clause's label fields, where its card fields
 * and want hold; with no `anyLabels`, every label of a card that meets it.
 */
/**
 * The abilities that give the card itself a keyword only while a condition
 * holds ("as long as it has eight or more counters, it has annihilator 2").
 * The keyword's own labels sit on that ability without the condition, so a
 * clause that asks for none leaves them out too.
 */
function grantedUnder(labels: ReadLabel[]): Set<number> {
  const out = new Set<number>();
  for (const m of labels)
    if (m.condition && m.kind === 'keyword' && m.side === 'yours' && m.object?.includes('self'))
      out.add(m.ability);
  return out;
}

/** Whether a label passes a clause's `condition: false`, a keyword granted under a condition counting as one. */
function unconditional(l: ReadLabel, c: LabelClause, under: Set<number>): boolean {
  return c.condition !== false || !under.has(l.ability);
}

/** Whether a label's own ability has a want meeting `abilityWant` and none meeting `notAbilityWant`. */
function abilityFed(card: CardRecord, c: LabelClause): (l: ReadLabel) => boolean {
  const yes = c.abilityWant;
  const no = c.notAbilityWant;
  if (!yes && !no) return () => true;
  const wants = cardWantsOf(card);
  const meets = (l: ReadLabel, d: WantClause) =>
    wants.some((w) => w.ability === l.ability && wantClauseMatches(w, d));
  return (l) => (!yes || meets(l, yes)) && (!no || !meets(l, no));
}

export function labelsMeeting(card: CardRecord, c: LabelClause): ReadLabel[] {
  const k = compile(c);
  if (k.card && !clauseMatches(card, k.card)) return [];
  const want = c.want;
  if (want && !cardWantsOf(card).some((w) => wantMeets(w, want, k.wantLimits, k.wantNotLimits)))
    return [];
  const labels = cardLabelsOf(card);
  if (!c.anyLabels) return labels;
  const under = grantedUnder(labels);
  const beside = (l: ReadLabel, d: LabelClause) =>
    labels.some((m) => m !== l && m.ability === l.ability && labelMeets(m, d));
  const fed = abilityFed(card, c);
  return labels.filter(
    (l) =>
      labelMeets(l, c) &&
      unconditional(l, c, under) &&
      fed(l) &&
      (!c.sameAbility || beside(l, c.sameAbility)) &&
      (!c.notSameAbility || !beside(l, c.notSameAbility)) &&
      (!c.notSameCard || !labels.some((m) => m !== l && labelMeets(m, c.notSameCard!))),
  );
}

/** Whether a card meets one label clause: its card fields, one label with every label field, and one want with every want field. */
export function labelClauseMatches(card: CardRecord, c: LabelClause): boolean {
  const k = compile(c);
  if (k.card && !clauseMatches(card, k.card)) return false;
  const want = c.want;
  if (want && !cardWantsOf(card).some((w) => wantMeets(w, want, k.wantLimits, k.wantNotLimits)))
    return false;
  if (!c.anyLabels) return true;
  const labels = cardLabelsOf(card);
  const under = grantedUnder(labels);
  const beside = (l: ReadLabel, d: LabelClause) =>
    labels.some((m) => m !== l && m.ability === l.ability && labelMeets(m, d));
  const fed = abilityFed(card, c);
  return labels.some(
    (l) =>
      labelMeets(l, c) &&
      unconditional(l, c, under) &&
      fed(l) &&
      (!c.sameAbility || beside(l, c.sameAbility)) &&
      (!c.notSameAbility || !beside(l, c.notSameAbility)) &&
      (!c.notSameCard || !labels.some((m) => m !== l && labelMeets(m, c.notSameCard!))),
  );
}

/**
 * Whether a card meets a definition given in both forms: `labels` where its
 * pack carries the reading, `match` otherwise. A card the labeller did not
 * read whole also meets it when `match` holds, since the unread sentence may
 * hold it: its effects, or its wants where a clause reads wants. Roles, display
 * tags, and strength effects read their definitions this way.
 */
export function cardMeets(card: CardRecord, match: Matcher, labels?: LabelClause[]): boolean {
  if (!cardIsRead(card) || !labels) return cardMatches(card, match);
  if (labels.some((c) => labelClauseMatches(card, c))) return true;
  const whole = cardReadWhole(card);
  const partly = !whole.effects || (!whole.wants && labels.some((c) => c.want !== undefined));
  return partly && cardMatches(card, match);
}

/**
 * Whether the card has the role. `mv` reads the card at another mana value
 * (an "or pay" cost the deck cannot meet), for roles with a mana value limit.
 */
export function cardHasRole(card: CardRecord, role: RoleDef, mv?: number): boolean {
  const at = mv !== undefined && mv !== card.mv ? { ...card, mv } : card;
  return cardMeets(at, role.match, role.labels);
}

/** Role ids the card has, in config order. */
export function cardRoleIds(card: CardRecord, config: BulkBrewConfig): string[] {
  return config.roles.roles.filter((r) => cardHasRole(card, r)).map((r) => r.id);
}

/** Whether any clause of the role, in either form, limits the mana value. */
export function roleLimitsMv(role: RoleDef): boolean {
  return [...role.match, ...(role.labels ?? [])].some(
    (c) => c.maxMv !== undefined || c.minMv !== undefined,
  );
}
