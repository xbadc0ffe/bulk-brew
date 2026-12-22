// The labeller's reading as the data pack carries it: CardRecord.labels,
// CardRecord.wants, and CardRecord.unread. The pipeline writes them with
// encodeReading; consumers read them with cardLabelsOf and cardWantsOf. Short
// keys, yes-or-no and small choices as letters in one flags string, defaults
// left out, no text: what each ability makes and wants, never how the card
// words it. The apps never run the labeller (its grammar is large and stays out
// of the bundle), so this file imports only its types. The keys are on
// PackLabel and PackWant (types.ts), the letters below; SPEC.md "Data pack"
// describes the fields. A later change adds keys or letters and never gives an
// old one a new meaning, so older readers stay right.

import type { Whose } from './labeller/grammar.ts';
import type { CardLabel, LabelScope, LabelSide, LabelSpeed } from './labeller/labels.ts';
import type { CardWant, WantFrom, WantStrength, WantWho } from './labeller/wants.ts';
import type { CardRecord, PackLabel, PackWant } from './types.ts';

/** One letter per cost part (COST_PARTS in labeller/labels.ts). */
export const COST_CODES: Readonly<Record<string, string>> = {
  mana: 'm',
  tap: 't',
  untap: 'u',
  energy: 'e',
  loyalty: 'y',
  sacrifice: 's',
  'sacrifice-self': 'S',
  discard: 'd',
  'discard-self': 'D',
  exile: 'x',
  'exile-self': 'X',
  life: 'l',
  counters: 'c',
  'tap-other': 'T',
  return: 'r',
  'return-self': 'R',
  other: 'o',
};

/** The letters of `PackLabel.f`, written in this order. A letter left out means the default. */
export const LABEL_FLAGS = {
  repeatable: 'r',
  /** Speed; neither letter: the card does not say. */
  instant: 'I',
  sorcery: 'S',
  /** Scope; neither letter: one. */
  several: 'm',
  all: 'a',
  /** Side; neither letter: yours. */
  opponents: 'o',
  both: 'b',
  /** The amount varies with a count, a stat, or a quantity the text gives. */
  varies: 'v',
  condition: 'c',
  partial: 'p',
} as const;

/** The letters of `PackWant.f`, written in this order. A letter left out means the default. */
export const WANT_FLAGS = {
  /** From; none of the three: a trigger. */
  condition: 'C',
  cost: 'P',
  effect: 'E',
  /** Strength; none of the three: needs. */
  scales: 's',
  bonus: 'b',
  drawback: 'd',
  /** Who; none of the three: you. */
  whoOpponent: 'o',
  whoAny: 'a',
  whoNobody: 'n',
  /** Whose the object is; neither letter: yours. */
  objectOpponents: 'O',
  objectAnyones: 'A',
  atMost: 'm',
  self: 'x',
  opponents: 'v',
} as const;

/** A label as a consumer reads it: `CardLabel` without its text, record paths, or details. */
export interface ReadLabel {
  label: string;
  /** Index of the ability in the labeller's reading of the card. */
  ability: number;
  repeatable: boolean;
  speed?: LabelSpeed;
  scope: LabelScope;
  side: LabelSide;
  kind?: string;
  /** The kinds or card types it acts on. */
  object?: string[];
  /** A number or X, and whether it varies with a count, a stat, or the text. */
  amount?: { value?: number | 'X'; varies?: true };
  limits: string[];
  /** The ability's cost parts beyond casting the card, in printed order (COST_CODES' keys). */
  cost?: string[];
  /** The mana in that cost; absent for none. */
  costMana?: number;
  /** What it needs of your own to work ("combat", "creature-you-control"). */
  needs?: string[];
  /** The keywords it grants ("trample", "flying"). */
  keywords?: string[];
  /** The face its ability is printed on, for a card with several; absent for the first. */
  face?: number;
  /** The ability or the record has a condition. */
  condition: boolean;
  /** The same ability holds a sentence the labeller could not read. */
  partial: boolean;
}

