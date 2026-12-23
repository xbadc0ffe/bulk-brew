// The labeller's reading as the data pack carries it. Each distinct label and
// read want is written once, in the pack's `labelTable` and `wantTable`, most
// used first; a card's `L` and `W` point into them with small numbers and say
// which ability each entry belongs to, and `unread` says what went unread. An
// entry has short keys, yes-or-no and small choices as letters in one flags
// string, defaults left out, and no text: what each ability makes and wants,
// never how the card words it. The pipeline writes it with encodeReadings; a
// CardIndex ties each card to its pack's tables once (resolveReading), and
// cardLabelsOf and cardWantsOf expand them. The apps never run the labeller
// (its grammar is large and stays out of the bundle), so this file imports
// only its types. The keys are on PackLabel and PackWant (types.ts), the
// letters below; SPEC.md "Data pack" describes the form. A change that gives
// a key or letter a new meaning raises READING_FORM, so an older reader treats
// the pack as unlabelled instead of misreading it.

import type { Whose } from './labeller/grammar.ts';
import type {
  CardLabel,
  LabelScope,
  LabelSide,
  LabelSpeed,
  LabelToken,
} from './labeller/labels.ts';
import type {
  CardWant,
  PiecePlace,
  WantFrom,
  WantReading,
  WantStrength,
  WantWho,
} from './labeller/wants.ts';
import type {
  CardRecord,
  DataPack,
  PackAlternative,
  PackLabel,
  PackToken,
  PackWant,
} from './types.ts';

/** The form of the reading this build writes and reads: `DataPack.reading.form`. */
export const READING_FORM = 1;

/** One letter per cost part (COST_PARTS in labeller/labels.ts). */
export const COST_CODES: Readonly<Record<string, string>> = {
  mana: 'm',
  colorless: 'C',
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
  'tuck-self': 'K',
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
  /** The amount varies with a count, a stat, or a quantity the text gives; also `PackToken.f`. */
  varies: 'v',
  condition: 'c',
  partial: 'p',
  /** The caster's choice of an optional cost ("if it was kicked"); never also `condition`. */
  choice: 'k',
  /** A way out another player may take ("unless its controller pays {3}"): `CardLabel.unless`. */
  unless: 'w',
  /** It belongs to an ability the card gives in quotes to another permanent, a token, or you. */
  granted: 'g',
  /** Its trigger watches for something narrower than a kind and whose it is (ReadLabel.trigger). */
  narrow: 'n',
  /** Its trigger is the card's own event only ("this creature attacks", "~ enters"). */
  own: 'x',
} as const;

/** The letters of `PackToken.f`. */
export const TOKEN_FLAGS = {
  /** How many varies with a count, a stat, or the text: the same letter as LABEL_FLAGS.varies. */
  varies: 'v',
  /** The same ability takes it away again: sacrificed or exiled at end of combat or turn. */
  temporary: 't',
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
  granted: 'g',
  /** The other half of "~ or another creature dies" (`CardWant.orSelf`). */
  orSelf: 'r',
} as const;

/** A token as a consumer reads it: `LabelToken` without its name or text. */
export interface ReadToken {
  types: string[];
  subtypes: string[];
  power?: string;
  toughness?: string;
  /** How many: a number or X, and whether it varies with a count, a stat, or the text. */
  count: { value?: number | 'X'; varies?: true };
  /** Color letters ("W", "B"; "C" for colorless); absent when the text gives none. */
  colors?: string[];
  /** Its keywords, lower case ("lifelink", "changeling": every creature type). */
  keywords?: string[];
  /** The same ability takes it away again (Kavaron Harrier's attacker, a copy exiled at end of turn). */
  temporary?: true;
  /** The most the ability keeps at once: it makes one only while you control fewer of its kind (Ophiomancer is 1). */
  most?: number;
}

/**
 * What a label's trigger watches for, from the wants read off the trigger: the events they name,
 * whether one watches for something narrower than a kind and whose it is (a limit other than
 * NOT_NARROWING: "creatures with counters", "a red spell"), and whether all are the card's own.
 */
