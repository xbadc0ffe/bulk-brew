// The card labeller's wants: what each ability depends on (the guideline is
// docs/guides/wants.md). The label layer says what an ability makes;
// this reads what it reacts to, counts, or spends, in the same vocabulary, so
// a builder can pair a card that rewards drawing with the cards that draw. It
// reads four places: the trigger event, the conditions (an intervening "if",
// an effect's "if", "unless", "as long as", "activate only if"), the costs
// (an activated cost, an additional cost, a keyword's cost), and what an
// effect counts or acts on of your own ("for each artifact you control",
// "other Elves you control get +1/+1", "return target creature card from
// your graveyard", "equipped creature"). A trigger, condition, or cost part
// is read only when one template of `wants` in config/labeller.json reads
// every word of it; otherwise it is a want marked unread with its shape,
// never guessed. It never pairs cards and never reads the pack's tags.
// Format: config/README.md, "Wants"; guideline: docs/guides/wants.md. Pure
// and deterministic: no DOM, Node, or network.

import type { CardRecord } from '../types.ts';
import {
  unreadShape,
  type AbilityEffects,
  type CardEffects,
  type EffectRecord,
  type ReplacedEvent,
  type SentenceEffects,
  type Span,
} from './effects.ts';
import type { Grammar, Whose } from './grammar.ts';
import { matchSegments, type Capture } from './match.ts';
import {
  numberOf,
  parseCountOf,
  parseObject,
  parseObjects,
  parsePlayer,
  type EffectObject,
} from './phrases.ts';
import { selfNounPattern, type TextPart } from './structure.ts';
import { normalizeText, selfNames, splitTop, type Normalized } from './text.ts';
import {
  compileWants,
  type CompiledWantTemplate,
  type MakerRule,
  type WantFrom,
  type WantsGrammar,
  type WantStrength,
  type WantWho,
} from './wants-grammar.ts';

export type { WantFrom, WantStrength, WantWho } from './wants-grammar.ts';

// ---------------------------------------------------------------- the model

/** One thing an ability wants. */
export interface CardWant extends Span {
  /** Index of the ability in `cardEffects(card).abilities`. */
  ability: number;
  from: WantFrom;
  /** A happening it wants, from the grammar's `wants.events` (an effect verb where one exists: draw, gain-life). */
  event?: string;
  /** A standing state it wants, from `wants.states` (control, graveyard, life, hand). */
  state?: string;
  /** What the event happens to or the state counts. */
  object?: EffectObject;
  /** Who does it or holds the state. */
  who?: WantWho;
  /** How many the text asks for ("three or more", "30 or more life"), or each one ("for each"). */
  threshold?: number | 'each';
  /** Met at or below the threshold ("no cards in hand", "five or fewer"). */
  atMost?: true;
  /** The kind of counter ("+1/+1"). */
  counter?: string;
  /** A color the state names (devotion). */
  color?: string;
  /** Qualifiers from the grammar ("this-turn", "first-each-turn"). */
  qualifiers?: string[];
  /** A cost or effect pays with the object (sacrifice, discard, exile, tuck): the want is the thing spent. */
  spends?: string;
  strength: WantStrength;
  /** The card meets it by itself: it is the object, or another of its abilities makes it (`madeBy`). */
  self?: true;
  madeBy?: number[];
  /** It wants something of the opponents: your deck cannot supply it directly. */
  opponents?: true;
  /** No template read the piece: its normalized shape. Nothing else is read then. */
  unread?: string;
}

/** Where a piece stands: the trigger, a condition (intervening, in an effect, on activation), or a cost. */
export type PiecePlace =
  | 'trigger'
  | 'intervening-if'
  | 'effect-condition'
  | 'activation-condition'
  | 'activated-cost'
  | 'additional-cost'
  | 'keyword-cost';

const fromOf = (p: PiecePlace): 'trigger' | 'condition' | 'cost' =>
  p === 'trigger' ? 'trigger' : p.endsWith('-cost') ? 'cost' : 'condition';

/** A trigger event, condition, or cost part: read whole, or unread. */
export interface WantPiece extends Span {
  ability: number;
  from: 'trigger' | 'condition' | 'cost';
  /** Where in the ability the piece stands. */
  place: PiecePlace;
  normalized: string;
  /** The shape of a piece no template reads. */
  unread?: string;
  /** How many wants it gave (0 for a phase, the card's own payment, a fact of the game). */
  wants: number;
}

export interface WantReading {
  pieces: WantPiece[];
  wants: CardWant[];
}

// ---------------------------------------------------------------- matching

/** What a placeholder read. */
interface ObjRead {
  objects: EffectObject[];
  threshold?: number;
  atMost?: true;
}

/** One template matched against a whole stretch of text. */
interface Hit {
  c: CompiledWantTemplate;
  caps: Capture[];
  /** The text matched, and where its leading subject placeholder ends (or -1). */
  text: string;
  subjectEnd: number;
}

interface Ctx {
  g: Grammar;
  w: WantsGrammar;
  memo: Map<string, unknown>;
}

const NONE = null;

function memo<T>(ctx: Ctx, key: string, f: () => T | undefined): T | undefined {
  if (ctx.memo.has(key)) return (ctx.memo.get(key) ?? undefined) as T | undefined;
  const v = f();
  ctx.memo.set(key, v === undefined ? NONE : v);
  return v;
}

const COUNTER_KIND = /^(?:[+-]\d+\/[+-]\d+|[a-z]+)$/;

const countReCache = new WeakMap<Grammar, RegExp>();
function countRe(g: Grammar): RegExp {
  let re = countReCache.get(g);
  if (!re) {
    const n = g.numberSrc;
    re = new RegExp(
      `^(?:(?<more>${n}) or more|at least (?<least>${n})|(?<fewer>${n}) or (?:fewer|less)|exactly (?<exactly>${n})|(?<no>no)) (?<rest>.+)$`,
      'i',
    );
    countReCache.set(g, re);
  }
  return re;
}

/** "Two or more creatures you control", "no cards", "at least three artifacts": the count and the object. */
function readObject(t: string, ctx: Ctx): ObjRead | undefined {
  return memo(ctx, `o:${t}`, () => {
    const g = ctx.g;
    const m = countRe(g).exec(t);
    if (m) {
      const gr = m.groups!;
      const objects = parseObjects(gr.rest!, g);
      if (!objects) return undefined;
      if (gr.no) return { objects, threshold: 0, atMost: true as const };
      const word = gr.more ?? gr.least ?? gr.fewer ?? gr.exactly;
      const v = numberOf(word!, g);
      if (typeof v !== 'number') return undefined;
      return {
        objects,
        ...(v > 1 || gr.fewer ? { threshold: v } : {}),
        ...(gr.fewer ? { atMost: true as const } : {}),
      };
    }
    const objects = parseObjects(t, g);
    if (!objects) return undefined;
    // "Sacrifice two creatures", "tap three untapped Elves you control": the count.
    const n = objects[0]?.count?.value;
    return { objects, ...(typeof n === 'number' && n > 1 ? { threshold: n } : {}) };
  });
}

function readPlaceholder(ph: string, t: string, ctx: Ctx): unknown {
  switch (ph) {
    case 'object':
      return readObject(t, ctx);
    case 'who':
      return parsePlayer(t, ctx.g);
    case 'n': {
      const v = numberOf(t, ctx.g);
      return v === undefined ? undefined : v;
    }
    case 'counter':
      return COUNTER_KIND.test(t) ? t.toLowerCase() : undefined;
    case 'color': {
      const c = ctx.g.colors.get(t.toLowerCase());
      return c ?? undefined;
    }
    case 'mana':
      return /^(?:\{[^}]+\})+$/.test(t) ? t : undefined;
    default:
      return undefined;
  }
}

