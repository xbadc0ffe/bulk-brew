// The card labeller's first layer: a card's structure. Its rules text split
// into faces and lines, each line an ability with its shape and parts: cost,
// trigger, intervening "if", and effect sentences, printed and normalized, with
// offsets in `ruleText(card)`. It reads no meaning: what an ability needs or
// does is read on top of it (card-needs.ts). Pure and deterministic: no DOM,
// Node, or network.

import type { BulkBrewConfig } from '../config.ts';
import { ruleText } from '../theme-rules.ts';
import type { CardRecord } from '../types.ts';
import {
  escapeRe,
  keywordParts,
  normalizeText,
  selfNames,
  sentences,
  splitTop,
  type Normalized,
} from './text.ts';

// ---------------------------------------------------------------- the model

export type AbilityShape =
  | 'keyword'
  | 'activated'
  | 'triggered'
  | 'static'
  | 'spell'
  | 'chapter'
  | 'level'
  | 'mode'
  | 'modal'
  | 'additionalCost';

/** A piece of a card's text, as printed and normalized. */
export interface TextPart {
  /** As printed, reminder text removed: `ruleText(card).slice(start, end)`. */
  text: string;
  /** As read: straight quotes, single spaces, and "~" for the card itself (its names, "this creature"). */
  normalized: string;
  /** Offsets in `ruleText(card)`. */
  start: number;
  end: number;
}

export interface AbilityStructure {
  /** 0 for the front face (or the only one), 1 for the back or second half. */
  face: number;
  /** The whole line as printed, reminder text removed. */
  text: string;
  /** The line's offsets in `ruleText(card)`. */
  start: number;
  end: number;
  shape: AbilityShape;
  /** The ability's own text: the line after its printed prefix (chapter numbers, bullet, mode cost, ability word). */
  body: TextPart;
  /** Class or leveler level the ability belongs to. */
  level?: number;
  /** A modal bullet's header ability (index in `abilities`). */
  parent?: number;
  /** Saga chapters the ability is ("I, II —" is 1 and 2). */
  chapters?: number[];
  /** The ability word or flavor word before " —" ("Landfall", "To solve"); it has no rules meaning. */
  abilityWord?: string;
  /** A Spree or Season mode's cost ("+ {1}", "{P}{P}"). */
  modeCost?: string;
  /** A keyword line's keyword abilities, each with its cost or object. */
  keywords?: TextPart[];
  /** A modal header's choice ("Choose one —"); its modes are the bullets whose `parent` it is. */
  choice?: TextPart;
  /** An activated ability's cost, or the additional cost to cast the spell. */
  cost?: TextPart;
  /** A triggered ability's event, after "When", "Whenever", or "At". */
  trigger?: TextPart;
  /** A triggered ability's intervening "if" condition. */
  condition?: TextPart;
  /** The effect sentences, after any cost, trigger, and condition. */
  sentences: TextPart[];
}

export interface CardStructure {
  /** `ruleText(card)`: the text every offset counts in. */
  text: string;
  /** How many lines of text the card has, level headers and stat lines included. */
  lines: number;
  abilities: AbilityStructure[];
}

// ---------------------------------------------------------------- vocabulary

interface Vocabulary {
  /** "this creature", "this land", ...: the card itself. */
  selfNoun: RegExp;
  /** Keyword actions: a line of one is an effect, not a keyword ability ("Proliferate."). */
  keywordActions: Set<string>;
}

const vocabularyCache = new WeakMap<object, Vocabulary>();

/** The part of the config the structure reads: the card needs vocabulary. */
export type StructureConfig = Pick<BulkBrewConfig, 'cardNeeds'>;

/** The words the structure needs from the card needs vocabulary, compiled once per config. */
function vocabularyFor(config: StructureConfig): Vocabulary {
  const cfg = config.cardNeeds;
  let v = vocabularyCache.get(cfg);
  if (!v) {
    const selfNouns = (cfg.vocabulary?.selfNouns ?? []).map(escapeRe).join('|');
    v = {
      selfNoun: new RegExp(`\\b[Tt]his (?:${selfNouns || 'creature'})\\b`, 'g'),
      keywordActions: new Set((cfg.keywordActions ?? []).map((k) => k.toLowerCase())),
    };
    vocabularyCache.set(cfg, v);
  }
  return v;
}

