// The wants grammar: what an ability depends on (docs/guides/wants.md), as
// data in the `wants` key of config/labeller.json.
// Its templates read a trigger event, a condition, or a cost part into the
// event or state it wants, in the vocabulary the effect side uses; its maker
// rules say which effect records make each. This file types the key, checks
// it (`checkWants`, called by `checkLabeller`), and compiles it once per
// grammar (`compileWants`). Format: config/README.md, "Wants". Pure: no DOM,
// Node, or network.

import type { Grammar, LabellerConfig, Segment, Whose } from './grammar.ts';
import { parseObject, type EffectObject } from './phrases.ts';

// ---------------------------------------------------------------- the format

/** Where in an ability a want is read. */
export type WantFrom = 'trigger' | 'condition' | 'cost' | 'effect';
/**
 * How the ability wants it: it does nothing without it (needs), each one makes
 * it better (scales), it adds an upside to an effect that works without it
 * (bonus), or the ability harms its owner without it (drawback).
 */
export type WantStrength = 'needs' | 'scales' | 'bonus' | 'drawback';
/** Who does the wanted thing or has the wanted state. */
export type WantWho = 'you' | 'opponent' | 'any';

/** One template for a trigger event, a condition, or a cost part. */
export interface WantTemplate {
  /** A regular expression over the whole piece, with placeholders ({object}, {who}, {n}, {counter}, {color}, {mana}). */
  re: string;
  /** What happening it wants, from `events`; a list when the words name several ("gain or lose life"). */
  event?: string | string[];
  /** What standing state it wants, from `states`. */
  state?: string;
  /** Read, and wants nothing a deck supplies: a phase, the card's own payment, a fact of the game. */
  none?: boolean;
  /** Who acts or holds the state, when no {who} says. */
  who?: WantWho;
  /** A fixed object phrase, read once when the grammar compiles ("your commander"). */
  object?: string;
  /** The object's side, when the words around it say ("you control {object}"). */
  whose?: Whose;
  /** The {object} is a card in this zone of the player who acts ("discard {object}": a card in hand). */
  zone?: string;
  /** Limits added to the object ("attacks alone"). */
  limits?: string[];
  /** A fixed number, or "each" for a cost that grows with the count ("pays {1} for each card"). */
  threshold?: number | 'each';
  /** Added to the {n} read: "fewer than {n}" is at most n - 1. */
  offset?: number;
  /** The want is met at or below the number ("no cards in hand", "N or fewer"). */
  atMost?: boolean;
  /** A fixed counter kind ("poison"). */
  counter?: string;
  /** A fixed qualifier from `qualifiers` ("this-turn"). */
  qualifier?: string;
  /** A strength the words fix, over the place's rule ("or pay {3}" is a bonus). */
  strength?: WantStrength;
  note?: string;
}

/** Words that may end a trigger event or condition and only qualify it ("for the first time each turn"). */
export interface WantTail {
  re: string;
  qualifier: string;
  note?: string;
}

/** A keyword ability that wants something ("Affinity for artifacts", "Convoke", "Prowess"). */
export interface WantKeyword {
  /** The keyword, lower case, as the card's keyword line begins. */
  keyword: string;
  from: WantFrom;
  event?: string;
  state?: string;
  /** A fixed object phrase; with `read`, the words after the keyword are the object. */
  object?: string;
  read?: boolean;
  who?: WantWho;
  strength: WantStrength;
  /** The words after a "—" are a cost, read by the cost templates (Kicker—Sacrifice a creature). */
  cost?: boolean;
  /** The words after the keyword name a card ("Partner with Pir"): the object is that card. */
  named?: boolean;
  /** What paying with the object does to it: delve exiles the cards it pays with. */
  spends?: 'sacrifice' | 'discard' | 'exile' | 'tuck';
  /** A qualifier from `qualifiers` ("this-turn" for storm). */
  qualifier?: string;
  /**
   * The card's own abilities may make what the cost spends: crew and saddle are paid on the
   * battlefield, escape and flashback from the graveyard after the card was there. Any other
   * keyword's cost is paid as the card is cast, before its abilities work.
   */
  madeByCard?: boolean;
  /** The card itself can pay it once on the battlefield: exploit may sacrifice the creature that has it. */
  selfPays?: boolean;
  note?: string;
}

