// Card score on the reading: what a card's abilities are worth, from the
// labeller's labels (what each ability does, with its amount, cost, speed,
// condition, scope, side, limits, and duration), plus its body, less its mana
// value and its drawbacks. Every number lives in config/card-score.json with
// the reason for it. The score is meant to order similar cards (two removal
// spells, two 3-drop creatures) and only that: its scale across roles means
// nothing. It has two views of the same parts: the body view for a creature
// slot, the role view (the body a tapering bonus) for a role. The builder
// reads it only when its switch in the config is on, and then only to order
// cards within a slot (peerStrengths; docs/guides/card-strength.md).

import { isCreature, isLand, manaCostsOf } from './matchers.ts';
import {
  effectStructure,
  type EffectAbilityStructure,
  type StructureConfig,
} from './labeller/structure.ts';
import { cardLabelsOf, cardReadWhole, cardWantsOf, type ReadLabel } from './reading.ts';
import { coloredPips } from './strength.ts';
import type { CardRecord } from './types.ts';

/** A number with the reason it has that value. */
export interface Reasoned {
  value: number;
  why: string;
}

/** How a label's amount scales its value. */
export type AmountRule = 'kill' | 'per' | 'cards' | 'stats' | 'token' | 'counters';

export interface LabelValue {
  /** Its value for one use on one object, once, with no amount. */
  value: number;
  /** The value by the label's kind, where the kind decides it. */
  kinds?: Record<string, number>;
  /** How the amount scales it; absent: the amount does not matter. */
  amount?: AmountRule;
  /** The kinds the amount rule applies to; absent: every kind. */
  amountKinds?: string[];
  /** What it can act on, by object kind, in place of the shared `objects` table. */
  objects?: Record<string, number>;
  /** The largest amount counted. */
  cap?: number;
  /** Whose side it should act on to help you: a gain aims at yours, a harm at the opponents'. */
  aim: 'yours' | 'opponents';
  /** Its value already means "while the card stays" (mana that lasts), so repeating adds nothing. */
  lasting?: boolean;
  /** A temporary one (until end of turn) is worth `temporary` of a lasting one. */
  temporary?: boolean;
  /** Scope does not scale it (a sweeper is already every creature; "each opponent" is one opponent). */
  unscoped?: boolean;
  /** On both sides, its value is this share (a symmetric effect); absent: the modifier for its aim. */
  both?: number;
  why: string;
}

export interface LimitRule {
  /** A regular expression over one limit ("color:R", "power>=4"). */
  pattern: string;
  factor: number;
  why: string;
}

export const SCORE_MODIFIERS = [
  'repeatActivated',
  'repeatTriggered',
  'perActivationMana',
  'onceMana',
  'minCostShare',
  'condition',
  'choice',
  'instant',
  'several',
  'all',
  'gift',
  'selfHarm',
  'bothGain',
  'bothHarm',
  'needsCreature',
  'needsCombat',
  'temporary',
  'aura',
  'equipment',
  'anyTarget',
  'spentCard',
  'limitFloor',
] as const;
export type ScoreModifier = (typeof SCORE_MODIFIERS)[number];

export const COST_PART_FACTORS = [
  'other',
  'sacrifice',
  'discard',
  'discard-self',
  'life',
  'exile',
  'tap-other',
  'return',
  'counters',
] as const;

export interface CardScoreConfig {
  version: string;
  /** Points per point of power and of toughness, the same for a body and a token. */
  body: { power: number; toughness: number; vehicle: number; why: string };
  /** Points a card loses per mana value; an X in the cost counts as `amounts.x` more. */
  manaValue: { creature: number; noncreature: number; exponent: number; why: string };
  pips: Reasoned;
  /** A creature's own keywords that no label carries; `powerScaled` ones grow with its power. */
  keywords: {
    values: Record<string, number>;
    powerScaled: string[];
    powerRef: number;
    why: string;
  };
  /** Amounts the text leaves open: an X outside the mana cost, and one that varies with the game. */
  amounts: { x: number; varies: number; why: string };
  /**
   * An X in the mana cost: X is what `mana` total mana pays (at least 1); an X
   * that only sets a threshold costs at most `threshold`; `flex` points for
   * casting it small early or big late.
   */
  x: { mana: number; threshold: number; flex: number; why: string };
  /** The role view: the body and its keywords count as a bonus tapering toward `bodyCap`; a creature pays `creatureMana` a mana. */
  views: { bodyCap: number; creatureMana: number; why: string };
  /** Effects one ability offers as alternatives, where only the best counts: these keywords, and grants after `pattern`. */
  choices: { keywords: string[]; pattern: string; why: string };
  /** Text the labeller did not read: per ability, `share` of a read ability's mean worth on cards of its kind and rarity. */
  unread: {
    values: Record<UnreadKind, Record<UnreadRarity, number>>;
    share: number;
    why: string;
  };
  /**
   * The builder's switch: when on (and the pack carries the reading), the
   * builder's choices within a slot read the score's order instead of
   * strength's. Off until the eval and the panel back it.
   */
  builder: { withinSlot: boolean; why: string };
  /** Share of common and uncommon creatures that N damage (or -N/-N) kills, by N from 0. */
  killShare: { byAmount: number[]; why: string };
  labels: Record<string, LabelValue>;
  modifiers: Record<ScoreModifier, Reasoned>;
  /** Each additional cost part scales the ability by its factor. */
  costParts: Record<(typeof COST_PART_FACTORS)[number], number> & { why: string };
  /** What a spell's additional cost to cast takes off, by cost part (a sacrifice per permanent). */
  spellCosts: { values: Record<string, number>; why: string };
  /** A repeatable trigger's worth by its event, in place of `modifiers.repeatTriggered`: the first match counts. */
  triggers: LimitRule[];
  /** Narrow targets: the first rule each limit matches scales the label; a limit no rule matches uses `otherLimit`. */
  limits: LimitRule[];
  otherLimit: Reasoned;
  /** What an answer can hit: the best of its objects scales it. */
  objects: { values: Record<string, number>; why: string };
  /** Modal abilities: the best k modes count whole, the rest at this share. */
  modes: Reasoned;
  landFace: Reasoned;
  planeswalker: Reasoned;
}

