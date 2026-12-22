// Card needs from the labeller's reading (docs/builder.md, "Card needs").
// A card's wants (what each ability depends on) are its needs, and other
// cards' labels (what each ability makes) and characteristics are what supply
// them. The pairing is data: the `wants` section of config/card-needs.json
// maps each want to a resource id of the card needs vocabulary and each label
// to the resources it makes, so supply counting, thresholds, and feeding work
// as for the text reader. A family of resources reads wants only where the
// config says so, after its blind card-level check (eval/needs-on-wants.md);
// the others keep the text reader (card-needs.ts). The apps never run the
// labeller, so this reads the pack's reading only (reading.ts). Pure: no DOM,
// Node, or network.

import type { BulkBrewConfig, LabelClause, WantClause } from './config.ts';
import type { CardAbility, CardNeeds, NeedPlace, NeedRef } from './card-needs.ts';
import { cardStructure } from './labeller/structure.ts';
import {
  cardIsRead,
  cardLabelsOf,
  cardReadWhole,
  cardWantsOf,
  type ReadLabel,
  type ReadWant,
  type ReadWantObject,
} from './reading.ts';
import { labelClauseMatches, labelsMeeting, wantClauseMatches } from './roles.ts';
import type { CardRecord } from './types.ts';

/**
 * A family of resources: the unit whose needs and whose supply each read the
 * labeller's reading or the text reader, as its card-level check decided.
 */
export interface NeedFamily {
  id: string;
  /** Plain words for what its needs ask of the deck ("life gain"), for reports and judges. */
  label: string;
  /** A regular expression over resource ids: the first family that matches a resource owns it. */
  resources: string;
  /** On a pack with the labeller's reading: `wants` reads its needs from wants; `text` keeps the text reader. */
  needs: 'wants' | 'text';
  /** On such a pack: `labels` reads its supply from labels and what the card is; `text` keeps the text reader. */
  supply: 'labels' | 'text';
  /** Why each side reads where it does. */
  why: string;
}

/** One want shape and the resources it needs. */
export interface WantPair {
  want: WantClause;
  /**
   * What it needs, each entry a need of its own (all of them must be met): a
   * resource id, or a template. `{object}` is the resource the want's object
   * names, each way it may be met an alternative ("cast:{object}" for a spell
   * of that kind, "graveyard:{object}" for a card of it in the graveyard);
   * `{counter}` is its counter kind. A template that names nothing ("a spell",
   * "a permanent") is no need, except where `any` gives the resource for it.
   */
  needs: string[];
  /** The resource for an object of no kind ("graveyard:any" for "a card in your graveyard"). */
  any?: string;
}

/** Labels that supply a resource. */
export interface LabelSupply {
  /** A resource id, or `{token}`: the resources the label's token is (its types and subtypes). */
  resource: string;
  /**
   * A card meeting any clause supplies it: a label it makes, or a want of its
   * own that spends what the resource counts ("discard a card" as a cost).
   */
  labels: LabelClause[];
}

/**
 * A need that only scales, and what else meets it: "creatures dying" on a
 * card that also fires on its own death is met by a deck of many creatures,
 * which trade and die in combat, as well as by sacrifice outlets.
 */
export interface SoftNeed {
  want: WantClause;
  /** Resource ids that meet the need's own resource besides it, any one of them. */
  or: string[];
}

/** The want-to-supplier pairing: `wants` in config/card-needs.json. */
export interface WantsPairing {
  /** A want is a need at these strengths (needs, scales). */
  strengths: string[];
  families: NeedFamily[];
  /** Tried in order; a want takes the first pair it meets. A want no pair meets needs nothing. */
  pairs: WantPair[];
  supply: LabelSupply[];
  /**
   * Ordinary play: events every deck makes happen on its own, turn by turn (you
   * draw your card for the turn, attack, cast a creature spell). A want that
   * only waits for one (a trigger on it, or a condition asking whether it
   * happened this turn) and meets one of these clauses is no need of the
   * event: it keeps only the entries naming its object ("whenever a Goblin you
   * control attacks" still needs Goblins). Self wants count too.
   */
  ordinary?: WantClause[];
  /**
   * Needs that only scale: a want that grows with each one (strength
   * `scales`), or one the card meets once by itself as it dies, that meets a
   * clause here is met by its own resource or by the clause's `or`.
   */
  soft?: SoftNeed[];
  /**
   * Want clauses that are riders on a card holding a job without them: a want
   * meeting one keeps only its pair's `{object}` entries when another ability
   * of the card does something on its own (`wantIsRider`).
   */
  riders?: WantClause[];
}

// ---------------------------------------------------------------- validation