export interface ReadTrigger {
  /** Want events ("enters", "attack", "cast"), "step" for a step or end of combat, "other" for none read. */
  events: string[];
  narrow: boolean;
  own: boolean;
}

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
  /** The life that cost pays ("Pay 50 life"); absent for none or a life total in words. */
  costLife?: number | 'X';
  /** The energy that cost pays ("Pay eight {E}" is 8); absent for none. */
  costEnergy?: number | 'X';
  /** The counters that cost removes ("Remove three quest counters" is 3, all of them X); absent for none. */
  costCounters?: number | 'X';
  /** How many times a repeatable ability works where the card fixes it (two Saga chapters); absent when open. */
  uses?: number;
  /** Its trigger, for an ability with one (ReadTrigger). */
  trigger?: ReadTrigger;
  /** It belongs to an ability the card gives in quotes to another permanent, a token, or you. */
  granted?: true;
  /** What it needs of your own to work ("combat", "creature-you-control"). */
  needs?: string[];
  /** The keywords it grants ("trample", "flying"). */
  keywords?: string[];
  /** The face its ability is printed on, for a card with several; absent for the first. */
  face?: number;
  /** The ability or the record has a condition. */
  condition: boolean;
  /**
   * A way out another player may take ("unless its controller pays {3}"), with the generic mana
   * it asks where a plain payment is all it asks (`CardLabel.unless`).
   */
  unless?: { mana?: number | 'X' };
  /** The same ability holds a sentence the labeller could not read. */
  partial: boolean;
  /** It works only if the caster pays an optional cost: kicker, bargain, a gift (`CardLabel.choice`). */
  choice: boolean;
  /** A pump's stats ("+2/+2"). */
  stats?: string;
  /** How long it lasts ("end-of-turn", "while"). */
  duration?: string;
  /** Cards into your hand and out of it; `discarded` when not all the spent go to your graveyard. */
  cards?: { gained: number; spent: number; discarded?: number };
  /** The token it makes. */
  token?: ReadToken;
}

/** A want's object as a consumer reads it: `EffectObject` without its text. */
export interface ReadWantObject {
  kind: string;
  /**
   * How it is chosen: target, each, chosen, attached, referenced, you, or self. Absent in a pack
   * written before the reading carried it.
   */
  select?: string;
  types?: string[];
  /** The subtypes its limits and alternatives name, any one of them ("Elf"). */
  subtypes?: string[];
  whose: Whose;
  /** Every limit, the subtypes' included ("subtype:Elf", "another", "power<=2"). */
  limits: string[];
  /** Alternatives with limits of their own ("a creature or Vehicle"). */
  alts?: { type: string; limits: string[]; whose?: Whose }[];
  /** How many the text names ("two target creatures"). */
  count?: number | 'X';
}

/** A want as a consumer reads it: `CardWant` without its text. */
export interface ReadWant {
  ability: number;
  from: WantFrom;
  event?: string;
  state?: string;
  object?: ReadWantObject;
  /** Who does it or holds the state; absent when the text names nobody. */
  who?: WantWho;
  threshold?: number | 'each';
  atMost: boolean;
  /** The kind of counter ("+1/+1"). */
  counter?: string;
  /** A color the state names (devotion). */
  color?: string;
  /** Qualifiers ("this-turn", "first-each-turn"). */
  qualifiers?: string[];
  /** A cost or effect pays with the object ("sacrifice", "exile"): the want is the thing spent. */
  spends?: string;
  strength: WantStrength;
  /** The card meets it by itself. */
  self: boolean;
  /** The card's other abilities that make it. */
  madeBy?: number[];
  /** It wants something of the opponents. */
  opponents: boolean;
  /** It belongs to an ability the card gives in quotes to another permanent, a token, or you. */
  granted: boolean;
  /** The other half of "~ or another creature you control dies": the card's own half is a want of its own. */
  orSelf?: true;
  /** Where in the ability it stands; absent for an effect's want and a keyword's. */
  place?: PiecePlace;
}

/** A want with the place of the piece it was read from, which `CardWant` does not hold. */
export type PlacedWant = CardWant & { place?: PiecePlace };

/** One card's reading as the labeller gives it, for encodeReadings. */
export interface CardReading {
  labels: readonly CardLabel[];
  wants: readonly PlacedWant[];
  /** Every effect sentence was read. */
  effectsRead: boolean;
}

function costCode(part: string): string {
  const code = COST_CODES[part];
  if (!code) throw new Error(`cost part "${part}" has no letter in COST_CODES (reading.ts)`);
  return code;
}

const varies = (a: { each?: unknown; stat?: unknown; text?: unknown } | undefined): boolean =>
  !!a && !!(a.each || a.stat || a.text);

