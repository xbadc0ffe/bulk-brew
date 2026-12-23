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
  type GrantedAbility,
  type ReplacedEvent,
  type SentenceEffects,
  type Span,
} from './effects.ts';
import type { Grammar, Whose } from './grammar.ts';
import { matchSegments, type Capture } from './match.ts';
import {
  numberOf,
  parseCountOf,
  type Amount,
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
  /**
   * The trigger names the card itself as the other choice ("~ or another creature you control
   * dies"): this want is the other half, and the card's own half is a want of its own.
   */
  orSelf?: true;
  /**
   * A want of an ability the card gives in quotes to another permanent, a token, or you (an
   * emblem): `ability` is the card's ability that gives it, and "~" there is what holds it.
   */
  granted?: true;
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
  | 'alternative-cost'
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
  /** It stands in an ability the card gives in quotes. */
  granted?: true;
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
 * the state of the thing spent, and the act is kept. A cost the card pays with itself ("Sacrifice
 * ~", "Exile ~ from your graveyard": `own`) is read the same way, as the state of the card in the
 * zone it pays from; it is the card's own and is marked `self`. Elsewhere (madness) the card's
 * own discard stays an event.
 */
function spent(d: Draft, zone?: string, own = false): Draft {
  if (!d.event || !SPENDS.has(d.event) || !d.object) return d;
  if (isSelf(d.object)) {
    if (!own) return d;
    const { event, ...rest } = d;
    return { ...rest, state: (zone && ZONE_STATE[`card-in-${zone}`]) ?? 'control', spends: event };
  }
  const state = stateOf(d.object);
  if (!state) return d;
  const { event, ...rest } = d;
  return { ...rest, state, spends: event };
}

/**
 * "A Spirit or Arcane spell": the object reader gives a spell the card type of its first subtype,
 * but Arcane is a spell's subtype, so subtypes of two types name no one card type.
 */
function subtypedSpell(o: EffectObject, g: Grammar): EffectObject {
  if (o.kind !== 'spell' || !o.types?.length) return o;
  const subs = o.limits
    .filter((l) => l.startsWith('subtype:'))
    .flatMap((l) => l.slice(8).split('|'));
  if (new Set(subs.map((s) => g.subtypes.get(s)?.type)).size < 2) return o;
  if (o.types.some((t) => new RegExp(`\\b${t}\\b`, 'i').test(o.text))) return o;
  const { types: _types, ...rest } = o;
  return rest;
}

/** The wants one matched template gives: one per event and object. */
function draftsOf(hit: Hit, qualifiers: string[], g: Grammar): Draft[] {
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
    let o = equipped(raw) ? { ...raw!, whose: 'yours' as const } : raw && subtypedSpell(raw, g);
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
  /** An Aura that helps what it enchants, or harms it. */
  aura?: 'help' | 'harm';
  /** Wants of keyword abilities that act after the card has left (modular's "When ~ dies"). */
  departed: Set<CardWant>;
  /**
   * Wants of a cost paid as the card is cast or from another zone (bargain, kicker, an
   * additional cost): none of the card's own abilities can make them first.
   */
  casting: Set<CardWant>;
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

/**
 * "Whenever enchanted creature attacks": the creature of a helping Aura is yours, and that of a
 * harming one (a curse) an opponent's.
 */
function auraFix(d: Draft, cc: CardCtx): Draft {
  if (!cc.aura || !enchanted(d.object)) return d;
  const whose: Whose = cc.aura === 'help' ? 'yours' : 'opponent';
  return { ...d, object: { ...d.object!, whose }, who: WHOSE_WHO[whose] };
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
    for (const drafted of draftsOf(hit, read.qualifiers, cc.g)) {
      const paid = cc.w.costs.includes(hit.c)
        ? spent(energyCount(drafted, hit.text), hit.c.t.zone, true)
        : drafted;
      const raw = auraFix(paid, cc);
      const d = adjust ? adjust(raw, hit) : raw;
      if (!d) continue;
      // A fact the reader cannot put as a want (a kind of what the ability refers back to).
      if (d.unread !== undefined)
        return addPiece(cc, ability, place, span, normalized, undefined, strength);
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
  // "This spell can't be countered", "as though it had flash": a rule that helps what it binds.
  if (r.verb === 'restrict' && w.helpDetails.has(r.detail ?? '')) return false;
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

/**
 * "Whenever a player casts a spell, ~ deals 2 damage to that player": every record harms the player
 * who set the trigger off, so it pays only when that is an opponent.
 */
function punishesActor(a: AbilityEffects | undefined, w: WantsGrammar): boolean {
  if (!a || a.sentences.some((s) => s.unread !== undefined)) return false;
  const recs = recordsOf(a);
  return (
    recs.length > 0 &&
    recs.every(
      (r) =>
        w.harmVerbs.has(r.verb) &&
        ((r.object?.kind === 'player' && r.object.select === 'referenced') ||
          (!r.object && r.who === 'that-player')),
    )
  );
}

/**
 * "Whenever a Goblin deals combat damage to a player, that player discards a card": "that player"
 * is the player hit, not the Goblin's controller, so the harm pays when your Goblins hit an
 * opponent. Not "to you", and not "its controller", who is the one that set it off.
 */
function harmsPlayerHit(want: CardWant, a: AbilityEffects): boolean {
  if (want.event !== 'damage' || !want.qualifiers?.includes('to-player')) return false;
  if (/\bto you\b/i.test(a.trigger?.normalized ?? '')) return false;
  return recordsOf(a).every((r) =>
    r.object?.kind === 'player' ? /^that player$/i.test(r.object.text) : r.who === 'that-player',
  );
}

/** An ability whose every read record only harms its owner rewards nothing: its trigger is no want. */
function purelyHarmful(a: AbilityEffects, w: WantsGrammar): boolean {
  if (a.sentences.some((s) => s.unread !== undefined)) return false;
  const recs = recordsOf(a);
  return recs.length > 0 && recs.every((r) => harmsOwner(r, w));
}

/**
 * The want a harm's guard gives, once it says what turns the harm off. Permanents you control
 * turn it off without spending anything ("enters tapped unless you control three or more other
 * Swamps", "when you control no Islands, sacrifice ~"): the deck supplies them, so they are
 * needed, and "a Mountain on the battlefield" is yours to supply. Few enough of them, something
 * spent, an opponent's things, or any other state (devotion, cards in hand) stays a drawback.
 */
function harmOff(d: Draft): Draft {
  const drawback: Draft = { ...d, strength: 'drawback' };
  if (d.atMost || d.spends || d.event || d.who === 'opponent' || d.object?.whose === 'opponent')
    return drawback;
  if (d.state !== 'control') return drawback;
  const o = d.object?.whose === 'any' ? { ...d.object, whose: 'yours' as const } : d.object;
  return { ...d, ...(o ? { object: o } : {}), who: 'you', strength: 'needs' };
}

/**
 * Whether another ability of the card takes back what ability `i` exiles ("return all cards
 * exiled with ~ to the battlefield"): the exile stores them, so it is no harm (Promise of Tomorrow).
 */
function keptFor(cc: CardCtx, i: number): boolean {
  return cc.e.abilities.some(
    (b, j) =>
      j !== i &&
      recordsOf(b).some(
        (r) =>
          r.verb !== 'exile' && r.object?.ref?.rule === 'linked' && r.object.ref.at?.ability === i,
      ),
  );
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

/**
 * "Barrowin attacks" on Barrowin of Clan Undurr: a short name the text layer left as words (each
 * of them a word of the card's name) is the card itself.
 */
function shortName(t: string, cc: CardCtx): string {
  const m = /^((?:[A-Z][\p{L}'-]*\s){0,2}[A-Z][\p{L}'-]*)(?=\s)/u.exec(t);
  if (!m) return t;
  const words = new Set(cc.card.name.split(/[\s,]+/));
  return m[1]!.split(/\s/).every((x) => words.has(x)) ? `~${t.slice(m[1]!.length)}` : t;
}

function readTriggers(cc: CardCtx, i: number, a: AbilityEffects): void {
  if (!a.trigger) return;
  const part = a.trigger;
  const read = readTrigger(shortName(part.normalized, cc), cc);
  const harmful = purelyHarmful(a, cc.w) && !keptFor(cc, i);
  // "~ or another Elf you control enters": the card fires it alone, so each Elf adds to it.
  const selfDrafts = (read?.hits ?? []).flatMap((h) =>
    draftsOf(h, [], cc.g).filter((d) => isSelf(d.object)),
  );
  const selfAlt = selfDrafts.length > 0;
  // The other half of the same event is marked, so a reader can tell it from "another" alone.
  const selfEvents = new Set(selfDrafts.map((d) => d.event));
  addPiece(cc, i, 'trigger', part, part.normalized, read, 'needs', (d) => {
    if (harmful && !isSelf(d.object)) {
      // "When you control no Islands, sacrifice ~": it wants Islands, or it harms you.
      const inv = d.state ? inverted(d) : undefined;
      return inv ? harmOff(inv) : undefined;
    }
    if (selfAlt && !isSelf(d.object)) {
      const half = d.event && selfEvents.has(d.event) ? { ...d, orSelf: true as const } : d;
      return d.event && !d.strength ? { ...half, strength: 'scales' as const } : half;
    }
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

const SELF: EffectObject = { kind: 'self', whose: 'yours', select: 'self', limits: [], text: '~' };

/**
 * What "it", "that creature", or "the sacrificed creature" in a condition stands for: the card
 * itself after a trigger of its own, what the sacrifice or discard spent, else the object of the
 * record the condition governs or of the records before it, else what the trigger names.
 */
function referent(
  words: string,
  a: AbilityEffects,
  carrying: EffectRecord[],
  cc: CardCtx,
): EffectObject | undefined {
  const own = (kind: string, text: string): EffectObject => ({
    kind,
    whose: 'yours',
    select: 'chosen',
    limits: [],
    text,
  });
  if (/^the sacrificed\b/i.test(words)) return own('permanent', 'a permanent you control');
  // "Enchanted creature", "equipped creature": what the card is attached to, on its side.
  const att = /^(enchanted|equipped) (creature|permanent|land|artifact)\b/i.exec(words);
  if (att) {
    const whose: Whose =
      att[1]!.toLowerCase() === 'equipped' || cc.aura === 'help'
        ? 'yours'
        : cc.aura === 'harm'
          ? 'opponent'
          : 'any';
    return { ...own(att[2]!.toLowerCase(), words), whose, select: 'attached' };
  }
  if (/^the discarded\b/i.test(words)) return own('card-in-hand', 'a card in your hand');
  const trig = a.trigger?.normalized ?? '';
  if (/^it\b/i.test(words) && /^~(?: |'s |$)/.test(trig)) return SELF;
  const recs = recordsOf(a);
  const at = carrying[0] ? recs.indexOf(carrying[0]) : -1;
  const before = at < 0 ? [] : [carrying[0]!, ...recs.slice(0, at).reverse()];
  // An Equipment's creature is yours, and so is a helping Aura's.
  const side = (o: EffectObject): EffectObject =>
    equipped(o) || (enchanted(o) && cc.aura === 'help') ? { ...o, whose: 'yours' } : o;
  // "That land" is a land: not the damage's "any target" (Akoum Hellkite's landfall land).
  const noun = /^(?:that|the) (\w+)\b/i.exec(words)?.[1]?.toLowerCase();
  const named = (o: EffectObject) =>
    !noun ||
    !(PERMANENT_KINDS.has(noun) || noun === 'card' || noun === 'spell') ||
    o.kind === noun ||
    !!o.types?.includes(noun) ||
    (noun === 'permanent' && PERMANENT_KINDS.has(o.kind)) ||
    (noun === 'card' && o.kind.startsWith('card'));
  const fit = (o: EffectObject | undefined): o is EffectObject =>
    !!o && o.kind !== 'player' && o.select !== 'referenced' && named(o);
  for (const r of before) if (fit(r.object)) return side(r.object);
  const read = trig ? readTrigger(shortName(trig, cc), cc) : undefined;
  for (const h of read?.hits ?? [])
    for (const d of draftsOf(h, [], cc.g)) if (fit(d.object)) return side(d.object);
  if (at < 0) for (const r of recs) if (fit(r.object)) return side(r.object);
  return undefined;
}

/**
 * A fact about what the ability refers back to ("if it's a creature card", "if that creature is a
 * Human"): a card the ability looks at in your library wants that kind there, never more than a
 * bonus; a permanent or graveyard card of yours wants that kind among yours; the card itself, or
 * another player's or any target's thing, wants nothing of your deck.
 */
function revealedFix(
  d: Draft,
  a: AbilityEffects,
  cc: CardCtx,
  hitText = '',
  carrying: EffectRecord[] = [],
): Draft | undefined {
  // "As long as it has a +1/+1 counter on it": counters on the card, or on what "it" is.
  if (
    d.state === 'counters' &&
    /^it (?:has|had)\b/i.test(hitText) &&
    d.object &&
    !isSelf(d.object)
  ) {
    // Anything else is what the ability itself puts counters on (Aquitect's Will's land).
    const r = referent('it', a, carrying, cc);
    if (r && isSelf(r)) return { ...d, object: SELF, who: 'you' };
    if (r && r.whose === 'yours' && PERMANENT_KINDS.has(r.kind)) return { ...d, object: r };
    return undefined;
  }
  if (d.state !== 'revealed') return d;
  // "If it's modified": counters, Equipment, or Auras, which no one state says.
  if (/\bmodified\b/i.test(hitText)) return { ...d, unread: '' };
  // "If you put no cards into your hand this way", "if you revealed it this way": nothing named.
  if (d.atMost || d.object?.select === 'referenced') return undefined;
  const words =
    /^(.*?)(?: is| was|'s| shares| isn't| wasn't| has| had)\b/i.exec(hitText)?.[1] ?? 'it';
  // A fact with no kind the reader can name ("if it's red"): nothing where it is about the card
  // itself or another player's or any target's thing; unread where it may be about your own.
  if (!d.object) {
    const r = looksAtLibrary(a) ? undefined : referent(words, a, carrying, cc);
    if (r && (isSelf(r) || r.whose !== 'yours')) return undefined;
    return { ...d, unread: '' };
  }
  // What the ability turns up from your library is never more than a bonus.
  if (looksAtLibrary(a) && !/^the (?:sacrificed|discarded)\b/i.test(words))
    return {
      ...d,
      object: { ...d.object, whose: 'yours' },
      who: 'you',
      strength: 'bonus',
    };
  const r = referent(words, a, carrying, cc);
  if (!r || isSelf(r) || r.whose !== 'yours') return undefined;
  // The kind the fact names, in the place the referent is.
  const fact = d.object;
  const as = (kind: string): EffectObject => ({
    kind,
    whose: 'yours',
    select: 'chosen',
    limits: fact?.limits ?? [],
    ...(fact?.types ? { types: fact.types } : {}),
    text: fact?.text ?? r.text,
  });
  // Of your own things, the condition's place in the ability gives the strength.
  const own = (state: string, o: EffectObject): Draft => ({ ...d, state, object: o, who: 'you' });
  if (r.kind === 'card-in-graveyard') return own('graveyard', as('card-in-graveyard'));
  if (r.kind === 'card-in-hand') return own('hand', as('card-in-hand'));
  if (!PERMANENT_KINDS.has(r.kind)) return undefined;
  const kind =
    fact && PERMANENT_KINDS.has(fact.kind) && fact.kind !== 'permanent'
      ? fact.kind
      : (fact?.types?.find((t) => PERMANENT_KINDS.has(t)) ?? r.kind);
  return own('control', as(kind));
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
  // Damage: the source of yours that deals it, not what it is dealt to.
  const damage = ev.event === 'damage';
  const player = by?.kind === 'player' ? by : !damage && o?.kind === 'player' ? o : undefined;
  const thing = damage
    ? by && by.kind !== 'player'
      ? by
      : undefined
    : o && o.kind !== 'player'
      ? o
      : by && by.kind !== 'player'
        ? by
        : undefined;
  // "If an effect would create one or more tokens under your control": yours.
  const made =
    ev.event === 'create-token' && /\byour control\b/i.test(ev.words ?? '') ? 'you' : undefined;
  const who: WantWho | undefined = player
    ? player.who === 'you'
      ? 'you'
      : WHOSE_WHO[player.whose]
    : (made ?? (thing && !isSelf(thing) ? WHOSE_WHO[thing.whose] : undefined));
  if (who === 'opponent') return [];
  const counter = ev.event === 'put-counters' ? counterOf(ev.words) : undefined;
  // "If you would create one or more Treasure tokens": tokens of that kind.
  const kind = ev.event === 'create-token' && !thing ? tokenKind(ev.words, cc) : undefined;
  const object = thing ?? (kind && who === 'you' ? { ...kind, whose: 'yours' as const } : kind);
  return [
    {
      event: ev.event,
      ...(object ? { object } : {}),
      ...(who ? { who } : {}),
      ...(counter ? { counter } : {}),
    },
  ];
}

/**
 * The kind of token an event's words name ("one or more Treasure tokens under your control",
 * "a Food token"); undefined for tokens of any kind.
 */
function tokenKind(words: string | undefined, cc: CardCtx): EffectObject | undefined {
  const t = (words ?? '').replace(/\s+under (?:your|an opponent's) control$/i, '').trim();
  const read = t ? readObject(t, cc)?.objects : undefined;
  const o = read?.length === 1 ? read[0] : undefined;
  if (!o || !o.limits.includes('token')) return undefined;
  const kind =
    o.kind !== 'permanent' || o.types?.length || o.limits.some((l) => /^(?:subtype|type):/.test(l));
  return kind ? o : undefined;
}

/**
 * The tokens a replacement's own words say would be created ("If one or more creature tokens
 * would be created under your control"), whatever it makes instead; `who` is the side.
 */
function replacedTokens(text: string): { words: string; who: WantWho } | undefined {
  const by = /^if (an effect|you|an opponent) would create (.+?)(?:,|$)/i.exec(text);
  if (by) return { words: by[2]!, who: /opponent/i.test(by[1]!) ? 'opponent' : 'you' };
  const made = /^if (.+?) would be created( under (?:your|an opponent's) control)?(?:,|$)/i.exec(
    text,
  );
  if (!made) return undefined;
  const side = made[2] ?? '';
  return {
    words: made[1]! + side,
    who: /your control/i.test(side) ? 'you' : /opponent/i.test(side) ? 'opponent' : 'any',
  };
}

/** The kind of counter an event's words name: "one or more +1/+1 counters", or "+1/+1" alone. */
function counterOf(words: string | undefined): string | undefined {
  const t = (words ?? '').trim().replace(/^(?:one or more|an?|that many|\d+) /i, '');
  const kind = (/^(\S+) counters?$/i.exec(t)?.[1] ?? t).toLowerCase();
  return kind !== 'counters' && COUNTER_KIND.test(kind) ? kind : undefined;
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
 * Records of the spell's earlier lines on the same face, which a later line only adds to. An
 * ability word line ("Spell mastery - If ...") adds to the lines after it too (Swift Reckoning).
 */
function spellSiblings(cc: CardCtx, i: number): EffectRecord[] {
  const a = cc.e.abilities[i]!;
  if (a.shape !== 'spell') return [];
  const aside = a.abilityWord !== undefined;
  return cc.e.abilities
    .filter((b, j) => (aside ? j !== i : j < i) && b.shape === 'spell' && b.face === a.face)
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
    addPiece(cc, i, 'intervening-if', part, part.normalized, read, 'needs', (d, hit) =>
      revealedFix(d, a, cc, hit.text),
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
          // "If you would draw ..., skip that draw instead": a loss, which improves nothing.
          const evs =
            carrying.length &&
            carrying.every(
              (x) => /^(?:skip|lose-life|lose-game)$/.test(x.verb) && harmsOwner(x, cc.w),
            )
              ? []
              : eventDrafts(c.event, cc);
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
        addPiece(cc, i, 'effect-condition', part, part.normalized, read, strength, (raw, hit) => {
          const d = revealedFix(raw, a, cc, hit.text, carrying);
          if (!d || d.strength) return d;
          const out = invert ? (inverted(d) ?? d) : d;
          if (strength === 'drawback') return harmOff(out);
          return invert ? { ...out, strength } : out;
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
  // "If one or more creature tokens would be created under your control, twice that many ...":
  // the tokens it replaces are in its words, whatever it makes instead (Divine Visitation's
  // Angels), also where the record only doubles them.
  const tokens =
    r.verb === 'create-token' || (r.verb === 'double' && r.detail === 'tokens')
      ? replacedTokens(r.text)
      : undefined;
  if (tokens?.who === 'opponent') return;
  const you = tokens ? tokens.who === 'you' : r.who === 'you';
  const ev: ReplacedEvent = {
    event: tokens ? 'create-token' : r.verb,
    ...(!tokens && r.object ? { object: r.object } : {}),
    ...(tokens ? { words: tokens.words } : r.words ? { words: r.words } : {}),
    ...(you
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
      // "If one or more tokens would be created": anyone's.
      ...(tokens?.who === 'any' && !d.who ? { who: 'any' as const } : {}),
      strength: 'needs',
    });
}

/**
 * Words of an unread sentence that harm the card's owner when its condition fails. A restriction
 * harms only on the card or your own things: "creatures that player controls can't block" helps.
 */
const HARM_WORDS =
  /(?:(?:~|\bit|\bcreatures you control|\bpermanents you control) (?:isn't a creature|can't attack|can't block|can't attack or block|doesn't untap|enters tapped)|\bsacrifice ~|\byou lose|\bdeals? \d+ damage to you|\bdiscard)/i;

/**
 * The condition of a sentence the effect layer leaves unread ("If there are two or more instant
 * and/or sorcery cards in your graveyard, ~ deals 3 damage instead"): the words between "if",
 * "as long as", or "unless" and the first comma, or after the last such word to the end. The
 * piece is read whole or left unread like any other; its strength comes from the sentence.
 */
function readUnreadSentence(cc: CardCtx, i: number, a: AbilityEffects, s: SentenceEffects): void {
  const t = s.normalized.replace(/\.$/, '');
  const whole = { text: s.text, start: s.start, end: s.end, normalized: s.normalized };
  // "Destroy each nonland permanent with mana value equal to the number of ...": its counts.
  if (!s.effects.length)
    for (const d of innerCounts(t, cc.g, undefined))
      cc.wants.push({
        text: s.text,
        start: s.start,
        end: s.end,
        ability: i,
        from: 'effect',
        ...d,
        ...(d.who === 'opponent' ? { opponents: true as const } : {}),
        strength: 'scales',
      });
  const lead = /^(if|as long as|unless) /i.exec(t);
  let from = -1;
  let to = -1;
  let kind = '';
  if (lead) {
    const comma = splits(t, ', ')[0];
    if (comma !== undefined) {
      from = lead[0].length;
      to = comma;
      kind = lead[1]!.toLowerCase();
    }
  } else {
    const m = /^(.*) (if|as long as|unless) (?!.* (?:if|as long as|unless) )(.+)$/i.exec(t);
    if (m) {
      from = m[1]!.length + m[2]!.length + 2;
      to = t.length;
      kind = m[2]!.toLowerCase();
    }
  }
  const clause = (from: number, to: number, kind: string, quiet: boolean) => {
    if (/^able\b/i.test(t.slice(from))) return;
    const rest = t.slice(0, Math.max(0, from - kind.length - 1)) + t.slice(to);
    const harm = HARM_WORDS.test(rest);
    if (kind === 'unless' && !harm) return;
    const strength: WantStrength = harm
      ? 'drawback'
      : /\binstead\b/i.test(t) ||
          a.sentences.some((x) => x !== s && x.effects.length) ||
          spellSiblings(cc, i).length ||
          quiet
        ? 'bonus'
        : 'needs';
    const invert = harm && kind !== 'unless';
    const normalized = t.slice(from, to);
    const read = readCondition(normalized, cc);
    // A condition inside the sentence counts only where a template reads it.
    if (quiet && !read) return;
    addPiece(
      cc,
      i,
      'effect-condition',
      spanIn(whole, from, to, cc),
      normalized,
      read,
      strength,
      (raw, hit) => {
        const d = revealedFix(raw, a, cc, hit.text);
        if (!d || d.strength) return d;
        const out = invert ? (inverted(d) ?? d) : d;
        if (strength === 'drawback') return harmOff(out);
        return invert ? { ...out, strength } : out;
      },
    );
  };
  if (from >= 0) clause(from, to, kind, false);
  // "Exile it if it's a creature card, then ...": a condition between other words, up to the next comma.
  for (const m of t.matchAll(/ (if|as long as|unless) /gi)) {
    const at = m.index + m[0].length;
    if (at === from) continue;
    const comma = t.indexOf(', ', at);
    const end = comma < 0 ? t.length : comma;
    clause(at, end, m[1]!.toLowerCase(), true);
  }
}

/** "Activate only if ...", "You may cast ~ as though it had flash if ...", "choose both instead if ...". */
function readNoteConditions(cc: CardCtx, i: number, a: AbilityEffects, s: SentenceEffects): void {
  for (const n of s.notes ?? [])
    for (const c of n.conditions ?? []) {
      const strength: WantStrength =
        n.kind === 'flash' || n.kind === 'choose-modes' ? 'bonus' : 'needs';
      const part = partOf(c, cc);
      const read = readCondition(part.normalized, cc);
      addPiece(cc, i, 'activation-condition', part, part.normalized, read, strength, (d, hit) =>
        revealedFix(d, a, cc, hit.text),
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
  casting = place !== 'activated-cost',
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
  const w0 = cc.wants.length;
  // What an earlier part named: "it" in "remove five quest counters from ~ and sacrifice it" is
  // the card; in "behold a Kithkin and exile it", the Kithkin the beholding wants.
  let named: CardWant[] = [];
  let namedSelf = false;
  const back = (d: Draft): Draft | undefined => {
    if (!d.event || !SPENDS.has(d.event) || d.object?.select !== 'referenced') return d;
    if (namedSelf) return spent({ ...d, object: SELF, who: 'you' }, undefined, true);
    const earlier = named.find((x) => x.object && !isSelf(x.object));
    if (!earlier) return d;
    if (!earlier.spends) earlier.spends = d.event;
    return undefined;
  };
  for (const p of costParts(n)) {
    const text = p.text.replace(/^(?:and|then) /i, '');
    const off = lead + p.start + (p.text.length - text.length);
    const span = spanIn(part, off, off + text.length, cc);
    const read = readTailed(text, cc.w.costs, COST_SEPS, cc);
    // "Sacrifice a creature or pay {3}": a choice, so neither is needed.
    const choice = !!read && read.hits.length > 1;
    const out = addPiece(cc, i, place, span, text, read, choice ? 'bonus' : strength, back);
    named = out;
    namedSelf = /~/.test(text) || out.some((x) => isSelf(x.object));
  }
  if (casting) for (const x of cc.wants.slice(w0)) cc.casting.add(x);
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
    // "Equip—Pay 3 life. Activate only once each turn.": the rule after the cost is no part of it.
    const note = k.normalized.indexOf('. ', dash);
    const rest = k.normalized.slice(dash, note < 0 ? undefined : note);
    // A keyword's mana cost alone wants nothing.
    if (/^(?:\{[^}]+\})+$/.test(rest)) continue;
    const span = spanIn(k, dash, dash + rest.length, cc);
    readCost(cc, i, 'keyword-cost', { ...span, normalized: rest }, kw.strength, !kw.madeByCard);
  }
  // "You may return two Islands you control to their owner's hand rather than pay this spell's
  // mana cost": another way to cast it, so an upside.
  for (const r of recordsOf(a)) {
    if (r.verb !== 'alternative-cost') continue;
    const part = partOf(r, cc);
    const m = /^(?:you may )?(.+?) rather than pay\b/i.exec(part.normalized);
    if (!m || /^(?:cast|play)\b/i.test(m[1]!)) continue;
    const from = m[0].length - m[1]!.length - ' rather than pay'.length;
    const to = from + m[1]!.length;
    readCost(
      cc,
      i,
      'alternative-cost',
      { ...spanIn(part, from, to, cc), normalized: m[1]! },
      'bonus',
    );
  }
}

// ---------------------------------------------------------------- keywords

function readKeywords(cc: CardCtx, i: number, a: AbilityEffects): void {
  // A keyword naming a card can stand as a sentence the structure did not take for a keyword
  // line ("Partner with Halana, Covering Fire").
  const named = cc.w.keywords.filter((kw) => kw.named);
  const lines: TextPart[] = [
    ...(a.keywords ?? []),
    ...a.sentences
      .filter(
        (s) =>
          s.unread !== undefined &&
          named.some((kw) => s.normalized.toLowerCase().startsWith(`${kw.keyword} `)),
      )
      .map((s) => ({ text: s.text, start: s.start, end: s.end, normalized: s.normalized })),
  ];
  for (const k of lines) {
    const lower = k.normalized.toLowerCase();
    for (const kw of cc.w.keywords) {
      if (kw.cost) continue;
      if (lower !== kw.keyword && !lower.startsWith(`${kw.keyword} `)) continue;
      let object = kw.fixed;
      // "Partner with Pir, Imaginative Rascal": that card, fetched from your library.
      if (kw.named) {
        const name = k.normalized
          .slice(kw.keyword.length)
          .replace(/\s*\(.*$/, '')
          .replace(/\.$/, '')
          .trim();
        if (!name) continue;
        object = {
          kind: 'card-in-library',
          whose: 'yours',
          select: 'chosen',
          limits: [`named:${name}`],
          text: `a card named ${name}`,
        };
      }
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
        ...(kw.spends ? { spends: kw.spends } : {}),
      });
      const want: CardWant = {
        text: k.text,
        start: k.start,
        end: k.end,
        ability: i,
        from: kw.from,
        ...d,
        strength: kw.strength,
      };
      // Exploit may sacrifice the creature that has it.
      if (kw.selfPays && object && permanentCard(cc.card) && fits(object, cardThing(cc.card)))
        want.self = true;
      cc.wants.push(want);
      if (kw.from === 'cost' && !kw.madeByCard) cc.casting.add(want);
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

/** What a count is over, for the record that counts. */
interface CountEnv {
  /** The ability's records, for "each card revealed this way". */
  recs: EffectRecord[];
  /** Whose another player's things are in this ability ("they control", "that player"). */
  other: Whose;
  /** The ability acts only on your turn or your attack: "attacking creatures" are yours. */
  ownTurn: boolean;
}

/** "Their graveyard", "that player controls": words that make an object another player's. */
const OTHER_PLAYER =
  /\b(?:their|they control|they own|that player(?:'s)?|target player(?:'s)?|target opponent(?:'s)?|defending player(?:'s)?|its controller(?:'s)?|its owner(?:'s)?|an opponent's|each opponent's)\b/i;

/**
 * An object whose words name another player's things ("nonbasic lands that player controls",
 * "a land card from their graveyard") is that player's, whatever side the object reader gave it.
 */
function otherSide(o: EffectObject, other: Whose): EffectObject {
  if (o.whose === 'opponent' || isSelf(o) || !OTHER_PLAYER.test(o.text)) return o;
  if (/\byour?\b/i.test(o.text)) return o;
  return { ...o, whose: other === 'yours' ? 'any' : other };
}

/** A count over an object: of your permanents, or of cards in a zone. */
function countOver(o: EffectObject, env: CountEnv | undefined): Draft | undefined {
  if (o.select === 'referenced' || isSelf(o)) return undefined;
  if (o.limits.includes('this-way')) {
    // "For each card revealed this way" after "reveal any number of red cards from your hand".
    const shown = env?.recs.find(
      (x) => x.verb === 'reveal' && x.object?.kind === 'card-in-hand' && x.object.whose === 'yours',
    )?.object;
    return shown ? { state: 'hand', object: shown, who: 'you', threshold: 'each' } : undefined;
  }
  let obj = env ? otherSide(o, env.other) : o;
  // "Each other attacking creature" on your attack: the attackers are yours.
  if (env?.ownTurn && obj.whose === 'any' && obj.limits.includes('attacking'))
    obj = { ...obj, whose: 'yours' };
  const state = stateOf(obj);
  if (!state) return undefined;
  // "The number of cards in target player's hand": another player's, not your own.
  if (
    ZONE_STATE[obj.kind] &&
    obj.whose !== 'yours' &&
    /\b(?:target|that) (?:player|opponent)'s\b/i.test(obj.text)
  )
    return undefined;
  return { state, object: obj, who: WHOSE_WHO[obj.whose], threshold: 'each' };
}

/** What kind a "card types among" count asks for, by its words. */
const AMONG: Record<string, string> = {
  'card types': 'card-types',
  'card type': 'card-types',
  'mana values': 'mana-values',
};

/** "Equal to the number of +1/+1 counters on ~": counters on the card or on your things. */
function statCount(c: Amount): Draft | undefined {
  if (!c.stat || !/counters$/.test(c.stat) || !c.of || !(isSelf(c.of) || c.of.whose === 'yours'))
    return undefined;
  const kind = c.stat.replace(/ ?counters$/, '');
  return {
    state: 'counters',
    object: c.of,
    who: 'you',
    threshold: 'each',
    ...(kind ? { counter: kind } : {}),
  };
}

/** A count's words: "the number of artifacts you control", "your devotion to black". */
function countOfText(text: string, g: Grammar, env: CountEnv | undefined): Draft | undefined {
  // "For each basic land type among lands you control" counts what "the number of basic land
  // types among ..." counts.
  text = text.replace(
    /^for each (basic land type|card type) among /i,
    (_m, k: string) => `the number of ${k}s among `,
  );
  const c = parseCountOf(text, g);
  if (c?.each) return countOver(c.each, env);
  const stat = c && statCount(c);
  if (stat) return stat;
  // Devotion and domain, counted as the rules word them.
  const dev = /^your devotion to (\w+)(?: and (\w+))?$/i.exec(text);
  if (dev) {
    const colors = [dev[1]!, dev[2]]
      .filter((x): x is string => !!x)
      .map((x) => g.colors.get(x.toLowerCase()));
    if (colors.some((x) => !x)) return undefined;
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
  // "The number of card types among cards in your graveyard": the graveyard, by kinds; "the
  // number of creature types among creatures you control" counts the creatures.
  const among =
    /^the number of (?:different )?(card types?|(?:creature|planeswalker) types|mana values) among (.+)$/i.exec(
      text,
    ) ?? /^the (?:greatest|highest) (?:power|toughness|mana value) among (.+)$/i.exec(text);
  if (among) {
    const words = among[2] ?? among[1]!;
    const o = parseObjects(words, g)?.[0];
    const permanents = !!among[2] && /^(?:creature|planeswalker) types$/i.test(among[1]!);
    if (!o || !(ZONE_STATE[o.kind] || (permanents && PERMANENT_KINDS.has(o.kind))))
      return undefined;
    const d = countOver({ ...o, select: 'each' }, env);
    const q = among[2] ? AMONG[among[1]!.toLowerCase()] : undefined;
    return d && q ? { ...d, qualifiers: [q] } : d;
  }
  return undefined;
}

/** A count's words: the amount's, or the rider's when the amount is X ("where X is ..."). */
const countWords = (r: EffectRecord) =>
  r.amount?.text ?? r.riders?.find((x) => x.kind === 'where-x')?.text;

/**
 * "For each creature that died this turn", "the number of spells you've cast this turn": a count
 * of happenings, read as the condition that one happened ("a creature died this turn"), each one
 * adding. The words are put in a condition's order: "spells you've cast" is "you've cast spells".
 */
function eventCount(text: string | undefined, cc: CardCtx): Draft[] {
  const m =
    text &&
    /^(?:(?:\d+|\w+) plus )?(?:for each|the number of) (.+?) this turn(?: minus one| other than the first)?$/i.exec(
      text,
    );
  // "Card types among spells you've cast" counts kinds, not happenings.
  if (!m || / among /i.test(m[1]!)) return [];
  const words = m[1]!;
  // "Creatures you had enter the battlefield under your control": "you had creatures enter ...".
  const done = /^(.+?) ((?:you|they|your opponents)(?:'ve| have| has)? \w+)(?: (.+))?$/i.exec(
    words,
  );
  // "Opponents you attacked": your attack.
  const sentence = /^(?:opponents?|players?) you attacked$/i.test(words)
    ? 'you attacked'
    : done
      ? [done[2], done[1], done[3]].filter(Boolean).join(' ')
      : words
          .replace(/^(.+?) (?:that|who) /i, '$1 ')
          .replace(/^(opponent|player)\b/i, (p) => (p === 'opponent' ? 'an opponent' : 'a player'));
  const read = readCondition(`${sentence} this turn`, cc);
  return (read?.hits ?? [])
    .flatMap((h) => draftsOf(h, read!.qualifiers, cc.g))
    .filter((d) => d.event && !isSelf(d.object))
    .map((d) => ({ ...d, threshold: 'each' as const }));
}

/** "For each creature in your party": the party, each member adding. */
function partyCount(text: string | undefined, cc: CardCtx): Draft | undefined {
  if (
    !text ||
    !/^(?:\w+ plus )?(?:for each creature|the number of creatures) in your party$/i.test(text)
  )
    return undefined;
  const read = readCondition('you have a full party', cc);
  const d = (read?.hits ?? []).flatMap((h) => draftsOf(h, read!.qualifiers, cc.g))[0];
  return d && { ...d, threshold: 'each' };
}

/** "Draw a card for each artifact you control": the count. */
function countDraft(r: EffectRecord, g: Grammar, env?: CountEnv): Draft | undefined {
  const a = r.amount;
  const text = countWords(r)
    ?.replace(/^(?:1|one) plus |^(?:half|twice) /i, '')
    .replace(/, rounded (?:up|down)$/i, '')
    .trim();
  if (a?.each) return countOver(a.each, env);
  const stat = a?.stat ? statCount(a) : undefined;
  if (stat) return stat;
  return text ? countOfText(text, g, env) : undefined;
}

/**
 * Counts inside other words: "each nonland permanent with mana value equal to the number of
 * charge counters on ~" (in an object's limits, or a sentence the effect layer left unread). Each
 * "the number of ..." is tried from its longest reading to its shortest, up to a comma or a stop.
 */
function innerCounts(text: string, g: Grammar, env: CountEnv | undefined): Draft[] {
  const out: Draft[] = [];
  for (const m of text.matchAll(/\bthe number of /gi)) {
    const rest = text.slice(m.index).split(/[,.;]/)[0]!;
    const words = rest.split(' ');
    for (let n = words.length; n > 3; n--) {
      const d = countOfText(words.slice(0, n).join(' '), g, env);
      if (d) {
        out.push(d);
        break;
      }
    }
  }
  return out;
}

/** Whether an Equipment's "equipped creature" is what the record acts on. */
function equipped(o: EffectObject | undefined): boolean {
  return !!o && o.select === 'attached' && /^equipped /i.test(o.text);
}

/** Whether an Aura's "enchanted creature" (or permanent, land) is what the record acts on. */
function enchanted(o: EffectObject | undefined): boolean {
  return !!o && o.select === 'attached' && /^enchanted /i.test(o.text);
}

/** Counters that help what they are put on: +N/+N, a shield, a keyword. */
const HELP_COUNTER =
  /^(?:\+\d+\/\+\d+|shield|flying|first strike|double strike|deathtouch|hexproof|indestructible|lifelink|menace|reach|trample|vigilance|haste)$/i;

/** Whether a record helps what it acts on: a boost verb, and no harmful counter. */
function helps(r: EffectRecord, w: WantsGrammar): boolean {
  if (!w.boostVerbs.has(r.verb)) return false;
  // "Target creature gets +3/-3": removal, not a help, where it takes at least as much toughness
  // as it gives power. An Aura's side is settled by auraSide.
  if (r.verb === 'pump' && r.object?.select === 'target' && removalStats(r.stats)) return false;
  // Moving counters helps only with a helping kind; "move all counters" may move -1/-1 ones.
  if (r.verb === 'move-counters') return HELP_COUNTER.test(r.counter ?? '');
  return r.verb !== 'put-counters' || !r.counter || HELP_COUNTER.test(r.counter);
}

/** "+3/-3", "+X/-X": a pump whose toughness loss is at least its power gain. */
function removalStats(stats: string | undefined): boolean {
  const m = /^\+(\d+|X)\/-(\d+|X)$/.exec(stats ?? '');
  if (!m) return false;
  if (m[1] === 'X' || m[2] === 'X') return m[1] === m[2];
  return Number(m[1]) <= Number(m[2]);
}

/** An Aura's enchant line ("Enchant Giant you control"): its ability, words, and span. */
interface EnchantLine {
  ability: number;
  words: string;
  text: string;
  start: number;
  end: number;
}

/** The enchant line of an Aura, whether the structure kept it as a keyword line or a sentence. */
function enchantLine(card: CardRecord, e: CardEffects): EnchantLine | undefined {
  if (!/\bAura\b/.test(card.typeLine)) return undefined;
  for (const [i, a] of e.abilities.entries()) {
    const text = e.text.slice(a.start, a.end);
    const m = /^enchant ([^(\n]+?)\s*(?:\(|\n|$)/i.exec(text);
    if (m) return { ability: i, words: m[1]!, text: text.trim(), start: a.start, end: a.end };
  }
  return undefined;
}

/**
 * Whether an Aura helps what it enchants: "Enchant creature you control", or what it does to the
 * enchanted permanent only boosts it, animates it, lets it attack, or adds to its mana. One that
 * harms it (a harm other than a restriction, or only restrictions: Pacifism), or says "Enchant
 * creature an opponent controls", goes on an opponent's permanent and wants nothing of yours.
 */
function auraSide(card: CardRecord, e: CardEffects, w: WantsGrammar): 'help' | 'harm' | undefined {
  if (!/\bAura\b/.test(card.typeLine)) return undefined;
  const line = enchantLine(card, e)?.words ?? '';
  if (/\b(?:an opponent controls|you don't control)\b/i.test(line)) return 'harm';
  if (/\byou control\b/i.test(line)) return 'help';
  // "It" in an Aura's text is the enchanted permanent ("as long as enchanted creature is white,
  // it gets +1/+1").
  const recs = e.abilities.flatMap(recordsOf);
  const on = recs.filter((r) => enchanted(r.object) || r.object?.select === 'referenced');
  // An Aura that takes what it enchants (Frenzied Fugue untaps it too) is on neither side.
  if (on.some((r) => r.verb === 'gain-control')) return undefined;
  // "It has 'At the beginning of your upkeep, sacrifice this permanent unless you pay its mana
  // cost'": an ability that only harms its holder is a harm.
  const harmfulGrant = (r: EffectRecord) =>
    r.verb === 'grant-ability' &&
    !!r.granted?.length &&
    r.granted.every((ga) => {
      const gr = ga.sentences.flatMap((x) => x.effects);
      return (
        !ga.sentences.some((x) => x.unread !== undefined) &&
        gr.length > 0 &&
        gr.every((x) => harmsOwner(x, w))
      );
    });
  if (
    on.some(
      (r) =>
        (w.harmVerbs.has(r.verb) && r.verb !== 'restrict') ||
        r.verb === 'shrink' ||
        harmfulGrant(r),
    )
  )
    return 'harm';
  if (on.some((r) => r.verb === 'put-counters' && !helps(r, w))) return 'harm';
  if (on.some((r) => helps(r, w))) return 'help';
  // "Enchanted Mountain is a 7/7 red Giant creature", "Enchanted Wall can attack as though it
  // didn't have defender", "its controller adds an additional {G}".
  if (
    on.some(
      (r) =>
        (r.verb === 'become-type' &&
          r.object?.kind !== 'creature' &&
          !!r.becomes?.types.includes('creature')) ||
        (r.verb === 'change-rule' && r.detail === 'ignore-defender'),
    ) ||
    recs.some((r) => r.verb === 'add-mana' && r.who === 'controller')
  )
    return 'help';
  // "If you do, the first creature assigns no combat damage": a price of the controller's own
  // choice, not a restriction the Aura puts on an opponent's creature (Laccolith Rig).
  const bound = on.filter((r) => !r.riders?.some((x) => x.kind === 'if-you-do'));
  if (bound.length && bound.every((r) => r.verb === 'restrict')) return 'harm';
  return undefined;
}

/** What an Aura's enchant line names, where it is a kind of permanent ("Giant you control"). */
function enchantKind(line: EnchantLine, cc: CardCtx): EffectObject | undefined {
  const read = readObject(line.words, cc)?.objects;
  const o = read?.length === 1 ? read[0] : undefined;
  if (!o || !(PERMANENT_KINDS.has(o.kind) || o.kind === 'permanent')) return undefined;
  return o;
}

/** "Enchanted permanent" of an Aura that enchants only artifacts you control is an artifact. */
function narrowEnchanted(o: EffectObject, kind: EffectObject): EffectObject {
  const extra = kind.limits.filter(
    (l) => /^(?:not-)?(?:subtype|supertype|color|type):/.test(l) && !o.limits.includes(l),
  );
  if (o.kind === 'permanent' && !o.types?.length && !o.alts?.length)
    return {
      ...o,
      kind: kind.kind,
      ...(kind.types ? { types: kind.types } : {}),
      ...(kind.alts ? { alts: kind.alts } : {}),
      limits: [...o.limits, ...extra],
    };
  return o.kind === kind.kind && extra.length ? { ...o, limits: [...o.limits, ...extra] } : o;
}

/** Record `who` values that name an opponent. */
const OPPONENT_WHO = new Set([
  'target-opponent',
  'each-opponent',
  'opponent',
  'random-opponent',
  'defending-player',
  'each-other-player',
  'each-attacking-opponent',
]);

/**
 * Who "that player", "their", and "they control" stand for in an ability: an opponent where the
 * ability names one or aims a harm at a player ("deals damage to target player equal to the
 * number of lands that player controls"), anyone otherwise.
 */
function otherPlayer(a: AbilityEffects, w: WantsGrammar): Whose {
  const t = a.trigger?.normalized ?? '';
  if (/\bopponents?\b|\bdefending player\b/i.test(t)) return 'opponent';
  if (
    /\bdeals? (?:combat )?damage to (?:a player|an opponent|one or more players|that player)/i.test(
      t,
    )
  )
    return 'opponent';
  const recs = recordsOf(a);
  if (recs.some((r) => r.who !== undefined && OPPONENT_WHO.has(r.who))) return 'opponent';
  if (recs.some((r) => r.object?.kind === 'player' && r.object.whose === 'opponent'))
    return 'opponent';
  const aimed = (r: EffectRecord) =>
    w.harmVerbs.has(r.verb) &&
    ((r.object?.kind === 'player' && r.object.select === 'target') || r.who === 'target-player');
  return recs.some(aimed) ? 'opponent' : 'any';
}

/** Whether an ability acts only on your turn or your attack: "attacking creatures" are then yours. */
function ownTurnOnly(a: AbilityEffects): boolean {
  const t = a.trigger?.normalized ?? '';
  if (
    /\battacks?\b/i.test(t) &&
    !/\battacks? (?:you|enchanted player)\b|\bopponents?\b|\bdefending\b|\ba player attacks\b/i.test(
      t,
    ) &&
    /^(?:~|you\b)|\byou control\b/i.test(t)
  )
    return true;
  if (/\bcombat on your turn\b/i.test(t)) return true;
  return a.sentences
    .flatMap((s) => s.notes ?? [])
    .some((n) =>
      n.conditions?.some((c) => /^during your turn\b|^during combat on your turn\b/i.test(c.text)),
    );
}

/** Whether an object names a kind a deck has more or fewer of: a card type besides land alone, or a subtype. */
function namesKind(o: EffectObject): boolean {
  if (o.limits.some((l) => l.startsWith('subtype:'))) return true;
  const types = o.types ?? (PERMANENT_KINDS.has(o.kind) && o.kind !== 'permanent' ? [o.kind] : []);
  return types.length > 0 && !(types.length === 1 && types[0] === 'land');
}

/** A library the record looks in is yours: not "that player's library" or "their library". */
function yourLibrary(o: EffectObject, r: EffectRecord): boolean {
  if (o.whose === 'yours') return true;
  if (o.whose === 'opponent') return false;
  return (
    (r.who === 'you' || r.who === undefined) &&
    !/\b(?:that player's|their|target player's|target opponent's|an opponent's|each player's|its owner's) library\b/i.test(
      r.text,
    )
  );
}

/** Verbs that take cards of a kind out of a library: a dig through the top cards, a reveal until one. */
const DIG_VERBS = new Set([
  'reveal',
  'put-into-hand',
  'put-onto-battlefield',
  'land-to-battlefield',
  'cast-free',
  'exile',
]);

/** What populate copies: a creature token of yours. */
const POPULATED: EffectObject = {
  kind: 'creature',
  whose: 'yours',
  select: 'chosen',
  limits: ['token'],
  text: 'a creature token you control',
};

/** What a discard that names no card spends. */
const A_CARD: EffectObject = {
  kind: 'card-in-hand',
  whose: 'yours',
  select: 'chosen',
  limits: [],
  text: 'a card',
};

/** The spells a "spend this mana only to cast ..." names, as yours; undefined for anything else. */
function spellOf(words: string, cc: CardCtx): EffectObject | undefined {
  const read = readObject(words, cc)?.objects;
  const o = read?.length === 1 ? read[0] : undefined;
  return o?.kind === 'spell' ? { ...o, whose: 'yours' } : undefined;
}

/**
 * The permanents of yours whose abilities "spend this mana only to activate ..." names
 * ("abilities of Elementals", "an ability of an artifact source", "equip abilities"); undefined
 * for any ability or one of no kind read. The card's own mana ability makes the mana, so a card of
 * that kind is not one of them (Smokebraider); a card of another kind needs no "another" (Eldrazi
 * Temple is no Eldrazi).
 */
function sourcesOf(words: string, cc: CardCtx): EffectObject | undefined {
  let w = words.trim();
  if (/^(?:an? )?equip abilit(?:y|ies)$/i.test(w)) w = 'Equipment';
  else {
    const m = /^(?:an? )?abilit(?:y|ies) of (.+)$/i.exec(w);
    if (!m) return undefined;
    w = m[1]!;
  }
  // "Elemental sources" are Elementals, "a source of the chosen type" a permanent of it.
  const plural = /\bsources\b/i.test(w);
  w = w
    .replace(/^(an? )source\b/i, '$1permanent')
    .replace(/ sources?\b/i, '')
    .trim();
  if (plural && !/^(?:an?|the) /i.test(w)) w = `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;
  const read = readObject(`${w} you control`, cc)?.objects;
  const o = read?.length === 1 ? read[0] : undefined;
  if (!o || o.whose !== 'yours' || o.kind === 'spell' || o.kind.startsWith('card')) return;
  if (o.kind === 'permanent' && !o.limits.length) return;
  // The chosen type may be the card's own.
  const kind = { ...o, limits: o.limits.filter((l) => l !== 'chosen-type') };
  const other = fits(kind, cardThing(cc.card)) ? ['another'] : [];
  return { ...o, select: 'each', limits: [...o.limits, ...other], text: words };
}

function readEffects(cc: CardCtx, i: number, a: AbilityEffects): void {
  const recs = recordsOf(a);
  const env: CountEnv = { recs, other: otherPlayer(a, cc.w), ownTurn: ownTurnOnly(a) };
  // "Look at the top four cards of your library" only sets up what the ability takes.
  const preamble = (r: EffectRecord) =>
    /^(?:look|reveal|scry|surveil)$/.test(r.verb) &&
    r.object?.kind === 'card-in-library' &&
    !namesKind(r.object);
  // "When ~ dies, exile it, then return ...": what it does to itself first is not the point.
  // "You may pay {2}. If you do, proliferate": the payment is not the point either.
  const first = recs.find((r) => !isSelf(r.object) && r.verb !== 'pay' && !preamble(r)) ?? recs[0];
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
      ...(d.who === 'opponent' || d.object?.whose === 'opponent'
        ? { opponents: true as const }
        : {}),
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
    if (r.object?.upTo) return recs.some((x) => x !== r && standsAlone(x, r)) ? 'bonus' : 'needs';
    // What "if you do" leads to is what the ability is for.
    const payoff = r.riders?.some((y) => y.kind === 'if-you-do' || y.kind === 'when-you-do');
    // After something the ability does regardless ("Draw two cards. Then you may exile ... If you
    // do, search"), the optional chain only adds.
    if ((dependent || payoff) && r !== first && !target && regardless(k)) return 'bonus';
    return r === first || dependent || target || payoff ? 'needs' : 'bonus';
  };
  // Whether an earlier record is done whatever happens: not optional, conditional, or a payment.
  const regardless = (k: number) =>
    recs
      .slice(0, k)
      .some(
        (x) =>
          !isSelf(x.object) &&
          x.verb !== 'pay' &&
          !preamble(x) &&
          !x.optional &&
          !x.conditions?.length &&
          !x.riders?.some((y) => y.kind === 'if-you-do' || y.kind === 'when-you-do'),
      );
  // A record that acts through what an earlier one named ("They deal damage ...").
  const refersBack = (x: EffectRecord) =>
    x.object?.select === 'referenced' || x.source?.select === 'referenced';
  // Whether the ability's other records are only means to `r`: mana, a payment, the card itself.
  const means = (r: EffectRecord) =>
    recs.every(
      (x) =>
        x === r ||
        x.verb === 'add-mana' ||
        x.verb === 'pay' ||
        isSelf(x.object) ||
        x.object?.select === 'referenced',
    );
  // A record that does something of its own beside `r`: not a reference back, a price you pay
  // ("then discard a card"), a choice that sets `r` up, or `r` done another way ("instead").
  const standsAlone = (x: EffectRecord, r: EffectRecord) =>
    !refersBack(x) &&
    !harmsOwner(x, cc.w) &&
    x.verb !== 'choose' &&
    !(x.riders?.some((y) => y.kind === 'instead') && x.object?.kind === r.object?.kind);
  // "Exile two cards from your graveyard. If you can't, sacrifice ~": not having them harms you.
  const failHarms = (k: number) =>
    recs
      .slice(k + 1)
      .some(
        (x) =>
          x.conditions?.some((c) => /^you (?:can't|cannot|don't)$/i.test(c.text)) &&
          harmsOwner(x, cc.w),
      );
  // "If you don't, ~ enters tapped": not doing it harms you.
  const dontHarms = (k: number) =>
    recs
      .slice(k + 1)
      .some((x) => x.riders?.some((y) => y.kind === 'if-you-dont') && harmsOwner(x, cc.w));
  recs.forEach((r, k) => {
    // "Costs {1} more for each card in your hand" wants the count low, which nothing supplies.
    const raises = r.verb === 'cost-change' && r.detail === 'more';
    // "Deals damage to that player equal to the number of snow lands they control", where that
    // player may be you: the count is each victim's own, which the card wants of no deck.
    const victims =
      cc.w.harmVerbs.has(r.verb) &&
      !!r.amount?.each?.limits.includes('named-player') &&
      r.amount.each.whose === 'any' &&
      env.other !== 'opponent';
    const count =
      raises || victims ? undefined : (countDraft(r, cc.g, env) ?? partyCount(countWords(r), cc));
    if (count) push(r, count, 'scales');
    else if (!raises) for (const d of eventCount(countWords(r), cc)) push(r, d, 'scales');
    // "Each nonland permanent with mana value equal to the number of charge counters on ~".
    // A stat greater than the count ("power greater than the number of cards in your hand") asks
    // the count to stay low, which nothing supplies: only the other comparisons are wants.
    if (r.object && /\bthe number of\b/i.test(r.object.text)) {
      const words = (r.object.compare ?? [])
        .filter((c) => />/.test(c.limit))
        .reduce((t, c) => t.replace(c.text, ''), r.object.text);
      for (const d of innerCounts(words, cc.g, env)) push(r, d, 'scales');
    }
    const o = r.object && otherSide(r.object, env.other);
    // "If ~ would enter, sacrifice two untapped lands instead": the lands it pays with.
    if (
      r.replacement &&
      r.verb === 'sacrifice' &&
      (r.who === 'you' || r.who === undefined) &&
      o &&
      !isSelf(o) &&
      o.kind !== 'player'
    ) {
      const n = typeof o.count?.value === 'number' && o.count.value > 1 ? o.count.value : 0;
      push(
        r,
        {
          ...spent({ event: 'sacrifice', object: { ...o, whose: 'yours' }, who: 'you' }),
          ...(n ? { threshold: n } : {}),
        },
        'needs',
      );
      return;
    }
    if (r.replacement) return;
    if (r.verb === 'proliferate' && (r.who === 'you' || r.who === undefined))
      push(r, { state: 'counters', who: 'you' }, mainStrength(r, k));
    const energy =
      r.verb === 'pay' && (r.detail === 'energy' || /^(?:\{E\})+$/.test(r.mana?.text ?? ''));
    if (energy) {
      const n =
        (r.mana?.text.match(/\{E\}/g) ?? []).length ||
        (typeof r.amount?.value === 'number' ? r.amount.value : 1);
      push(
        r,
        { state: 'counters', who: 'you', counter: 'energy', ...(n > 1 ? { threshold: n } : {}) },
        mainStrength(r, k),
      );
    }
    // "Discover 4": a nonland card with mana value 4 or less from your library.
    if (r.verb === 'cast-free' && r.detail === 'discover') {
      const n = typeof r.amount?.value === 'number' ? r.amount.value : undefined;
      push(
        r,
        {
          state: 'library',
          who: 'you',
          object: {
            kind: 'card-in-library',
            whose: 'yours',
            select: 'chosen',
            limits: ['not-type:land', ...(n !== undefined ? [`mv<=${n}`] : [])],
            text: `a nonland card with mana value ${n ?? 'X'} or less`,
          },
        },
        r === first ? 'needs' : mainStrength(r, k),
      );
      return;
    }
    const yours = r.who === 'you' || r.who === undefined;
    // "Populate", "create a token that's a copy of target token you control": a creature token,
    // or the permanent it copies, of yours.
    const copied =
      r.verb === 'create-token' && r.detail === 'populate'
        ? POPULATED
        : r.token?.copyOf?.whose === 'yours' &&
            (r.token.copyOf.select === 'target' || r.token.copyOf.select === 'chosen')
          ? r.token.copyOf
          : undefined;
    if (copied && yours)
      push(r, { state: 'control', object: copied, who: 'you' }, mainStrength(r, k));
    // "Spend this mana only to cast an artifact spell": spells of that kind. Where the mana may
    // also go elsewhere (any ability, a foretell), they are a bonus; where only to abilities of a
    // kind ("or activate abilities of Elementals"), the mana does nothing without that kind, so
    // the spells stay needed and the sources are a bonus. Mana only for a kind's abilities needs
    // its sources.
    const spendOnly = r.verb === 'add-mana' && r.riders?.find((y) => y.kind === 'spend-only');
    if (spendOnly) {
      const body = /\bonly (?:to )?(.+)$/i.exec(spendOnly.text)?.[1] ?? '';
      const uses = body.split(/,? (?:or|and) (?:to )?(?=(?:cast|activate|foretell|pay|turn)\b)/i);
      const cast = uses.map((h) => /^cast (.+)$/i.exec(h)?.[1]).find((h) => h);
      const act = uses.map((h) => /^activate (.+)$/i.exec(h)?.[1]).find((h) => h);
      const spell = cast && spellOf(cast, cc);
      const sources = act && sourcesOf(act, cc);
      // Uses other than the spells and a kind's abilities.
      const elsewhere = uses.length - (cast ? 1 : 0) - (sources ? 1 : 0) > 0;
      if (spell)
        push(r, { event: 'cast', object: spell, who: 'you' }, elsewhere ? 'bonus' : 'needs');
      if (sources)
        push(
          r,
          { state: 'control', object: sources, who: 'you' },
          uses.length > 1 ? 'bonus' : 'needs',
        );
    }
    // "When you next cast an instant or sorcery spell this turn, copy that spell": the spell; the
    // delayed trigger does nothing without it.
    for (const y of r.riders ?? []) {
      if (y.kind !== 'delayed') continue;
      const read = readTrigger(y.text, cc);
      for (const h of read?.hits ?? [])
        for (const d of draftsOf(h, [], cc.g))
          if (d.event === 'cast' && d.object && !isSelf(d.object))
            push(r, { ...d, who: 'you' }, means(r) ? 'needs' : mainStrength(r, k));
    }
    // "Copy target instant or sorcery spell", "the next noncreature spell you cast this turn has
    // cascade": a spell of yours to copy or to have it. "Spells you cast from exile have cascade":
    // each one.
    if (o?.kind === 'spell' && r.verb === 'copy' && o.select === 'target') {
      push(r, { event: 'cast', object: { ...o, whose: 'yours' }, who: 'you' }, mainStrength(r, k));
      return;
    }
    // A spell that costs less keeps the cost rule below.
    const next = o?.kind === 'spell' && o.limits.includes('ordinal') && r.verb !== 'cost-change';
    if (
      o?.kind === 'spell' &&
      o.whose === 'yours' &&
      !o.limits.includes('another') &&
      (next || r.verb === 'grant-keyword' || r.verb === 'grant-ability')
    ) {
      if (next) push(r, { event: 'cast', object: o, who: 'you' }, mainStrength(r, k));
      else push(r, { event: 'cast', object: o, who: 'you', threshold: 'each' }, 'scales');
      return;
    }
    // "You may discard a card. If you do, ...": the cards it pays with.
    if (r.verb === 'discard' && yours && r.optional && dependsOn(k)) {
      const card = o?.kind === 'card-in-hand' ? { ...o, whose: 'yours' as const } : A_CARD;
      push(r, spent({ event: 'discard', object: card, who: 'you' }), 'needs');
      return;
    }
    // "Attach target Equipment you control to target creature you control": the second target is
    // needed too, unless the ability already wants that kind of yours (an Equipment's creature).
    const two = r.other;
    if (
      two &&
      two.whose === 'yours' &&
      (two.select === 'target' || two.select === 'chosen') &&
      PERMANENT_KINDS.has(two.kind) &&
      !cc.wants.some((x) => x.ability === i && x.state === 'control' && x.object?.kind === two.kind)
    )
      push(
        r,
        { state: 'control', object: two, who: 'you' },
        // A target must be chosen; "up to one" only where the rest works without it.
        two.select !== 'target'
          ? mainStrength(r, k)
          : two.upTo && recs.some((x) => x !== r && standsAlone(x, r))
            ? 'bonus'
            : 'needs',
      );
    if (!o || isSelf(o) || o.select === 'referenced' || o.kind === 'player') return;
    const boost = helps(r, cc.w);
    // "Target creature gets +2/+2": what helps a creature is meant for one of yours, as the label
    // layer aims a help; what harms it ("target creature gets -2/-2") wants nothing of yours.
    if (boost && o.select === 'target' && o.whose === 'any' && PERMANENT_KINDS.has(o.kind)) {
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
      (o.types?.length || o.limits.length || o.alts?.length)
    ) {
      push(r, { event: 'cast', object: o, who: 'you', threshold: 'each' }, 'scales');
      return;
    }
    // "You may cast Sliver spells as though they had flash", even for any player: each of yours
    // cast, as a cost reduction for them is.
    if (
      r.verb === 'restrict' &&
      r.detail === 'flash' &&
      o.kind === 'spell' &&
      o.select === 'each' &&
      o.whose !== 'opponent' &&
      (o.types?.length || o.limits.length || o.alts?.length)
    ) {
      push(
        r,
        { event: 'cast', object: { ...o, whose: 'yours' }, who: 'you', threshold: 'each' },
        'scales',
      );
      return;
    }
    // "Other Elves you control get +1/+1": a lord wants more of what it boosts; "other attacking
    // creatures get +1/+0" on your attack boosts your attackers.
    if (
      cc.w.boostVerbs.has(r.verb) &&
      o.select === 'each' &&
      PERMANENT_KINDS.has(o.kind) &&
      (o.whose === 'yours' ||
        (o.whose === 'any' &&
          (o.limits.some((l) => l.startsWith('subtype:') || l === 'token') ||
            (env.ownTurn && o.limits.includes('attacking')))))
    ) {
      push(
        r,
        { state: 'control', object: { ...o, whose: 'yours' }, who: 'you', threshold: 'each' },
        'scales',
      );
      return;
    }
    // "Equipped creature gets +2/+2": an Equipment wants a creature to carry it; so does an Aura
    // that helps what it enchants.
    if (equipped(o) || (enchanted(o) && boost && cc.aura === 'help')) {
      push(
        r,
        { state: 'control', object: { ...o, whose: 'yours' }, who: 'you' },
        mainStrength(r, k),
      );
      return;
    }
    // "Put all creature cards revealed this way into your hand", "reveal cards until you reveal a
    // creature card": a dig wants that kind in your library.
    // What the dig is for is needed, even "any number of" them.
    if (
      DIG_VERBS.has(r.verb) &&
      o.kind === 'card-in-library' &&
      namesKind(o) &&
      yourLibrary(o, r)
    ) {
      push(
        r,
        { state: 'library', object: { ...o, whose: 'yours' }, who: 'you' },
        r === first ? 'needs' : mainStrength(r, k),
      );
      return;
    }
    // "You may reveal an Island or Mountain card from your hand. If you don't, ~ enters tapped."
    if (r.verb === 'reveal' && o.kind === 'card-in-hand' && o.whose === 'yours' && namesKind(o)) {
      push(
        r,
        { state: 'hand', object: o, who: 'you' },
        dontHarms(k) ? 'drawback' : mainStrength(r, k),
      );
      return;
    }
    if (o.select !== 'target' && o.select !== 'chosen') return;
    // "Exile an artifact card from your hand" (imprint), "put a creature card from your hand onto
    // the battlefield": that kind in your hand.
    if (
      (r.verb === 'exile' || r.verb === 'put-onto-battlefield') &&
      o.kind === 'card-in-hand' &&
      o.whose === 'yours' &&
      (r.who === 'you' || r.who === undefined) &&
      namesKind(o)
    ) {
      push(
        r,
        {
          state: 'hand',
          object: o,
          who: 'you',
          ...(r.verb === 'exile' ? { spends: 'exile' } : {}),
        },
        mainStrength(r, k),
      );
      return;
    }
    // "Return target creature card from your graveyard": the cards it takes back.
    if (o.kind === 'card-in-graveyard' && o.whose === 'yours') {
      // "Up to two": one is enough.
      const n =
        !o.upTo && typeof o.count?.value === 'number' && o.count.value > 1 ? o.count.value : 0;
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
      yourLibrary(o, r) &&
      (o.limits.some((l) => l.startsWith('subtype:') || l.startsWith('named:')) ||
        (!!o.types?.length && !o.types.includes('land')))
    ) {
      // As with a dig, what the search is for is needed, even "any number of" them.
      push(
        r,
        { state: 'library', object: o, who: 'you' },
        r === first ? 'needs' : mainStrength(r, k),
      );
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
    // "Return two creatures you control to their owner's hand": the ones it returns.
    const returns = r.verb === 'bounce' && o.select === 'chosen';
    if (o.whose === 'yours' && PERMANENT_KINDS.has(o.kind) && (o.select === 'target' || returns)) {
      const n =
        !o.upTo && typeof o.count?.value === 'number' && o.count.value > 1 ? o.count.value : 0;
      push(
        r,
        { state: 'control', object: o, who: 'you', ...(n ? { threshold: n } : {}) },
        mainStrength(r, k),
      );
    }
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
      ? want.types?.length
        ? want.types.some((t) => types.includes(t))
        : // An instant or sorcery card is never a permanent; a copy token's types may be unknown.
          !types.length || types.some((t) => PERMANENT_KINDS.has(t))
      : want.kind === 'spell'
        ? (!want.types?.length || want.types.some((t) => types.includes(t))) &&
          !types.includes('land')
        : want.kind.startsWith('card-in-') || want.kind === 'card'
          ? !want.types?.length || want.types.some((t) => types.includes(t))
          : types.includes(want.kind);
  if (!kindOk) return false;
  // "A creature or Vehicle": one of the alternatives, with its own limits. One named by the noun
  // alone ("legendary spells and artifact spells") is any type.
  const anyType = (t: string) => t === want.kind || t === 'card' || t === 'permanent';
  if (
    want.alts?.length &&
    !want.alts.some(
      (a) =>
        (anyType(a.type) || thing.types.includes(a.type)) &&
        a.limits.every((l) => limitHolds(l, thing)),
    )
  )
    return false;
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
  /** A token made tapped and attacking. */
  attacking?: boolean;
  /** The card itself, a creature: it attacks or blocks by itself. */
  combat?: boolean;
  power?: number;
  toughness?: number;
  mv?: number;
  /** Counter kinds the card puts on itself (graft, "enters with a +1/+1 counter"). */
  counters?: string[];
  /** The zone a record plays or casts it from (exile, graveyard, library, hand), where known. */
  zone?: string;
}

function limitHolds(l: string, t: Thing): boolean {
  const [k, v] = l.includes(':')
    ? [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1)]
    : [l, ''];
  const any = (xs: string[]) => v.split('|').some((x) => xs.includes(x));
  switch (k) {
    // Whatever is made can be what the card is attached to.
    case 'attached':
      return true;
    case 'another':
    case 'nontoken':
      return k === 'another' || !t.token;
    case 'attacking':
      return !!t.attacking || !!t.combat;
    case 'blocking':
      return !!t.combat;
    case 'token':
      return t.token;
    case 'counter':
      return (t.counters ?? []).some((c) => v === 'any' || c === v);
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
    // A card is cast from its hand unless a record says where else it comes from.
    case 'not-from-hand':
      return !!t.zone && t.zone !== 'hand';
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

/** The card itself, as a thing a want may ask for, with the counters it puts on itself. */
function cardThing(card: CardRecord, counters?: string[]): Thing {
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
    ...(card.types.includes('creature') ? { combat: true } : {}),
    ...(Number.isFinite(power) && card.power !== undefined ? { power } : {}),
    ...(Number.isFinite(toughness) && card.toughness !== undefined ? { toughness } : {}),
    mv: card.mv,
    ...(counters?.length ? { counters } : {}),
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
    ...(r.attacking || tk.attacking ? { attacking: true } : {}),
    ...(Number.isFinite(power) ? { power } : {}),
    ...(Number.isFinite(toughness) ? { toughness } : {}),
  };
}

/** The zone an object's cards are in: its kind's, or the one its words name ("from your hand"). */
function zoneOf(o: EffectObject): string | undefined {
  const kind = /^card-in-(\w+)$/.exec(o.kind)?.[1];
  if (kind) return kind;
  if (o.limits.includes('top')) return 'library';
  const m =
    /\bfrom (?:the top of )?(?:your|their|its owner's|that player's|a|an opponent's|each opponent's) (hand|graveyard|library)\b|\bfrom (exile)\b/i.exec(
      o.text,
    );
  return (m?.[1] ?? m?.[2])?.toLowerCase();
}

/**
 * What a record acts on, as a thing, with the zone it plays or casts from: the record's own
 * ("from the top of your library" with no object) or its object's.
 */
function recordThing(r: EffectRecord): Thing {
  const zone = r.from ?? (r.object ? zoneOf(r.object) : undefined);
  const base: Thing = r.object
    ? objectThing(r.object)
    : { types: [], subtypes: [], colors: [], supertypes: [], keywords: [], token: false };
  return { ...base, ...(zone ? { zone } : {}) };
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

/** Whether a record's words put the counter kind: "{E}" for energy, else "a quest counter". */
function counterNamed(text: string, counter: string): boolean {
  if (counter === 'energy') return /\{E\}/.test(text);
  const k = counter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w+/-])${k} counters?\\b`, 'i').test(text);
}

/** Whether a maker rule's record makes the want. */
function ruleMakes(rule: MakerRule, r: EffectRecord, want: CardWant, w: WantsGrammar): boolean {
  if (!rule.verbs?.includes(r.verb)) return false;
  if (!limitsFit(rule, want)) return false;
  if (rule.atMost !== undefined && rule.atMost !== !!want.atMost) return false;
  if (rule.who && !sideFits(r, want, w)) return false;
  if (rule.keywords && !(r.keywords ?? []).some((k) => rule.keywords!.includes(k))) return false;
  if (rule.select && !rule.select.includes(r.object?.select ?? '')) return false;
  if (rule.details && !rule.details.includes(r.detail ?? '')) return false;
  if (rule.to && !rule.to.includes(r.to ?? '')) return false;
  const o = want.object;
  if (rule.fit === 'token') {
    const t = tokenThing(r);
    if (!t) return false;
    if (o && !isSelf(o) && !fits(o, t)) return false;
    if (o && o.whose === 'opponent') return false;
  } else if (rule.fit === 'object') {
    // "Play lands and cast spells from the top of your library": no object, but a zone, which
    // stands for any card there where the rule makes a zone's limit.
    if (!r.object && !(rule.limits && r.from)) return false;
    if (r.object?.kind === 'player') return false;
    if (o && !isSelf(o)) {
      if (r.object && o.whose !== 'any' && r.object.whose !== 'any' && r.object.whose !== o.whose)
        return false;
      if (!fits(o, recordThing(r))) return false;
    }
  } else if (rule.fit === 'counter') {
    if (want.counter && r.counter && r.counter !== 'any' && r.counter !== want.counter)
      return false;
    // A kind the record leaves unsaid counts only where its words say it ("you get {E}{E}").
    if (want.counter && !r.counter && !counterNamed(r.text, want.counter)) return false;
  }
  return true;
}

/** A rule that makes only some limits counts only for a want whose object has one of them. */
function limitsFit(rule: MakerRule, want: CardWant): boolean {
  return !rule.limits || rule.limits.some((l) => want.object?.limits.includes(l));
}

/**
 * Whether a want names a kind of thing: a card type, a subtype, or a permanent kind narrower than
 * "permanent". A maker of it must make that kind.
 */
export function typedWant(want: CardWant): boolean {
  const o = want.object;
  if (!o || isSelf(o)) return false;
  if (o.types?.length || o.limits.some((l) => /^(?:subtype|type|not-type):/.test(l))) return true;
  return PERMANENT_KINDS.has(o.kind) && o.kind !== 'permanent';
}

/**
 * Whether an effect record makes what a want wants, by the grammar's maker rules. `strict`: for
 * a want of a kind, only a rule that checks its record's object or token against it counts.
 */
export function recordMakes(r: EffectRecord, want: CardWant, g: Grammar, strict = false): boolean {
  const w = compileWants(g);
  const key = want.event ?? want.state;
  if (!key) return false;
  const typed = strict && typedWant(want);
  return w.makers.some(
    (rule) =>
      rule.wants.includes(key) &&
      (!typed || rule.fit === 'object' || rule.fit === 'token') &&
      ruleMakes(rule, r, want, w),
  );
}

const ANY_CREATURE: EffectObject = {
  kind: 'creature',
  whose: 'any',
  select: 'chosen',
  limits: [],
  text: 'a creature',
};

/**
 * Whether a card, being what it is, makes what a want wants (an artifact card for "you control an
 * artifact"); `counters`: the counter kinds it puts on itself.
 */
export function cardMakes(
  card: CardRecord,
  want: CardWant,
  g: Grammar,
  counters?: string[],
): boolean {
  const w = compileWants(g);
  const key = want.event ?? want.state;
  if (!key || want.atMost || want.opponents) return false;
  // "Whenever you attack": a creature does the attacking.
  const o = want.object ?? (key === 'attack' || key === 'block' ? ANY_CREATURE : undefined);
  const keywords = card.keywords.map((k) => k.toLowerCase());
  for (const rule of w.makers) {
    if (!rule.wants.includes(key) || !limitsFit(rule, want)) continue;
    if (rule.cardKeywords?.some((k) => keywords.includes(k))) return true;
    if (!rule.card) continue;
    // Devotion: the colored symbols in a permanent's mana cost.
    if (key === 'devotion') {
      if (want.color && permanentCard(card) && manaHas(card.manaCost, want.color)) return true;
      continue;
    }
    if (o && !isSelf(o) && fits(o, cardThing(card, counters))) return true;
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
            limitsFit(rule, want) &&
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

/** Events that take an Aura's permanent away, and the Aura with it. */
const AURA_GONE = new Set(['dies', 'leaves', 'put-into-graveyard', 'exile']);

/**
 * The ways of an object the card itself can be: "another Merfolk or an Island" leaves only "an
 * Island", since the card is never "another" one. Undefined when no way is left.
 */
function ownWays(o: EffectObject): EffectObject | undefined {
  if (o.limits.includes('another')) return undefined;
  if (!o.alts?.length) return o;
  const alts = o.alts.filter((a) => !a.limits.includes('another'));
  if (!alts.length) return undefined;
  return alts.length === o.alts.length ? o : { ...o, alts };
}

/** Mark the wants the card meets by itself: it is the object, it is the thing, or another ability makes it. */
function markSelf(cc: CardCtx): void {
  const counters = countersOnSelf(cc);
  for (const want of cc.wants) {
    if (want.unread || want.opponents || want.self) continue;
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
    // "If it had no +1/+1 counters on it": the card comes without them.
    if (onSelf && want.state === 'counters' && want.atMost) {
      want.self = true;
      continue;
    }
    // "{T}, Put a verse counter on ~: ... the number of verse counters on ~": its own cost; "put a
    // +1/+1 counter on him. When you do, he deals damage equal to the number of +1/+1 counters on
    // him": its own effect.
    if (
      onSelf &&
      want.state === 'counters' &&
      want.from !== 'cost' &&
      (ownCostCounters(cc, want) || ownCounters(cc.e.abilities[want.ability], want))
    ) {
      want.self = true;
      want.madeBy = [want.ability];
      continue;
    }
    // "When enchanted creature dies" on an Aura: the Aura goes with it, so it fires once, as the
    // card's own death would; the deck supplies only the creature to enchant, wanted apart.
    if (
      want.from === 'trigger' &&
      !want.granted &&
      AURA_GONE.has(want.event ?? '') &&
      enchanted(want.object) &&
      /\bAura\b/.test(cc.card.typeLine)
    ) {
      want.self = true;
      continue;
    }
    // "Whenever you attack" or "whenever a creature you control enters" on a creature: its own
    // attack or entering sets it off.
    if (takesInCard(cc, want)) {
      want.self = true;
      continue;
    }
    // "As long as you control an artifact" on an artifact; not a cost, paid before it is out, and
    // not after the card has left ("When ~ dies, put a counter on target creature you control"),
    // nor while it is elsewhere ("you may cast ~ from your graveyard as long as you control a Zombie").
    const ways = want.object && ownWays(want.object);
    if (
      want.from !== 'cost' &&
      !gone(cc.e.abilities[want.ability]) &&
      !offField(cc.e.abilities[want.ability]) &&
      !tapsWhileAttacking(cc, want) &&
      !cc.departed.has(want) &&
      !want.spends &&
      want.state === 'control' &&
      ways &&
      !want.atMost &&
      (want.threshold === undefined || want.threshold === 'each') &&
      // What an Aura or Equipment is attached to is never the card itself.
      !ways.limits.includes('attached') &&
      cardMakes(cc.card, { ...want, object: ways }, cc.g, counters)
    ) {
      want.self = true;
      // "Rats you control" on Pack Rat: a count it is one of, which its copies keep growing.
      const more = want.threshold === 'each' ? makersOf(cc, want).by : [];
      if (more.length) want.madeBy = more;
      continue;
    }
    // Bargain's sacrifice is paid before any ability of the card works.
    if (cc.casting.has(want)) continue;
    const { by, starts } = makersOf(cc, want);
    if (starts) {
      want.self = true;
      want.madeBy = by;
    }
  }
}

/**
 * Whether a want's own ability makes the kind it counts again and again: an activated ability or
 * a trigger other than the card's own entering or leaving, whose effect makes more for its next
 * use (Horn of Gondor's Humans).
 */
function remakesCount(want: CardWant, a: AbilityEffects): boolean {
  if (want.from !== 'effect' || want.threshold !== 'each') return false;
  return a.shape === 'activated' || (a.shape === 'triggered' && !entering(a) && !gone(a));
}

/** "Create X tokens, where X is the number of Humans you control": made only once there is one. */
function fromCount(r: EffectRecord): boolean {
  return !!r.amount?.each || /\bthe number of\b/i.test(r.amount?.text ?? '');
}

/** "Create a token that's a copy of ~": a token that is what the card is (Pack Rat's Rats). */
function ownCopy(r: EffectRecord, card: CardRecord): EffectRecord {
  const tk = r.token;
  if (!tk?.copyOf || !isSelf(tk.copyOf) || tk.types.length) return r;
  const t = cardThing(card);
  return {
    ...r,
    token: { ...tk, types: t.types, subtypes: t.subtypes.filter((s) => s !== '*') },
  };
}

/**
 * The card's abilities that make a want (`madeBy`), and whether they make it from nothing: a
 * maker that counts the kind it makes (Horn of Gondor's "X Humans") makes none until there is one.
 */
function makersOf(cc: CardCtx, want: CardWant): { by: number[]; starts: boolean } {
  const onSelf = isSelf(want.object);
  const by = new Set<number>();
  let starts = false;
  const own = cc.e.abilities[want.ability]!;
  // Each instant and sorcery card in your graveyard: one discard or mill of any cards does not
  // fill it with them; only a maker that checks its object against them does.
  const strict =
    want.state === 'graveyard' &&
    typedWant(want) &&
    (want.threshold === 'each' || (typeof want.threshold === 'number' && want.threshold > 1));
  cc.e.abilities.forEach((a, j) => {
    const self = j === want.ability;
    if (self ? !remakesCount(want, a) : apart(cc, own, a)) return;
    // A spell's effects come after its costs are paid.
    if (want.from === 'cost' && a.shape === 'spell') return;
    // What the card makes once it has died comes too late for an ability it has while out
    // (Nevinyrral's sweeper does not feed its own count of creatures that died).
    // Nor what it makes from the graveyard while out (Mist Dancer's encore copies come once the
    // card is exiled).
    const late = (b: AbilityEffects) =>
      (gone(b) || (offField(b) && permanentCard(cc.card))) && !gone(own) && !offField(own);
    if (late(a)) return;
    // An ability that needs the wanted thing to make it cannot start alone ("whenever equipped
    // creature attacks, create a creature token" for "equipped creature").
    if (circular(cc, want, j)) return;
    // A maker whose unread trigger names the wanted kind may need it to start ("whenever this
    // creature or another creature is returned to your hand" for creatures).
    if (unreadNeeds(cc, want, j)) return;
    // A keyword's own abilities make things too (fading's "enters with three fade counters"),
    // each with its own timing (afterlife's tokens come once the card has died).
    const keywordRecords = (a.keywordAbilities ?? []).flatMap((ka) => {
      const b = abilityOf(ka, a, cc);
      return late(b) ? [] : allRecords(b.sentences);
    });
    const makers = [...allRecords(a.sentences), ...keywordRecords]
      .map((r) => ownCopy(r, cc.card))
      .filter(
        (r) =>
          (recordMakes(r, want, cc.g, strict) &&
            (!onSelf || isSelf(r.object)) &&
            // "Another target permanent": not the card that the record returns.
            !(isSelf(r.object) && want.object && !ownWays(want.object)) &&
            alone(cc, r)) ||
          selfSpending(r, want),
      );
    if (!makers.length && (self || !costMakes(cc, want, j))) return;
    by.add(j);
    if (!self || makers.some((r) => !fromCount(r))) starts = true;
  });
  for (const j of keywordMakers(want, cc)) {
    by.add(j);
    starts = true;
  }
  return { by: [...by].sort((x, y) => x - y), starts };
}

/**
 * Events the card goes through by itself that set off an ability it has on the battlefield.
 * Exerting, transforming, and turning face up need an ability that does it.
 */
const FIELD_EVENTS = new Set([
  'enters',
  'leaves',
  'dies',
  'attack',
  'block',
  'damage',
  'tap',
  'untap',
]);

/**
 * Whether an event's object takes in the card, so the card's own event meets it: "a creature you
 * control attacks" or "you attack" on a creature. Not "another", two or more, or an opponent's.
 */
function takesInCard(cc: CardCtx, want: CardWant): boolean {
  if (!want.event || !FIELD_EVENTS.has(want.event)) return false;
  if (want.from !== 'trigger' && want.from !== 'condition') return false;
  if (want.who === 'opponent' || want.atMost || want.granted) return false;
  // "If a creature died this turn": the ability needs the card still there.
  if (want.from === 'condition' && (want.event === 'dies' || want.event === 'leaves')) return false;
  // "Whenever you tap a permanent for mana": only a card with a mana ability of its own.
  if (want.qualifiers?.includes('for-mana') && !tapsForMana(cc)) return false;
  if (typeof want.threshold === 'number' && want.threshold > 1) return false;
  const a = cc.e.abilities[want.ability];
  if (!permanentCard(cc.card) || offField(a)) return false;
  // "Raid - When ~ enters, if you attacked this turn": the card was not out to attack.
  if (want.from === 'condition' && entering(a)) return false;
  // "Whenever you attack": a creature of yours; not "a player attacks you".
  const named =
    want.object ??
    ((want.event === 'attack' || want.event === 'block') && want.who === 'you'
      ? ANY_CREATURE
      : undefined);
  const o = named && ownWays(named);
  if (!o || isSelf(o) || o.whose === 'opponent') return false;
  if (o.select === 'referenced' || o.select === 'attached') return false;
  // "A creature an opponent owns": you own the card.
  if (/\b(?:an opponent owns|you don't own)\b/i.test(o.text)) return false;
  return fits(o, cardThing(cc.card));
}

/**
 * Whether a maker's record works with the card alone: one that acts on a chosen or target
 * permanent of yours needs one, and the card is not that kind ("put three +1/+1 counters on
 * target artifact you control" on a creature).
 */
function alone(cc: CardCtx, r: EffectRecord): boolean {
  const o = r.object;
  if (!o || isSelf(o) || o.whose !== 'yours' || !PERMANENT_KINDS.has(o.kind)) return true;
  if (o.select !== 'target' && o.select !== 'chosen') return true;
  return permanentCard(cc.card) && fits(o, cardThing(cc.card));
}

/** Whether the card taps itself for mana. */
function tapsForMana(cc: CardCtx): boolean {
  return cc.e.abilities.some(
    (a) =>
      /\{T\}/.test(a.cost?.normalized ?? '') && recordsOf(a).some((r) => r.verb === 'add-mana'),
  );
}

/** Whether an ability is about the card entering: "When ~ enters", "~ enters with a counter". */
function entering(a: AbilityEffects | undefined): boolean {
  if (!a) return false;
  if (/^~ enters\b/i.test(a.trigger?.normalized ?? '')) return true;
  return recordsOf(a).some(
    (r) => isSelf(r.object) && (r.detail === 'as-enters' || r.verb === 'enters-tapped'),
  );
}

/**
 * "{T}: Target attacking creature gets +1/+1": an attacking card without vigilance is tapped, so
 * it cannot pay and be the target at once.
 */
function tapsWhileAttacking(cc: CardCtx, want: CardWant): boolean {
  if (!want.object?.limits.includes('attacking')) return false;
  const cost = cc.e.abilities[want.ability]?.cost?.normalized ?? '';
  return /\{T\}/.test(cost) && !cc.card.keywords.some((k) => k.toLowerCase() === 'vigilance');
}

/**
 * Whether an ability works while the card is not on the battlefield: cast or played from a zone,
 * a cost reduction of the card, or a cost that discards or exiles it from your hand or graveyard
 * (bloodrush, channel).
 */
function offField(a: AbilityEffects | undefined): boolean {
  if (!a) return false;
  if (
    /\b(?:discard ~|exile ~ from your (?:hand|graveyard)|reveal ~ from your hand)/i.test(
      a.cost?.normalized ?? '',
    )
  )
    return true;
  return recordsOf(a).some(
    (r) =>
      r.object?.select === 'self' &&
      (r.object.kind.startsWith('card-in-') ||
        r.object.kind === 'spell' ||
        r.verb === 'cost-change'),
  );
}

/** Whether an ability acts after the card has left the battlefield ("When ~ dies"). */
function gone(a: AbilityEffects | undefined): boolean {
  return /^~ (?:dies|leaves|is put into (?:a|your) graveyard)\b/i.test(
    a?.trigger?.normalized ?? '',
  );
}

/** Counter kinds the card's abilities, keyword abilities among them, put on the card itself. */
function countersOnSelf(cc: CardCtx): string[] {
  const out = new Set<string>();
  for (const a of cc.e.abilities)
    for (const s of [a, ...(a.keywordAbilities ?? [])])
      for (const r of allRecords(s.sentences))
        if (r.verb === 'put-counters' && isSelf(r.object) && r.counter) out.add(r.counter);
  return [...out];
}

/** Whether an ability puts on the card the counters the want counts. */
function ownCounters(a: AbilityEffects | undefined, want: CardWant): boolean {
  return (
    !!a &&
    recordsOf(a).some(
      (r) =>
        r.verb === 'put-counters' &&
        isSelf(r.object) &&
        (!want.counter || !r.counter || r.counter === want.counter),
    )
  );
}

/** Whether the want's own ability puts the counters it counts on the card as its cost. */
function ownCostCounters(cc: CardCtx, want: CardWant): boolean {
  const cost = cc.e.abilities[want.ability]?.cost?.normalized ?? '';
  const m = /\bput (?:a|an|one|two|three|\w+) (?:(\S+) )?counters? on ~/i.exec(cost);
  return !!m && (!want.counter || !m[1] || m[1].toLowerCase() === want.counter.toLowerCase());
}

/**
 * "Whenever you sacrifice a Clue" on a card that investigates: a token it makes that sacrifices
 * itself ("{2}, Sacrifice this token: Draw a card") makes the sacrifice.
 */
function selfSpending(r: EffectRecord, want: CardWant): boolean {
  if (want.event !== 'sacrifice' || !want.object || isSelf(want.object)) return false;
  const t = tokenThing(r);
  if (!t || !fits(want.object, t)) return false;
  return (r.granted ?? []).some((ga) =>
    /\bsacrifice (?:~|this \w+)(?!\w)/i.test(ga.cost?.text ?? ''),
  );
}

/**
 * Whether ability `j`'s own cost makes an event want: "{T}, Discard a card: Draw a card" makes
 * "whenever you discard an artifact card" (you pick what to discard, as with a loot); "Sacrifice
 * a creature: ..." makes "whenever you sacrifice a creature". Not a cost paid as the card is cast.
 */
function costMakes(cc: CardCtx, want: CardWant, j: number): boolean {
  if (!want.event || !SPENDS.has(want.event) || want.who === 'opponent') return false;
  const o = want.object;
  return cc.wants.some(
    (x) =>
      x.ability === j &&
      x.from === 'cost' &&
      !x.granted &&
      !x.unread &&
      !cc.casting.has(x) &&
      x.spends === want.event &&
      !!x.object &&
      // "When you sacrifice ~" only from "Sacrifice ~".
      (isSelf(o) || isSelf(x.object)
        ? isSelf(o) && isSelf(x.object)
        : !o ||
          (want.event === 'discard' && !x.object.types?.length) ||
          fits(o, objectThing(x.object))),
  );
}

/** Whether ability `j`'s trigger went unread and its words name the kind the want asks for. */
function unreadNeeds(cc: CardCtx, want: CardWant, j: number): boolean {
  const o = want.object;
  if (!o || isSelf(o) || !PERMANENT_KINDS.has(o.kind) || o.kind === 'permanent') return false;
  const word = new RegExp(`\\b${o.kind}s?\\b`, 'i');
  return cc.wants.some(
    (x) =>
      x.ability === j &&
      x.from === 'trigger' &&
      x.unread !== undefined &&
      !x.granted &&
      word.test(x.text.replace(/\bthis (?:creature|artifact|land|enchantment)\b/gi, '')),
  );
}

/**
 * Whether ability `j` needs the thing the want asks for before it can make it: one of its own
 * needed wants asks for an object the wanted thing could be.
 */
function circular(cc: CardCtx, want: CardWant, j: number): boolean {
  const o = want.object;
  if (!o || isSelf(o)) return false;
  return cc.wants.some(
    (x) =>
      x.ability === j &&
      x !== want &&
      x.strength === 'needs' &&
      x.from !== 'effect' &&
      // "Discard a card" in its cost needs a card in hand, not the discard it makes.
      !(x.from === 'cost' && x.spends !== undefined && x.spends === want.event) &&
      !x.unread &&
      !x.opponents &&
      !!x.object &&
      !isSelf(x.object) &&
      x.object.kind === o.kind &&
      fits(o, objectThing(x.object)),
  );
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
  // A keyword that casts the card itself (foretell) casts it before a permanent's ability works.
  if (key === 'cast' && permanentCard(cc.card) && !offField(cc.e.abilities[want.ability]))
    return [];
  const words = cc.w.makers
    .filter((m) => m.cardKeywords && m.wants.includes(key) && limitsFit(m, want))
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

// ---------------------------------------------------------------- keyword and granted abilities

/** A granted or keyword ability as an ability of the card, for the readers above. */
function abilityOf(ga: GrantedAbility, holder: AbilityEffects, cc: CardCtx): AbilityEffects {
  const part = (s: Span | undefined): TextPart | undefined =>
    s && { ...s, normalized: normalizeText(s.text, cc.names, cc.selfNoun).text };
  const cost = part(ga.cost);
  const trigger = part(ga.trigger);
  const condition = part(ga.condition);
  return {
    text: ga.text,
    start: ga.start,
    end: ga.end,
    face: holder.face,
    shape: ga.shape,
    ...(holder.parent !== undefined ? { parent: holder.parent } : {}),
    ...(cost ? { cost } : {}),
    ...(trigger ? { trigger } : {}),
    ...(condition ? { condition } : {}),
    sentences: ga.sentences,
  };
}

function readAbility(cc: CardCtx, i: number, b: AbilityEffects): void {
  readTriggers(cc, i, b);
  readConditions(cc, i, b);
  readCosts(cc, i, b);
  readEffects(cc, i, b);
}

/**
 * Keywords whose ability the effect layer reads from the keyword table (`wants.readKeywords`):
 * mentor's target, soulshift's card. They are the card's own; their spans are the keyword as
 * printed, and they add no pieces, since their words are the table's, not the card's.
 */
function readKeywordAbilities(cc: CardCtx, i: number, a: AbilityEffects): void {
  for (const ka of a.keywordAbilities ?? []) {
    if (!cc.w.readKeywords.has(ka.keyword)) continue;
    const w0 = cc.wants.length;
    const p0 = cc.pieces.length;
    const b = abilityOf(ka, a, cc);
    readAbility(cc, i, b);
    cc.pieces.length = p0;
    if (gone(b)) for (const x of cc.wants.slice(w0)) cc.departed.add(x);
    const printed = { text: cc.e.text.slice(ka.start, ka.end), start: ka.start, end: ka.end };
    for (const x of cc.wants.slice(w0)) Object.assign(x, printed);
  }
}

/**
 * Abilities the card gives in quotes ("Equipped creature has 'Whenever this creature deals
 * combat damage to a player, draw a card'"), read like its own: what they want is for the holder
 * ("~" there) to meet, and is marked `granted`. Not a predefined token's ability (its words are
 * not printed), not one given to an opponent or an opponent's thing or by a harming Aura, and not
 * one that only harms its holder.
 */
function readGranted(
  cc: CardCtx,
  i: number,
  holder: AbilityEffects,
  sentences: SentenceEffects[],
): void {
  for (const s of sentences)
    for (const r of s.effects)
      for (const ga of r.granted ?? []) {
        if (ga.token) continue;
        if (r.object?.whose === 'opponent' || (r.who !== undefined && OPPONENT_WHO.has(r.who)))
          continue;
        if (enchanted(r.object) && cc.aura === 'harm') continue;
        const b = abilityOf(ga, holder, cc);
        if (purelyHarmful(b, cc.w)) continue;
        const w0 = cc.wants.length;
        const p0 = cc.pieces.length;
        readAbility(cc, i, b);
        // "The next noncreature spell you cast has cascade": casting that spell is the effect's
        // want of a spell, never the card's own cast.
        if (r.object?.kind === 'spell') {
          const kept = cc.wants
            .slice(w0)
            .filter((x) => !(x.from === 'trigger' && x.event === 'cast' && isSelf(x.object)));
          cc.wants.length = w0;
          cc.wants.push(...kept);
        }
        for (const x of cc.wants.slice(w0)) x.granted = true;
        for (const x of cc.pieces.slice(p0)) x.granted = true;
        readGranted(cc, i, holder, ga.sentences);
      }
}

/**
 * "(You may cast a legendary sorcery only if you control a legendary creature or planeswalker.)":
 * the spell cannot be cast without one, as "Cast ~ only if" says on other cards, so it is needed.
 * The reminder is no rules text, so the want stands at the start of the first ability.
 */
function readLegendarySpell(cc: CardCtx): void {
  const m = /\(You may cast a legendary (?:sorcery|instant) only if (you control [^.)]+)\.\)/i.exec(
    cc.card.text ?? '',
  );
  const first = cc.e.abilities[0];
  if (!m || !first) return;
  const read = readCondition(m[1]!, cc);
  for (const h of read?.hits ?? [])
    for (const { strength, ...d } of draftsOf(h, read!.qualifiers, cc.g))
      cc.wants.push({
        text: m[0],
        start: first.start,
        end: first.start,
        ability: 0,
        from: 'condition',
        ...d,
        strength: strength ?? 'needs',
      });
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
    departed: new Set(),
    casting: new Set(),
  };
  const aura = auraSide(card, effects, cc.w);
  if (aura) cc.aura = aura;
  effects.abilities.forEach((a, i) => {
    readTriggers(cc, i, a);
    readConditions(cc, i, a);
    readCosts(cc, i, a);
    readKeywords(cc, i, a);
    readEffects(cc, i, a);
    readKeywordAbilities(cc, i, a);
    readGranted(cc, i, a, a.sentences);
  });
  for (const want of cc.wants) {
    const a = effects.abilities[want.ability];
    if (want.from === 'trigger' && want.who === 'any' && punishesActor(a, cc.w)) {
      // The harm lands on the player hit: your creatures of the kind hitting an opponent.
      if (harmsPlayerHit(want, a!)) {
        want.who = 'you';
        if (want.object?.whose === 'any') want.object = { ...want.object, whose: 'yours' };
      } else want.who = 'opponent';
    }
    if (want.who === 'opponent' || want.object?.whose === 'opponent') want.opponents = true;
    // "Whenever equipped creature dies": only what the card is attached to. The limit keeps that
    // when a reader drops how the object was chosen.
    const o = want.object;
    if (o?.select === 'attached' && !o.limits.includes('attached'))
      want.object = { ...o, limits: [...o.limits, 'attached'] };
    // "Other Ninja and Rogue creatures": "other" heads every alternative, not the first alone.
    const cur = want.object;
    if (cur?.alts?.some((a) => a.limits.includes('another')) && /^other\b/i.test(cur.text))
      want.object = {
        ...cur,
        limits: [...new Set([...cur.limits, 'another'])],
        alts: cur.alts.map((a) => ({ ...a, limits: a.limits.filter((l) => l !== 'another') })),
      };
  }
  // An Aura that enchants only a kind ("Enchant Giant you control", "Enchant Forest"): what it
  // enchants is of that kind, and one that helps it needs one of yours to be cast at all.
  const line = enchantLine(card, effects);
  const kind = line && enchantKind(line, cc);
  if (line && kind) {
    // In an Aura, "enchanted creature" is what it enchants, however a reader chose it.
    const onIt = (o: EffectObject | undefined) => !!o && /^enchanted\b/i.test(o.text);
    for (const want of cc.wants)
      if (onIt(want.object)) want.object = narrowEnchanted(want.object!, kind);
    if (
      cc.aura === 'help' &&
      !cc.wants.some(
        (w) =>
          w.state === 'control' &&
          w.object?.whose === 'yours' &&
          (onIt(w.object) || (!w.spends && fits(kind, objectThing(w.object)))),
      )
    )
      cc.wants.push({
        text: line.text,
        start: line.start,
        end: line.end,
        ability: line.ability,
        from: 'effect',
        state: 'control',
        // What it enchants: never the Aura itself.
        object: {
          ...kind,
          whose: 'yours',
          select: 'attached',
          limits: [...kind.limits, 'attached'],
        },
        who: 'you',
        strength: 'needs',
      });
  }
  readLegendarySpell(cc);
  markSelf(cc);
  const out: WantReading = { pieces: cc.pieces, wants: cc.wants };
  byGrammar.set(g, out);
  return out;
}

/** What each ability of a card wants (`readWants` without the pieces). */
export function cardWants(card: CardRecord, effects: CardEffects, g: Grammar): CardWant[] {
  return readWants(card, effects, g).wants;
}