const RESOURCE_TEMPLATE =
  /^(?:[a-z][a-z-]*:)*(?:\{object\}|\{counter\}|\{token\}|[a-z][a-z-]*(?::[^:\s{}][^:{}]*)*)$/i;

/** Problems in the pairing's shape; its label ids, kinds, events, and states are checked by npm run config:check. */
export function checkWantsPairing(
  p: unknown,
  checkWant: (where: string, c: unknown, problems: string[]) => void,
  checkLabels: (where: string, m: unknown, problems: string[]) => void,
): string[] {
  const problems: string[] = [];
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['wants: must be an object'];
  const w = p as WantsPairing;
  for (const k of Object.keys(w))
    if (
      !['strengths', 'families', 'pairs', 'supply', 'ordinary', 'soft', 'riders', 'note'].includes(
        k,
      )
    )
      problems.push(`wants: unknown key "${k}"`);
  if (
    !Array.isArray(w.strengths) ||
    w.strengths.length === 0 ||
    w.strengths.some((s) => !['needs', 'scales', 'bonus', 'drawback'].includes(s))
  )
    problems.push('wants.strengths: must be a non-empty list of want strengths');
  const ids = new Set<string>();
  if (!Array.isArray(w.families) || w.families.length === 0)
    problems.push('wants.families: must be a non-empty list');
  else
    w.families.forEach((f, i) => {
      const at = `wants.families[${i}]`;
      for (const k of Object.keys(f ?? {}))
        if (!['id', 'label', 'resources', 'needs', 'supply', 'why'].includes(k))
          problems.push(`${at}: unknown key "${k}"`);
      if (typeof f?.id !== 'string' || !/^[a-z][a-z-]*$/.test(f.id))
        problems.push(`${at}.id: must be a lower-case id`);
      else if (ids.has(f.id)) problems.push(`${at}.id: "${f.id}" is given twice`);
      else ids.add(f.id);
      for (const k of ['label', 'why'] as const)
        if (typeof f?.[k] !== 'string' || f[k] === '')
          problems.push(`${at}.${k}: must be a non-empty string`);
      if (f?.needs !== 'wants' && f?.needs !== 'text')
        problems.push(`${at}.needs: must be "wants" or "text"`);
      if (f?.supply !== 'labels' && f?.supply !== 'text')
        problems.push(`${at}.supply: must be "labels" or "text"`);
      try {
        new RegExp(f?.resources);
      } catch {
        problems.push(`${at}.resources: bad regular expression`);
      }
    });
  if (!Array.isArray(w.pairs) || w.pairs.length === 0)
    problems.push('wants.pairs: must be a non-empty list');
  else
    w.pairs.forEach((x, i) => {
      const at = `wants.pairs[${i}]`;
      for (const k of Object.keys(x ?? {}))
        if (!['want', 'needs', 'any', 'note'].includes(k))
          problems.push(`${at}: unknown key "${k}"`);
      checkWant(`${at}.want`, x?.want, problems);
      if (!Array.isArray(x?.needs) || x.needs.length === 0)
        problems.push(`${at}.needs: must be a non-empty list`);
      for (const r of [
        ...(Array.isArray(x?.needs) ? x.needs : []),
        ...(x?.any !== undefined ? [x.any] : []),
      ])
        if (typeof r !== 'string' || !RESOURCE_TEMPLATE.test(r) || r.includes('{token}'))
          problems.push(`${at}: "${String(r)}" is not a resource id or template`);
    });
  if (w.ordinary !== undefined) {
    if (!Array.isArray(w.ordinary) || w.ordinary.length === 0)
      problems.push('wants.ordinary: must be a non-empty list');
    else
      w.ordinary.forEach((x, i) => {
        checkWant(`wants.ordinary[${i}]`, x, problems);
        // A count from an effect grows with ordinary play as a trigger waits on it.
        const counting =
          Array.isArray(x?.strengths) && x.strengths.length === 1 && x.strengths[0] === 'scales';
        const allowed = counting ? ['trigger', 'condition', 'effect'] : ['trigger', 'condition'];
        if (!Array.isArray(x?.from) || x.from.some((f: string) => !allowed.includes(f)))
          problems.push(
            `wants.ordinary[${i}].from: must list only "trigger" and "condition", or also "effect" with strengths ["scales"]`,
          );
      });
  }
  if (w.riders !== undefined) {
    if (!Array.isArray(w.riders) || w.riders.length === 0)
      problems.push('wants.riders: must be a non-empty list');
    else w.riders.forEach((x, i) => checkWant(`wants.riders[${i}]`, x, problems));
  }
  if (w.soft !== undefined) {
    if (!Array.isArray(w.soft) || w.soft.length === 0)
      problems.push('wants.soft: must be a non-empty list');
    else
      w.soft.forEach((x, i) => {
        const at = `wants.soft[${i}]`;
        for (const k of Object.keys(x ?? {}))
          if (!['want', 'or', 'note'].includes(k)) problems.push(`${at}: unknown key "${k}"`);
        checkWant(`${at}.want`, x?.want, problems);
        if (
          !Array.isArray(x?.or) ||
          x.or.length === 0 ||
          x.or.some((r) => typeof r !== 'string' || !RESOURCE_TEMPLATE.test(r) || r.includes('{'))
        )
          problems.push(`${at}.or: must be a non-empty list of resource ids`);
      });
  }
  if (!Array.isArray(w.supply)) problems.push('wants.supply: must be a list');
  else
    w.supply.forEach((s, i) => {
      const at = `wants.supply[${i}]`;
      for (const k of Object.keys(s ?? {}))
        if (!['resource', 'labels', 'note'].includes(k)) problems.push(`${at}: unknown key "${k}"`);
      if (
        typeof s?.resource !== 'string' ||
        !RESOURCE_TEMPLATE.test(s.resource) ||
        /\{object\}|\{counter\}/.test(s.resource)
      )
        problems.push(`${at}.resource: not a resource id or {token}`);
      checkLabels(`${at}.labels`, s?.labels, problems);
    });
  return problems;
}