function encodeToken(t: LabelToken): PackToken {
  const out: PackToken = {};
  if (t.types.length) out.t = [...t.types];
  if (t.subtypes.length) out.b = [...t.subtypes];
  if (t.power !== undefined) out.p = t.power;
  if (t.toughness !== undefined) out.h = t.toughness;
  if (t.count.value !== undefined) out.n = t.count.value;
  const f =
    (varies(t.count) ? TOKEN_FLAGS.varies : '') + (t.temporary ? TOKEN_FLAGS.temporary : '');
  if (f) out.f = f;
  if (t.most !== undefined) out.m = t.most;
  // One letter per color; a value that is no single letter has no place in the string.
  const colors = (t.colors ?? []).filter((c) => /^[WUBRGC]$/.test(c));
  if (colors.length) out.c = colors.join('');
  if (t.keywords?.length) out.w = [...t.keywords];
  return out;
}

/**
 * Limits on what a trigger watches for that say only which one or whose it is; one that leaves
 * out a type or subtype ("a noncreature spell", "a non-Human creature") narrows nothing much either.
 */
const NOT_NARROWING = new Set([
  'another',
  'nontoken',
  'token',
  'attached',
  'equipped',
  'enchanted',
  'holder',
  'targets',
  'targets-yours',
]);

/** "At the beginning of your upkeep", "at end of combat": a step, which no want names. */
const STEP_TRIGGER = /^(?:the beginning of|(?:the )?end of combat)\b/i;

/**
 * A label's trigger as the reading carries it, from the wants read off the same ability's
 * trigger (and the same side of a grant); undefined for a label without one.
 */
export function labelTrigger(l: CardLabel, wants: readonly PlacedWant[]): ReadTrigger | undefined {
  if (!l.trigger) return undefined;
  const own = wants.filter(
    (w) =>
      w.unread === undefined &&
      w.from === 'trigger' &&
      w.ability === l.ability &&
      !!w.granted === !!l.granted,
  );
  const events: string[] = [];
  for (const w of own) {
    const e = w.event ?? w.state;
    if (e && !events.includes(e)) events.push(e);
  }
  if (STEP_TRIGGER.test(l.trigger) && !events.includes('step')) events.unshift('step');
  if (!events.length) events.push('other');
  return {
    events,
    narrow: own.some(
      (w) =>
        !w.self &&
        (w.object?.limits ?? []).some(
          (x) => !NOT_NARROWING.has(x) && !/^not-(?:type|subtype):/.test(x),
        ),
    ),
    own: own.length > 0 && own.every((w) => w.self),
  };
}

/** A label as a label table entry: everything the form keeps but its ability. */
export function encodeLabel(l: CardLabel, trigger?: ReadTrigger): PackLabel {
  const F = LABEL_FLAGS;
  const amount = l.amount;
  let f = '';
  if (l.repeatable) f += F.repeatable;
  if (l.speed) f += l.speed === 'instant' ? F.instant : F.sorcery;
  if (l.scope !== 'one') f += l.scope === 'several' ? F.several : F.all;
  if (l.side !== 'yours') f += l.side === 'opponents' ? F.opponents : F.both;
  if (varies(amount)) f += F.varies;
  if (l.condition) f += F.condition;
  if (l.partial) f += F.partial;
  if (l.choice) f += F.choice;
  if (l.unless) f += F.unless;
  if (l.granted) f += F.granted;
  if (trigger?.narrow) f += F.narrow;
  if (trigger?.own) f += F.own;
  const out: PackLabel = { l: l.label };
  if (l.kind) out.k = l.kind;
  if (l.object?.length) out.o = [...l.object];
  if (amount?.value !== undefined) out.n = amount.value;
  if (f) out.f = f;
  if (l.limits.length) out.m = [...l.limits];
  if (l.cost?.parts.length) out.p = l.cost.parts.map(costCode).join('');
  if (l.cost?.mana) out.c = l.cost.mana;
  if (l.cost?.life !== undefined) out.i = l.cost.life;
  if (l.unless?.mana !== undefined) out.y = l.unless.mana;
  if (l.needs?.length) out.d = [...l.needs];
  if (l.keywords?.length) out.w = [...l.keywords];
  if (l.face) out.e = l.face;
  if (l.stats) out.s = l.stats;
  if (l.duration) out.u = l.duration;
  if (l.cards)
    out.g =
      l.cards.discarded !== undefined
        ? [l.cards.gained, l.cards.spent, l.cards.discarded]
        : [l.cards.gained, l.cards.spent];
  if (l.token) out.t = encodeToken(l.token);
  if (trigger) out.r = [...trigger.events];
  if (l.uses !== undefined) out.h = l.uses;
  if (l.cost?.energy !== undefined) out.q = l.cost.energy;
  if (l.cost?.counters !== undefined) out.b = l.cost.counters;
  return out;
}