/** A want as a consumer reads it: `CardWant` without its text, qualifiers, or makers. */
export interface ReadWant {
  ability: number;
  from: WantFrom;
  event?: string;
  state?: string;
  object?: { kind: string; types?: string[]; subtypes?: string[]; whose: Whose };
  /** Who does it or holds the state; absent when the text names nobody. */
  who?: WantWho;
  threshold?: number | 'each';
  atMost: boolean;
  /** The kind of counter ("+1/+1"). */
  counter?: string;
  strength: WantStrength;
  /** The card meets it by itself. */
  self: boolean;
  /** It wants something of the opponents. */
  opponents: boolean;
}

function costCode(part: string): string {
  const code = COST_CODES[part];
  if (!code) throw new Error(`cost part "${part}" has no letter in COST_CODES (reading.ts)`);
  return code;
}

/** The subtypes an object names, its alternatives' included: "a Swamp or a Mountain". */
function subtypesOf(o: NonNullable<CardWant['object']>): string[] {
  const limits = [...o.limits, ...(o.alts ?? []).flatMap((a) => a.limits)];
  const out: string[] = [];
  for (const l of limits)
    if (l.startsWith('subtype:') && !out.includes(l.slice(8))) out.push(l.slice(8));
  return out;
}

export function encodeLabel(l: CardLabel): PackLabel {
  const F = LABEL_FLAGS;
  const amount = l.amount;
  let f = '';
  if (l.repeatable) f += F.repeatable;
  if (l.speed) f += l.speed === 'instant' ? F.instant : F.sorcery;
  if (l.scope !== 'one') f += l.scope === 'several' ? F.several : F.all;
  if (l.side !== 'yours') f += l.side === 'opponents' ? F.opponents : F.both;
  if (amount && (amount.each || amount.stat || amount.text)) f += F.varies;
  if (l.condition) f += F.condition;
  if (l.partial) f += F.partial;
  // This key order gzips about half a percent of the pack smaller than others tried.
  const out: PackLabel = { l: l.label };
  if (l.kind) out.k = l.kind;
  if (l.object?.length) out.o = [...l.object];
  if (amount?.value !== undefined) out.n = amount.value;
  if (f) out.f = f;
  if (l.limits.length) out.m = [...l.limits];
  if (l.cost?.parts.length) out.p = l.cost.parts.map(costCode).join('');
  if (l.cost?.mana) out.c = l.cost.mana;
  if (l.needs?.length) out.d = [...l.needs];
  if (l.keywords?.length) out.w = [...l.keywords];
  if (l.face) out.e = l.face;
  if (l.ability) out.a = l.ability;
  return out;
}

/** A want in the pack's form; undefined for an unread one, which `unread` on the card stands for. */
export function encodeWant(w: CardWant): PackWant | undefined {
  if (w.unread !== undefined) return undefined;
  const F = WANT_FLAGS;
  const o = w.object;
  let f = '';
  if (w.from !== 'trigger') f += F[w.from];
  if (w.strength !== 'needs') f += F[w.strength];
  if (w.who !== 'you')
    f += w.who === 'opponent' ? F.whoOpponent : w.who === 'any' ? F.whoAny : F.whoNobody;
  if (o && o.whose !== 'yours') f += o.whose === 'opponent' ? F.objectOpponents : F.objectAnyones;
  if (w.atMost) f += F.atMost;
  if (w.self) f += F.self;
  if (w.opponents) f += F.opponents;
  const out: PackWant = {};
  if (w.event) out.e = w.event;
  if (w.state) out.s = w.state;
  if (o) {
    out.o = o.kind;
    if (o.types?.length) out.t = [...o.types];
    const subtypes = subtypesOf(o);
    if (subtypes.length) out.b = subtypes;
  }
  if (f) out.f = f;
  if (w.threshold !== undefined) out.n = w.threshold;
  if (w.counter) out.k = w.counter;
  if (w.ability) out.a = w.ability;
  return out;
}

/**
 * The fields a card record gets from the labeller's reading of it, each left
 * out when empty: its labels, its read wants, and `unread` when an effect
 * sentence (1), a want's trigger, condition, or cost (2), or both (3) went unread.
 */