export type UnreadKind = 'creature' | 'noncreature';
export type UnreadRarity = 'common' | 'uncommon' | 'rare';
export const UNREAD_KINDS: readonly UnreadKind[] = ['creature', 'noncreature'];
export const UNREAD_RARITIES: readonly UnreadRarity[] = ['common', 'uncommon', 'rare'];

/** What a part is: the role view tapers the body and keeps effects and costs whole. */
export type PartKind = 'effect' | 'body' | 'cost';

export interface ScorePart {
  /** A name a person can read: "removal (destroy)", "body 2/2", "mana value 3". */
  name: string;
  value: number;
  kind: PartKind;
}

export interface CardScore {
  /** The body view, every part whole: how a creature slot compares cards. */
  score: number;
  /** The role view: effects and costs whole, the body a tapering bonus: how a role compares cards. */
  role: number;
  parts: ScorePart[];
}

/** Which view a builder decision reads. */
export type ScoreView = 'role' | 'body';

/** Cost parts that spend the card itself: the ability can be used once per casting, whatever the reading says. */
const SELF_SPENT = new Set(['sacrifice-self', 'exile-self', 'return-self', 'discard-self']);

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const TWO_PERMANENT_FACES = new Set(['transform', 'modal_dfc', 'flip', 'meld']);

/** A printed stat, or undefined for a star. */
function stat(v: string | undefined): number | undefined {
  return v !== undefined && /^-?\d+$/.test(v) ? Number.parseInt(v, 10) : undefined;
}

/** How many X the first mana cost holds ({X}{X} is two). */
function xCount(card: CardRecord): number {
  return (manaCostsOf(card)[0] ?? '').match(/\{X\}/g)?.length ?? 0;
}

/** The X a deck usually pays for a card with X in its mana cost; undefined without one. */
export function xPaid(card: CardRecord, cfg: CardScoreConfig): number | undefined {
  const n = xCount(card);
  return n ? Math.max(1, Math.floor((cfg.x.mana - card.mv) / n)) : undefined;
}

function amountOf(l: ReadLabel, cfg: CardScoreConfig, x: number | undefined): number {
  const v = l.amount?.value;
  if (typeof v === 'number') return v;
  if (v === 'X') return x ?? cfg.amounts.x;
  if (l.amount?.varies) return cfg.amounts.varies;
  return 1;
}

/** Whether a label's amount or token count is the X of the mana cost. */
const namesX = (l: ReadLabel) =>
  l.amount?.value === 'X' || l.token?.count?.value === 'X' || /X/.test(l.stats ?? '');

/** "+3/+3" as power and toughness; "-1/-0" counts as nothing gained; X is the X paid, or 2. */
function statsOf(s: string | undefined, x: number | undefined): [number, number] {
  const m = /^([+-]?\d+|[+-]?X)\/([+-]?\d+|[+-]?X)$/.exec(s ?? '');
  if (!m) return [1, 1];
  const n = (t: string) => (/X/.test(t) ? (x ?? 2) : Number.parseInt(t, 10));
  return [Math.max(0, n(m[1]!)), Math.max(0, n(m[2]!))];
}

