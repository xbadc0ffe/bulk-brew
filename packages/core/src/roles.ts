// Which roles a card has (config/roles.json). A role reads the labeller's
// reading where the pack carries it (CardRecord.L, decoded in reading.ts)
// and the role gives label clauses; it reads the Tagger tags otherwise: in a
// pack without the reading, and for a role with no label clauses. A card the
// labeller did not read whole keeps what its labels give and takes the tags'
// word for each role they did not give, since the unread sentence may hold it.

import type { BulkBrewConfig, LabelClause, Matcher, MatcherClause, RoleDef } from './config.ts';
import { cardMatches, clauseMatches } from './matchers.ts';
import { cardIsRead, cardLabelsOf, cardReadWhole, type ReadLabel } from './reading.ts';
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
  'durations',
  'maxCostMana',
  'minAmount',
  'maxAmount',
  'varies',
  'notNeeds',
  'condition',
  'faces',
  'notKeywords',
  'sameAbility',
  'notSameAbility',
  'notSameCard',
]);

interface CompiledClause {
  /** The card fields, as a tag matcher clause reads them; undefined when there are none. */
  card?: MatcherClause;
  limits: RegExp[];
  notLimits: RegExp[];
}

const compiled = new WeakMap<LabelClause, CompiledClause>();

function compile(c: LabelClause): CompiledClause {
  let out = compiled.get(c);
  if (!out) {
    const card = Object.fromEntries(
      Object.entries(c).filter(([k]) => !LABEL_FIELDS.has(k)),
    ) as MatcherClause;
    out = {
      limits: (c.limits ?? []).map((re) => new RegExp(re)),
      notLimits: (c.notLimits ?? []).map((re) => new RegExp(re)),
    };
    if (Object.keys(card).length) out.card = card;
    compiled.set(c, out);
  }
  return out;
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
  if (c.notCost && l.cost?.some((p) => c.notCost!.includes(p))) return false;
  if (c.maxCostMana !== undefined && (l.costMana ?? 0) > c.maxCostMana) return false;
  const n = l.amount?.value;
  if (c.minAmount !== undefined && typeof n === 'number' && n < c.minAmount) return false;
  if (c.maxAmount !== undefined && (typeof n !== 'number' || n > c.maxAmount)) return false;
  if (c.varies !== undefined && !!l.amount?.varies !== c.varies) return false;
  if (c.notNeeds && l.needs?.some((n) => c.notNeeds!.includes(n))) return false;
  if (c.condition !== undefined && l.condition !== c.condition) return false;
  if (c.faces && !c.faces.includes(l.face ?? 0)) return false;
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

/** Whether a card meets one label clause: its card fields, and one label with every label field. */
export function labelClauseMatches(card: CardRecord, c: LabelClause): boolean {
  const own = compile(c).card;
  if (own && !clauseMatches(card, own)) return false;
  if (!c.anyLabels) return true;
  const labels = cardLabelsOf(card);
  const beside = (l: ReadLabel, d: LabelClause) =>
    labels.some((m) => m !== l && m.ability === l.ability && labelMeets(m, d));
  return labels.some(
    (l) =>
      labelMeets(l, c) &&
      (!c.sameAbility || beside(l, c.sameAbility)) &&
      (!c.notSameAbility || !beside(l, c.notSameAbility)) &&
      (!c.notSameCard || !labels.some((m) => m !== l && labelMeets(m, c.notSameCard!))),
  );
}

/**
 * Whether a card meets a definition given in both forms: `labels` where its
 * pack carries the reading, `match` otherwise. A card the labeller did not
 * read whole also meets it when `match` holds, since the unread sentence may
 * hold it. Roles, display tags, and strength effects read their definitions this way.
 */
export function cardMeets(card: CardRecord, match: Matcher, labels?: LabelClause[]): boolean {
  if (!cardIsRead(card) || !labels) return cardMatches(card, match);
  if (labels.some((c) => labelClauseMatches(card, c))) return true;
  return !cardReadWhole(card).effects && cardMatches(card, match);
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