/** The first template that reads all of `t`. */
function match(t: string, list: CompiledWantTemplate[], ctx: Ctx): Hit | undefined {
  if (!t) return undefined;
  const lower = t.toLowerCase();
  for (const c of list) {
    if (c.needs && !lower.includes(c.needs)) continue;
    const caps = matchSegments(c.segs, t, 0, t.length, (ph, a, b) =>
      readPlaceholder(ph, t.slice(a, b), ctx),
    );
    if (!caps) continue;
    const first = c.segs[0];
    const subjectEnd = first && 'ph' in first ? caps[0]!.to : -1;
    return { c, caps, text: t, subjectEnd };
  }
  return undefined;
}

/** Top-level places where `sep` stands in `t`, outside quotes. */
function splits(t: string, sep: string): number[] {
  const out: number[] = [];
  let at = 0;
  for (const piece of splitTop(t, sep).slice(0, -1)) {
    at += piece.length;
    out.push(at);
    at += sep.length;
  }
  return out;
}

/**
 * All of `t` read by templates: whole, else as alternatives or parts joined by
 * a separator, each read whole. "~ enters or attacks" reads "~ attacks" with
 * the subject of the part before; "~ or another Elf you control enters" reads
 * "~ enters" with the words after the subject of the part after.
 */
function readParts(
  t: string,
  list: CompiledWantTemplate[],
  seps: readonly string[],
  ctx: Ctx,
  depth = 0,
): Hit[] | undefined {
  return memo(ctx, `p:${list.length}:${depth}:${t}`, () => {
    const whole = match(t, list, ctx);
    if (whole) return [whole];
    if (depth > 3) return undefined;
    for (const sep of seps)
      for (const i of splits(t, sep)) {
        const left = t.slice(0, i);
        const right = t.slice(i + sep.length);
        const L = readParts(left, list, seps, ctx, depth + 1);
        const R = readParts(right, list, seps, ctx, depth + 1);
        if (L && R) return [...L, ...R];
        const subject = L?.[0];
        if (L && !R && subject && subject.subjectEnd > 0) {
          const R2 = readParts(
            `${subject.text.slice(0, subject.subjectEnd)} ${right}`,
            list,
            seps,
            ctx,
            depth + 1,
          );
          if (R2) return [...L, ...R2];
        }
        const pred = R?.[0];
        if (!L && R && pred && pred.subjectEnd > 0) {
          const L2 = readParts(
            `${left}${pred.text.slice(pred.subjectEnd)}`,
            list,
            seps,
            ctx,
            depth + 1,
          );
          if (L2) return [...L2, ...R];
        }
      }
    return undefined;
  });
}

/** Read with trailing qualifiers ("for the first time each turn") taken off one at a time when the whole does not read. */
function readTailed(
  t: string,
  list: CompiledWantTemplate[],
  seps: readonly string[],
  ctx: Ctx,
): { hits: Hit[]; qualifiers: string[] } | undefined {
  const hits = readParts(t, list, seps, ctx);
  if (hits) return { hits, qualifiers: [] };
  for (const tail of ctx.w.tails) {
    const m = tail.re.exec(t);
    if (!m) continue;
    const rest = readTailed(t.slice(0, m.index), list, seps, ctx);
    if (rest) return { hits: rest.hits, qualifiers: [...rest.qualifiers, tail.qualifier] };
  }
  return undefined;
}

const TRIGGER_SEPS = [
  ', or ',
  ' or ',
  ', and/or ',
  ' and/or ',
  ' and whenever ',
  ' and when ',
  ' and at ',
];
const CONDITION_SEPS = [
  ' or if ',
  ', or ',
  ' or ',
  ' and only if ',
  ', only if ',
  ', and ',
  ' and ',
];
const COST_SEPS = [', or ', ' or '];

// ---------------------------------------------------------------- wants from a hit

const WHOSE_WHO: Record<Whose, WantWho> = { yours: 'you', opponent: 'opponent', any: 'any' };

function whoOfPlayer(p: { who: string; whose: Whose }): WantWho {
  return p.who === 'you' ? 'you' : WHOSE_WHO[p.whose];
}

const isSelf = (o: EffectObject | undefined) => !!o && (o.select === 'self' || o.kind === 'self');

/** A want before its place, strength, and span are known. */
type Draft = Omit<CardWant, 'ability' | 'from' | 'strength' | 'text' | 'start' | 'end'> & {
  strength?: WantStrength;
};

/** "Pay {E}{E}{E}": as many energy as symbols. */
function energyCount(d: Draft, text: string): Draft {
  if (d.counter !== 'energy' || d.threshold !== undefined) return d;
  const n = (text.match(/\{E\}/g) ?? []).length;
  return n > 1 ? { ...d, threshold: n } : d;
}

/** Acts a cost or effect pays with: what it wants is the thing it spends. */
const SPENDS = new Set(['sacrifice', 'discard', 'exile', 'tuck']);

/**
 * "Sacrifice a creature" wants a creature to sacrifice, not other sacrifices: the event becomes
 * the state of the thing spent, and the act is kept. Spending the card itself stays an event.
 */
function spent(d: Draft): Draft {
  if (!d.event || !SPENDS.has(d.event) || !d.object || isSelf(d.object)) return d;
  const state = stateOf(d.object);
  if (!state) return d;
  const { event, ...rest } = d;
  return { ...rest, state, spends: event };
}

/** The wants one matched template gives: one per event and object. */
function draftsOf(hit: Hit, qualifiers: string[]): Draft[] {
  const t = hit.c.t;
  if (t.none) return [];
  // A fixed object or player in the template wins over the words; of several objects, the first.
  let objects: (EffectObject | undefined)[] = hit.c.object ? [hit.c.object] : [undefined];
  let read = !!hit.c.object;
  let who: WantWho | undefined = t.who;
  let threshold: number | 'each' | undefined = t.threshold;
  let atMost = !!t.atMost;
  let counter = t.counter;
  let color: string | undefined;
  for (const cap of hit.caps) {
    const v = cap.value;
    if (cap.ph === 'object') {
      if (read) continue;
      read = true;
      const o = v as ObjRead;
      objects = o.objects;
      if (o.threshold !== undefined) threshold = o.threshold;
      if (o.atMost) atMost = true;
    } else if (cap.ph === 'who') who = t.who ?? whoOfPlayer(v as { who: string; whose: Whose });
    else if (cap.ph === 'n' && typeof v === 'number') threshold = (t.offset ?? 0) + v;
    else if (cap.ph === 'counter') counter = v as string;
    else if (cap.ph === 'color') color = v as string;
  }
  const events = t.event === undefined ? [undefined] : Array.isArray(t.event) ? t.event : [t.event];
  // "An opponent discards a card", "defending player controls an Island": the player owns the object.
  const playerSide = t.zone !== undefined || hit.caps.some((c) => c.ph === 'who');
  const out: Draft[] = [];
  for (const raw of objects) {
    // An Equipment's "equipped creature" is yours: equip attaches only to your creatures.
    let o = equipped(raw) ? { ...raw!, whose: 'yours' as const } : raw;
    if (o && o.kind === 'player') {
      // "Whenever an opponent ..." read as an object: the player is who.
      who = who ?? WHOSE_WHO[o.whose];
      o = undefined;
    }
    if (o) {
      const zoned =
        t.zone !== undefined && !isSelf(o) && (o.kind === 'card' || !o.kind.startsWith('card-in-'));
      const fromWho: Whose | undefined =
        who === 'you' ? 'yours' : who === 'opponent' ? 'opponent' : undefined;
      const whose: Whose | undefined = t.whose ?? (playerSide ? fromWho : undefined);
      o = {
        ...o,
        ...(zoned
          ? {
              kind: `card-in-${t.zone}`,
              ...(o.kind !== 'card' && !o.types ? { types: [o.kind] } : {}),
            }
          : {}),
        ...(whose && (o.whose === 'any' || t.whose) ? { whose } : {}),
        ...(t.limits ? { limits: [...new Set([...o.limits, ...t.limits])] } : {}),
      };
    }
    const side: WantWho | undefined = who ?? (o && !isSelf(o) ? WHOSE_WHO[o.whose] : undefined);
    for (const ev of events) {
      const d: Draft = {
        ...(ev ? { event: ev } : {}),
        ...(t.state ? { state: t.state } : {}),
        ...(o ? { object: o } : {}),
        ...(side ? { who: side } : isSelf(o) ? { who: 'you' as const } : {}),
        ...(threshold !== undefined && (threshold !== 1 || atMost) ? { threshold } : {}),
        ...(atMost ? { atMost: true as const } : {}),
        ...(counter ? { counter } : {}),
        ...(color ? { color } : {}),
      };
      const quals = [...(t.qualifier ? [t.qualifier] : []), ...qualifiers];
      if (quals.length) d.qualifiers = [...new Set(quals)];
      if (t.strength) d.strength = t.strength;
      out.push(d);
    }
  }
  return out;
}