/** A read want as a want table entry, without its ability; undefined for an unread one, which `unread` on the card stands for. */
export function encodeWant(w: PlacedWant): PackWant | undefined {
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
  if (w.granted) f += F.granted;
  if (w.orSelf) f += F.orSelf;
  const out: PackWant = {};
  if (w.event) out.e = w.event;
  if (w.state) out.s = w.state;
  if (o) {
    out.o = o.kind;
    // The card itself is always "self"; anything else says how it is chosen.
    if (o.kind !== 'self') out.g = o.select;
    if (o.types?.length) out.t = [...o.types];
    if (o.limits.length) out.m = [...o.limits];
    if (o.alts?.length)
      out.x = o.alts.map((a) => {
        const alt: PackAlternative = { t: a.type };
        if (a.limits.length) alt.m = [...a.limits];
        if (a.whose) alt.w = a.whose;
        return alt;
      });
    if (o.count?.value !== undefined) out.h = o.count.value;
  }
  if (f) out.f = f;
  if (w.threshold !== undefined) out.n = w.threshold;
  if (w.counter) out.k = w.counter;
  if (w.color) out.c = w.color;
  if (w.qualifiers?.length) out.q = [...w.qualifiers];
  if (w.spends) out.p = w.spends;
  if (w.madeBy?.length) out.y = [...w.madeBy];
  if (w.place) out.w = w.place;
  return out;
}

/** Each want of a reading with the place of the piece it came from; an effect's want and a keyword's have none. */
export function placedWants(reading: WantReading): PlacedWant[] {
  return reading.wants.map((w) => {
    // A piece and the wants read from it share the ability, the side, and the span.
    const piece =
      w.from === 'effect'
        ? undefined
        : reading.pieces.find(
            (p) =>
              p.ability === w.ability &&
              p.from === w.from &&
              p.start === w.start &&
              p.end === w.end,
          );
    return piece ? { ...w, place: piece.place } : w;
  });
}

/** Distinct entries by their JSON, then renumbered most used first, ties in order of first use. */
function interner<T>() {
  const keys = new Map<string, number>();
  const entries: T[] = [];
  const uses: number[] = [];
  return {
    add(e: T): number {
      const key = JSON.stringify(e);
      let i = keys.get(key);
      if (i === undefined) {
        i = entries.length;
        keys.set(key, i);
        entries.push(e);
        uses.push(0);
      }
      uses[i]!++;
      return i;
    },
    /** The table, and each first-use number's place in it. */
    finish(): { table: T[]; at: number[] } {
      const order = entries.map((_, i) => i).sort((a, b) => uses[b]! - uses[a]! || a - b);
      const at: number[] = [];
      order.forEach((old, n) => (at[old] = n));
      return { table: order.map((i) => entries[i]!), at };
    },
  };
}

/** References in a card's order: a negative number -(a + 1) before the first entry of each ability a other than the one before it (0 at the start). */
function refsOf(items: readonly { ref: number; ability: number }[], at: number[]): number[] {
  const out: number[] = [];
  let ability = 0;
  for (const x of items) {
    if (x.ability !== ability) {
      out.push(-x.ability - 1);
      ability = x.ability;
    }
    out.push(at[x.ref]!);
  }
  return out;
}

/** Every reading of a pack, in its card order, as the pack's two tables and each card's `L`, `W`, and `unread`. The same readings give the same bytes. */
export function encodeReadings(readings: readonly CardReading[]): {
  labelTable: PackLabel[];
  wantTable: PackWant[];
  cards: Pick<CardRecord, 'L' | 'W' | 'unread'>[];
} {
  const labels = interner<PackLabel>();
  const wants = interner<PackWant>();
  const read = readings.map((r) => ({
    labels: r.labels.map((l) => ({
      ref: labels.add(encodeLabel(l, labelTrigger(l, r.wants))),
      ability: l.ability,
    })),
    wants: r.wants.flatMap((w) => {
      const e = encodeWant(w);
      return e ? [{ ref: wants.add(e), ability: w.ability }] : [];
    }),
    unread: (r.effectsRead ? 0 : 1) | (r.wants.some((w) => w.unread !== undefined) ? 2 : 0),
  }));
  const lt = labels.finish();
  const wt = wants.finish();
  return {
    labelTable: lt.table,
    wantTable: wt.table,
    cards: read.map((r) => {
      const out: Pick<CardRecord, 'L' | 'W' | 'unread'> = {};
      if (r.labels.length) out.L = refsOf(r.labels, lt.at);
      if (r.wants.length) out.W = refsOf(r.wants, wt.at);
      if (r.unread) out.unread = r.unread;
      return out;
    }),
  };
}

