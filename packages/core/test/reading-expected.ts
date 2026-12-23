// What the pack's table form carries of a reading (reading.ts), read from the
// labeller's own records: what cardLabelsOf and cardWantsOf must give back.
// Shared by the core round trip on fixture cards and the pipeline's on the pack.
import type { CardLabel } from '../src/labeller/labels.ts';
import { labelTrigger, type PlacedWant, type ReadLabel, type ReadWant } from '../src/reading.ts';

/**
 * What a consumer should get back for a label: every kept field, read from the record itself,
 * and its trigger from the card's wants.
 */
export function expectedLabel(l: CardLabel, wants: readonly PlacedWant[] = []): ReadLabel {
  const out: ReadLabel = {
    label: l.label,
    ability: l.ability,
    repeatable: l.repeatable,
    scope: l.scope,
    side: l.side,
    limits: l.limits,
    condition: Boolean(l.condition),
    partial: l.partial === true,
    choice: Boolean(l.choice),
  };
  if (l.speed) out.speed = l.speed;
  if (l.kind) out.kind = l.kind;
  if (l.object?.length) out.object = l.object;
  const a = l.amount;
  const varies = Boolean(a?.each || a?.stat || a?.text);
  if (a?.value !== undefined || varies)
    out.amount = {
      ...(a?.value !== undefined ? { value: a.value } : {}),
      ...(varies ? { varies: true as const } : {}),
    };
  if (l.cost?.parts.length) out.cost = l.cost.parts;
  if (l.cost?.mana) out.costMana = l.cost.mana;
  if (l.cost?.life !== undefined) out.costLife = l.cost.life;
  if (l.cost?.energy !== undefined) out.costEnergy = l.cost.energy;
  if (l.cost?.counters !== undefined) out.costCounters = l.cost.counters;
  if (l.uses !== undefined) out.uses = l.uses;
  const trigger = labelTrigger(l, wants);
  if (trigger) out.trigger = trigger;
  if (l.granted) out.granted = true;
  if (l.unless) out.unless = l.unless.mana !== undefined ? { mana: l.unless.mana } : {};
  if (l.needs?.length) out.needs = l.needs;
  if (l.keywords?.length) out.keywords = l.keywords;
  if (l.face) out.face = l.face;
  if (l.stats) out.stats = l.stats;
  if (l.duration) out.duration = l.duration;
  if (l.cards)
    out.cards = {
      gained: l.cards.gained,
      spent: l.cards.spent,
      ...(l.cards.discarded !== undefined ? { discarded: l.cards.discarded } : {}),
    };
  if (l.token) {
    const t = l.token;
    const c = t.count;
    out.token = {
      types: t.types,
      subtypes: t.subtypes,
      count: {
        ...(c.value !== undefined ? { value: c.value } : {}),
        ...(c.each || c.stat || c.text ? { varies: true as const } : {}),
      },
      ...(t.power !== undefined ? { power: t.power } : {}),
      ...(t.toughness !== undefined ? { toughness: t.toughness } : {}),
      ...(t.colors?.length ? { colors: t.colors } : {}),
      ...(t.keywords?.length ? { keywords: t.keywords } : {}),
      ...(t.temporary ? { temporary: true as const } : {}),
      ...(t.most !== undefined ? { most: t.most } : {}),
    };
  }
  return out;
}

/** What a consumer should get back for a read want. */
export function expectedWant(w: PlacedWant): ReadWant {
  const out: ReadWant = {
    ability: w.ability,
    from: w.from,
    atMost: w.atMost === true,
    strength: w.strength,
    self: w.self === true,
    opponents: w.opponents === true,
    granted: w.granted === true,
  };
  if (w.orSelf) out.orSelf = true;
  if (w.event) out.event = w.event;
  if (w.state) out.state = w.state;
  if (w.object) {
    const o = w.object;
    out.object = {
      kind: o.kind,
      select: o.kind === 'self' ? 'self' : o.select,
      whose: o.whose,
      limits: o.limits,
    };
    if (o.types?.length) out.object.types = o.types;
    if (o.alts?.length)
      out.object.alts = o.alts.map((x) => ({
        type: x.type,
        limits: x.limits,
        ...(x.whose ? { whose: x.whose } : {}),
      }));
    const subtypes = [
      ...new Set(
        [...o.limits, ...(o.alts ?? []).flatMap((x) => x.limits)]
          .filter((x) => x.startsWith('subtype:'))
          .map((x) => x.slice('subtype:'.length)),
      ),
    ];
    if (subtypes.length) out.object.subtypes = subtypes;
    if (o.count?.value !== undefined) out.object.count = o.count.value;
  }
  if (w.who) out.who = w.who;
  if (w.threshold !== undefined) out.threshold = w.threshold;
  if (w.counter) out.counter = w.counter;
  if (w.color) out.color = w.color;
  if (w.qualifiers?.length) out.qualifiers = w.qualifiers;
  if (w.spends) out.spends = w.spends;
  if (w.madeBy?.length) out.madeBy = w.madeBy;
  if (w.place) out.place = w.place;
  return out;
}