/** What one creature token is worth: its body and keywords. */
function tokenWorth(l: ReadLabel, cfg: CardScoreConfig): number {
  const t = l.token;
  if (!t?.types.includes('creature')) return 0;
  const p = stat(t.power) ?? cfg.amounts.varies;
  const h = stat(t.toughness) ?? cfg.amounts.varies;
  let kw = 0;
  for (const k of t.keywords ?? []) kw += keywordValue(capitalize(k), p, cfg);
  return Math.max(0, cfg.body.power * p + cfg.body.toughness * h + kw);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function keywordValue(k: string, power: number, cfg: CardScoreConfig): number {
  const v = cfg.keywords.values[k];
  if (v === undefined) return 0;
  if (!cfg.keywords.powerScaled.includes(k)) return v;
  return v * clamp(power / cfg.keywords.powerRef, 0.25, 2);
}

function limitFactor(
  limits: readonly string[],
  rules: { re: RegExp; factor: number }[],
  cfg: CardScoreConfig,
) {
  let f = 1;
  for (const lim of limits) {
    const r = rules.find((x) => x.re.test(lim));
    f *= r ? r.factor : cfg.otherLimit.value;
  }
  return Math.max(cfg.modifiers.limitFloor.value, f);
}

/**
 * How narrow a triggered ability's event is: the limits on what its trigger
 * watches for ("a Treefolk spell", "creatures with counters"), by the same
 * rules as a target's limits. A color the card has itself is no limit: the
 * deck plays that color.
 */
function triggerNarrowing(card: CardRecord, ability: number, cfg: CardScoreConfig): number {
  const limits = cardWantsOf(card)
    .filter((w) => w.ability === ability && w.place === 'trigger' && !w.self)
    .flatMap((w) => w.object?.limits ?? [])
    .filter((lim) => !(lim.startsWith('color:') && card.colors.includes(lim.slice(6) as never)));
  return limits.length ? limitFactor(limits, limitRules(cfg), cfg) : 1;
}

const CONDITION_PLACES = new Set(['activation-condition', 'effect-condition', 'intervening-if']);

/**
 * Whether the reading's wants put a condition on the ability that the label
 * does not carry ("Activate only if three or more cards left your graveyard"):
 * a want at a condition's place that the ability needs and the card does not
 * meet by itself.
 */
function wantsCondition(card: CardRecord, ability: number): boolean {
  return cardWantsOf(card).some(
    (w) =>
      w.ability === ability &&
      w.strength === 'needs' &&
      !w.self &&
      !w.madeBy?.length &&
      w.place !== undefined &&
      CONDITION_PLACES.has(w.place),
  );
}

const compiled = new WeakMap<CardScoreConfig, { re: RegExp; factor: number }[]>();
function limitRules(cfg: CardScoreConfig) {
  let r = compiled.get(cfg);
  if (!r) {
    r = cfg.limits.map((x) => ({ re: new RegExp(x.pattern), factor: x.factor }));
    compiled.set(cfg, r);
  }
  return r;
}

/** What a repeatable triggered ability is worth, by its trigger: the first rule that matches its event. */
function triggerFactor(a: EffectAbilityStructure | undefined, cfg: CardScoreConfig): number {
  const event = a?.trigger?.normalized;
  if (event !== undefined) {
    const r = triggerRules(cfg).find((x) => x.re.test(event));
    if (r) return r.factor;
  }
  return cfg.modifiers.repeatTriggered.value;
}

const compiledTriggers = new WeakMap<CardScoreConfig, { re: RegExp; factor: number }[]>();
function triggerRules(cfg: CardScoreConfig) {
  let r = compiledTriggers.get(cfg);
  if (!r) {
    r = cfg.triggers.map((x) => ({ re: new RegExp(x.pattern, 'i'), factor: x.factor }));
    compiledTriggers.set(cfg, r);
  }
  return r;
}

/** One label's value on its card, before what the other labels of its ability change. */
export function labelValue(
  card: CardRecord,
  l: ReadLabel,
  cfg: CardScoreConfig,
  ability?: EffectAbilityStructure,
): number {
  // Mana a trigger adds (when it attacks) is a burst each time, not mana every turn.
  const burst =
    l.label === 'ramp' &&
    l.kind === 'mana' &&
    ability?.shape === 'triggered' &&
    !/^the beginning of\b/i.test(ability.trigger?.normalized ?? '');
  const lv = cfg.labels[burst ? 'ritual' : l.label];
  if (!lv) return 0;
  const m = (k: ScoreModifier) => cfg.modifiers[k].value;
  let v = (l.kind !== undefined ? lv.kinds?.[l.kind] : undefined) ?? lv.value;
  const x = xPaid(card, cfg);
  const n = amountOf(l, cfg, x);
  const rule = lv.amountKinds && !lv.amountKinds.includes(l.kind ?? '') ? undefined : lv.amount;
  switch (rule) {
    case 'kill': {
      const s = cfg.killShare.byAmount;
      v *= s[clamp(Math.round(n), 0, s.length - 1)]!;
      break;
    }
    case 'per':
      v *= Math.min(n, lv.cap ?? n);
      break;
    case 'cards': {
      const c = l.cards ?? { gained: n, spent: 0 };
      // "Draws X cards": the reading's count stands in for X; the X paid replaces it.
      const gained = x !== undefined && l.amount?.value === 'X' && c.gained > 0 ? x : c.gained;
      v *= Math.min(gained, lv.cap ?? gained) - m('spentCard') * c.spent;
      break;
    }
    case 'stats': {
      const [p, t] = statsOf(l.stats, x);
      v *= cfg.body.power * p + cfg.body.toughness * t;
      break;
    }
    case 'token': {
      const c = l.token?.count;
      const count =
        c === undefined
          ? n
          : typeof c.value === 'number'
            ? c.value
            : c.value === 'X' && x !== undefined
              ? x
              : c.varies || c.value === 'X'
                ? cfg.amounts.varies
                : n;
      const body = tokenWorth(l, cfg);
      v = (body > 0 ? body : v) * Math.min(count, lv.cap ?? count);
      break;
    }
    case 'counters':
      v *= Math.min(n, lv.cap ?? n) * (cfg.body.power + cfg.body.toughness);
      break;
  }

  // Whose side: a gain given to the opponents, or a harm to your own, turns against you.
  if (l.side === 'both') v *= lv.both ?? (lv.aim === 'yours' ? m('bothGain') : m('bothHarm'));
  else if (l.side !== lv.aim) v *= lv.aim === 'yours' ? m('gift') : m('selfHarm');

  if (!lv.unscoped && l.scope !== 'one') v *= l.scope === 'all' ? m('all') : m('several');
  if (lv.aim === 'opponents' && l.side !== 'yours') {
    const table = lv.objects ?? cfg.objects.values;
    const objs = (l.object ?? []).map((o) => table[o]).filter((x) => x !== undefined);
    if (objs.length) v *= Math.max(...objs);
  }
  // A limit naming X ("mana value X or less") is the caster's to meet: X is paid to fit the target.
  const limits = x !== undefined ? l.limits.filter((lim) => !/X/.test(lim)) : l.limits;
  if (limits.length) v *= limitFactor(limits, limitRules(cfg), cfg);
  if (l.condition || wantsCondition(card, l.ability)) v *= m('condition');
  if (l.choice) v *= m('choice');
  if (l.needs?.includes('combat')) v *= m('needsCombat');
  else if (l.needs?.some((x) => x === 'creature-you-control' || x === 'self'))
    v *= m('needsCreature');
  if (lv.temporary && l.duration === 'end-of-turn') v *= m('temporary');

  const activated = (l.cost ?? []).some((c) => c !== 'sacrifice-self');
  const lasting = lv.lasting || (l.duration === 'while' && !activated);
  // A cost that spends the card itself (sacrifice, exile, or return it) can be paid once.
  const repeatable = l.repeatable && !(l.cost ?? []).some((c) => SELF_SPENT.has(c));
  const manaShare = (per: number) => Math.max(m('minCostShare'), 1 - per * (l.costMana ?? 0));
  if (repeatable && !lasting) {
    v *= activated
      ? m('repeatActivated') * manaShare(m('perActivationMana'))
      : triggerFactor(ability, cfg);
  } else if (l.costMana) v *= manaShare(m('onceMana'));
  // A narrow trigger fires less often, whether what it does lasts or not.
  if (ability?.shape === 'triggered') v *= triggerNarrowing(card, l.ability, cfg);
  for (const c of l.cost ?? []) {
    const f = (cfg.costParts as Record<string, number>)[c];
    if (f !== undefined) v *= f;
  }
  if (l.speed === 'instant' && !repeatable && !lasting) v *= m('instant');

  // An Aura goes with its creature (two cards for one). Equipment stays but costs to
  // move, and whatever it gives works only through a creature of yours that carries it.
  const onCreature = lv.aim === 'yours' && l.object?.includes('creature');
  if (/\bEquipment\b/.test(card.typeLine)) v *= m('equipment') * m('needsCreature');
  else if (onCreature && /\bAura\b/.test(card.typeLine)) v *= m('aura');
  return v;
}

const MODE_COUNT: [RegExp, number][] = [
  [/\bchoose one or both\b/i, 2],
  [/\bchoose (one or more|any number)\b/i, 99],
  [/\bchoose three\b/i, 3],
  [/\bchoose two\b/i, 2],
];

function partName(l: ReadLabel): string {
  const name = l.label.replace(/-/g, ' ');
  return l.kind ? `${name} (${l.kind.replace(/-/g, ' ')})` : name;
}

/** The card's score and the named parts it adds up from. Lands are not scored. */
export function cardScore(
  card: CardRecord,
  cfg: CardScoreConfig,
  structure: StructureConfig,
): CardScore {
  return scoreWith(card, cardLabelsOf(card), cfg, effectStructure(card, structure).abilities);
}

/** The score from the given labels and the abilities they index, for a card whose reading is at hand. */
export function scoreWith(
  card: CardRecord,
  labels: readonly ReadLabel[],
  cfg: CardScoreConfig,
  abilities: readonly EffectAbilityStructure[],
): CardScore {
  type Parts = Map<string, { value: number; kind: PartKind }>;
  const parts: Parts = new Map();
  const addTo = (to: Parts, name: string, value: number, kind: PartKind = 'effect') => {
    if (Math.abs(value) >= 0.005) to.set(name, { value: (to.get(name)?.value ?? 0) + value, kind });
  };
  const add = (name: string, value: number, kind: PartKind = 'effect') =>
    addTo(parts, name, value, kind);
  // A split card, or a two-faced card with two spells, is cast as one face: each face is an option.
  const faces = facesToChoose(card);
  const byFace: Parts[] = faces.map(() => new Map());
  const addAt = (a: number, name: string, value: number, kind?: PartKind) =>
    addTo(faces.length ? (byFace[abilities[a]?.face ?? 0] ?? parts) : parts, name, value, kind);
  if (isLand(card) && card.layout !== 'modal_dfc') return { score: 0, role: 0, parts: [] };

  const p = stat(card.power);
  const t = stat(card.toughness);
  const vehicle = /\bVehicle\b/.test(card.typeLine);
  if ((isCreature(card) || vehicle) && (card.power !== undefined || card.toughness !== undefined)) {
    const pw = p ?? cfg.amounts.varies;
    const tw = t ?? cfg.amounts.varies;
    const body = (cfg.body.power * pw + cfg.body.toughness * tw) * (vehicle ? cfg.body.vehicle : 1);
    add(`body ${card.power}/${card.toughness}`, body, 'body');
    const front =
      TWO_PERMANENT_FACES.has(card.layout) && card.faces?.length
        ? (card.faces[0]!.text ?? '').toLowerCase()
        : undefined;
    let kw = 0;
    const names: string[] = [];
    for (const k of card.keywords) {
      if (front !== undefined && !front.includes(k.toLowerCase())) continue;
      const v = keywordValue(k, pw, cfg);
      if (v) names.push(k.toLowerCase());
      kw += v;
    }
    if (names.length) add(`keywords (${names.join(', ')})`, kw, 'body');
  } else if (card.keywords.includes('Flash') && !card.types.includes('instant')) {
    add('keywords (flash)', cfg.keywords.values['Flash'] ?? 0);
  }

  // Labels by ability, so the labels that describe one effect are not counted twice.
  const byAbility = new Map<number, ReadLabel[]>();
  for (const l of labels) {
    const list = byAbility.get(l.ability) ?? [];
    list.push(l);
    byAbility.set(l.ability, list);
  }
  const best = new Map<string, number>();
  const frontKeys = new Set(labels.filter((l) => !l.face).map(labelKey));
  const abilityValue = new Map<number, { name: string; value: number; kind?: PartKind }[]>();
  const choiceRe = choiceRules(cfg);
  for (const [a, ls] of [...byAbility].sort((x, y) => x[0] - y[0])) {
    const ab = abilities[a];
    const drain = ls.some((l) => l.label === 'drain');
    const answers = ls.some((l) => l.label === 'removal' || l.label === 'sweeper');
    const upgrade = ab?.sentences.some((x) => /\binstead\b/i.test(x.normalized)) ?? false;
    if (ab?.shape === 'additionalCost') {
      // An additional cost to cast the spell is its price, not an effect.
      const codes = new Set(ls.flatMap((l) => l.cost ?? []));
      const several = ls.some((l) => l.scope !== 'one');
      let v = 0;
      for (const c of codes)
        v += (cfg.spellCosts.values[c] ?? 0) * (c === 'sacrifice' && several ? 2 : 1);
      for (const l of ls) if (l.label === 'minus-counters') v += labelValue(card, l, cfg, ab);
      abilityValue.set(a, [{ name: 'additional cost', value: v, kind: 'cost' }]);
      continue;
    }
    const out: { name: string; value: number; label: ReadLabel }[] = [];
    for (const l of ls) {
      // The back face of a permanent that transforms repeats much of its front: count that once.
      const back = (l.face ?? 0) > 0 && !faces.length && TWO_PERMANENT_FACES.has(card.layout);
      if (back && frontKeys.has(labelKey(l))) continue;
      // A creature's own lifelink is its keyword, valued with the body.
      if (l.label === 'lifegain' && l.kind === 'lifelink' && l.object?.includes('self')) continue;
      // A drain's life gained and lost are the drain itself.
      if (drain && (l.label === 'lifegain' || l.label === 'player-damage') && l.side !== 'yours')
        continue;
      let v = labelValue(card, l, cfg, ab);
      // Damage to any target is one shot: at a creature it is the removal, at a player a small extra.
      if (answers && l.label === 'player-damage') v *= cfg.modifiers.anyTarget.value;
      // "... instead": a better version of an effect already counted adds only what it gains.
      const key = `${l.label}/${l.kind ?? ''}`;
      if (upgrade && best.has(key)) v = Math.max(0, v - best.get(key)!);
      else best.set(key, Math.max(best.get(key) ?? 0, v));
      out.push({ name: partName(l), value: v, label: l });
    }
    // Alternatives inside one ability count once, at the best of them.
    const keepBest = (alt: (l: ReadLabel) => boolean) => {
      const alts = out.filter((x) => alt(x.label));
      const top = alts.reduce((m, x) => (x.value > m.value ? x : m), alts[0]!);
      for (const x of alts) if (x !== top) x.value = 0;
    };
    // One effect read twice: a token copy as a token maker and a copy; a search as a card and a tutor.
    for (const [one, two] of SAME_EFFECT)
      if (out.some((x) => one(x.label)) && out.some((x) => two(x.label)))
        keepBest((l) => one(l) || two(l));
    // A keyword that offers a choice (fabricate: a counter or a Servo) gives one of its effects.
    if (ab?.keywords?.some((k) => choiceRe.keywords.test(k.normalized))) keepBest(() => true);
    // "Your choice of flying or lifelink": one of the keywords granted.
    if (ab?.sentences.some((s) => choiceRe.pattern.test(s.normalized))) keepBest(isGrant);
    // A die's row happens as often as its numbers come up.
    const share = ab ? dieShare(abilities, a) : 1;
    abilityValue.set(
      a,
      out.filter((x) => x.value !== 0).map((x) => ({ name: x.name, value: x.value * share })),
    );
  }

  // Modes of one choice: the k best count whole, the rest at the modes share.
  const modal = new Set<number>();
  const headers = new Map<number, number[]>();
  abilities.forEach((ab, i) => {
    if (ab.parent === undefined) return;
    headers.set(ab.parent, [...(headers.get(ab.parent) ?? []), i]);
  });
  for (const [h, modes] of headers) {
    const choice = abilities[h]?.choice?.normalized ?? abilities[h]?.text ?? '';
    const k = MODE_COUNT.find(([re]) => re.test(choice))?.[1] ?? 1;
    const ranked = modes
      .map((a) => ({ a, total: (abilityValue.get(a) ?? []).reduce((s, x) => s + x.value, 0) }))
      .sort((x, y) => y.total - x.total);
    ranked.forEach(({ a }, i) => {
      modal.add(a);
      const share = i < k ? 1 : cfg.modes.value;
      for (const x of abilityValue.get(a) ?? []) addAt(a, x.name, x.value * share, x.kind);
    });
  }
  for (const [a, vs] of abilityValue)
    if (!modal.has(a)) for (const x of vs) addAt(a, x.name, x.value, x.kind);

  if (card.types.includes('planeswalker')) add('planeswalker', cfg.planeswalker.value);
  if (card.layout === 'modal_dfc' && card.faces?.some((f) => /\bLand\b/.test(f.typeLine)))
    add('land back face', cfg.landFace.value);
  const unread = unreadCount(card, labels, abilities);
  if (unread) add('text the labeller did not read', unread * unreadAllowance(card, cfg));

  // X is paid as a deck usually pays it; an X that only sets a threshold, only up to it.
  const xs = xPaid(card, cfg);
  const xMana =
    xs === undefined
      ? 0
      : xCount(card) * (labels.some(namesX) ? xs : Math.min(xs, cfg.x.threshold));
  if (xs !== undefined) add('X (cast small or big)', cfg.x.flex);
  const creature = isCreature(card);
  const perMv = creature ? cfg.manaValue.creature : cfg.manaValue.noncreature;
  let mv = card.mv;
  if (faces.length) {
    // The face worth most for its mana counts whole, the other as a mode not chosen.
    const net = byFace.map(
      (ps, f) =>
        [...ps.values()].reduce((t, x) => t + x.value, 0) -
        perMv * Math.pow(faces[f]!, cfg.manaValue.exponent),
    );
    const top = net[1]! > net[0]! ? 1 : 0;
    mv = faces[top]!;
    byFace.forEach((ps, f) => {
      for (const [name, x] of ps) add(name, x.value * (f === top ? 1 : cfg.modes.value), x.kind);
    });
  }
  const mana = Math.pow(mv + xMana, cfg.manaValue.exponent);
  const manaName = `mana value ${mv}${xMana ? ` plus X ${xMana}` : ''}`;
  add(manaName, -perMv * mana, 'cost');
  add('colored pips', -cfg.pips.value * Math.max(0, coloredPips(card) - 1), 'cost');

  const list = [...parts].map(([name, x]) => ({ name, value: round2(x.value), kind: x.kind }));
  const sum = (kind: PartKind) =>
    list.filter((x) => x.kind === kind).reduce((s, x) => s + x.value, 0);
  // The role view: a creature's mana buys its effect and a body that matters less the bigger it is.
  const body = sum('body');
  const cap = cfg.views.bodyCap;
  const bonus = body > 0 ? cap * (1 - Math.exp(-body / cap)) : body;
  const roleMana = creature ? (cfg.manaValue.creature - cfg.views.creatureMana) * mana : 0;
  return {
    score: round2(list.reduce((s, x) => s + x.value, 0)),
    role: round2(sum('effect') + sum('cost') + roleMana + bonus),
    parts: list,
  };
}

/** The view of a score a builder decision reads. */
export function scoreView(s: CardScore, view: ScoreView): number {
  return view === 'role' ? s.role : s.score;
}

const labelKey = (l: ReadLabel) => `${l.label}/${l.kind ?? ''}`;

/** Whether the builder's choices within a slot read the score: its switch on and the pack read. */
export function scoreChoosesWithinSlot(cfg: CardScoreConfig | undefined, read: boolean): boolean {
  return read && cfg?.builder?.withinSlot === true;
}

/**
 * A card the builder ranks among its peers: each group names the cards that
 * compete for one kind of pick in one curve slot and card kind (a role's
 * cards, a theme side's, a slot's), with the view that pick reads.
 */
export interface PeerCard {
  id: string;
  card: CardRecord;
  strength: number;
  groups: readonly { key: string; view: ScoreView }[];
}

/**
 * Per group, each member's strength reassigned in the score's order: the
 * best-scoring member takes the group's highest strength, and so on. The
 * group's own values stay, so a choice among peers follows the score while a
 * choice across groups (a dearer slot against a cheaper one) weighs what it
 * did. Keyed by group, then card id.
 */
export function peerStrengths(
  peers: readonly PeerCard[],
  cfg: CardScoreConfig,
  structure: StructureConfig,
): Map<string, Map<string, number>> {
  const scores = new Map<string, CardScore>();
  const scoreOf = (x: PeerCard) => {
    let s = scores.get(x.id);
    if (!s) scores.set(x.id, (s = cardScore(x.card, cfg, structure)));
    return s;
  };
  const groups = new Map<string, { view: ScoreView; members: PeerCard[] }>();
  for (const x of peers)
    for (const { key, view } of x.groups) {
      const g = groups.get(key) ?? { view, members: [] };
      g.members.push(x);
      groups.set(key, g);
    }
  const out = new Map<string, Map<string, number>>();
  for (const [key, { view, members }] of groups) {
    const values = members.map((x) => x.strength).sort((a, b) => b - a);
    const at = (x: PeerCard) => scoreView(scoreOf(x), view);
    const order = [...members].sort(
      (a, b) => at(b) - at(a) || b.strength - a.strength || (a.id < b.id ? -1 : 1),
    );
    out.set(key, new Map(order.map((x, i) => [x.id, values[i]!])));
  }
  return out;
}

/** A mana cost's mana value: numbers count as printed, X as nothing, every other symbol as one ({2/W} as two). */
export function costMv(cost: string): number {
  let mv = 0;
  for (const [, sym] of cost.matchAll(/\{([^}]+)\}/g)) {
    const n = /^(\d+)(?:\/.*)?$/.exec(sym!);
    mv += n ? Number(n[1]) : /^[XYZ]$/.test(sym!) ? 0 : 1;
  }
  return mv;
}