// ---------------------------------------------------------------- reading

interface Tables {
  labels: readonly PackLabel[];
  wants: readonly PackWant[];
}

// Each card of a resolved pack holds its pack's tables under this key. A symbol
// key survives a spread copy ({ ...card, mv }) and stays out of JSON.
const TABLES = Symbol('reading tables');
type Tied = { [TABLES]?: Tables };

/** Whether every reference is an index of the table or an ability switch. */
function refsFit(refs: unknown, size: number): boolean {
  return (
    refs === undefined ||
    (Array.isArray(refs) && refs.every((n) => Number.isInteger(n) && (n as number) < size))
  );
}

/**
 * Ties every card of the pack to its tables, once, so cardLabelsOf and
 * cardWantsOf can expand them; true when it did. A pack without a reading,
 * in a form this build does not read, or with a reference outside its tables
 * reads as unlabelled, never misread. Costs one property per card; the
 * tables themselves are the parsed pack's.
 */
export function resolveReading(pack: DataPack): boolean {
  const labels = pack.labelTable ?? [];
  const wants = pack.wantTable ?? [];
  if (pack.reading?.form !== READING_FORM || !Array.isArray(labels) || !Array.isArray(wants))
    return false;
  if (!pack.cards.every((c) => refsFit(c.L, labels.length) && refsFit(c.W, wants.length)))
    return false;
  const tables: Tables = { labels, wants };
  for (const card of pack.cards) (card as Tied)[TABLES] = tables;
  return true;
}

/** Whether the card comes from a pack whose reading this build reads: its missing labels then mean "none". */
export function cardIsRead(card: object): boolean {
  return (card as Tied)[TABLES] !== undefined;
}

function expand<T, R>(
  refs: readonly number[] | undefined,
  table: readonly T[],
  read: (entry: T, ability: number) => R,
): R[] {
  const out: R[] = [];
  let ability = 0;
  for (const n of refs ?? []) {
    if (n < 0) ability = -n - 1;
    else out.push(read(table[n]!, ability));
  }
  return out;
}

function costParts(code: string): string[] {
  const parts = Object.keys(COST_CODES);
  // A letter this build does not know is a newer cost part: the closest meaning is "other".
  return [...code].map((ch) => parts.find((p) => COST_CODES[p] === ch) ?? 'other');
}

function readLabel(p: PackLabel, ability: number): ReadLabel {
  const F = LABEL_FLAGS;
  const f = p.f ?? '';
  const out: ReadLabel = {
    label: p.l,
    ability,
    repeatable: f.includes(F.repeatable),
    scope: f.includes(F.several) ? 'several' : f.includes(F.all) ? 'all' : 'one',
    side: f.includes(F.opponents) ? 'opponents' : f.includes(F.both) ? 'both' : 'yours',
    limits: p.m ? [...p.m] : [],
    condition: f.includes(F.condition),
    partial: f.includes(F.partial),
    choice: f.includes(F.choice),
  };
  if (f.includes(F.granted)) out.granted = true;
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
  if (p.i !== undefined) out.costLife = p.i;
  if (p.q !== undefined) out.costEnergy = p.q;
  if (p.b !== undefined) out.costCounters = p.b;
  if (p.h !== undefined) out.uses = p.h;
  if (p.r) out.trigger = { events: [...p.r], narrow: f.includes(F.narrow), own: f.includes(F.own) };
  if (f.includes(F.unless)) out.unless = p.y !== undefined ? { mana: p.y } : {};
  if (p.d) out.needs = [...p.d];
  if (p.w) out.keywords = [...p.w];
  if (p.e) out.face = p.e;
  if (p.s !== undefined) out.stats = p.s;
  if (p.u !== undefined) out.duration = p.u;
  if (p.g)
    out.cards = {
      gained: p.g[0],
      spent: p.g[1],
      ...(p.g[2] !== undefined ? { discarded: p.g[2] } : {}),
    };
  if (p.t) {
    const t = p.t;
    const token: ReadToken = {
      types: t.t ? [...t.t] : [],
      subtypes: t.b ? [...t.b] : [],
      count: {},
    };
    if (t.p !== undefined) token.power = t.p;
    if (t.h !== undefined) token.toughness = t.h;
    if (t.n !== undefined) token.count.value = t.n;
    if (t.f?.includes(TOKEN_FLAGS.varies)) token.count.varies = true;
    if (t.c) token.colors = [...t.c];
    if (t.w) token.keywords = [...t.w];
    if (t.f?.includes(TOKEN_FLAGS.temporary)) token.temporary = true;
    if (t.m !== undefined) token.most = t.m;
    out.token = token;
  }
  return out;
}