// ---------------------------------------------------------------- the card

interface CardCtx extends Ctx {
  card: CardRecord;
  e: CardEffects;
  names: RegExp[];
  selfNoun: RegExp;
  pieces: WantPiece[];
  wants: CardWant[];
}

/** Printed offsets for `[a, b)` of a part's normalized text; the whole part when the maps disagree. */
function spanIn(part: TextPart, a: number, b: number, cc: CardCtx): Span {
  const norm: Normalized = normalizeText(part.text, cc.names, cc.selfNoun);
  if (norm.text !== part.normalized || b <= a)
    return { text: part.text, start: part.start, end: part.end };
  const start = part.start + norm.from[a]!;
  const end = part.start + norm.to[b - 1]!;
  return { text: part.text.slice(start - part.start, end - part.start), start, end };
}

function partOf(s: Span, cc: CardCtx): TextPart {
  return { ...s, normalized: normalizeText(s.text, cc.names, cc.selfNoun).text };
}

/** Add a piece and its wants: read whole, or unread with its shape. */
function addPiece(
  cc: CardCtx,
  ability: number,
  place: PiecePlace,
  span: Span,
  normalized: string,
  read: { hits: Hit[]; qualifiers: string[] } | undefined,
  strength: WantStrength,
  adjust?: (d: Draft, hit: Hit) => Draft | undefined,
): CardWant[] {
  const base = { text: span.text, start: span.start, end: span.end };
  const from = fromOf(place);
  if (!read) {
    const shape = unreadShape(normalized, cc.g);
    cc.pieces.push({ ...base, ability, from, place, normalized, unread: shape, wants: 0 });
    const w: CardWant = { ...base, ability, from, strength, unread: shape };
    cc.wants.push(w);
    return [w];
  }
  const out: CardWant[] = [];
  for (const hit of read.hits)
    for (const drafted of draftsOf(hit, read.qualifiers)) {
      const raw = cc.w.costs.includes(hit.c) ? spent(energyCount(drafted, hit.text)) : drafted;
      const d = adjust ? adjust(raw, hit) : raw;
      if (!d) continue;
      const { strength: forced, ...rest } = d;
      out.push({ ...base, ability, from, ...rest, strength: forced ?? strength });
    }
  cc.pieces.push({ ...base, ability, from, place, normalized, wants: out.length });
  cc.wants.push(...out);
  return out;
}

/** Every record of an ability's sentences (granted abilities' aside), with its place. */
function recordsOf(a: AbilityEffects): EffectRecord[] {
  return a.sentences.flatMap((s) => s.effects);
}

/** Whether a record harms its owner: a harmful verb on the card itself, on your things, or on you. */
function harmsOwner(r: EffectRecord, w: WantsGrammar): boolean {
  if (!w.harmVerbs.has(r.verb)) return false;
  const o = r.object;
  if (r.verb === 'bounce' && isSelf(o)) return false;
  if (o && (isSelf(o) || (o.kind !== 'player' && o.whose === 'yours' && o.select !== 'target')))
    return true;
  if (o?.kind === 'player') return o.who === 'you';
  // "Sacrifice a creature other than ~": what you sacrifice is yours.
  if (r.verb === 'sacrifice' && !r.optional && (r.who === 'you' || r.who === undefined))
    return true;
  return (
    !o &&
    (r.who === 'you' || r.who === undefined) &&
    /^(?:lose-life|discard|sacrifice|lose-game|skip)$/.test(r.verb)
  );
}

/** An ability whose every read record only harms its owner rewards nothing: its trigger is no want. */
function purelyHarmful(a: AbilityEffects, w: WantsGrammar): boolean {
  if (a.sentences.some((s) => s.unread !== undefined)) return false;
  const recs = recordsOf(a);
  return recs.length > 0 && recs.every((r) => harmsOwner(r, w));
}

/** The opposite want: "as long as your devotion is less than five" over a harm wants five or more. */
function inverted(d: Draft): Draft | undefined {
  if (d.event) return undefined;
  if (d.atMost) {
    const { atMost: _a, threshold, ...rest } = d;
    const n = typeof threshold === 'number' ? threshold + 1 : 1;
    return { ...rest, ...(n > 1 ? { threshold: n } : {}) };
  }
  if (typeof d.threshold === 'number' || d.threshold === undefined) {
    const n = typeof d.threshold === 'number' ? d.threshold : 1;
    return { ...d, threshold: n - 1, atMost: true };
  }
  return undefined;
}

// ---------------------------------------------------------------- triggers

/**
 * A trigger event read whole, or as an event and a "while" condition ("~ attacks while you
 * control a creature with power 4 or greater"): the condition is read by the condition templates.
 */
function readTrigger(t: string, cc: Ctx): { hits: Hit[]; qualifiers: string[] } | undefined {
  const read = readTailed(t, cc.w.triggers, TRIGGER_SEPS, cc);
  if (read) return read;
  for (const p of splits(t, ' while ')) {
    const event = readTailed(t.slice(0, p), cc.w.triggers, TRIGGER_SEPS, cc);
    const state = event && readCondition(t.slice(p + 7), cc);
    if (event && state)
      return {
        hits: [...event.hits, ...state.hits],
        qualifiers: [...event.qualifiers, ...state.qualifiers],
      };
  }
  return undefined;
}

function readTriggers(cc: CardCtx, i: number, a: AbilityEffects): void {
  if (!a.trigger) return;
  const part = a.trigger;
  const read = readTrigger(part.normalized, cc);
  const harmful = purelyHarmful(a, cc.w);
  // "~ or another Elf you control enters": the card fires it alone, so each Elf adds to it.
  const selfAlt = !!read && read.hits.some((h) => draftsOf(h, []).some((d) => isSelf(d.object)));
  addPiece(cc, i, 'trigger', part, part.normalized, read, 'needs', (d) => {
    if (harmful && !isSelf(d.object)) {
      // "When you control no Islands, sacrifice ~": it wants Islands, or it harms you.
      const inv = d.state ? inverted(d) : undefined;
      return inv ? { ...inv, strength: 'drawback' } : undefined;
    }
    if (selfAlt && d.event && !isSelf(d.object) && !d.strength) return { ...d, strength: 'scales' };
    return d;
  });
}

/** Whether an ability looks at or reveals cards of a library: "if it's a land card" is then about the deck. */
function looksAtLibrary(a: AbilityEffects): boolean {
  // Your own library: "defending player reveals the top card of their library" is not about your deck.
  return recordsOf(a).some(
    (r) =>
      (r.object?.kind === 'card-in-library' && r.object.whose === 'yours') ||
      (r.verb === 'mill' && r.who === 'you'),
  );
}

/** A "revealed" want stays only where the ability looks at a library; it is never more than a bonus. */
function revealedFix(d: Draft, a: AbilityEffects): Draft | undefined {
  if (d.state !== 'revealed') return d;
  if (!looksAtLibrary(a)) return undefined;
  return {
    ...d,
    ...(d.object ? { object: { ...d.object, whose: 'yours' as const } } : {}),
    who: 'you',
    strength: 'bonus',
  };
}

// ---------------------------------------------------------------- conditions

/** A condition's strength by what it governs: all of the ability, a part of it, or an "instead". */
function conditionStrength(
  kind: string,
  carrying: EffectRecord[],
  all: EffectRecord[],
  w: WantsGrammar,
): { strength: WantStrength; invert: boolean } {
  const harm = carrying.length > 0 && carrying.every((r) => harmsOwner(r, w));
  if (kind === 'unless')
    return harm ? { strength: 'drawback', invert: false } : { strength: 'needs', invert: true };
  if (harm) return { strength: 'drawback', invert: true };
  if (carrying.some((r) => r.riders?.some((x) => x.kind === 'instead')))
    return { strength: 'bonus', invert: false };
  const whole = all.every((r) => carrying.includes(r));
  return { strength: whole ? 'needs' : 'bonus', invert: false };
}