// ---------------------------------------------------------------- families

interface CompiledPairing {
  p: WantsPairing;
  families: { f: NeedFamily; re: RegExp }[];
  creatureTypes: Set<string>;
  landTypes: Set<string>;
  familyOf: Map<string, string>;
}

const compiledCache = new WeakMap<object, CompiledPairing>();

function compiled(config: BulkBrewConfig): CompiledPairing | undefined {
  const p = config.cardNeeds.wants;
  if (!p) return undefined;
  let out = compiledCache.get(p);
  if (!out) {
    const v = config.cardNeeds.vocabulary;
    out = {
      p,
      families: p.families.map((f) => ({ f, re: new RegExp(f.resources) })),
      creatureTypes: new Set(v.creatureTypes),
      landTypes: new Set(v.landTypes),
      familyOf: new Map(),
    };
    compiledCache.set(p, out);
  }
  return out;
}

/** The family a resource belongs to: the first whose expression matches it. */
export function needFamilyOf(resource: string, config: BulkBrewConfig): string | undefined {
  const c = compiled(config);
  if (!c) return undefined;
  let out = c.familyOf.get(resource);
  if (out === undefined) {
    out = c.families.find((x) => x.re.test(resource))?.f.id ?? '';
    c.familyOf.set(resource, out);
  }
  return out || undefined;
}

const movedCache = new WeakMap<object, { needs: Set<string>; supply: Set<string> }>();

/** The families whose needs the builder reads from wants, and whose supply from labels, on a pack with the reading. */
export function familiesMoved(config: BulkBrewConfig): {
  needs: ReadonlySet<string>;
  supply: ReadonlySet<string>;
} {
  const p = config.cardNeeds.wants;
  if (!p) return { needs: new Set(), supply: new Set() };
  let out = movedCache.get(p);
  if (!out) {
    out = {
      needs: new Set(p.families.filter((f) => f.needs === 'wants').map((f) => f.id)),
      supply: new Set(p.families.filter((f) => f.supply === 'labels').map((f) => f.id)),
    };
    movedCache.set(p, out);
  }
  return out;
}

// ---------------------------------------------------------------- objects

/** What a subtype is as a resource: a tribe, a basic land type, or another subtype. */
function subtypeResource(s: string, c: CompiledPairing): string {
  if (c.creatureTypes.has(s)) return `tribe:${s}`;
  if (c.landTypes.has(s)) return `land:${s}`;
  return `subtype:${s}`;
}

const CARD_TYPES = new Set([
  'creature',
  'artifact',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
]);
const COLOR_LIMIT = /^color:([WUBRGC])$/;

/**
 * The resource one way of an object names, in the card needs vocabulary:
 * a subtype first ("an Elf" is tribe:Elf, "an Aura" subtype:Aura), then a
 * limit that names a resource (a token, a +1/+1 counter, a color, power 4
 * or more, a keyword, a supertype, "noncreature", "your commander"), then
 * the card type. Undefined for a way of no kind (a permanent, a spell, a card).
 */
