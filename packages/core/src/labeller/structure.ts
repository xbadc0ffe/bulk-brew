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

/** The words the structure needs from the card needs vocabulary, compiled once per config. */
function vocabularyFor(config: BulkBrewConfig): Vocabulary {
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
  if (/^[+-]?(?:\d+|X)$/.test(prefix)) return true;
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
 * its trigger templates say instead.
 */
function triggerEventEnd(rest: string): number {
  let at = 0;
  for (const piece of splitTop(rest, ', ').slice(0, -1)) {
    at += piece.length;
    if (!LIST_GOES_ON.test(rest.slice(at + 2))) return at;
    at += 2;
  }
  return -1;
}

const KEYWORD_PART =
  /^(?: ?\d+| ?X| ?N| ?(?:\{[^}]+\})+(?: plus .*|, .*)?| from .*| for .*| onto .*| with .*| (?:an?|another|target) .*| [a-z]+ (?:creature|permanent|land|artifact|planeswalker)s?(?: or (?:creature|permanent|land|artifact|planeswalker)s?)?(?: you control)?| creature.*| land.*| player| permanent.*| artifact.*| enchantment.*| planeswalker.*| [A-Z][\w'-]*(?: [A-Z][\w'-]*)*(?: \{.*)?| \d+—.*| \d+ \{.*)$/;

/** Whether a line is a list of keyword abilities ("Flying, trample", "Ward—Discard a card."). */
function keywordLine(line: string, card: CardRecord, v: Vocabulary): boolean {
  const kws = card.keywords.map((k) => k.toLowerCase()).filter((k) => !v.keywordActions.has(k));
  if (kws.length === 0) return false;
  return keywordParts(line).every((part) => {
    const lower = part.toLowerCase();
    const kw = kws
      .filter((k) => lower === k || lower.startsWith(`${k} `) || lower.startsWith(`${k}—`))
      .sort((a, b) => b.length - a.length)[0];
    if (!kw) return /^[A-Z][\w'-]* offering$/.test(part);
    // A trailing cost ("Equip legendary creature {3}") does not change the keyword's shape.
    const rest = part.slice(kw.length).replace(/ ?(?:\{[^}]+\})+(?: plus .*|, .*)?$/, '');
    return rest === '' || rest.startsWith('—') || KEYWORD_PART.test(rest);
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
  for (const l of all) {
    let text = l.text;
    let shape: AbilityShape | undefined;
    let parent: number | undefined;
    let chapters: number[] | undefined;
    let modeCost: string | undefined;
    let abilityWord: string | undefined;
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
    // Ability words ("Infusion — ") name nothing; a braced prefix is a keyword line.
    const aw = /^([A-Z][^—{}:•]*?) — (.+)$/.exec(text);
    let keyword = false;
    if (aw && !shape) {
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
    if (!shape && !lv && (keyword || keywordLine(n, card, v))) {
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
      const fallback: AbilityShape =
        shape ??
        (lv
          ? 'level'
          : card.types.some((t) => t === 'instant' || t === 'sorcery')
            ? 'spell'
            : 'static');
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
      Object.assign(parts, splitParts(split, at, part));
    }
    if (isHeader) header = abilities.length;
    const body = partOf(printed, norm, bodyAt, 0, n.length);
    abilities.push({
      face: l.face,
      text: l.text,
      start: l.start,
      end: l.start + l.text.length,
      shape,
      body,
      ...(level !== undefined && (lv || card.layout === 'class' || card.layout === 'leveler')
        ? { level }
        : {}),
      ...(parent !== undefined ? { parent } : {}),
      ...(chapters ? { chapters } : {}),
      ...(abilityWord !== undefined ? { abilityWord } : {}),
      ...(modeCost !== undefined ? { modeCost } : {}),
      ...parts,
      sentences: parts.sentences ?? [],
    });
  }
  return { text: printed, lines: all.length, abilities };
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
    const end = triggerEventEnd(first.slice(lead));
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
export function cardStructure(card: CardRecord, config: BulkBrewConfig): CardStructure {
  let byConfig = structureCache.get(card);
  if (!byConfig) structureCache.set(card, (byConfig = new WeakMap()));
  let out = byConfig.get(config.cardNeeds);
  if (!out) {
    out = readStructure(card, vocabularyFor(config));
    byConfig.set(config.cardNeeds, out);
  }
  return out;
}