/** "Would" events a replacement improves for you: doubling what you draw, gain, make, or put. */
const DOUBLED = new Set([
  'draw',
  'gain-life',
  'create-token',
  'put-counters',
  'mill',
  'scry',
  'enters',
  'damage',
]);

/**
 * The want a "would" condition's event gives, read by the effect layer's `events`: none for a
 * shield ("if ~ would die"), for the ability's own object ("if that creature would die this
 * turn"), or for what an opponent would do.
 */
function eventDrafts(ev: ReplacedEvent, cc: CardCtx): Draft[] {
  if (!cc.w.cfg.events[ev.event] || !DOUBLED.has(ev.event)) return [];
  const by = ev.by;
  const o = ev.object;
  if (o && (isSelf(o) || o.select === 'referenced')) return [];
  if (
    ev.event === 'damage' &&
    by &&
    by.kind !== 'player' &&
    (isSelf(by) || by.select === 'referenced')
  )
    return [];
  // "If a source an opponent controls would deal damage to you, prevent ...": no gain.
  if (
    ev.event === 'damage' &&
    !(by && (by.kind === 'player' ? by.who === 'you' : by.whose === 'yours'))
  )
    return [];
  // "If you would draw a card": the player who acts; "if a creature you control would die": the object.
  const player = by?.kind === 'player' ? by : o?.kind === 'player' ? o : undefined;
  const thing =
    o && o.kind !== 'player'
      ? o
      : by && by.kind !== 'player' && ev.event !== 'damage'
        ? by
        : undefined;
  const who: WantWho | undefined = player
    ? player.who === 'you'
      ? 'you'
      : WHOSE_WHO[player.whose]
    : thing && !isSelf(thing)
      ? WHOSE_WHO[thing.whose]
      : undefined;
  if (who === 'opponent') return [];
  return [
    {
      event: ev.event,
      ...(thing ? { object: thing } : {}),
      ...(who ? { who } : {}),
    },
  ];
}

/** A condition read whole, or as "you" and a cost ("unless you sacrifice a land"). */
function readCondition(t: string, cc: Ctx): { hits: Hit[]; qualifiers: string[] } | undefined {
  const read = readTailed(t, cc.w.conditions, CONDITION_SEPS, cc);
  if (read) return read;
  const m = /^you (?=sacrifice|discard|exile|return|pay|tap|untap|reveal|remove|put|behold)/i.exec(
    t,
  );
  return m ? readTailed(t.slice(m[0].length), cc.w.costs, COST_SEPS, cc) : undefined;
}

/**
 * Records of the spell's earlier lines on the same face: an ability word line of a spell
 * ("Spell mastery - If ...") only adds to what the spell already does.
 */
function spellSiblings(cc: CardCtx, i: number): EffectRecord[] {
  const a = cc.e.abilities[i]!;
  if (a.shape !== 'spell') return [];
  return cc.e.abilities
    .slice(0, i)
    .filter((b) => b.shape === 'spell' && b.face === a.face)
    .flatMap(recordsOf);
}