function wayResource(
  type: string,
  limits: readonly string[],
  c: CompiledPairing,
): string[] | undefined {
  const subs = limits.filter((l) => l.startsWith('subtype:'));
  if (subs.length)
    return subs.flatMap((l) => l.slice(8).split('|')).map((s) => subtypeResource(s, c));
  const t =
    type === 'instant' || type === 'sorcery' ? 'instant-sorcery' : CARD_TYPES.has(type) ? type : '';
  for (const l of limits) {
    if (l === 'commander') return ['commander'];
    if (l === 'token') return ['tokens'];
    if (l === 'counter:+1/+1') return ['counters:+1/+1'];
    if (l === 'counter:any') return ['counters:any'];
    if (l === 'equipped') return ['subtype:Equipment'];
    if (l === 'enchanted' || l === 'is:enchanted') return ['subtype:Aura'];
    if (l === 'not-type:creature' && !t) return ['type:noncreature'];
    if (l === 'multicolored') return ['colored:multi'];
    // "A red sorcery card" is counted by its card type; "a red permanent" by its color.
    const col = COLOR_LIMIT.exec(l);
    if (col && !t) return [`colored:${col[1]}`];
    // "Power 3 or greater" is a big creature, as the text reader counts it.
    if (/^power>=(?:[3-9]|\d\d)$/.test(l)) return ['power'];
    const mv = /^mv>=(\d+)$/.exec(l);
    if (mv && Number(mv[1]) >= 2) return [`mv:${mv[1]}`];
    if (/^keyword:[a-z ]+$/.test(l) && t === 'creature') return [l];
    if (l === 'supertype:basic' && t === 'land') return ['land:basic'];
    if (l === 'supertype:legendary') return [t ? `type:legendary&${t}` : 'type:legendary'];
    if (l === 'supertype:snow') return ['type:snow'];
    if (l === 'historic') return ['type:historic'];
    if (/^type:(artifact|enchantment|creature)$/.test(l)) return [l];
  }
  return t ? [`type:${t}`] : undefined;
}

/** The resources an object names, one per way it may be met; undefined when some way names no kind. */
function objectResources(o: ReadWantObject, c: CompiledPairing): string[] | undefined {
  const out = new Set<string>();
  for (const w of objectWays(o)) {
    const r = wayResource(w.type, w.limits, c);
    if (!r) return undefined;
    for (const x of r) out.add(x);
  }
  return [...out];
}

function objectWays(o: ReadWantObject): { type: string; limits: readonly string[] }[] {
  if (o.alts?.length)
    return o.alts.map((a) => ({ type: a.type, limits: [...o.limits, ...a.limits] }));
  if (o.types?.length) return o.types.map((type) => ({ type, limits: o.limits }));
  return [{ type: o.kind, limits: o.limits }];
}

const SIMPLE_TYPE = /^type:([a-z-]+)$/;

/**
 * A resource under a prefix, as the text reader writes it: a spell of a kind
 * is cast:<type> ("spells" for an instant or sorcery), a card in the
 * graveyard graveyard:<type>; any other resource keeps its own id after the
 * prefix (cast:tribe:Elf, cast:mv:4). resourceMet counts each by the deck's
 * cards of the kind.
 */
function prefixed(prefix: string, r: string): string {
  if (!prefix) return r;
  if (r === 'type:instant-sorcery')
    return prefix === 'cast:' ? 'spells' : `${prefix}instant-sorcery`;
  const simple = SIMPLE_TYPE.exec(r);
  if (simple) return `${prefix}${simple[1]}`;
  return `${prefix}${prefix === 'graveyard:' ? r.replace(/^type:/, '') : r}`;
}

/** The resources one entry of a pair needs: alternatives, any one meets it; undefined when it needs nothing. */
function entryResources(
  w: ReadWant,
  t: string,
  any: string | undefined,
  c: CompiledPairing,
): string[] | undefined {
  if (t.includes('{counter}')) return w.counter ? [t.replace('{counter}', w.counter)] : undefined;
  if (!t.includes('{object}')) return [t];
  const prefix = t.slice(0, t.indexOf('{object}'));
  const res = w.object ? objectResources(w.object, c) : undefined;
  if (!res) return any ? [any] : undefined;
  return res.map((r) => prefixed(prefix, r));
}

// ---------------------------------------------------------------- needs

/** A need read from a want: the ability it belongs to and its family. */
export interface WantNeed {
  ability: number;
  family: string;
  ref: NeedRef;
}

const PLACE: Record<string, NeedPlace> = {
  trigger: 'trigger',
  condition: 'condition',
  cost: 'cost',
};