/**
 * The mana values of the faces a card is cast as one of: a split card's
 * halves, or both faces of a two-faced card whose faces are both spells.
 * Empty for every other card.
 */
function facesToChoose(card: CardRecord): number[] {
  const f = card.faces ?? [];
  if (f.length < 2) return [];
  const choose =
    card.layout === 'split' ||
    (card.layout === 'modal_dfc' && !f.some((x) => /\bLand\b/.test(x.typeLine)));
  return choose ? f.map((x) => costMv(x.manaCost ?? '')) : [];
}

/** Pairs of labels that read one effect twice when one ability has both. */
const SAME_EFFECT: [(l: ReadLabel) => boolean, (l: ReadLabel) => boolean][] = [
  [
    (l) => l.label === 'token-maker' && l.kind === 'copy',
    (l) => l.label === 'copy' && l.kind === 'token',
  ],
  [
    (l) => l.label === 'tutor',
    (l) => (l.label === 'card-advantage' || l.label === 'card-flow') && l.kind === 'search',
  ],
];
/** A label that grants a keyword, the options of "your choice of". */
const isGrant = (l: ReadLabel) =>
  l.label === 'evasion-grant' || l.kind === 'keyword' || l.kind === 'lifelink';

const compiledChoices = new WeakMap<CardScoreConfig, { keywords: RegExp; pattern: RegExp }>();
function choiceRules(cfg: CardScoreConfig) {
  let r = compiledChoices.get(cfg);
  if (!r) {
    const words = cfg.choices.keywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    r = {
      keywords: new RegExp(`^(?:${words.join('|') || '(?!)'})\\b`, 'i'),
      pattern: new RegExp(cfg.choices.pattern, 'i'),
    };
    compiledChoices.set(cfg, r);
  }
  return r;
}