// ---------------------------------------------------------------- abilities

/** One ability's text split by its shape; offsets are into the text split. */
export interface AbilitySplit {
  shape: AbilityShape;
  /** An activated ability's cost, or the additional cost to cast the spell. */
  cost?: { text: string; start: number };
  /** The rest: the effect after an activated cost, or the whole text (a trigger keeps its event). */
  rest?: { text: string; start: number };
}

function isCostPrefix(prefix: string): boolean {
  // A trigger or a nested quote ("... and '{R}: ...'") is not a cost.
  if (prefix.includes('"') || prefix.includes("'{") || /^(?:When|Whenever|At)\b/i.test(prefix))
    return false;
  if (/\{/.test(prefix)) return true;
  // A loyalty cost; in a quoted ability it is in brackets ("[+1]: Add {R}.").
  if (/^\[?[+−-]?(?:\d+|X)\]?$/.test(prefix)) return true;
  return /^(?:sacrifice|discard|exile|pay|tap|untap|remove|return|put|collect evidence|forage|reveal|mill|behold|exert|blight)\b/i.test(
    prefix,
  );
}

const ADDITIONAL_COST = /^(As an additional cost to cast (?:~|this spell|it), )(.+?)\.?$/i;

/**
 * Split one ability's normalized text: an additional cost to cast, an
 * activated ability's cost and effect, a triggered ability, or else the
 * `fallback` shape. A Saga chapter is never read as triggered.
 */
export function splitAbility(text: string, fallback: AbilityShape): AbilitySplit {
  const add = ADDITIONAL_COST.exec(text);
  if (add) return { shape: 'additionalCost', cost: { text: add[2]!, start: add[1]!.length } };
  const act = /^([^":]+?): (.+)$/.exec(text);
  if (act && isCostPrefix(act[1]!))
    return {
      shape: 'activated',
      cost: { text: act[1]!, start: 0 },
      rest: { text: act[2]!, start: act[1]!.length + 2 },
    };
  if (/^(?:When|Whenever|At)\b/i.test(text) && fallback !== 'chapter')
    return { shape: 'triggered', rest: { text, start: 0 } };
  return { shape: fallback, rest: { text, start: 0 } };
}

/** A ", " that goes on a list of one-word kinds ("a creature, artifact, or enchantment") rather than ending the event. */
const LIST_GOES_ON = /^(?:(?:an? )?[\w'-]+, )*(?:or|and|and\/or) /i;

/**
 * A trigger's event, by the text alone: up to the first ", " outside quotes and
 * braces that does not go on a list. The card needs reader ends an event where
 * its trigger templates say instead. With `listEnds`, a list that runs to the end
 * of the sentence is the effect's subject, so the event ends before it (the effect
 * layer's reading only).
 */
function triggerEventEnd(rest: string, listEnds = false): number {
  let at = 0;
  let first = -1;
  for (const piece of splitTop(rest, ', ').slice(0, -1)) {
    at += piece.length;
    if (!LIST_GOES_ON.test(rest.slice(at + 2))) return at;
    if (first < 0) first = at;
    at += 2;
  }
  return listEnds ? first : -1;
}

const KEYWORD_PART =
  /^(?: ?\d+| ?X| ?N| ?(?:\{[^}]+\})+(?: plus .*|, .*)?| from .*| for .*| onto .*| with .*| (?:an?|another|target) .*| [a-z]+ (?:creature|permanent|land|artifact|planeswalker)s?(?: or (?:creature|permanent|land|artifact|planeswalker)s?)?(?: you control)?| creature.*| land.*| player| permanent.*| artifact.*| enchantment.*| planeswalker.*| [A-Z][\w'-]*(?: [A-Z][\w'-]*)*(?: \{.*)?| \d+—.*| \d+ \{.*)$/;

/**
 * Whether a line is a list of keyword abilities ("Flying, trample", "Ward—Discard a card.").
 * `xCost` also takes an X before a dash and a cost, as a number is taken ("Reinforce X—{X}{W}{W}"):
 * the effect layer's reading only, so the card needs reader's stays as it is.
 */
function keywordLine(line: string, card: CardRecord, v: Vocabulary, xCost = false): boolean {
  const kws = card.keywords.map((k) => k.toLowerCase()).filter((k) => !v.keywordActions.has(k));
  if (kws.length === 0) return false;
  return keywordParts(line).every((part, i, all) => {
    // "Mobilize X, where X is its power": what X is, after a keyword with an X.
    if (xCost && i > 0 && / X$/.test(all[i - 1]!) && /^where X is /.test(part)) return true;
    const lower = part.toLowerCase();
    const kw = kws
      .filter((k) => lower === k || lower.startsWith(`${k} `) || lower.startsWith(`${k}—`))
      .sort((a, b) => b.length - a.length)[0];
    if (!kw) return /^[A-Z][\w'-]* offering$/.test(part);
    // A trailing cost ("Equip legendary creature {3}") does not change the keyword's shape.
    const rest = part.slice(kw.length).replace(/ ?(?:\{[^}]+\})+(?: plus .*|, .*)?$/, '');
    return (
      rest === '' || rest.startsWith('—') || KEYWORD_PART.test(rest) || (xCost && rest === ' X—')
    );
  });
}

// ---------------------------------------------------------------- lines

const ROMAN = /^((?:I|II|III|IV|V|VI|VII)(?:, (?:I|II|III|IV|V|VI|VII))*) — (.+)$/;
const ROMAN_VALUE: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };

const MODAL = /^Choose (?:one|two|three|one or more|any number|up to \w+)\b[^.—]*(?:—|\.)\s*/i;

const TRIGGERED_MODAL =
  /\bchoose (?:one|two|three|one or more|one or both|any number|up to \w+)(?: or both| or more)?(?: that hasn't been chosen(?: this turn)?)? —$/i;

/** A card's text as lines, with faces, in `ruleText` coordinates. */
function lines(text: string): { text: string; start: number; face: number }[] {
  const out: { text: string; start: number; face: number }[] = [];
  let face = 0;
  let at = 0;
  for (const line of text.split('\n')) {
    const lead = line.length - line.trimStart().length;
    const t = line.trim();
    if (t === '//') face++;
    else if (t) out.push({ text: t, start: at + lead, face });
    at += line.length + 1;
  }
  return out;
}

function readStructure(card: CardRecord, v: Vocabulary): CardStructure {
  const printed = ruleText(card);
  const all = lines(printed);
  const names = selfNames(card);
  const abilities: AbilityStructure[] = [];
  let level: number | undefined;
  let header: number | undefined;
  const spellCard = card.types.some((t) => t === 'instant' || t === 'sorcery');
  for (const l of all) {
    let text = l.text;
    let shape: AbilityShape | undefined;
    let parent: number | undefined;
    let chapters: number[] | undefined;
    let modeCost: string | undefined;
    // Leveler and station headers and their stat lines are not abilities.
    if (/^(?:LEVEL|STATION) \d+(?:-\d+|\+)?$/.test(text)) {
      level = Number(/\d+/.exec(text)![0]);
      continue;
    }
    if (/^\d+\/\d+$/.test(text)) continue;
    const ch = ROMAN.exec(text);
    const lv = /^((?:\{[^}]+\})+): Level (\d+)$/.exec(text);
    if (ch) {
      shape = 'chapter';
      chapters = ch[1]!.split(', ').map((r) => ROMAN_VALUE[r]!);
      text = ch[2]!;
    } else if (lv) {
      level = Number(lv[2]);
    } else if (/^• /.test(text)) {
      shape = 'mode';
      text = text.slice(2);
      parent = header;
    } else if (/^\+ (?:\{[^}]+\})+ — /.test(text) || /^(?:\{P\})+ — /.test(text)) {
      // Spree and Season modes.
      shape = 'mode';
      const cost = /^(?:\+ )?(?:\{[^}]+\})+ — /.exec(text)![0];
      modeCost = cost.slice(0, -3);
      text = text.slice(cost.length);
      parent = header;
    } else header = undefined;
    const read = readLine(card, v, printed, names, l, text, shape, !!lv, spellCard);
    if (read.isHeader) header = abilities.length;
    abilities.push({
      face: l.face,
      text: l.text,
      start: l.start,
      end: l.start + l.text.length,
      shape: read.shape,
      body: read.body,
      ...(level !== undefined && (lv || card.layout === 'class' || card.layout === 'leveler')
        ? { level }
        : {}),
      ...(parent !== undefined ? { parent } : {}),
      ...(chapters ? { chapters } : {}),
      ...(read.abilityWord !== undefined ? { abilityWord: read.abilityWord } : {}),
      ...(modeCost !== undefined ? { modeCost } : {}),
      ...read.parts,
      sentences: read.parts.sentences ?? [],
    });
  }
  return { text: printed, lines: all.length, abilities };
}

interface LineRead {
  shape: AbilityShape;
  body: TextPart;
  abilityWord?: string;
  parts: Partial<AbilityStructure>;
  isHeader: boolean;
}

const NOT_ABILITY_WORD = /"|\bfaces a villainous choice$/;

/**
 * One line's ability after its printed prefix (chapter numbers, bullet, mode
 * cost): its ability word, then its shape and parts. `text` is the end of the
 * line `l`; `spell` says whether a line with no other shape is a spell.
 */
function readLine(
  card: CardRecord,
  v: Vocabulary,
  printed: string,
  names: RegExp[],
  l: { text: string; start: number },
  lineText: string,
  given: AbilityShape | undefined,
  lv: boolean,
  spell: boolean,
  xCost = false,
  listEnds = false,
): LineRead {
  let text = lineText;
  let shape = given;
  let abilityWord: string | undefined;
  // Ability words ("Infusion — ") name nothing; a braced prefix is a keyword line. A prefix
  // that opens a quote holds the quoted ability's own ability word (Ka-Zar's Zabu), and one
  // ending in a villainous choice is the ability itself, its options after the dash (Davros).
  const aw = /^([A-Z][^—{}:•]*?) — (.+)$/.exec(text);
  let keyword = false;
  if (aw && !shape && !NOT_ABILITY_WORD.test(aw[1]!)) {
    abilityWord = aw[1]!;
    text = aw[2]!;
  } else if (/^[A-Z][\w' -]* (?:\{[^}]+\})+ — /.test(text)) keyword = true;
  // The ability's text is the end of its line.
  const bodyAt = l.start + l.text.length - text.length;
  const norm = normalizeText(text, names, v.selfNoun);
  const n = norm.text;
  const part = (from: number, to: number): TextPart | undefined =>
    to > from ? partOf(printed, norm, bodyAt, from, to) : undefined;
  const parts: Partial<AbilityStructure> = {};
  let isHeader = false;
  if (!shape && !lv && (keyword || keywordLine(n, card, v, xCost))) {
    shape = 'keyword';
    let at = 0;
    // Each part is the next stretch of the line it was split from.
    parts.keywords = keywordParts(n).flatMap((k) => {
      const i = n.indexOf(k, at);
      if (i < 0) return [];
      at = i + k.length;
      return part(i, at) ?? [];
    });
  } else {
    const fallback: AbilityShape = shape ?? (lv ? 'level' : spell ? 'spell' : 'static');
    const modal = MODAL.exec(n);
    let split: AbilitySplit;
    let at = 0;
    if (modal) {
      isHeader = true;
      shape = 'modal';
      const choice = part(0, modal[0].trimEnd().length);
      if (choice) parts.choice = choice;
      const rest = n.slice(modal[0].length);
      at = modal[0].length + rest.length - rest.trimStart().length;
      split = splitAbility(rest.trim(), 'modal');
    } else {
      split = splitAbility(n, fallback);
      // "Whenever you cast a spell, choose one —": the bullets share the trigger.
      isHeader = !shape && TRIGGERED_MODAL.test(n);
    }
    shape = shape ?? split.shape;
    Object.assign(parts, splitParts(split, at, part, listEnds));
  }
  const body = partOf(printed, norm, bodyAt, 0, n.length);
  return { shape, body, ...(abilityWord !== undefined ? { abilityWord } : {}), parts, isHeader };
}

/** A part of an ability's normalized text, `[from, to)`, with its printed text and offsets. */
function partOf(printed: string, norm: Normalized, at: number, from: number, to: number): TextPart {
  if (to <= from) return { text: '', normalized: '', start: at, end: at };
  const start = at + norm.from[from]!;
  const end = at + norm.to[to - 1]!;
  return { text: printed.slice(start, end), normalized: norm.text.slice(from, to), start, end };
}

/** The cost, trigger, condition, and sentences of a split ability starting at `at` in its line's text. */
function splitParts(
  split: AbilitySplit,
  at: number,
  part: (from: number, to: number) => TextPart | undefined,
  listEnds = false,
): Partial<AbilityStructure> {
  const out: Partial<AbilityStructure> = {};
  if (split.cost) {
    const cost = part(at + split.cost.start, at + split.cost.start + split.cost.text.length);
    if (cost) out.cost = cost;
  }
  if (!split.rest) return out;
  let text = split.rest.text;
  let base = at + split.rest.start;
  if (split.shape === 'triggered') {
    // The event, then an intervening "if", in the first sentence.
    const first = (sentences(text)[0]?.text ?? text).replace(/\.$/, '');
    const lead = /^(?:When|Whenever|At)\s+/i.exec(first)![0].length;
    const end = triggerEventEnd(first.slice(lead), listEnds);
    const eventEnd = end < 0 ? first.length : lead + end;
    const trigger = part(base + lead, base + eventEnd);
    if (trigger) out.trigger = trigger;
    let effect = end < 0 ? first.length : eventEnd + 2;
    const iff = /^if ([^,]+), (?=.)/i.exec(first.slice(effect));
    if (iff) {
      const condition = part(base + effect + 3, base + effect + 3 + iff[1]!.length);
      if (condition) out.condition = condition;
      effect += iff[0].length;
    }
    // An event with no effect after it in its sentence leaves only that sentence's end.
    while (text[effect] === '.' || text[effect] === ' ') effect++;
    text = text.slice(effect);
    base += effect;
  }
  out.sentences = sentences(text).flatMap(
    (s) => part(base + s.start, base + s.start + s.text.length) ?? [],
  );
  return out;
}

// ---------------------------------------------------------------- entry

const structureCache = new WeakMap<CardRecord, WeakMap<object, CardStructure>>();

/**
 * A card's structure: its abilities, their shapes, and their parts, with the
 * card's own names read as "~". Cached per card record and card-needs config
 * (whose vocabulary names the nouns a card uses for itself and the keyword actions).
 */
export function cardStructure(card: CardRecord, config: StructureConfig): CardStructure {
  let byConfig = structureCache.get(card);
  if (!byConfig) structureCache.set(card, (byConfig = new WeakMap()));
  let out = byConfig.get(config.cardNeeds);
  if (!out) {
    out = readStructure(card, vocabularyFor(config));
    byConfig.set(config.cardNeeds, out);
  }
  return out;
}

/**
 * An ability's normalized text (a quoted ability) split as a line's is: its
 * shape, cost, trigger, intervening "if", and sentences, offsets into `text`.
 */
export function abilityTextParts(
  text: string,
  fallback: AbilityShape,
): Pick<AbilityStructure, 'shape' | 'cost' | 'trigger' | 'condition' | 'sentences'> {
  const part = (from: number, to: number): TextPart | undefined =>
    to > from
      ? { text: text.slice(from, to), normalized: text.slice(from, to), start: from, end: to }
      : undefined;
  const split = splitAbility(text, fallback);
  const parts = splitParts(split, 0, part);
  return { shape: split.shape, ...parts, sentences: parts.sentences ?? [] };
}

/** The pattern for the nouns a card uses for itself ("this creature"), as the structure reads them. */
export function selfNounPattern(config: StructureConfig): RegExp {
  return vocabularyFor(config).selfNoun;
}

/** An ability as the effect layer reads it. */
export interface EffectAbilityStructure extends AbilityStructure {
  /** A Station line's threshold ("8+ | Flying" is 8). */
  station?: number;
}

export interface EffectStructure {
  text: string;
  abilities: EffectAbilityStructure[];
}

const effectCache = new WeakMap<CardRecord, WeakMap<object, EffectStructure>>();

/** Whether a face (or the card, without faces) is an instant or sorcery by its own type line. */
function spellFace(card: CardRecord, face: number): boolean {
  const f = card.faces?.[face];
  if (!f) return card.types.some((t) => t === 'instant' || t === 'sorcery');
  return /\b(?:Instant|Sorcery)\b/.test(f.typeLine.split(' — ')[0]!);
}

/**
 * The structure the effect layer reads: `cardStructure` with the corrections
 * the card needs reader does not see (docs/known-gaps.md, "Reader misreads"). Spell
 * or static follows the face's own types; a Station line is read after its
 * "N+ |" threshold; a "Choose two target creatures" line with no modes is the
 * sentence it is; a bullet with no header takes the ability before it that
 * says "choose". `cardStructure` itself is left as it is.
 */
export function effectStructure(card: CardRecord, config: StructureConfig): EffectStructure {
  let byConfig = effectCache.get(card);
  if (!byConfig) effectCache.set(card, (byConfig = new WeakMap()));
  let out = byConfig.get(config.cardNeeds);
  if (out) return out;
  const base = cardStructure(card, config);
  const v = vocabularyFor(config);
  const names = selfNames(card);
  const abilities = base.abilities.map((a, i): EffectAbilityStructure => {
    const spell = spellFace(card, a.face);
    // "Enchant Giant you control", "Enchant creature, land, or planeswalker": an Aura's enchant
    // line is a keyword line naming what it may enchant, however it names it, not a grant.
    if (
      a.shape === 'static' &&
      !a.abilityWord &&
      card.keywords.includes('Enchant') &&
      /^Enchant [^.;:"]+$/.test(a.body.normalized)
    ) {
      const { cost: _o, trigger: _t, condition: _d, ...rest } = a;
      return { ...rest, shape: 'keyword', keywords: [a.body], sentences: [] };
    }
    const station = /^(\d+)\+ \| /.exec(a.text);
    if (station) {
      const read = readLine(
        card,
        v,
        base.text,
        names,
        a,
        a.text.slice(station[0].length),
        undefined,
        false,
        spell,
      );
      const {
        level: _l,
        abilityWord: _w,
        keywords: _k,
        choice: _c,
        cost: _o,
        trigger: _t,
        condition: _d,
        ...rest
      } = a;
      return {
        ...rest,
        shape: read.shape,
        body: read.body,
        ...(read.abilityWord !== undefined ? { abilityWord: read.abilityWord } : {}),
        ...read.parts,
        sentences: read.parts.sentences ?? [],
        station: Number(station[1]),
      };
    }
    if (
      a.shape === 'modal' &&
      a.choice &&
      !/—$/.test(a.choice.normalized) &&
      !base.abilities.some((b) => b.parent === i)
    ) {
      const { choice, ...rest } = a;
      return {
        ...rest,
        shape: a.chapters ? 'chapter' : spell ? 'spell' : 'static',
        sentences: [choice, ...a.sentences],
      };
    }
    if (a.shape === 'mode' && a.parent === undefined) {
      for (let j = i - 1; j >= 0; j--) {
        const b = base.abilities[j]!;
        if (b.face !== a.face) break;
        if (b.shape === 'mode') continue;
        if (/\bchoose\b/i.test(b.body.normalized)) return { ...a, parent: j };
        break;
      }
    }
    // "Reinforce X—{X}{W}{W}" is the keyword line "Reinforce 2—{1}{G}" is, and so is
    // "Mobilize X, where X is its power".
    if (
      (a.shape === 'spell' || a.shape === 'static') &&
      / X(?:—\{|, where X is )/.test(a.text) &&
      !a.abilityWord
    ) {
      const read = readLine(card, v, base.text, names, a, a.text, undefined, false, spell, true);
      if (read.shape === 'keyword') {
        const { cost: _o, trigger: _t, condition: _d, ...rest } = a;
        return { ...rest, shape: 'keyword', body: read.body, ...read.parts, sentences: [] };
      }
    }
    // "Whenever you cast a noncreature spell, Birds, Frogs, Otters, and Rats you control get
    // +1/+1": an event that would run to the end of its sentence ends before the list.
    if (
      a.shape === 'triggered' &&
      a.trigger &&
      /^\.?$/.test(base.text.slice(a.trigger.end, a.trigger.end + 1)) &&
      /, /.test(a.trigger.normalized)
    ) {
      const read = readLine(
        card,
        v,
        base.text,
        names,
        a,
        a.text,
        undefined,
        false,
        spell,
        false,
        true,
      );
      if (read.parts.trigger && read.parts.trigger.end < a.trigger.end) {
        const { trigger: _t, condition: _d, ...rest } = a;
        return { ...rest, ...read.parts, sentences: read.parts.sentences ?? [] };
      }
    }
    if ((a.shape === 'spell' || a.shape === 'static') && (a.shape === 'spell') !== spell)
      return { ...a, shape: spell ? 'spell' : 'static' };
    return a;
  });
  out = { text: base.text, abilities };
  byConfig.set(config.cardNeeds, out);
  return out;
}