/** Effect records (and, for the report, labels) that make what a want wants. */
export interface MakerRule {
  /** The events and states it makes. */
  wants: string[];
  verbs?: string[];
  /** The record's `who` must be on the want's side (`sides`). */
  who?: boolean;
  /** Keywords the record grants ("lifelink" makes life gained). */
  keywords?: string[];
  /** What must fit the want's object: the record's object, its token, or its counter kind. */
  fit?: 'object' | 'token' | 'counter';
  /** The record moves its object here ("battlefield" for a return that makes a creature enter). */
  to?: string[];
  /** How the record picks its object ("target" for a spell that targets your creature). */
  select?: string[];
  /** The record's `detail` is one of these ("must-attack": a creature forced to attack attacks). */
  details?: string[];
  /** The card has one of these keywords (cycling makes "you cycle a card"). */
  cardKeywords?: string[];
  /** The card itself fits the want's object (an artifact card makes "you control an artifact"). */
  card?: boolean;
  /** Labels that make it, read only where labels are given (the report). */
  labels?: string[];
  /** Only for a want met at or below a number (an empty hand), or only for one that is not. */
  atMost?: boolean;
  /**
   * Limits of the want's object that this rule makes ("not-from-hand"): it counts only for a want
   * whose object has one of them. A record's object must still fit the want, these limits
   * included; a card keyword makes them outright (flashback casts the card from a graveyard).
   */
  limits?: string[];
  note?: string;
}

export interface WantsConfig {
  version: string;
  /** The closed list of events a want may name, each with its meaning. Verbs keep the effect side's name. */
  events: Record<string, string>;
  /** The closed list of states a want may name, each with its meaning. */
  states: Record<string, string>;
  /** Qualifiers a tail or template may add, each with its meaning. */
  qualifiers: Record<string, string>;
  /** Record `who` values on each side, for matching a want's `who`. */
  sides: Record<'you' | 'opponent', string[]>;
  tails: WantTail[];
  triggers: WantTemplate[];
  conditions: WantTemplate[];
  costs: WantTemplate[];
  keywords: WantKeyword[];
  /**
   * Keywords whose ability, as the effect layer reads it from the keyword table (undying, mentor),
   * is read for wants like a printed ability: its trigger, conditions, costs, and effects.
   */
  readKeywords: string[];
  /** Effect verbs that help what they act on: on "each" of your things they want more of them (a lord). */
  boostVerbs: string[];
  /** Effect verbs that harm the card's owner when they act on it or its things: an "unless" over one is a drawback. */
  harmVerbs: string[];
  /** Details of a `restrict` that help what they bind ("can't be countered", "as though it had flash"): no harm. */
  helpDetails: string[];
  /** Events a card goes through by itself ("when ~ enters", "whenever ~ attacks"): on the card, it meets them alone. */
  ownEvents: string[];
  makers: MakerRule[];
}

// ---------------------------------------------------------------- compiled

export interface CompiledWantTemplate {
  t: WantTemplate;
  segs: Segment[];
  /** The fixed object, read. */
  object?: EffectObject;
  /** A word the piece must hold for the template to have a chance. */
  needs?: string;
}

export interface WantsGrammar {
  cfg: WantsConfig;
  triggers: CompiledWantTemplate[];
  conditions: CompiledWantTemplate[];
  costs: CompiledWantTemplate[];
  tails: { re: RegExp; qualifier: string }[];
  keywords: (WantKeyword & { fixed?: EffectObject })[];
  readKeywords: Set<string>;
  boostVerbs: Set<string>;
  harmVerbs: Set<string>;
  helpDetails: Set<string>;
  ownEvents: Set<string>;
  makers: MakerRule[];
  sides: Record<'you' | 'opponent', Set<string>>;
}

/** Placeholders a want template may hold. */
export const WANT_PLACEHOLDERS = ['object', 'who', 'n', 'counter', 'color', 'mana'] as const;

const TEMPLATE_KEYS = new Set([
  're',
  'event',
  'state',
  'none',
  'who',
  'object',
  'whose',
  'zone',
  'limits',
  'threshold',
  'offset',
  'atMost',
  'counter',
  'qualifier',
  'strength',
  'note',
]);
const STRENGTHS = new Set<string>(['needs', 'scales', 'bonus', 'drawback']);
const WHO = new Set<string>(['you', 'opponent', 'any']);
const WHOSE = new Set<string>(['yours', 'opponent', 'any']);
const FROM = new Set<string>(['trigger', 'condition', 'cost', 'effect']);
const ZONES = new Set(['graveyard', 'hand', 'library', 'exile']);

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' && x !== '');

/** Whether a regular expression has a "|" outside every group. */
function topLevelBar(src: string): boolean {
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') i++;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === '|' && depth === 0) return true;
  }
  return false;
}