const DIE_ROW = /^(\d+)(?:\s*[—–-]\s*(\d+))?\s*\|/;

/**
 * A die-roll row ("10—19 | Draw two cards") happens as often as its numbers
 * come up: its width over the die's faces, the die read from the ability
 * before the rows ("roll a d20") or, failing that, the rows' highest number.
 */
function dieShare(abilities: readonly EffectAbilityStructure[], a: number): number {
  const row = DIE_ROW.exec(abilities[a]!.text);
  if (!row) return 1;
  let first = a;
  while (first > 0 && DIE_ROW.test(abilities[first - 1]!.text)) first--;
  const die = /\broll (?:a|one) d(\d+)\b/i.exec(abilities[first - 1]?.text ?? '');
  let faces = die ? Number(die[1]) : 0;
  if (!faces)
    for (let i = first; i < abilities.length && DIE_ROW.test(abilities[i]!.text); i++) {
      const m = DIE_ROW.exec(abilities[i]!.text)!;
      faces = Math.max(faces, Number(m[2] ?? m[1]));
    }
  const lo = Number(row[1]);
  const hi = Number(row[2] ?? row[1]);
  return faces > 0 ? clamp((hi - lo + 1) / faces, 0, 1) : 1;
}

/**
 * Abilities the labeller did not read, on a card it did not read whole: each
 * with a label it read only in part, and each with no label that a keyword
 * line or an additional cost does not explain; the modes of one choice count
 * once. At least one, since the card says some text went unread.
 */