/** The want in short words, for the needs report and the comparison packets. */
export function wantText(w: ReadWant): string {
  const o = w.object;
  const what = o
    ? `${o.kind}${o.types?.length ? `(${o.types.join('/')})` : ''}${o.limits.length ? ` [${o.limits.join(', ')}]` : ''}`
    : '';
  return [
    `want ${w.from}`,
    w.event ?? w.state,
    w.who,
    what,
    w.counter,
    w.spends && `spends ${w.spends}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Events that take the card away: met by itself, they are met once. */
const LEAVING = new Set(['dies', 'sacrifice', 'put-into-graveyard', 'leaves']);

/** A want that grows with what it counts, or asks for several: the card's own one does not meet it. */
function counts(w: ReadWant): boolean {
  return w.strength === 'scales' || w.threshold === 'each' || (w.threshold ?? 0) > 1;
}

/**
 * Whether a want the card meets by itself still asks the deck for more: one
 * that grows with what it counts or asks for several ("Sliver creatures get
 * +1/+1" on a Sliver, a lord counts the others), or one that another of its
 * abilities makes (`madeBy`) where the deck must hold the cards it moves ("a
 * creature card in your graveyard" after its own loot). A trigger on tokens it
 * makes itself ("whenever you sacrifice a Food" beside its own Food) is met by
 * the card.
 */
function selfButDeck(w: ReadWant): boolean {
  if (!w.self || w.object?.kind === 'self') return false;
  if (counts(w)) return true;
  // "Whenever a creature you control dies" on a creature: its own death meets it once, as it goes.
  if (!w.madeBy?.length) return w.from === 'trigger' && LEAVING.has(w.event ?? '');
  return w.object?.kind.startsWith('card-in-') === true;
}

/**
 * Whether the card makes a want's sacrifice itself: a sacrifice trigger or
 * condition on a card with a sacrifice outlet of its own (exploit's "you may
 * sacrifice a creature", "Sacrifice another creature: ..."). The card gives
 * the event; what it sacrifices still comes from the deck.
 */
function ownSacrifice(w: ReadWant, wants: readonly ReadWant[]): boolean {
  if (w.event !== 'sacrifice' || (w.from !== 'trigger' && w.from !== 'condition')) return false;
  return wants.some(
    (x) =>
      x !== w &&
      x.spends === 'sacrifice' &&
      x.object?.kind !== 'self' &&
      !x.granted &&
      !x.opponents &&
      (x.from === 'cost' || x.from === 'effect'),
  );
}

/**
 * Whether the card keeps its own count going: a want it meets by itself that
 * grows with a kind it names ("Rats you control" on Pack Rat), where one of
 * its own repeatable abilities makes tokens of that kind (Pack Rat's copies
 * are Rats). Its `madeBy` abilities, when the reading names them, and the
 * counting ability itself (Horn of Gondor makes X Humans) are the makers
 * looked at. A count of creatures or tokens in general still wants the
 * deck's (blind check, docs/builder.md), and the "or another" half of a want
 * never counts. Nor does a maker that only adds to tokens other cards make
 * (`wants`: Stridehangar Automaton's Thopter comes when another artifact
 * token would be created), since it makes none of the kind on its own.
 */
export function makesItsOwn(
  w: ReadWant,
  labels: readonly ReadLabel[],
  wants: readonly ReadWant[] = [],
): boolean {
  const o = w.object;
  if (!w.self || w.orSelf || !o || o.kind === 'self') return false;
  // A count it grows with, not several at once ("five creatures died this turn").
  if (w.strength !== 'scales' && w.threshold !== 'each') return false;
  const subtypes = o.limits
    .filter((l) => l.startsWith('subtype:'))
    .map((l) => l.slice(8).split('|'));
  if (!subtypes.length || o.limits.includes('nontoken')) return false;
  const types = o.types?.length ? o.types : [o.kind];
  const cardTypes = o.limits.filter((l) => l.startsWith('type:')).map((l) => l.slice(5));
  const keywords = o.limits.filter((l) => l.startsWith('keyword:')).map((l) => l.slice(8));
  const waits = (ability: number) =>
    wants.some((x) => x.ability === ability && x.event === 'create-token' && !x.self);
  return labels.some((l) => {
    const t = l.token;
    if (l.label !== 'token-maker' || l.side !== 'yours' || !l.repeatable || !t) return false;
    if (w.madeBy?.length && !w.madeBy.includes(l.ability) && l.ability !== w.ability) return false;
    if (waits(l.ability)) return false;
    if (!types.some((x) => x === 'permanent' || x === 'token' || t.types.includes(x))) return false;
    if (!cardTypes.every((x) => t.types.includes(x))) return false;
    if (!keywords.every((k) => t.keywords?.includes(k))) return false;
    return subtypes.every((s) => s.some((x) => t.subtypes.includes(x)));
  });
}

/** The kinds an object names: its subtypes, else its card types. */
function kindsOf(o: ReadWantObject): string[] {
  if (o.subtypes?.length) return o.subtypes.map((s) => `sub:${s}`);
  const subs = o.limits.filter((l) => l.startsWith('subtype:'));
  if (subs.length) return subs.flatMap((l) => l.slice(8).split('|')).map((s) => `sub:${s}`);
  return (o.types?.length ? o.types : [o.kind]).map((t) => `type:${t}`);
}

/**
 * Whether a count the card is one of only scales what the card does: a want
 * it meets by itself that grows with each of a kind ("Faeries you control" on
 * a Faerie, Horn of Gondor's Humans after its own first one), on a card that
 * holds a job without the count (`holdsJob`): another ability of the card
 * that names nothing of the kind (Spellstutter Sprite's flying, Indulgent
 * Aristocrat's lifelink, Nazgûl's deathtouch). Where the count is all the card
 * does (a Sliver's grant to every Sliver, Firefist Adept's X damage), it is
 * the card's job, and the card wants others of its kind (docs/builder.md,
 * "What a need is").
 */
export function ownKindScales(
  card: CardRecord,
  w: ReadWant,
  wants: readonly ReadWant[],
  labels: readonly ReadLabel[],
  config: BulkBrewConfig,
): boolean {
  const o = w.object;
  if (!w.self || !o || o.kind === 'self' || o.limits.includes('another')) return false;
  if (w.strength !== 'scales' && w.threshold !== 'each') return false;
  const kinds = new Set(kindsOf(o));
  // An ability naming the kind (an anthem over it, a trigger on it) is no job without it.
  return holdsJob(card, w.ability, wants, labels, config, (x) =>
    x.object ? kindsOf(x.object).some((k) => kinds.has(k)) : false,
  );
}

/**
 * Whether another ability than `ability` holds a job on its own: it asks the
 * deck for nothing, is not fed by that ability (Ulvenwald Mysteries' Clues),
 * meets no `tied` want, and keeps doing something: it has a repeatable label,
 * or it is a keyword of a creature's body other than defender and flash. A
 * one-time token on entering (Bastion of Remembrance) is no lasting job.
 */
function holdsJob(
  card: CardRecord,
  ability: number,
  wants: readonly ReadWant[],
  labels: readonly ReadLabel[],
  config: BulkBrewConfig,
  tied: (x: ReadWant) => boolean,
): boolean {
  const keywords = config.cardNeeds.vocabulary.creatureKeywords
    .map((k) => k.toLowerCase())
    // Defender and flash only shape a body; a body is a job only on a creature.
    .filter((k) => k !== 'defender' && k !== 'flash');
  const creature = card.types.includes('creature');
  const keywordJob = (text: string) => {
    const t = text.toLowerCase();
    return keywords.some((k) => t === k || t.startsWith(`${k} `));
  };
  return cardStructure(card, config).abilities.some((a, j) => {
    if (j === ability) return false;
    const its = wants.filter((x) => x.ability === j);
    if (its.some((x) => tied(x) || x.madeBy?.includes(ability))) return false;
    if (
      its.some(
        (x) =>
          ['needs', 'scales'].includes(x.strength) &&
          !x.self &&
          !x.opponents &&
          !wantIsOrdinary(x, config),
      )
    )
      return false;
    return (
      labels.some((l) => l.ability === j && l.repeatable) ||
      (creature && (a.keywords ?? []).some((k) => keywordJob(k.text)))
    );
  });
}

/**
 * Whether a want is a rider (`wants.riders`): a want meeting a rider clause on
 * a card that holds a job without it ("Morbid" counters on a trampler, a draw
 * on Harvester of Souls beside deathtouch). Its event is then no need; what it
 * names still is. A card whose job is the want (Grim Haruspex, Ulvenwald
 * Mysteries, Gate to the Afterlife) still needs it.
 */
export function wantIsRider(
  card: CardRecord,
  w: ReadWant,
  wants: readonly ReadWant[],
  labels: readonly ReadLabel[],
  config: BulkBrewConfig,
): boolean {
  const riders = config.cardNeeds.wants?.riders ?? [];
  if (!riders.some((c) => wantClauseMatches(w, withSelf(c)))) return false;
  return holdsJob(card, w.ability, wants, labels, config, () => false);
}

/**
 * What else meets a need that only scales (`wants.soft`): a want that grows
 * with each one (strength `scales`: "this creature or another creature dies",
 * "for each creature that died this turn"), or one the card meets once by
 * itself as it dies ("whenever a nontoken creature you control dies" on a
 * creature). A want that waits on another creature alone needs the deck's.
 */
function softAlternatives(w: ReadWant, config: BulkBrewConfig): readonly string[] {
  const soft =
    w.strength === 'scales' || (w.self && w.from === 'trigger' && LEAVING.has(w.event ?? ''));
  if (!soft) return [];
  return (
    config.cardNeeds.wants?.soft?.find((s) => wantClauseMatches(w, withSelf(s.want)))?.or ?? []
  );
}

/** Whether a want is a trigger on ordinary play (`wants.ordinary`). */
export function wantIsOrdinary(w: ReadWant, config: BulkBrewConfig): boolean {
  return (config.cardNeeds.wants?.ordinary ?? []).some((c) => wantClauseMatches(w, withSelf(c)));
}

/** The pair a want takes: the first whose clause it meets, if it is a need at all. */
export function wantPair(w: ReadWant, config: BulkBrewConfig): WantPair | undefined {
  const p = config.cardNeeds.wants;
  if (!p || !p.strengths.includes(w.strength) || w.opponents || w.atMost) return undefined;
  if (w.self && !selfButDeck(w)) return undefined;
  // Only the opponents' cards make it happen ("an opponent's spell causes you to discard").
  if (w.qualifiers?.includes('opponent-source')) return undefined;
  // The want clauses leave out self wants by default; the one above still counts.
  return p.pairs.find((x) => wantClauseMatches(w, w.self ? withSelf(x.want) : x.want));
}

const selfClauses = new WeakMap<WantClause, WantClause>();

function withSelf(c: WantClause): WantClause {
  let out = selfClauses.get(c);
  if (!out) selfClauses.set(c, (out = { ...c, self: true }));
  return out;
}

const needCache = new WeakMap<CardRecord, WeakMap<object, WantNeed[]>>();

/**
 * A card's needs as its wants give them, every family read: each want at a
 * need strength, not met by the card itself, not the opponents' alone, that a
 * pair turns into resources. The alternatives of one trigger in one family
 * are one need ("whenever you cycle or discard a card"); every other want is
 * a need of its own. Empty for a card without the reading.
 */
export function wantNeeds(card: CardRecord, config: BulkBrewConfig): WantNeed[] {
  const c = compiled(config);
  if (!c || !cardIsRead(card)) return [];
  let byConfig = needCache.get(card);
  if (!byConfig) needCache.set(card, (byConfig = new WeakMap()));
  let out = byConfig.get(c.p);
  if (out) return out;
  out = [];
  const triggers = new Map<string, WantNeed>();
  const wants = cardWantsOf(card);
  const labels = cardLabelsOf(card);
  for (const w of wants) {
    const pair = wantPair(w, config);
    if (!pair || makesItsOwn(w, labels, wants)) continue;
    if (ownKindScales(card, w, wants, labels, config)) continue;
    // Ordinary play or the card itself gives the event; only the objects it names are asked of the deck.
    const eventGiven =
      wantIsOrdinary(w, config) ||
      ownSacrifice(w, wants) ||
      wantIsRider(card, w, wants, labels, config);
    const or = softAlternatives(w, config);
    pair.needs.forEach((t, slot) => {
      if (eventGiven && !t.includes('{object}')) return;
      let res = entryResources(w, t, pair.any, c);
      if (!res?.length) return;
      // A need that only scales: the event's own resource, or what else meets it.
      if (or.length && !t.includes('{object}'))
        res = [...res, ...or.filter((x) => !res!.includes(x))];
      const ref: NeedRef = {
        kind: 'need',
        place: PLACE[w.from] ?? (w.strength === 'scales' ? 'count' : 'selection'),
        anyOf: res,
        self: false,
        text: wantText(w),
      };
      if (typeof w.threshold === 'number' && w.threshold > 1) ref.count = w.threshold;
      // "Another", or a count the card is one of: its own copy does not meet it.
      if (w.object?.limits.includes('another') || (w.self && counts(w))) ref.other = true;
      if (w.granted) ref.granted = true;
      const need = { ability: w.ability, family: needFamilyOf(res[0]!, config) ?? '', ref };
      if (w.from !== 'trigger') {
        out!.push(need);
        return;
      }
      // One trigger's alternatives of a family meet it each alone.
      const key = `${w.ability}|${w.granted}|${slot}|${need.family}`;
      const had = triggers.get(key);
      if (had) {
        for (const r of res) if (!had.ref.anyOf.includes(r)) had.ref.anyOf.push(r);
        had.ref.text += `; or ${ref.text}`;
        return;
      }
      triggers.set(key, need);
      out!.push(need);
    });
  }
  byConfig.set(c.p, out);
  return out;
}

/** The family of each resource of a ref; a ref spanning two families belongs to the first. */
function refFamily(r: NeedRef, config: BulkBrewConfig): string | undefined {
  return needFamilyOf(r.anyOf[0] ?? '', config);
}

/**
 * The card needs the builder reads: the text reader's (`old`), with the need
 * refs of each family in `families` replaced by those its wants give, on a
 * card from a pack with the reading. A card the labeller did not read whole
 * keeps the text reader's needs of a family its wants give nothing of.
 * Bonuses, drawbacks, and "or pay" costs stay the text reader's.
 */
export function needsOnWants(
  card: CardRecord,
  old: CardNeeds,
  config: BulkBrewConfig,
  families: ReadonlySet<string>,
): CardNeeds {
  if (families.size === 0 || !cardIsRead(card) || !config.cardNeeds.wants) return old;
  const wanted = wantNeeds(card, config).filter((n) => families.has(n.family));
  const whole = cardReadWhole(card);
  const partly = !whole.effects || !whole.wants;
  const given = new Set(wanted.map((n) => n.family));
  // Families read from wants on this card: the fallback keeps the rest.
  const replaced = new Set([...families].filter((f) => !partly || given.has(f)));
  if (replaced.size === 0) return old;
  const drop = (r: NeedRef) =>
    r.kind === 'need' && r.orPay === undefined && replaced.has(refFamily(r, config) ?? '');
  const byAbility = new Map<number, NeedRef[]>();
  for (const n of wanted)
    if (replaced.has(n.family))
      byAbility.set(n.ability, [...(byAbility.get(n.ability) ?? []), n.ref]);
  const abilities: CardAbility[] = old.abilities.map((a, i) => {
    // A bullet carries its header's needs, as the text reader's does.
    const own = [
      ...(a.parent !== undefined ? (byAbility.get(a.parent) ?? []) : []),
      ...(byAbility.get(i) ?? []),
    ];
    const refs = [...a.refs.filter((r) => !drop(r)), ...own];
    const clauses = a.clauses.map((cl) => {
      const crefs = [...cl.refs.filter((r) => !drop(r)), ...own];
      return { ...cl, refs: crefs, kind: kindOf(crefs) };
    });
    return { ...a, refs, clauses, kind: kindOf(refs) };
  });
  return {
    ...old,
    abilities,
    kind: abilities.reduce<CardNeeds['kind']>(
      (k, a) => (SEVERITY[a.kind] > SEVERITY[k] ? a.kind : k),
      'unconditional',
    ),
  };
}

const SEVERITY = { unconditional: 0, bonus: 1, drawback: 2, need: 3 } as const;

function kindOf(refs: readonly NeedRef[]): CardNeeds['kind'] {
  let k: CardNeeds['kind'] = 'unconditional';
  for (const r of refs) if (SEVERITY[r.kind] > SEVERITY[k]) k = r.kind;
  return k;
}

// ---------------------------------------------------------------- supply

/** The resources a label's token is: its types, and its subtypes as tribes or subtypes. */
function tokenResources(l: ReadLabel, c: CompiledPairing): string[] {
  const t = l.token;
  if (!t) return [];
  const out = new Set<string>();
  for (const type of t.types) if (CARD_TYPES.has(type)) out.add(`type:${type}`);
  for (const s of t.subtypes) out.add(subtypeResource(s, c));
  if (t.types.includes('creature')) out.add('creatures');
  return [...out];
}

const supplyCache = new WeakMap<CardRecord, WeakMap<object, string[]>>();

/** What a card's labels supply by the pairing, every family read; empty for a card without the reading. */
export function labelSupplies(card: CardRecord, config: BulkBrewConfig): string[] {
  const c = compiled(config);
  if (!c || !cardIsRead(card)) return [];
  let byConfig = supplyCache.get(card);
  if (!byConfig) supplyCache.set(card, (byConfig = new WeakMap()));
  let out = byConfig.get(c.p);
  if (out) return out;
  const set = new Set<string>();
  for (const s of c.p.supply)
    for (const clause of s.labels) {
      if (s.resource !== '{token}') {
        if (labelClauseMatches(card, clause)) set.add(s.resource);
        continue;
      }
      for (const l of labelsMeeting(card, clause)) for (const r of tokenResources(l, c)) set.add(r);
    }
  out = [...set].sort();
  byConfig.set(c.p, out);
  return out;
}

/**
 * The supply the builder reads: the text reader's (`old`), with the resources
 * of each family in `families` given by the card's characteristics (`types`:
 * its types and what its keywords' reminder text makes) and its labels
 * instead, on a card from a pack with the reading. A card the labeller did
 * not read whole keeps the text reader's supply beside them.
 */
export function supplyOnWants(
  card: CardRecord,
  old: readonly string[],
  types: ReadonlySet<string>,
  config: BulkBrewConfig,
  families: ReadonlySet<string>,
): string[] {
  if (families.size === 0 || !cardIsRead(card) || !config.cardNeeds.wants) return [...old];
  const fam = (r: string) => needFamilyOf(r, config) ?? '';
  // An unread sentence may hold a supply, as roles read it.
  const partly = !cardReadWhole(card).effects;
  const set = new Set<string>();
  for (const r of old) if (partly || !families.has(fam(r))) set.add(r);
  // What the card is supplies its family whatever the text reader made of it.
  for (const r of types) if (families.has(fam(r))) set.add(r);
  for (const r of labelSupplies(card, config)) if (families.has(fam(r))) set.add(r);
  return [...set].sort();
}