/** A template split into literal words and placeholders, as the effect templates are (grammar.ts). */
function segments(re: string, where: string, problems: string[]): Segment[] {
  const out: Segment[] = [];
  const parts = re.split(/\{([a-z][a-zA-Z0-9]*)\}/);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (i % 2 === 1) {
      if (!(WANT_PLACEHOLDERS as readonly string[]).includes(p)) {
        problems.push(`${where}: unknown placeholder {${p}}`);
        continue;
      }
      if (out.length && 'ph' in out[out.length - 1]!)
        problems.push(`${where}: two placeholders need words between them`);
      out.push({ ph: p });
    } else if (p !== '') {
      if (parts.length > 1 && topLevelBar(p))
        problems.push(`${where}: put "|" inside a group when the template has placeholders`);
      try {
        out.push({
          lit: new RegExp(p, 'iy'),
          end: new RegExp(`(?:${p})$`, 'iy'),
          find: new RegExp(p, 'gi'),
          src: p,
        });
      } catch (err) {
        problems.push(`${where}: bad regular expression: ${(err as Error).message}`);
      }
    }
  }
  return out;
}

/** The longest plain word outside every optional group: the piece must hold it. */
function neededWord(segs: Segment[]): string | undefined {
  const literal = segs.filter((s) => 'lit' in s).map((s) => (s as { src: string }).src);
  const plain = literal
    .flatMap((l) => l.split(/[^a-z']+/i))
    .filter((w) => w.length >= 3 && !/[^a-z']/i.test(w))
    .sort((a, b) => b.length - a.length);
  return plain
    .find((w) =>
      literal.some(
        (l) => !/[()|?*[\]]/.test(l) && new RegExp(`(?:^|[^a-z])${w}(?:[^a-z]|$)`, 'i').test(l),
      ),
    )
    ?.toLowerCase();
}

function checkTemplate(
  t: unknown,
  at: string,
  cfg: Partial<WantsConfig>,
  problems: string[],
): t is WantTemplate {
  if (!isObject(t) || typeof t.re !== 'string' || t.re === '') {
    problems.push(`${at}: needs a non-empty "re"`);
    return false;
  }
  for (const k of Object.keys(t))
    if (!TEMPLATE_KEYS.has(k)) problems.push(`${at}: unknown key "${k}"`);
  const events = t.event === undefined ? [] : Array.isArray(t.event) ? t.event : [t.event];
  for (const e of events)
    if (typeof e !== 'string' || !cfg.events?.[e])
      problems.push(`${at}: "${String(e)}" is not an event in "events"`);
  if (t.state !== undefined && (typeof t.state !== 'string' || !cfg.states?.[t.state]))
    problems.push(`${at}: "${String(t.state)}" is not a state in "states"`);
  const kinds = [events.length > 0, t.state !== undefined, t.none === true].filter(Boolean).length;
  if (kinds !== 1) problems.push(`${at}: give exactly one of "event", "state", or "none": true`);
  if (t.who !== undefined && !WHO.has(t.who as string))
    problems.push(`${at}: who must be you, opponent, or any`);
  if (t.whose !== undefined && !WHOSE.has(t.whose as string))
    problems.push(`${at}: whose must be yours, opponent, or any`);
  if (t.zone !== undefined && !ZONES.has(t.zone as string))
    problems.push(`${at}: zone must be one of ${[...ZONES].join(', ')}`);
  if (t.strength !== undefined && !STRENGTHS.has(t.strength as string))
    problems.push(`${at}: strength must be needs, scales, bonus, or drawback`);
  if (t.qualifier !== undefined && !cfg.qualifiers?.[t.qualifier as string])
    problems.push(`${at}: "${String(t.qualifier)}" is not a qualifier in "qualifiers"`);
  if (t.limits !== undefined && !isStrings(t.limits))
    problems.push(`${at}: limits must be a list of strings`);
  if (t.threshold !== undefined && typeof t.threshold !== 'number' && t.threshold !== 'each')
    problems.push(`${at}: threshold must be a number or "each"`);
  if (t.offset !== undefined && typeof t.offset !== 'number')
    problems.push(`${at}: offset must be a number`);
  return true;
}

/**
 * Every problem in the `wants` key of a parsed labeller grammar file: its
 * lists, the events, states, and qualifiers its templates name, each
 * template's regular expression and placeholders, and the verbs its maker
 * rules name (from the file's `verbs`).
 */
export function checkWants(data: unknown): string[] {
  const problems: string[] = [];
  if (!isObject(data)) return problems;
  const w = data.wants;
  if (!isObject(w)) return ['"wants" must be an object'];
  const cfg = w as Partial<WantsConfig>;
  const verbs = isObject(data.verbs) ? data.verbs : {};
  if (typeof cfg.version !== 'string' || !cfg.version)
    problems.push('wants.version: must be a non-empty string');
  for (const k of ['events', 'states', 'qualifiers'] as const) {
    if (!isObject(cfg[k])) {
      problems.push(`wants.${k}: must be an object`);
      continue;
    }
    for (const [name, def] of Object.entries(cfg[k]!)) {
      if (!/^[a-z][a-z0-9-]*$/.test(name))
        problems.push(`wants.${k}: "${name}" must be lower case words joined by "-"`);
      if (typeof def !== 'string' || def.length < 8)
        problems.push(`wants.${k}.${name}: needs a one-line meaning`);
    }
  }
  if (!isObject(cfg.sides) || !isStrings(cfg.sides.you) || !isStrings(cfg.sides.opponent))
    problems.push('wants.sides: needs "you" and "opponent" lists');
  for (const k of ['boostVerbs', 'harmVerbs'] as const) {
    if (!isStrings(cfg[k])) problems.push(`wants.${k}: must be a list of verbs`);
    for (const v of cfg[k] ?? [])
      if (!verbs[v]) problems.push(`wants.${k}: "${v}" is not a verb in "verbs"`);
  }
  if (!isStrings(cfg.helpDetails)) problems.push('wants.helpDetails: must be a list of details');
  if (!isStrings(cfg.ownEvents)) problems.push('wants.ownEvents: must be a list of events');
  for (const e of cfg.ownEvents ?? [])
    if (!cfg.events?.[e]) problems.push(`wants.ownEvents: "${e}" is not an event in "events"`);
  if (!Array.isArray(cfg.tails)) problems.push('wants.tails: must be a list');
  for (const [i, t] of (cfg.tails ?? []).entries()) {
    const at = `wants.tails[${i}]`;
    if (!isObject(t) || typeof t.re !== 'string' || typeof t.qualifier !== 'string')
      problems.push(`${at}: needs "re" and "qualifier"`);
    else {
      if (!cfg.qualifiers?.[t.qualifier])
        problems.push(`${at}: "${t.qualifier}" is not a qualifier in "qualifiers"`);
      try {
        new RegExp(`(?:${t.re})$`, 'i');
      } catch (err) {
        problems.push(`${at}: bad regular expression: ${(err as Error).message}`);
      }
    }
  }
  for (const list of ['triggers', 'conditions', 'costs'] as const) {
    if (!Array.isArray(cfg[list])) {
      problems.push(`wants.${list}: must be a list`);
      continue;
    }
    cfg[list]!.forEach((t: unknown, i) => {
      const at = `wants.${list}[${i}]`;
      if (checkTemplate(t, at, cfg, problems)) segments(t.re, at, problems);
    });
  }
  if (!Array.isArray(cfg.keywords)) problems.push('wants.keywords: must be a list');
  for (const [i, k] of (cfg.keywords ?? []).entries()) {
    const at = `wants.keywords[${i}]`;
    if (!isObject(k) || typeof k.keyword !== 'string' || !k.keyword) {
      problems.push(`${at}: needs "keyword"`);
      continue;
    }
    if (!FROM.has(k.from as string))
      problems.push(`${at}: from must be trigger, condition, cost, or effect`);
    if (!STRENGTHS.has(k.strength as string)) problems.push(`${at}: needs a strength`);
    if (k.event !== undefined && !cfg.events?.[k.event as string])
      problems.push(`${at}: "${String(k.event)}" is not an event in "events"`);
    if (k.state !== undefined && !cfg.states?.[k.state as string])
      problems.push(`${at}: "${String(k.state)}" is not a state in "states"`);
    if (k.qualifier !== undefined && !cfg.qualifiers?.[k.qualifier as string])
      problems.push(`${at}: "${String(k.qualifier)}" is not a qualifier in "qualifiers"`);
    if (!k.cost && k.event === undefined && k.state === undefined)
      problems.push(`${at}: give "event", "state", or "cost": true`);
    if (k.named !== undefined && (k.named !== true || k.object !== undefined || k.read))
      problems.push(`${at}: "named" is true, without "object" or "read"`);
    if (
      k.spends !== undefined &&
      !['sacrifice', 'discard', 'exile', 'tuck'].includes(k.spends as string)
    )
      problems.push(`${at}: "spends" is sacrifice, discard, exile, or tuck`);
    if (k.madeByCard !== undefined && (k.madeByCard !== true || k.from !== 'cost'))
      problems.push(`${at}: "madeByCard" is true, on a keyword from a cost`);
    if (k.selfPays !== undefined && (k.selfPays !== true || k.from !== 'effect'))
      problems.push(`${at}: "selfPays" is true, on a keyword from an effect`);
  }
  if (!isStrings(cfg.readKeywords)) problems.push('wants.readKeywords: must be a list of keywords');
  for (const k of cfg.readKeywords ?? [])
    if (k !== k.toLowerCase()) problems.push(`wants.readKeywords: "${k}" must be lower case`);
  if (!Array.isArray(cfg.makers)) problems.push('wants.makers: must be a list');
  // The limits the object reader can give, for a maker's `limits`.
  const vocab = isObject(data.vocabulary) ? data.vocabulary : {};
  const known = new Set(
    (Array.isArray(vocab.qualifiers) ? vocab.qualifiers : []).flatMap((q: unknown) =>
      isObject(q) && typeof q.limit === 'string' ? [q.limit] : [],
    ),
  );
  for (const [i, m] of (cfg.makers ?? []).entries()) {
    const at = `wants.makers[${i}]`;
    if (!isObject(m) || !isStrings(m.wants) || m.wants.length === 0) {
      problems.push(`${at}: needs a "wants" list`);
      continue;
    }
    for (const x of m.wants)
      if (!cfg.events?.[x] && !cfg.states?.[x])
        problems.push(`${at}: "${x}" is not an event or a state`);
    for (const v of (m.verbs as string[] | undefined) ?? [])
      if (!verbs[v]) problems.push(`${at}: "${v}" is not a verb in "verbs"`);
    if (m.fit !== undefined && !['object', 'token', 'counter'].includes(m.fit as string))
      problems.push(`${at}: fit must be object, token, or counter`);
    if (!m.verbs && !m.card && !m.labels && !m.cardKeywords)
      problems.push(`${at}: give "verbs", "card", "cardKeywords", or "labels"`);
    for (const k of [
      'to',
      'select',
      'details',
      'cardKeywords',
      'keywords',
      'labels',
      'limits',
    ] as const)
      if (m[k] !== undefined && !isStrings(m[k]))
        problems.push(`${at}: ${k} must be a list of strings`);
    if (isStrings(m.limits))
      for (const l of m.limits)
        if (!known.has(l))
          problems.push(`${at}: "${l}" is not a limit of the vocabulary's qualifiers`);
  }
  return problems;
}

// ---------------------------------------------------------------- compile

const wantsCache = new WeakMap<Grammar, WantsGrammar>();

/** The `wants` key of the grammar's file, compiled once per grammar; throws on a problem `checkWants` would report. */
export function compileWants(g: Grammar): WantsGrammar {
  let out = wantsCache.get(g);
  if (out) return out;
  const data = g.cfg as LabellerConfig & { wants?: WantsConfig };
  const problems = checkWants(data);
  const cfg = data.wants;
  if (problems.length || !cfg)
    throw new Error(`config/labeller.json wants: ${problems.join('; ') || 'missing'}`);
  const list = (name: 'triggers' | 'conditions' | 'costs'): CompiledWantTemplate[] =>
    cfg[name].map((t, i) => {
      const segs = segments(t.re, `wants.${name}[${i}]`, problems);
      const object = t.object !== undefined ? parseObject(t.object, g) : undefined;
      if (t.object !== undefined && !object)
        problems.push(`wants.${name}[${i}]: the object "${t.object}" does not read`);
      const needs = neededWord(segs);
      return { t, segs, ...(object ? { object } : {}), ...(needs ? { needs } : {}) };
    });
  const keywords = cfg.keywords.map((k, i) => {
    const fixed = k.object !== undefined ? parseObject(k.object, g) : undefined;
    if (k.object !== undefined && !fixed)
      problems.push(`wants.keywords[${i}]: the object "${k.object}" does not read`);
    return { ...k, ...(fixed ? { fixed } : {}) };
  });
  out = {
    cfg,
    triggers: list('triggers'),
    conditions: list('conditions'),
    costs: list('costs'),
    tails: cfg.tails.map((t) => ({ re: new RegExp(` (?:${t.re})$`, 'i'), qualifier: t.qualifier })),
    keywords,
    readKeywords: new Set(cfg.readKeywords),
    boostVerbs: new Set(cfg.boostVerbs),
    harmVerbs: new Set(cfg.harmVerbs),
    helpDetails: new Set(cfg.helpDetails),
    ownEvents: new Set(cfg.ownEvents),
    makers: cfg.makers,
    sides: { you: new Set(cfg.sides.you), opponent: new Set(cfg.sides.opponent) },
  };
  if (problems.length) throw new Error(`config/labeller.json wants: ${problems.join('; ')}`);
  wantsCache.set(g, out);
  return out;
}