export function encodeReading(
  labels: readonly CardLabel[],
  wants: readonly CardWant[],
  effectsRead: boolean,
): Pick<CardRecord, 'labels' | 'wants' | 'unread'> {
  const out: Pick<CardRecord, 'labels' | 'wants' | 'unread'> = {};
  if (labels.length) out.labels = labels.map(encodeLabel);
  const read = wants.flatMap((w) => encodeWant(w) ?? []);
  if (read.length) out.wants = read;
  const unread = (effectsRead ? 0 : 1) | (wants.some((w) => w.unread !== undefined) ? 2 : 0);
  if (unread) out.unread = unread;
  return out;
}

function costParts(code: string): string[] {
  const parts = Object.keys(COST_CODES);
  // A letter this build does not know is a newer cost part: the closest meaning is "other".
  return [...code].map((ch) => parts.find((p) => COST_CODES[p] === ch) ?? 'other');
}

/** A card's labels from the pack, expanded; empty for a card with none or an unlabelled pack. */
export function cardLabelsOf(card: Pick<CardRecord, 'labels'>): ReadLabel[] {
  const F = LABEL_FLAGS;
  return (card.labels ?? []).map((p) => {
    const f = p.f ?? '';
    const out: ReadLabel = {
      label: p.l,
      ability: p.a ?? 0,
      repeatable: f.includes(F.repeatable),
      scope: f.includes(F.several) ? 'several' : f.includes(F.all) ? 'all' : 'one',
      side: f.includes(F.opponents) ? 'opponents' : f.includes(F.both) ? 'both' : 'yours',
      limits: p.m ? [...p.m] : [],
      condition: f.includes(F.condition),
      partial: f.includes(F.partial),
    };
    if (f.includes(F.instant)) out.speed = 'instant';
    else if (f.includes(F.sorcery)) out.speed = 'sorcery';
    if (p.k !== undefined) out.kind = p.k;
    if (p.o) out.object = [...p.o];
    if (p.n !== undefined || f.includes(F.varies)) {
      out.amount = {};
      if (p.n !== undefined) out.amount.value = p.n;
      if (f.includes(F.varies)) out.amount.varies = true;
    }
    if (p.p) out.cost = costParts(p.p);
    if (p.c) out.costMana = p.c;
    if (p.d) out.needs = [...p.d];
    if (p.w) out.keywords = [...p.w];
    if (p.e) out.face = p.e;
    return out;
  });
}

/** A card's read wants from the pack, expanded; empty for a card with none or an unlabelled pack. */
export function cardWantsOf(card: Pick<CardRecord, 'wants'>): ReadWant[] {
  const F = WANT_FLAGS;
  return (card.wants ?? []).map((p) => {
    const f = p.f ?? '';
    const has = (letter: string) => f.includes(letter);
    const out: ReadWant = {
      ability: p.a ?? 0,
      from: has(F.condition)
        ? 'condition'
        : has(F.cost)
          ? 'cost'
          : has(F.effect)
            ? 'effect'
            : 'trigger',
      atMost: has(F.atMost),
      strength: has(F.scales)
        ? 'scales'
        : has(F.bonus)
          ? 'bonus'
          : has(F.drawback)
            ? 'drawback'
            : 'needs',
      self: has(F.self),
      opponents: has(F.opponents),
    };
    if (p.e !== undefined) out.event = p.e;
    if (p.s !== undefined) out.state = p.s;
    if (p.o !== undefined) {
      const whose = has(F.objectOpponents) ? 'opponent' : has(F.objectAnyones) ? 'any' : 'yours';
      out.object = { kind: p.o, whose };
      if (p.t) out.object.types = [...p.t];
      if (p.b) out.object.subtypes = [...p.b];
    }
    if (has(F.whoOpponent)) out.who = 'opponent';
    else if (has(F.whoAny)) out.who = 'any';
    else if (!has(F.whoNobody)) out.who = 'you';
    if (p.n !== undefined) out.threshold = p.n;
    if (p.k !== undefined) out.counter = p.k;
    return out;
  });
}

/** Whether the labeller read the card whole: its effect sentences, and its wants' triggers, conditions, and costs. */
export function cardReadWhole(card: Pick<CardRecord, 'unread'>): {
  effects: boolean;
  wants: boolean;
} {
  const u = card.unread ?? 0;
  return { effects: (u & 1) === 0, wants: (u & 2) === 0 };
}
