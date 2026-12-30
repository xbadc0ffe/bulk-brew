// The judge's own numbers (config/judge.json). They are kept out of
// BulkBrewConfig and configVersion on purpose: the builder must never read the
// judge, and a change here must not change a deck or mark one as outdated.

import type { DeckSize } from '../types.ts';

export type SizeName = '100' | '60' | '40' | '20';
export const SIZE_NAMES: readonly SizeName[] = ['100', '60', '40', '20'];
export const sizeName = (size: DeckSize): SizeName => String(size) as SizeName;

export const CHECK_IDS = [
  'deck-size',
  'copies',
  'banned',
  'identity',
  'few-lands',
  'many-lands',
  'far-too-few-lands',
  'far-too-many-lands',
  'colors',
  'needs',
  'few-answers',
  'hands',
  'stuck',
] as const;
export type CheckId = (typeof CHECK_IDS)[number];

/** Lands real decks of a size run: base + perMv x average mana value - perSource x cheap mana sources. */
export interface LandLine {
  base: number;
  perMv: number;
  perSource: number;
  /** Lands below the line, and above it, before a deck is flagged. */
  under: number;
  over: number;
  /** Lands off the line either way at which the count itself is broken. */
  broken: number;
}

export interface JudgeConfig {
  version: number;
  /** The sizes each check is used at: those where it passed its exam (docs/judge.md). */
  checks: Record<CheckId, DeckSize[]>;
  /** Most copies of a card; null for no limit (limited formats). */
  maxCopies: Record<SizeName, number | null>;
  lands: {
    /** A card counts at most this mana value in the average. */
    maxMv: number;
    /** The highest mana value of a cheap mana source. */
    sourceMaxMv: number;
    /** What a spell with a land on its back counts as. */
    spellLand: number;
  } & Record<SizeName, LandLine>;
  colors: {
    /** How many turns after its mana value a card is still on time. */
    turnsLate: number;
    /** Least chance of having its colors by then, given the mana. */
    minChance: Record<SizeName, number>;
    /** Most of the spells that may lack their colors by then, as a share, on average. */
    maxLack: Record<SizeName, number>;
  };
  needs: {
    /** Resource families a deck must bring itself; events that any game brings (a death) are left out. */
    families: string[];
    except: string[];
    /** The turn by which a card should have met one of the cards it needs, and the least chance of it. */
    turn: number;
    minChance: number;
    /**
     * A creature is worth naming only when its body is no sound play alone. What a plain
     * creature gives for its mana, in power plus toughness: base + perMv x mana value. An
     * always-on keyword counts as `keywords` points. Sound is at least `margin` above that,
     * with `minPower` or more.
     */
    body: {
      base: number;
      perMv: number;
      margin: number;
      minPower: number;
      keywords: Record<string, number>;
    };
  };
  answers: {
    /** Labels that answer an opposing card. */
    labels: string[];
    /** Objects that alone make no answer (a card that only destroys artifacts). */
    notObjects: string[];
    min: Record<SizeName, number>;
  };
  goldfish: { games: number; turns: number; seed: number };
  /** Most opening hands with fewer than two or more than five lands. */
  hands: Record<SizeName, number>;
  /** Most spells left in hand for want of mana when the goldfish games end. */
  stuck: Record<SizeName, number>;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every problem in a judge config, empty when it is good. */
export function checkJudgeConfig(data: unknown): string[] {
  const problems: string[] = [];
  if (!isObject(data)) return ['judge config is not an object'];
  const at = (path: string): unknown =>
    path.split('.').reduce<unknown>((v, k) => (isObject(v) ? v[k] : undefined), data);
  const number = (path: string, min: number, max: number) => {
    const v = at(path);
    if (typeof v !== 'number' || !(v >= min && v <= max))
      problems.push(`${path} must be a number from ${min} to ${max}`);
  };
  const strings = (path: string) => {
    const v = at(path);
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'string'))
      problems.push(`${path} must be a list of strings`);
  };
  number('version', 1, 1e6);
  const checks = at('checks');
  for (const id of CHECK_IDS) {
    const sizes = isObject(checks) ? checks[id] : undefined;
    if (!Array.isArray(sizes) || !sizes.every((s) => SIZE_NAMES.includes(String(s) as SizeName)))
      problems.push(`checks.${id} must list deck sizes`);
  }
  for (const id of Object.keys(isObject(checks) ? checks : {}))
    if (!(CHECK_IDS as readonly string[]).includes(id)) problems.push(`checks.${id} is no check`);
  number('lands.maxMv', 1, 20);
  number('lands.sourceMaxMv', 0, 20);
  number('lands.spellLand', 0, 1);
  for (const s of SIZE_NAMES) {
    if (at(`maxCopies.${s}`) !== null) number(`maxCopies.${s}`, 1, 100);
    number(`lands.${s}.base`, 0, 100);
    number(`lands.${s}.perMv`, -10, 10);
    number(`lands.${s}.perSource`, -10, 10);
    number(`lands.${s}.under`, 0, 100);
    number(`lands.${s}.over`, 0, 100);
    number(`lands.${s}.broken`, 0, 100);
    number(`colors.minChance.${s}`, 0, 1);
    number(`colors.maxLack.${s}`, 0, 1);
    number(`answers.min.${s}`, 0, 100);
    number(`hands.${s}`, 0, 1);
    number(`stuck.${s}`, 0, 100);
  }
  number('colors.turnsLate', 0, 10);
  strings('needs.families');
  strings('needs.except');
  number('needs.turn', 1, 20);
  number('needs.minChance', 0, 1);
  number('needs.body.base', -10, 10);
  number('needs.body.perMv', 0, 10);
  number('needs.body.margin', 0, 10);
  number('needs.body.minPower', 0, 20);
  const keywords = at('needs.body.keywords');
  if (!isObject(keywords)) problems.push('needs.body.keywords must be an object');
  else for (const k of Object.keys(keywords)) number(`needs.body.keywords.${k}`, -10, 10);
  strings('answers.labels');
  strings('answers.notObjects');
  number('goldfish.games', 1, 1e5);
  number('goldfish.turns', 1, 20);
  number('goldfish.seed', 0, 2 ** 32 - 1);
  return problems;
}

/** Reads the parsed config/judge.json; throws with every problem when it is not good. */
export function loadJudgeConfig(data: unknown): JudgeConfig {
  const problems = checkJudgeConfig(data);
  if (problems.length) throw new Error(`config/judge.json: ${problems.join('; ')}`);
  return data as JudgeConfig;
}