export function unreadCount(
  card: CardRecord,
  labels: readonly ReadLabel[],
  abilities: readonly EffectAbilityStructure[],
): number {
  if (cardReadWhole(card).effects) return 0;
  const labelled = new Set(labels.map((l) => l.ability));
  const partial = new Set(labels.filter((l) => l.partial).map((l) => l.ability));
  const choices = new Set<number>();
  let n = 0;
  abilities.forEach((ab, i) => {
    if (ab.shape === 'keyword' || ab.shape === 'additionalCost' || ab.shape === 'modal') return;
    if (labelled.has(i) && !partial.has(i)) return;
    if (ab.parent !== undefined) {
      if (choices.has(ab.parent)) return;
      choices.add(ab.parent);
    }
    n += partial.has(i) ? 0.5 : 1;
  });
  return Math.max(0.5, n);
}

/** What one unread ability is allowed: `share` of a read ability's mean worth for the card's kind and rarity. */
export function unreadAllowance(card: CardRecord, cfg: CardScoreConfig): number {
  const kind: UnreadKind = isCreature(card) ? 'creature' : 'noncreature';
  const rarity: UnreadRarity =
    card.rarity === 'common' || card.rarity === 'uncommon' ? card.rarity : 'rare';
  return cfg.unread.share * cfg.unread.values[kind][rarity];
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const AMOUNT_RULES = new Set(['kill', 'per', 'cards', 'stats', 'token', 'counters']);

/** Problems with the card score config: every number present and every reason given. */
export function checkCardScore(c: CardScoreConfig): string[] {
  const out: string[] = [];
  const why = (where: string, o: { why?: unknown } | undefined) => {
    if (typeof o?.why !== 'string' || !o.why) out.push(`${where}: give a why`);
  };
  const nums = (where: string, o: Record<string, unknown> | undefined, keys: string[]) => {
    for (const k of keys) if (!isNum(o?.[k])) out.push(`${where}.${k}: must be a number`);
    why(where, o);
  };
  if (typeof c.version !== 'string' || !c.version) out.push('version must be a non-empty string');
  nums('body', c.body, ['power', 'toughness', 'vehicle']);
  nums('manaValue', c.manaValue, ['creature', 'noncreature', 'exponent']);
  nums('amounts', c.amounts, ['x', 'varies']);
  nums('x', c.x, ['mana', 'threshold', 'flex']);
  if (typeof c.builder?.withinSlot !== 'boolean')
    out.push('builder.withinSlot: must be true or false');
  why('builder', c.builder);
  nums('views', c.views, ['bodyCap', 'creatureMana']);
  if (isNum(c.views?.bodyCap) && c.views.bodyCap <= 0) out.push('views.bodyCap: must be above 0');
  why('choices', c.choices);
  if (
    !Array.isArray(c.choices?.keywords) ||
    !c.choices.keywords.every((k) => typeof k === 'string')
  )
    out.push('choices.keywords: must be a list of keywords');
  try {
    new RegExp(c.choices?.pattern ?? '');
  } catch {
    out.push('choices.pattern: not a regular expression');
  }
  nums('unread', c.unread, ['share']);
  for (const k of UNREAD_KINDS)
    for (const r of UNREAD_RARITIES)
      if (!isNum(c.unread?.values?.[k]?.[r])) out.push(`unread.values.${k}.${r}: must be a number`);
  for (const k of ['pips', 'otherLimit', 'modes', 'landFace', 'planeswalker'] as const)
    nums(k, c[k] as unknown as Record<string, unknown>, ['value']);
  nums('keywords', c.keywords, ['powerRef']);
  for (const [k, v] of Object.entries(c.keywords?.values ?? {}))
    if (!isNum(v)) out.push(`keywords.values.${k}: must be a number`);
  if (!Array.isArray(c.keywords?.powerScaled)) out.push('keywords.powerScaled: must be a list');
  else
    for (const k of c.keywords.powerScaled)
      if (!(k in (c.keywords.values ?? {}))) out.push(`keywords.powerScaled: "${k}" has no value`);
  why('killShare', c.killShare);
  if (!Array.isArray(c.killShare?.byAmount) || !c.killShare.byAmount.every(isNum))
    out.push('killShare.byAmount: must be a list of numbers');
  for (const [id, lv] of Object.entries(c.labels ?? {})) {
    const w = `labels.${id}`;
    if (!isNum(lv.value)) out.push(`${w}.value: must be a number`);
    for (const [k, v] of Object.entries(lv.kinds ?? {}))
      if (!isNum(v)) out.push(`${w}.kinds.${k}: must be a number`);
    if (lv.amount !== undefined && !AMOUNT_RULES.has(lv.amount))
      out.push(`${w}.amount: unknown rule "${lv.amount}"`);
    if (lv.cap !== undefined && !isNum(lv.cap)) out.push(`${w}.cap: must be a number`);
    if (lv.both !== undefined && !isNum(lv.both)) out.push(`${w}.both: must be a number`);
    for (const [k, v] of Object.entries(lv.objects ?? {}))
      if (!isNum(v)) out.push(`${w}.objects.${k}: must be a number`);
    if (lv.amountKinds !== undefined && !Array.isArray(lv.amountKinds))
      out.push(`${w}.amountKinds: must be a list`);
    if (lv.aim !== 'yours' && lv.aim !== 'opponents') out.push(`${w}.aim: yours or opponents`);
    why(w, lv);
  }
  for (const k of SCORE_MODIFIERS) {
    const mm = c.modifiers?.[k];
    if (!mm) out.push(`modifiers.${k}: missing`);
    else nums(`modifiers.${k}`, mm as unknown as Record<string, unknown>, ['value']);
  }
  nums('costParts', c.costParts as unknown as Record<string, unknown>, [...COST_PART_FACTORS]);
  for (const [k, v] of Object.entries(c.spellCosts?.values ?? {}))
    if (!isNum(v)) out.push(`spellCosts.values.${k}: must be a number`);
  why('spellCosts', c.spellCosts);
  for (const key of ['limits', 'triggers'] as const) {
    const rules = c[key];
    if (!Array.isArray(rules)) out.push(`${key}: must be a list`);
    else
      rules.forEach((r, i) => {
        try {
          new RegExp(r.pattern);
        } catch {
          out.push(`${key}[${i}].pattern: not a regular expression`);
        }
        if (!isNum(r.factor)) out.push(`${key}[${i}].factor: must be a number`);
        why(`${key}[${i}]`, r);
      });
  }
  for (const [k, v] of Object.entries(c.objects?.values ?? {}))
    if (!isNum(v)) out.push(`objects.values.${k}: must be a number`);
  why('objects', c.objects);
  return out;
}