/** "If able" is a rules phrase, not a condition; "if able unless ..." keeps the "unless" part. */
function ableCut(part: TextPart, cc: CardCtx): TextPart | null | undefined {
  if (!/^able\b/i.test(part.normalized)) return undefined;
  const m = /^able,? unless /i.exec(part.normalized);
  if (!m) return null;
  const end = part.normalized.replace(/[."]+$/, '').length;
  return {
    ...spanIn(part, m[0].length, end, cc),
    normalized: part.normalized.slice(m[0].length, end),
  };
}

const COUNTED_CONDITIONS = new Set(['if', 'unless', 'as-long-as', 'during', 'kicked']);

function readConditions(cc: CardCtx, i: number, a: AbilityEffects): void {
  // The intervening "if" governs the whole ability.
  if (a.condition) {
    const part = a.condition;
    const read = readCondition(part.normalized, cc);
    addPiece(cc, i, 'intervening-if', part, part.normalized, read, 'needs', (d) =>
      revealedFix(d, a),
    );
  }
  const all = recordsOf(a);
  const seen = new Set<string>();
  for (const s of a.sentences) {
    for (const r of s.effects)
      for (const c of r.conditions ?? []) {
        if (!COUNTED_CONDITIONS.has(c.kind)) continue;
        const key = `${c.start}:${c.end}:${c.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const carrying = all.filter((x) =>
          x.conditions?.some((y) => y.start === c.start && y.end === c.end && y.kind === c.kind),
        );
        let part = partOf(c, cc);
        let kind = c.kind;
        const able = ableCut(part, cc);
        if (able === null) continue;
        if (able) {
          part = able;
          kind = 'unless';
        }
        const { strength, invert } = conditionStrength(
          kind,
          carrying,
          [...all, ...spellSiblings(cc, i)],
          cc.w,
        );
        if (c.event) {
          const evs = eventDrafts(c.event, cc);
          const out = evs.map((d): CardWant => ({
            text: c.text,
            start: c.start,
            end: c.end,
            ability: i,
            from: 'condition',
            ...d,
            strength: 'needs',
          }));
          cc.pieces.push({
            text: c.text,
            start: c.start,
            end: c.end,
            ability: i,
            from: 'condition',
            place: 'effect-condition',
            normalized: part.normalized,
            wants: out.length,
          });
          cc.wants.push(...out);
          continue;
        }
        const read = readCondition(part.normalized, cc);
        addPiece(cc, i, 'effect-condition', part, part.normalized, read, strength, (raw) => {
          const d = revealedFix(raw, a);
          if (!d || !invert || d.strength) return d;
          const inv = inverted(d);
          return inv ? { ...inv, strength } : { ...d, strength };
        });
      }
    readNoteConditions(cc, i, a, s);
    if (s.unread !== undefined) readUnreadSentence(cc, i, a, s);
    for (const r of s.effects) if (r.replacement) readReplacement(cc, i, r);
  }
}

/**
 * A replacement the effect layer read without its "would" condition ("If one or more +1/+1
 * counters would be put on a creature you control, ..."): the record names the event.
 */
function readReplacement(cc: CardCtx, i: number, r: EffectRecord): void {
  if (r.conditions?.some((c) => c.event)) return;
  const ev: ReplacedEvent = {
    event: r.verb,
    ...(r.object ? { object: r.object } : {}),
    ...(r.who === 'you'
      ? {
          by: {
            kind: 'player',
            who: 'you',
            whose: 'yours',
            select: 'you',
            limits: [],
            text: 'you',
          } as EffectObject,
        }
      : {}),
  };
  const drafts = eventDrafts(ev, cc);
  for (const d of drafts)
    cc.wants.push({
      text: r.text,
      start: r.start,
      end: r.end,
      ability: i,
      from: 'condition',
      ...d,
      strength: 'needs',
    });
}

/** Words of an unread sentence that harm the card's owner when its condition fails. */
const HARM_WORDS =
  /\b(?:isn't a creature|can't attack|can't block|can't attack or block|doesn't untap|enters tapped|sacrifice ~|you lose|deals? \d+ damage to you|discard)/i;

/**
 * The condition of a sentence the effect layer leaves unread ("If there are two or more instant
 * and/or sorcery cards in your graveyard, ~ deals 3 damage instead"): the words between "if",
 * "as long as", or "unless" and the first comma, or after the last such word to the end. The
 * piece is read whole or left unread like any other; its strength comes from the sentence.
 */
function readUnreadSentence(cc: CardCtx, i: number, a: AbilityEffects, s: SentenceEffects): void {
  const t = s.normalized.replace(/\.$/, '');
  const lead = /^(if|as long as|unless) /i.exec(t);
  let from: number;
  let to: number;
  let kind: string;
  if (lead) {
    const comma = splits(t, ', ')[0];
    if (comma === undefined) return;
    from = lead[0].length;
    to = comma;
    kind = lead[1]!.toLowerCase();
  } else {
    const m = /^(.*) (if|as long as|unless) (?!.* (?:if|as long as|unless) )(.+)$/i.exec(t);
    if (!m) return;
    from = m[1]!.length + m[2]!.length + 2;
    to = t.length;
    kind = m[2]!.toLowerCase();
  }
  if (/^able\b/i.test(t.slice(from))) return;
  const rest = lead ? t.slice(to + 2) : t.slice(0, from);
  const harm = HARM_WORDS.test(rest);
  if (kind === 'unless' && !harm) return;
  const strength: WantStrength = harm
    ? 'drawback'
    : /\binstead\b/i.test(t) ||
        a.sentences.some((x) => x !== s && x.effects.length) ||
        spellSiblings(cc, i).length
      ? 'bonus'
      : 'needs';
  const invert = harm && kind !== 'unless';
  const span = spanIn(
    { text: s.text, start: s.start, end: s.end, normalized: s.normalized },
    from,
    to,
    cc,
  );
  const normalized = t.slice(from, to);
  const read = readCondition(normalized, cc);
  addPiece(cc, i, 'effect-condition', span, normalized, read, strength, (raw) => {
    const d = revealedFix(raw, a);
    if (!d || !invert || d.strength) return d;
    const inv = inverted(d);
    return inv ? { ...inv, strength } : { ...d, strength };
  });
}

/** "Activate only if ...", "You may cast ~ as though it had flash if ...", "choose both instead if ...". */
function readNoteConditions(cc: CardCtx, i: number, a: AbilityEffects, s: SentenceEffects): void {
  for (const n of s.notes ?? [])
    for (const c of n.conditions ?? []) {
      const strength: WantStrength =
        n.kind === 'flash' || n.kind === 'choose-modes' ? 'bonus' : 'needs';
      const part = partOf(c, cc);
      const read = readCondition(part.normalized, cc);
      addPiece(cc, i, 'activation-condition', part, part.normalized, read, strength, (d) =>
        revealedFix(d, a),
      );
    }
}

// ---------------------------------------------------------------- costs

const COST_VERB =
  /^(?:pay|sacrifice|discard|exile|tap|untap|remove|return|reveal|behold|put|mill|collect evidence|forage|blight|waterbend|exert|choose|unattach|roll|\{|[+−-]?(?:\d+|x)$)/i;

/**
 * A cost's parts: cut at ", " and " and " only where a new cost starts ("{T}, Sacrifice ~",
 * "behold a Dragon and exile it"), so "Sacrifice an artifact, creature, and/or land" is one.
 */
function costParts(t: string): { text: string; start: number }[] {
  const cuts = new Map<number, number>();
  for (const p of splits(t, ', ')) {
    const and = /^(?:and|then) /i.exec(t.slice(p + 2));
    const len = 2 + (and ? and[0].length : 0);
    if (COST_VERB.test(t.slice(p + len))) cuts.set(p, len);
  }
  for (const p of splits(t, ' and '))
    if (!cuts.has(p - 1) && COST_VERB.test(t.slice(p + 5))) cuts.set(p, 5);
  const out: { text: string; start: number }[] = [];
  let start = 0;
  for (const [p, len] of [...cuts.entries()].sort((x, y) => x[0] - y[0])) {
    out.push({ text: t.slice(start, p), start });
    start = p + len;
  }
  out.push({ text: t.slice(start), start });
  return out.filter((x) => x.text !== '');
}

function readCost(
  cc: CardCtx,
  i: number,
  place: PiecePlace,
  part: TextPart,
  strength: WantStrength,
): void {
  let n = part.normalized.replace(/\.$/, '');
  let lead = 0;
  // An additional cost the caster may pay ("you may sacrifice an artifact") is an upside.
  const may = /^you may /i.exec(n);
  if (may) {
    lead = may[0].length;
    n = n.slice(lead);
    strength = 'bonus';
  }
  for (const p of costParts(n)) {
    const text = p.text.replace(/^(?:and|then) /i, '');
    const off = lead + p.start + (p.text.length - text.length);
    const span = spanIn(part, off, off + text.length, cc);
    const read = readTailed(text, cc.w.costs, COST_SEPS, cc);
    // "Sacrifice a creature or pay {3}": a choice, so neither is needed.
    const choice = !!read && read.hits.length > 1;
    addPiece(cc, i, place, span, text, read, choice ? 'bonus' : strength);
  }
}

function readCosts(cc: CardCtx, i: number, a: AbilityEffects): void {
  if (a.cost)
    readCost(
      cc,
      i,
      a.shape === 'additionalCost' ? 'additional-cost' : 'activated-cost',
      a.cost,
      'needs',
    );
  for (const k of a.keywords ?? []) {
    const lower = k.normalized.toLowerCase();
    const kw = cc.w.keywords.find((x) => x.cost && lower.startsWith(`${x.keyword}—`));
    if (!kw) continue;
    const dash = k.normalized.indexOf('—') + 1;
    const rest = k.normalized.slice(dash);
    // A keyword's mana cost alone wants nothing.
    if (/^(?:\{[^}]+\})+$/.test(rest)) continue;
    const span = spanIn(k, dash, k.normalized.length, cc);
    readCost(cc, i, 'keyword-cost', { ...span, normalized: rest }, kw.strength);
  }
}

// ---------------------------------------------------------------- keywords

function readKeywords(cc: CardCtx, i: number, a: AbilityEffects): void {
  for (const k of a.keywords ?? []) {
    const lower = k.normalized.toLowerCase();
    for (const kw of cc.w.keywords) {
      if (kw.cost) continue;
      if (lower !== kw.keyword && !lower.startsWith(`${kw.keyword} `)) continue;
      let object = kw.fixed;
      if (kw.read) {
        const words = k.normalized.slice(kw.keyword.length).trim();
        const o = words ? readObject(words, cc)?.objects : undefined;
        if (!o || o.length !== 1) continue;
        object = o[0];
      }
      const who: WantWho | undefined = kw.who ?? (object ? WHOSE_WHO[object.whose] : undefined);
      const d = spent({
        ...(kw.event ? { event: kw.event } : {}),
        ...(kw.state ? { state: kw.state } : {}),
        ...(object ? { object } : {}),
        ...(who ? { who } : {}),
        ...(kw.strength === 'scales' ? { threshold: 'each' as const } : {}),
        ...(kw.qualifier ? { qualifiers: [kw.qualifier] } : {}),
      });
      cc.wants.push({
        text: k.text,
        start: k.start,
        end: k.end,
        ability: i,
        from: kw.from,
        ...d,
        strength: kw.strength,
      });
      break;
    }
  }
}

// ---------------------------------------------------------------- effects

const ZONE_STATE: Record<string, string> = {
  'card-in-graveyard': 'graveyard',
  'card-in-hand': 'hand',
  'card-in-library': 'library',
  'card-in-exile': 'exile',
};
const PERMANENT_KINDS = new Set([
  'creature',
  'artifact',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
  'permanent',
]);

/** The state an object counts in: your permanents, or cards in a zone. */
function stateOf(o: EffectObject): string | undefined {
  if (ZONE_STATE[o.kind]) return ZONE_STATE[o.kind];
  if (PERMANENT_KINDS.has(o.kind)) return 'control';
  return undefined;
}

/** "Draw a card for each artifact you control": the count. */
function countDraft(r: EffectRecord, g: Grammar): Draft | undefined {
  const a = r.amount;
  // "Where X is ...": the count is in the rider when the amount is X.
  const text = (a?.text ?? r.riders?.find((x) => x.kind === 'where-x')?.text)
    ?.replace(/^(?:1|one) plus |^(?:half|twice) /i, '')
    .replace(/, rounded (?:up|down)$/i, '')
    .trim();
  const o = a?.each ?? (text ? parseCountOf(text, g)?.each : undefined);
  if (o && o.select !== 'referenced' && !isSelf(o) && !o.limits.includes('this-way')) {
    const state = stateOf(o);
    if (!state) return undefined;
    // "The number of cards in target player's hand": another player's, not your own.
    if (
      ZONE_STATE[o.kind] &&
      o.whose !== 'yours' &&
      /\b(?:target|that) (?:player|opponent)'s\b/i.test(o.text)
    )
      return undefined;
    return { state, object: o, who: WHOSE_WHO[o.whose], threshold: 'each' };
  }
  // "Equal to the number of +1/+1 counters on ~".
  const stat = a?.stat ? a : text ? parseCountOf(text, g) : undefined;
  if (
    stat?.stat &&
    /counters$/.test(stat.stat) &&
    stat.of &&
    (isSelf(stat.of) || stat.of.whose === 'yours')
  ) {
    const kind = stat.stat.replace(/ ?counters$/, '');
    return {
      state: 'counters',
      object: stat.of,
      who: 'you',
      threshold: 'each',
      ...(kind ? { counter: kind } : {}),
    };
  }
  if (!text) return undefined;
  // Devotion and domain, counted as the rules word them.
  const dev = /^your devotion to (\w+)(?: and (\w+))?$/i.exec(text);
  if (dev) {
    const colors = [dev[1]!, dev[2]]
      .filter((c): c is string => !!c)
      .map((c) => g.colors.get(c.toLowerCase()));
    if (colors.some((c) => !c)) return undefined;
    return { state: 'devotion', who: 'you', color: colors.join(''), threshold: 'each' };
  }
  if (/^the number of basic land types among lands you control$/i.test(text)) {
    const lands = parseObject('lands you control', g);
    return lands
      ? {
          state: 'control',
          object: lands,
          who: 'you',
          threshold: 'each',
          qualifiers: ['basic-types'],
        }
      : undefined;
  }
  return undefined;
}

/** Whether an Equipment's "equipped creature" is what the record acts on. */
function equipped(o: EffectObject | undefined): boolean {
  return !!o && o.select === 'attached' && /^equipped /i.test(o.text);
}

function readEffects(cc: CardCtx, i: number, a: AbilityEffects): void {
  const recs = recordsOf(a);
  // "When ~ dies, exile it, then return ...": what it does to itself first is not the point.
  // "You may pay {2}. If you do, proliferate": the payment is not the point either.
  const first = recs.find((r) => !isSelf(r.object) && r.verb !== 'pay') ?? recs[0];
  const seen = new Set<string>();
  const push = (r: EffectRecord, d: Draft, strength: WantStrength) => {
    const key = `${d.event ?? d.state}|${d.object?.text ?? ''}|${d.who ?? ''}|${d.counter ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    cc.wants.push({
      text: r.text,
      start: r.start,
      end: r.end,
      ability: i,
      from: 'effect',
      ...d,
      ...(d.who === 'opponent' ? { opponents: true as const } : {}),
      strength,
    });
  };
  const dependsOn = (k: number) =>
    recs
      .slice(k + 1)
      .some((x) => x.riders?.some((y) => y.kind === 'if-you-do' || y.kind === 'when-you-do'));
  // A record the ability needs: its first, unless it is optional with nothing depending on it.
  const mainStrength = (r: EffectRecord, k: number): WantStrength => {
    const dependent = dependsOn(k);
    // A target it must choose ("target creature you control") is needed to cast or activate it.
    const target = r.object?.select === 'target' && !r.object.upTo;
    // "Up to one target creature you control" is a bonus where the rest works without it
    // (Winterthorn Blessing also taps); where the rest goes through those creatures, it is needed.
    if (r.object?.upTo) return recs.some((x) => x !== r && !refersBack(x)) ? 'bonus' : 'needs';
    // What "if you do" leads to is what the ability is for.
    const payoff = r.riders?.some((y) => y.kind === 'if-you-do' || y.kind === 'when-you-do');
    return r === first || dependent || target || payoff ? 'needs' : 'bonus';
  };
  // A record that acts through what an earlier one named ("They deal damage ...").
  const refersBack = (x: EffectRecord) =>
    x.object?.select === 'referenced' || x.source?.select === 'referenced';
  // "Exile two cards from your graveyard. If you can't, sacrifice ~": not having them harms you.
  const failHarms = (k: number) =>
    recs
      .slice(k + 1)
      .some(
        (x) =>
          x.conditions?.some((c) => /^you (?:can't|cannot|don't)$/i.test(c.text)) &&
          harmsOwner(x, cc.w),
      );
  recs.forEach((r, k) => {
    const count = countDraft(r, cc.g);
    if (count) push(r, count, 'scales');
    const o = r.object;
    if (r.replacement) return;
    if (r.verb === 'proliferate' && (r.who === 'you' || r.who === undefined))
      push(r, { state: 'counters', who: 'you' }, mainStrength(r, k));
    const energy = r.verb === 'pay' && /^(?:\{E\})+$/.test(r.mana?.text ?? '');
    if (energy) {
      const n = (r.mana!.text.match(/\{E\}/g) ?? []).length;
      push(
        r,
        { state: 'counters', who: 'you', counter: 'energy', ...(n > 1 ? { threshold: n } : {}) },
        mainStrength(r, k),
      );
    }
    if (!o || isSelf(o) || o.select === 'referenced' || o.kind === 'player') return;
    // "Target Goblin gets +2/+2": a pump only for one creature type wants that type.
    if (
      cc.w.boostVerbs.has(r.verb) &&
      o.select === 'target' &&
      o.whose === 'any' &&
      PERMANENT_KINDS.has(o.kind) &&
      o.limits.some((l) => l.startsWith('subtype:'))
    ) {
      push(
        r,
        { state: 'control', object: { ...o, whose: 'yours' }, who: 'you' },
        mainStrength(r, k),
      );
      return;
    }
    // "Each Sliver creature card in your graveyard has unearth": more of those cards.
    if (
      cc.w.boostVerbs.has(r.verb) &&
      o.select === 'each' &&
      o.kind === 'card-in-graveyard' &&
      o.whose === 'yours'
    ) {
      push(r, { state: 'graveyard', object: o, who: 'you', threshold: 'each' }, 'scales');
      return;
    }
    // "Giant spells you cast cost {1} less": each one cast.
    if (
      r.verb === 'cost-change' &&
      r.detail === 'less' &&
      o.kind === 'spell' &&
      o.whose === 'yours' &&
      (o.types?.length || o.limits.length)
    ) {
      push(r, { event: 'cast', object: o, who: 'you', threshold: 'each' }, 'scales');
      return;
    }
    // "Other Elves you control get +1/+1": a lord wants more of what it boosts.
    if (
      cc.w.boostVerbs.has(r.verb) &&
      o.select === 'each' &&
      PERMANENT_KINDS.has(o.kind) &&
      (o.whose === 'yours' || (o.whose === 'any' && o.limits.some((l) => l.startsWith('subtype:'))))
    ) {
      push(
        r,
        { state: 'control', object: { ...o, whose: 'yours' }, who: 'you', threshold: 'each' },
        'scales',
      );
      return;
    }
    // "Equipped creature gets +2/+2": an Equipment wants a creature to carry it.
    if (equipped(o)) {
      push(
        r,
        { state: 'control', object: { ...o, whose: 'yours' }, who: 'you' },
        mainStrength(r, k),
      );
      return;
    }
    if (o.select !== 'target' && o.select !== 'chosen') return;
    // "Return target creature card from your graveyard": the cards it takes back.
    if (o.kind === 'card-in-graveyard' && o.whose === 'yours') {
      const n = typeof o.count?.value === 'number' && o.count.value > 1 ? o.count.value : 0;
      // Exiled as fuel ("exile two cards from your graveyard. If you can't, ..."; "you may exile
      // ... If you do"), not to be cast or played from exile.
      const exiles =
        r.verb === 'exile' &&
        (r.who === 'you' || r.who === undefined) &&
        (failHarms(k) || (!!r.optional && dependsOn(k)));
      push(
        r,
        {
          state: 'graveyard',
          object: o,
          who: 'you',
          ...(n ? { threshold: n } : {}),
          ...(exiles ? { spends: 'exile' } : {}),
        },
        failHarms(k) ? 'drawback' : mainStrength(r, k),
      );
      return;
    }
    // "Search your library for an Elf card": the cards it finds, when it names a subtype.
    if (
      r.verb === 'search' &&
      o.kind === 'card-in-library' &&
      (o.limits.some((l) => l.startsWith('subtype:')) ||
        (!!o.types?.length && !o.types.includes('land')))
    ) {
      push(r, { state: 'library', object: o, who: 'you' }, mainStrength(r, k));
      return;
    }
    // "Sacrifice another creature" in the effect: what it spends. Forced on you, it is a drawback.
    if (r.verb === 'sacrifice' && (r.who === 'you' || r.who === undefined)) {
      const dependent = recs
        .slice(k + 1)
        .some((x) => x.riders?.some((y) => y.kind === 'if-you-do'));
      const strength: WantStrength = r.optional || dependent ? 'needs' : 'drawback';
      push(
        r,
        spent({ event: 'sacrifice', object: { ...o, whose: 'yours' }, who: 'you' }),
        strength,
      );
      return;
    }
    // "Target creature you control fights ...", "exile target creature you control, then return
    // it": what it acts on of your own.
    if (o.whose === 'yours' && PERMANENT_KINDS.has(o.kind) && o.select === 'target')
      push(r, { state: 'control', object: o, who: 'you' }, mainStrength(r, k));
  });
  // A bite: "target creature you control deals damage equal to its power".
  for (const r of recs)
    if (
      r.verb === 'damage' &&
      r.source &&
      r.source.whose === 'yours' &&
      !isSelf(r.source) &&
      r.source.select === 'target'
    )
      push(r, { state: 'control', object: r.source, who: 'you' }, 'needs');
}

// ---------------------------------------------------------------- self

/** Whether one object can be the other: kinds or types meet, and every limit the want names holds. */
function fits(want: EffectObject, thing: Thing): boolean {
  const types = thing.types;
  const kindOk =
    want.kind === 'permanent'
      ? !want.types?.length || want.types.some((t) => types.includes(t))
      : want.kind === 'spell'
        ? (!want.types?.length || want.types.some((t) => types.includes(t))) &&
          !types.includes('land')
        : want.kind.startsWith('card-in-') || want.kind === 'card'
          ? !want.types?.length || want.types.some((t) => types.includes(t))
          : types.includes(want.kind);
  if (!kindOk) return false;
  return want.limits.every((l) => limitHolds(l, thing));
}

/** What a maker makes or is: a card, a token, a permanent it moves. */
interface Thing {
  types: string[];
  subtypes: string[];
  colors: string[];
  supertypes: string[];
  keywords: string[];
  token: boolean;
  power?: number;
  toughness?: number;
  mv?: number;
}

function limitHolds(l: string, t: Thing): boolean {
  const [k, v] = l.includes(':')
    ? [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1)]
    : [l, ''];
  const any = (xs: string[]) => v.split('|').some((x) => xs.includes(x));
  switch (k) {
    case 'another':
    case 'nontoken':
      return k === 'another' || !t.token;
    case 'token':
      return t.token;
    case 'subtype':
      return any(t.subtypes) || (t.subtypes.includes('*') && t.types.includes('creature'));
    case 'not-subtype':
      return !any(t.subtypes);
    case 'type':
      return any(t.types);
    case 'not-type':
      return !any(t.types);
    case 'supertype':
      return any(t.supertypes);
    case 'not-supertype':
      return !any(t.supertypes);
    case 'color':
      return v.includes('&') ? v.split('&').every((c) => t.colors.includes(c)) : any(t.colors);
    case 'not-color':
      return !any(t.colors);
    case 'keyword':
      return any(t.keywords);
    case 'multicolored':
      return t.colors.length > 1;
    case 'colorless':
      return t.colors.length === 0;
    case 'historic':
      return (
        t.types.includes('artifact') ||
        t.supertypes.includes('legendary') ||
        t.subtypes.includes('Saga')
      );
    default: {
      const m = /^(power|toughness|mv)(<=|>=|=)(\d+)$/.exec(l);
      if (!m) return false;
      const have = m[1] === 'power' ? t.power : m[1] === 'toughness' ? t.toughness : t.mv;
      if (have === undefined) return false;
      const n = Number(m[3]);
      return m[2] === '<=' ? have <= n : m[2] === '>=' ? have >= n : have === n;
    }
  }
}

/** The card itself, as a thing a want may ask for. */
function cardThing(card: CardRecord): Thing {
  const sub = card.typeLine
    .split(' — ')
    .slice(1)
    .join(' ')
    .split(/\s+|\/\//)
    .filter(Boolean);
  const keywords = card.keywords.map((k) => k.toLowerCase());
  const power = Number(card.power);
  const toughness = Number(card.toughness);
  return {
    types: [...card.types],
    subtypes: keywords.includes('changeling') ? [...sub, '*'] : sub,
    colors: [...card.colors],
    supertypes: card.typeLine
      .split(' — ')[0]!
      .split(' ')
      .map((x) => x.toLowerCase())
      .filter((x) => ['legendary', 'snow', 'basic', 'world'].includes(x)),
    keywords,
    token: false,
    ...(Number.isFinite(power) && card.power !== undefined ? { power } : {}),
    ...(Number.isFinite(toughness) && card.toughness !== undefined ? { toughness } : {}),
    mv: card.mv,
  };
}

function tokenThing(r: EffectRecord): Thing | undefined {
  const tk = r.token;
  if (!tk) return undefined;
  const power = Number(tk.power);
  const toughness = Number(tk.toughness);
  const subtypes = [...tk.subtypes];
  return {
    types: tk.types.length ? [...tk.types] : [],
    subtypes,
    colors: (tk.colors ?? []).filter((c) => c !== 'C'),
    supertypes: tk.supertypes ?? [],
    keywords: (tk.keywords ?? []).map((k) => k.toLowerCase()),
    token: true,
    ...(Number.isFinite(power) ? { power } : {}),
    ...(Number.isFinite(toughness) ? { toughness } : {}),
  };
}

/** An object a record moves, as a thing (types and limits it names). */
function objectThing(o: EffectObject): Thing {
  const types = o.types?.length
    ? [...o.types]
    : PERMANENT_KINDS.has(o.kind) && o.kind !== 'permanent'
      ? [o.kind]
      : [];
  const subs = o.limits
    .filter((l) => l.startsWith('subtype:'))
    .flatMap((l) => l.slice(8).split('|'));
  const colors = o.limits
    .filter((l) => l.startsWith('color:'))
    .flatMap((l) => l.slice(6).split(/[|&]/));
  return {
    types,
    subtypes: subs,
    colors,
    supertypes: o.limits.filter((l) => l.startsWith('supertype:')).map((l) => l.slice(10)),
    keywords: o.limits.filter((l) => l.startsWith('keyword:')).map((l) => l.slice(8)),
    token: o.limits.includes('token'),
  };
}

/** Whether a record's `who` is on the want's side. */
function sideFits(r: EffectRecord, want: CardWant, w: WantsGrammar): boolean {
  const who = r.who ?? 'you';
  if (!want.who || want.who === 'any') return true;
  return w.sides[want.who].has(who);
}

/** Whether a maker rule's record makes the want. */
function ruleMakes(rule: MakerRule, r: EffectRecord, want: CardWant, w: WantsGrammar): boolean {
  if (!rule.verbs?.includes(r.verb)) return false;
  if (rule.atMost !== undefined && rule.atMost !== !!want.atMost) return false;
  if (rule.who && !sideFits(r, want, w)) return false;
  if (rule.keywords && !(r.keywords ?? []).some((k) => rule.keywords!.includes(k))) return false;
  if (rule.select && !rule.select.includes(r.object?.select ?? '')) return false;
  if (rule.to && !rule.to.includes(r.to ?? '')) return false;
  const o = want.object;
  if (rule.fit === 'token') {
    const t = tokenThing(r);
    if (!t) return false;
    if (o && !isSelf(o) && !fits(o, t)) return false;
    if (o && o.whose === 'opponent') return false;
  } else if (rule.fit === 'object') {
    if (!r.object || r.object.kind === 'player') return false;
    if (o && !isSelf(o)) {
      if (o.whose !== 'any' && r.object.whose !== 'any' && r.object.whose !== o.whose) return false;
      if (!fits(o, objectThing(r.object))) return false;
    }
  } else if (rule.fit === 'counter') {
    if (want.counter && r.counter && r.counter !== 'any' && r.counter !== want.counter)
      return false;
  }
  return true;
}

/** Whether an effect record makes what a want wants, by the grammar's maker rules. */
export function recordMakes(r: EffectRecord, want: CardWant, g: Grammar): boolean {
  const w = compileWants(g);
  const key = want.event ?? want.state;
  if (!key) return false;
  return w.makers.some((rule) => rule.wants.includes(key) && ruleMakes(rule, r, want, w));
}

const ANY_CREATURE: EffectObject = {
  kind: 'creature',
  whose: 'any',
  select: 'chosen',
  limits: [],
  text: 'a creature',
};

/** Whether a card, being what it is, makes what a want wants (an artifact card for "you control an artifact"). */
export function cardMakes(card: CardRecord, want: CardWant, g: Grammar): boolean {
  const w = compileWants(g);
  const key = want.event ?? want.state;
  if (!key || want.atMost || want.opponents) return false;
  // "Whenever you attack": a creature does the attacking.
  const o = want.object ?? (key === 'attack' || key === 'block' ? ANY_CREATURE : undefined);
  const keywords = card.keywords.map((k) => k.toLowerCase());
  for (const rule of w.makers) {
    if (!rule.wants.includes(key)) continue;
    if (rule.cardKeywords?.some((k) => keywords.includes(k))) return true;
    if (!rule.card) continue;
    // Devotion: the colored symbols in a permanent's mana cost.
    if (key === 'devotion') {
      if (want.color && permanentCard(card) && manaHas(card.manaCost, want.color)) return true;
      continue;
    }
    if (o && !isSelf(o) && fits(o, cardThing(card))) return true;
  }
  return false;
}

function permanentCard(card: CardRecord): boolean {
  return card.types.some((t) => PERMANENT_KINDS.has(t));
}

function manaHas(cost: string | undefined, color: string): boolean {
  return !!cost && new RegExp(`\\{[^}]*${color}[^}]*\\}`).test(cost);
}

/** Labels that make what a want wants, by the grammar's maker rules (for a report that has labels). */
export function makerLabels(want: CardWant, g: Grammar): string[] {
  const w = compileWants(g);
  const key = want.event ?? want.state;
  if (!key) return [];
  return [
    ...new Set(
      w.makers
        .filter(
          (rule) =>
            rule.labels &&
            rule.wants.includes(key) &&
            (rule.atMost === undefined || rule.atMost === !!want.atMost),
        )
        .flatMap((rule) => rule.labels!),
    ),
  ];
}

/** Every record of an ability, granted abilities' records included. */
function allRecords(sentences: SentenceEffects[], out: EffectRecord[] = []): EffectRecord[] {
  for (const s of sentences)
    for (const r of s.effects) {
      out.push(r);
      for (const ga of r.granted ?? []) allRecords(ga.sentences, out);
    }
  return out;
}

/** Mark the wants the card meets by itself: it is the object, it is the thing, or another ability makes it. */
function markSelf(cc: CardCtx): void {
  for (const want of cc.wants) {
    if (want.unread || want.opponents) continue;
    const onSelf = isSelf(want.object);
    // The card's own events ("when ~ enters") and what it pays with itself are its own; counters
    // on it, a target on it, damage dealt to it, or a discard of it come from somewhere.
    if (
      onSelf &&
      want.state !== 'counters' &&
      (want.from === 'cost' || !!want.state || cc.w.ownEvents.has(want.event ?? ''))
    ) {
      want.self = true;
      continue;
    }
    // "As long as you control an artifact" on an artifact; not a cost, paid before it is out.
    if (
      want.from !== 'cost' &&
      !want.spends &&
      want.state === 'control' &&
      want.object &&
      !want.atMost &&
      (want.threshold === undefined || want.threshold === 'each') &&
      !want.object.limits.includes('another') &&
      cardMakes(cc.card, want, cc.g)
    ) {
      want.self = true;
      continue;
    }
    const by = new Set<number>();
    const own = cc.e.abilities[want.ability]!;
    cc.e.abilities.forEach((a, j) => {
      if (j === want.ability || apart(cc, own, a)) return;
      // A spell's effects come after its costs are paid.
      if (want.from === 'cost' && a.shape === 'spell') return;
      const makes = allRecords(a.sentences).some(
        (r) => recordMakes(r, want, cc.g) && (!onSelf || isSelf(r.object)),
      );
      if (makes) by.add(j);
    });
    for (const j of keywordMakers(want, cc)) by.add(j);
    if (by.size) {
      want.self = true;
      want.madeBy = [...by].sort((x, y) => x - y);
    }
  }
}

/**
 * Abilities never on hand together: two modes of one "choose one", or the faces of a modal
 * double-faced card.
 */
function apart(cc: CardCtx, a: AbilityEffects, b: AbilityEffects): boolean {
  if (a.parent !== undefined && a.parent === b.parent) return true;
  return cc.card.layout === 'modal_dfc' && a.face !== b.face;
}

/** The card's own keyword abilities that make a want ("lifelink" makes life gained). */
function keywordMakers(want: CardWant, cc: CardCtx): number[] {
  const key = want.event ?? want.state;
  if (!key || want.atMost) return [];
  const words = cc.w.makers
    .filter((m) => m.cardKeywords && m.wants.includes(key))
    .flatMap((m) => m.cardKeywords!);
  if (!words.length) return [];
  const out: number[] = [];
  // A keyword printed as a sentence ("You may exert this creature as it attacks").
  const held = cc.card.keywords.map((k) => k.toLowerCase()).filter((k) => words.includes(k));
  cc.e.abilities.forEach((a, j) => {
    if (j === want.ability) return;
    const line = (a.keywords ?? []).some((k) => {
      const n = k.normalized.toLowerCase();
      return words.some((w) => n === w || n.startsWith(`${w} `) || n.startsWith(`${w}—`));
    });
    const sentence =
      !a.keywords?.length && held.some((k) => new RegExp(`\\b${k}\\b`, 'i').test(a.text));
    if (line || sentence) out.push(j);
  });
  return out;
}

// ---------------------------------------------------------------- entry

const readingCache = new WeakMap<CardEffects, WeakMap<Grammar, WantReading>>();

/**
 * What each ability of a card wants, from its trigger, conditions, costs, and
 * effects, with every trigger event, condition, and cost part as a piece read
 * whole or unread. Cached per reading and grammar.
 */
export function readWants(card: CardRecord, effects: CardEffects, g: Grammar): WantReading {
  let byGrammar = readingCache.get(effects);
  if (!byGrammar) readingCache.set(effects, (byGrammar = new WeakMap()));
  const hit = byGrammar.get(g);
  if (hit) return hit;
  const cc: CardCtx = {
    g,
    w: compileWants(g),
    memo: new Map(),
    card,
    e: effects,
    names: selfNames(card),
    selfNoun: selfNounPattern(g.structure),
    pieces: [],
    wants: [],
  };
  effects.abilities.forEach((a, i) => {
    readTriggers(cc, i, a);
    readConditions(cc, i, a);
    readCosts(cc, i, a);
    readKeywords(cc, i, a);
    readEffects(cc, i, a);
  });
  for (const want of cc.wants)
    if (want.who === 'opponent' || want.object?.whose === 'opponent') want.opponents = true;
  markSelf(cc);
  const out: WantReading = { pieces: cc.pieces, wants: cc.wants };
  byGrammar.set(g, out);
  return out;
}

/** What each ability of a card wants (`readWants` without the pieces). */
export function cardWants(card: CardRecord, effects: CardEffects, g: Grammar): CardWant[] {
  return readWants(card, effects, g).wants;
}