const whoseOf = (w: string | undefined): Whose | undefined =>
  w === 'yours' || w === 'opponent' || w === 'any' ? w : undefined;

function readWant(p: PackWant, ability: number): ReadWant {
  const F = WANT_FLAGS;
  const f = p.f ?? '';
  const has = (letter: string) => f.includes(letter);
  const out: ReadWant = {
    ability,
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
    granted: has(F.granted),
  };
  if (has(F.orSelf)) out.orSelf = true;
  if (p.e !== undefined) out.event = p.e;
  if (p.s !== undefined) out.state = p.s;
  if (p.o !== undefined) {
    const whose = has(F.objectOpponents) ? 'opponent' : has(F.objectAnyones) ? 'any' : 'yours';
    const o: ReadWantObject = { kind: p.o, whose, limits: p.m ? [...p.m] : [] };
    const select = p.o === 'self' ? 'self' : p.g;
    if (select !== undefined) o.select = select;
    if (p.t) o.types = [...p.t];
    if (p.x)
      o.alts = p.x.map((a) => {
        const alt: NonNullable<ReadWantObject['alts']>[number] = {
          type: a.t,
          limits: a.m ? [...a.m] : [],
        };
        const w = whoseOf(a.w);
        if (w) alt.whose = w;
        return alt;
      });
    // "A Swamp or a Mountain": the subtypes of the object and its alternatives, each once.
    const subtypes: string[] = [];
    for (const l of [...o.limits, ...(o.alts ?? []).flatMap((a) => a.limits)])
      if (l.startsWith('subtype:') && !subtypes.includes(l.slice(8))) subtypes.push(l.slice(8));
    if (subtypes.length) o.subtypes = subtypes;
    if (p.h !== undefined) o.count = p.h;
    out.object = o;
  }
  if (has(F.whoOpponent)) out.who = 'opponent';
  else if (has(F.whoAny)) out.who = 'any';
  else if (!has(F.whoNobody)) out.who = 'you';
  if (p.n !== undefined) out.threshold = p.n;
  if (p.k !== undefined) out.counter = p.k;
  if (p.c !== undefined) out.color = p.c;
  if (p.q) out.qualifiers = [...p.q];
  if (p.p !== undefined) out.spends = p.p;
  if (p.y) out.madeBy = [...p.y];
  if (p.w !== undefined) out.place = p.w as PiecePlace;
  return out;
}

/** A card's label table entries as the pack holds them, each with `a`, its ability, when not 0: a short form for printing. */
export function cardLabelEntries(card: Pick<CardRecord, 'L'>): (PackLabel & { a?: number })[] {
  const t = (card as Tied)[TABLES];
  return t ? expand(card.L, t.labels, (e, ability) => (ability ? { ...e, a: ability } : e)) : [];
}

/** A card's labels, expanded; empty for a card with none or from a pack whose reading this build does not read. */
export function cardLabelsOf(card: Pick<CardRecord, 'L'>): ReadLabel[] {
  const t = (card as Tied)[TABLES];
  return t ? expand(card.L, t.labels, readLabel) : [];
}

/** A card's read wants, expanded; empty for a card with none or from a pack whose reading this build does not read. */
export function cardWantsOf(card: Pick<CardRecord, 'W'>): ReadWant[] {
  const t = (card as Tied)[TABLES];
  return t ? expand(card.W, t.wants, readWant) : [];
}

/** Whether the labeller read the card whole: its effect sentences, and its wants' triggers, conditions, and costs. */
export function cardReadWhole(card: Pick<CardRecord, 'unread'>): {
  effects: boolean;
  wants: boolean;
} {
  const u = card.unread ?? 0;
  return { effects: (u & 1) === 0, wants: (u & 2) === 0 };
}
