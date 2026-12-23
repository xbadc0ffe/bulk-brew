// Typed schema for the config files in config/, plus validation.
// Logic lives in the builder; every number and rule it uses lives here.
// Keep erasable TypeScript only: this runs under Node without a build step.

import { RARITIES, type CardType, type Color, type DeckSize, type Settings } from './types.ts';
import { checkCardNeeds, type CardNeedsConfig } from './card-needs.ts';
import { checkWantsPairing } from './needs-wants.ts';
import { validateLearnedConfig, type LearnedConfig } from './learned.ts';
import { checkCardScore, type CardScoreConfig } from './card-score.ts';
import type { LabelScope, LabelSide, LabelSpeed } from './labeller/labels.ts';
import type { WantFrom, WantStrength, WantWho } from './labeller/wants-grammar.ts';
import {
  checkThemeBulk,
  checkThemeRules,
  THEME_SIZES,
  type ThemeBulkConfig,
  type ThemeRulesFile,
} from './theme-rules.ts';

/** Facts tags cannot express. Implemented in matchers.ts. */
export type DerivedPredicate =
  | 'finisher'
  | 'commanderFinisher'
  | 'cheapManaSource'
  | 'evasiveCreature'
  | 'mdfcLand'
  | 'basicLand'
  | 'nonbasicLand';

export const DERIVED_PREDICATES: readonly DerivedPredicate[] = [
  'finisher',
  'commanderFinisher',
  'cheapManaSource',
  'evasiveCreature',
  'mdfcLand',
  'basicLand',
  'nonbasicLand',
];

/**
 * Tag slugs the derived predicates in matchers.ts read directly. Listed here
 * so config:check verifies them against the pack like every other slug.
 */
export const DERIVED_TAGS: readonly string[] = [
  'unblockable',
  'mana-dork',
  'mana-rock',
  'mana-producer',
  'tutor-land-to-battlefield',
];

/** Tag slugs lands.ts reads directly, listed so config:check verifies them too. */
export const LAND_TAGS: readonly string[] = [
  'fetchland',
  'tutor-land-basic',
  'tutor-land-basic-plains',
  'tutor-land-basic-island',
  'tutor-land-basic-swamp',
  'tutor-land-basic-mountain',
  'tutor-land-basic-forest',
  'utility-land',
  'creatureland',
  'draft-matters',
];

/**
 * One way a card can match. Every listed condition must hold.
 * A Matcher is a list of clauses; a card matches when any clause matches.
 */
export interface MatcherClause {
  /** Card has at least one of these Tagger slugs. */
  anyTags?: string[];
  /** Card has all of these slugs. */
  allTags?: string[];
  /** Card has none of these slugs. */
  excludeTags?: string[];
  /** Card has at least one of these Scryfall keywords (as printed, e.g. "Flying"). */
  anyKeywords?: string[];
  /** Card has all of these normalized types. */
  types?: CardType[];
  /** Card has at least one of these normalized types. */
  anyTypes?: CardType[];
  /** Card has none of these normalized types. */
  excludeTypes?: CardType[];
  /** The front face's type line contains at least one of these words (subtypes such as "Aura"). */
  typeLineAny?: string[];
  /** The front face's type line contains none of these words, such as "Curse" for Auras that enchant a player. */
  excludeTypeLine?: string[];
  derived?: DerivedPredicate;
  minMv?: number;
  maxMv?: number;
}

export type Matcher = MatcherClause[];

/** Bounds on the generic mana a label's way out asks (LabelClause.unless). */
export interface UnlessClause {
  minMana?: number;
  maxMana?: number;
}

/**
 * One way a role holds on the labeller's reading of a card (CardRecord.labels,
 * docs/guides/labels.md). The card fields of a MatcherClause hold as there;
 * tags and the derived predicates, which read tags, are left out. With
 * `anyLabels`, one label of the card must meet every label field given.
 */
export interface LabelClause extends Omit<
  MatcherClause,
  'anyTags' | 'allTags' | 'excludeTags' | 'derived'
> {
  /** The label is one of these (config/labels.json). */
  anyLabels?: string[];
  /** Its kind is one of these. */
  kinds?: string[];
  /** Its kind is none of these; a label with no kind passes. */
  notKinds?: string[];
  sides?: LabelSide[];
  scopes?: LabelScope[];
  /** Its speed is one of these; a label whose card says no speed fails. */
  speeds?: LabelSpeed[];
  repeatable?: boolean;
  /** It acts on one of these kinds or card types; a label with no object fails. */
  objects?: string[];
  /** It acts on none of these kinds or card types; a label with no object passes. */
  notObjects?: string[];
  /** One of its limits matches one of these regular expressions; a label with no limits fails. */
  limits?: string[];
  /** None of its limits matches one of these regular expressions. */
  notLimits?: string[];
  /** Its ability's cost has none of these parts (reading.ts COST_CODES: "discard-self", "life"). */
  notCost?: string[];
  /** Its ability's cost has one of these parts; a label with no cost fails. */
  costs?: string[];
  /** It makes a token of one of these card types ("artifact"); a label with no token fails. */
  tokenTypes?: string[];
  /** It makes a token with one of these subtypes ("Treasure", "Elf"); a label with no token fails. */
  tokenSubtypes?: string[];
  /** It makes a token with one of these keywords, lower case ("lifelink"); a label with no token fails. */
  tokenKeywords?: string[];
  /** Its token is (true) or is not (false) taken away again by the same ability (Kavaron Harrier's attacker); a label with no token is not. */
  tokenTemporary?: boolean;
  /** It keeps (true) or does not keep (false) only a few of its tokens at once (Ophiomancer's one Snake); a label with no token does not. */
  tokenCapped?: boolean;
  /** Its ability, where the card fixes how many times it works (two Saga chapters), works at least this many times; an open count passes. */
  minUses?: number;
  /** It lasts one of these ("while", "end-of-turn"); a label with no duration fails. */
  durations?: string[];
  /** Its stats match one of these regular expressions ("^[0-9X]+/[0-9X]+$": base power and toughness set, not changed); a label with no stats fails. */
  stats?: string[];
  /** Its ability's own cost holds at most this much mana (an activation, not casting the card). */
  maxCostMana?: number;
  /** Its ability's own cost pays at most this much life ("Pay 50 life" fails 20; X and no life pass). */
  maxCostLife?: number;
  /**
   * Its way out another player may take ("unless its controller pays {3}"): none (`false`), one
   * (`true`), or one whose generic mana is at least `minMana` (X passes) or at most `maxMana`
   * (X fails); a way out that asks no plain mana fails either bound.
   */
  unless?: boolean | UnlessClause;
  /** Its amount, where it is a number, is at least this ("1 damage" fails 2; X passes). */
  minAmount?: number;
  /** Its amount is a number no more than this ("draw a card" passes 1; X or no number fails). */
  maxAmount?: number;
  /** It puts at least this many cards from your hand into your graveyard (a loot's discard; card-advantage and card-flow count it; Brainstorm's put back do not). */
  minSpent?: number;
  /** Its amount varies with a count, a stat, or the text (true: "a token for each creature") or not. */
  varies?: boolean;
  /** Its amount is the X a player chooses ("X damage", true) or not (false). */
  amountX?: boolean;
  /** It needs none of these of your own to work ("combat"). */
  notNeeds?: string[];
  /** It has (true) or lacks (false) a condition; a keyword the card gives itself under a condition lends its labels that condition. */
  condition?: boolean;
  /** Its ability is printed on one of these faces (0 for the first). */
  faces?: number[];
  /** It grants one of these keywords ("wither" on another creature). */
  keywords?: string[];
  /** It grants none of these keywords; a label that grants none passes. */
  notKeywords?: string[];
  /** Another label of the same ability meets this clause's label fields. */
  sameAbility?: LabelClause;
  /** No other label of the same ability meets this clause's label fields. */
  notSameAbility?: LabelClause;
  /** No other label of the card meets this clause's label fields. */
  notSameCard?: LabelClause;
  /** One want of the card meets every field of this (docs/guides/wants.md): what the card rewards. */
  want?: WantClause;
  /** A want of the label's own ability meets this: what that ability is fed by. */
  abilityWant?: WantClause;
  /** No want of the label's own ability meets this. */
  notAbilityWant?: WantClause;
}

/**
 * One way a card's wants (reading.ts ReadWant) meet a label clause: one want
 * meets every field given. A want the card meets by itself, or one only the
 * opponents can supply, is no reward for the rest of the deck, so it counts
 * only where `self` or `opponents` says so.
 */
export interface WantClause {
  /** Its event is one of these (labeller.json `wants.events`). */
  events?: string[];
  /** Its state is one of these (`wants.states`). */
  states?: string[];
  /** Its object's kind is one of these ("creature", "card-in-graveyard"). */
  kinds?: string[];
  /**
   * Its object is one of these card types whichever way it is met: each
   * alternative's type, each type it may be, or its kind ("an instant or
   * sorcery spell" needs both listed; "a creature or a token" is no token).
   */
  types?: string[];
  /** One way its object is met is one of these card types ("an instant, sorcery, or Wizard spell" meets instant). */
  anyTypes?: string[];
  /** Each way its object is met names only subtypes from these ("a Treasure or Food token"). */
  subtypes?: string[];
  /** Each way its object is met has a limit matching one of these regular expressions ("^token$"). */
  limits?: string[];
  /** No way its object is met has a limit matching one of these. */
  notLimits?: string[];
  /** Its counter kind is one of these ("+1/+1"). */
  counters?: string[];
  strengths?: WantStrength[];
  /** Who does it or holds the state; a want that names nobody fails. */
  who?: WantWho[];
  /** Where it was read: trigger, condition, cost, or effect. */
  from?: WantFrom[];
  /** It pays with its object in one of these ways (sacrifice, discard, exile, tuck). */
  spends?: string[];
  /** It asks for at most this many ("your second card each turn" is 2); "each" never meets it. */
  maxThreshold?: number;
  /** It asks for at least this many at once ("tap two untapped creatures" is 2); "each" meets it. */
  minThreshold?: number;
  /** Also a want the card meets by itself (default: it does not count). */
  self?: boolean;
  /** Also a want of the opponents (default: it does not count). */
  opponents?: boolean;
  /** Its threshold is a most ("5 or less life", true) or not (false). */
  atMost?: boolean;
}

export interface RoleDef {
  id: string;
  label: string;
  description: string;
  /** The role over tags: every card in a pack without the labeller's reading, and the fallback. */
  match: Matcher;
  /** The role over the labeller's reading, when the pack carries it (roles.ts). */
  labels?: LabelClause[];
}

export interface RolesConfig {
  version: string;
  roles: RoleDef[];
}

export interface CurveProfile {
  id: string;
  label: string;
  description: string;
  /** Share of nonland spells at mana value 1, 2, 3, 4, 5, 6, and 7 or more. Sums to 1. */
  shape: number[];
}

export interface CurveProfilesConfig {
  version: string;
  profiles: CurveProfile[];
}

/**
 * lands = baseLands + slopePerMv * (averageMv - referenceMv) - sum of credits,
 * rounded and clamped. Credits are per card of each kind in the deck.
 */
export interface LandFormula {
  referenceMv: number;
  slopePerMv: number;
  credits: {
    /** Mana rock costing 2 or less. */
    rockCheap: number;
    /** Mana rock costing 3. */
    rockThree: number;
    /** Mana creature costing 2 or less. */
    dorkCheap: number;
    /** Mana creature costing 3. */
    dorkThree: number;
    /** Spell that fetches a land to the battlefield, costing 3 or less. */
    landRamp: number;
    /** Modal double-faced card with a land face. */
    mdfcLand: number;
  };
  min: number;
  max: number;
}

export interface RoleQuota {
  min: number;
  target: number;
}

/**
 * A role quota as the config files write it: `min` and `target` for a deck
 * whose roles all read Tagger tags, and `labels`, the quota where roles read
 * the labeller's reading (`quotasOnLabels`, `resolveQuotas`). An entry with
 * only `labels` asks nothing of a deck on tags.
 */
export interface QuotaEntry {
  min?: number;
  target?: number;
  labels?: RoleQuota;
}

/** Bounds as shares of nonland spells. */
export interface TypeMix {
  creatureMin: number;
  creatureMax: number;
  instantSorceryMin: number;
  noncreaturePermanentMax: number;
}

export interface DeckTemplate {
  size: DeckSize;
  label: string;
  description: string;
  baseLands: number;
  landFormula: LandFormula;
  /** Default curve profile when the archetype does not set one. */
  curveProfile: string;
  typeMix: TypeMix;
  roles: Record<string, QuotaEntry>;
  maxCopies: number;
  /**
   * Lower copy limits for cards that are bad in multiples: legendary cards
   * (the legend rule) and cards costing expensiveMv or more (clunky draws).
   */
  copyCaps: { legendary: number; expensiveMv: number; expensive: number };
  /**
   * A half deck (a 20-card packet) is played as half of a deck of twice its
   * size with twice its base lands, its own base lands its only sources of
   * its colors. A spell is a candidate only when it has at least `minChance`
   * to be castable by `turn` there (on the play, land drops not assumed).
   */
  halfCast?: { turn: number; minChance: number };
  tolerances: {
    /** Cards per curve bucket that count as "on target". */
    curve: number;
    /** Share of spells the type mix may miss by before it costs anything. */
    typeMix: number;
  };
}

export interface DeckTemplatesConfig {
  version: string;
  templates: Record<string, DeckTemplate>;
}

export type SizeKey = '60' | '40' | '20';
export const SIZE_KEYS: readonly SizeKey[] = ['60', '40', '20'];

/** A per-size table: every listed size, plus Commander (100) when given. */
export type PerSize<T> = Record<SizeKey, T> & { '100'?: T };

export interface SynergyArchetype {
  kind: 'synergy';
  id: string;
  label: string;
  description: string;
  curveProfile: string;
  enablers: Matcher;
  payoffs: Matcher;
  /** Pool minimums per size; Commander scales the 60-card ones unless it has its own. */
  minimums: PerSize<{ enablers: number; payoffs: number }>;
  /** Scales how much synergy density this archetype earns in the objective. */
  synergyWeight: number;
  roleOverrides?: Record<SizeKey, Record<string, QuotaEntry>>;
  typeMixOverrides?: Partial<TypeMix>;
  /** Colors the theme can work in. Omitted means all five. */
  colors?: Color[];
}

export interface CompositionArchetype {
  kind: 'composition';
  id: string;
  label: string;
  description: string;
  curveProfile: string;
  roleOverrides?: Record<SizeKey, Record<string, QuotaEntry>>;
  typeMixOverrides?: Partial<TypeMix>;
}

export type Archetype = SynergyArchetype | CompositionArchetype;

export interface ArchetypesConfig {
  version: string;
  archetypes: Archetype[];
}

export interface SynergyRule {
  id: string;
  note: string;
  enabler: Matcher;
  payoff: Matcher;
  weight: number;
}

export interface SynergyRulesConfig {
  version: string;
  rules: SynergyRule[];
}

export interface LandRulesConfig {
  version: string;
  basics: {
    names: Record<Color, string>;
  };
  nonbasic: {
    producesDeckColor: number;
    colorlessOnly: number;
    /** One-color decks: the cost of a land that always enters tapped, scaled by its chance. */
    entersTapped: number;
    /** A utility ability; in a one-color deck, an ability the card needs reader says works in the deck. */
    utility: number;
    /** Multi-color nonbasics scoring below this stay out. */
    minScore: number;
    /** Largest share of the land count nonbasics may take. */
    maxShare: number;
    /** Lands that make only colorless mana allowed per deck size. */
    maxColorlessOnly: PerSize<number>;
  };
  /** One-color decks score a nonbasic against the basic it replaces: costs below 0, gains above. */
  mono: {
    /** Per life a land asks to enter untapped (shock lands), when that costs less than entering tapped. */
    lifeToEnter: number;
    /** Per life paid each time the land taps for the deck color. */
    lifePerTap: number;
    /** A land with one of `drawbackTags`, such as "sacrifice it unless ...". */
    drawback: number;
    /** Tags that mark a land's drawback. */
    drawbackTags: string[];
    /** A land that makes only mana of other colors. */
    noDeckColor: number;
    /** A land that makes only colorless mana; it gains only on `planUtility`. */
    colorlessOnly: number;
    /** Lands that make only colorless mana allowed per deck size, so they never flood the deck. */
    maxColorlessOnly: PerSize<number>;
    /** A land whose lasting ability does theme work for one of the deck's styles, or has one of `planTags`. */
    planUtility: number;
    /** Tags, by style id, whose ability helps that style's plan. */
    planTags: Record<string, string[]>;
    /** Nonbasics scoring below this stay out; above 0, so a land must beat a basic. */
    minScore: number;
  };
  /** How a land that "enters tapped unless ..." enters in a given deck. */
  entering: {
    /** A land at or below this chance to enter tapped reads as untapped. */
    readsUntapped: number;
    /** Land drops in a typical game, for "unless you control two or more other lands". */
    landsPlayed: PerSize<number>;
    /** Chance to enter tapped when it asks for a basic land, or a basic land type the deck runs. */
    basicInPlay: number;
    /** Chance to enter tapped when it asks to reveal a card of a type the deck runs. */
    revealFromHand: number;
    /** Chance to enter tapped for "unless a player has 13 or less life". */
    lowLife: number;
    /** Chance to enter tapped for "unless you control a legendary creature" in Commander. */
    legendInPlay: number;
  };
  mdfc: {
    landFaceCountsAsLand: boolean;
  };
  /** Multi-color decks: how sure each color role must be to cast on curve, and land rules. */
  colors: {
    /** Target chance to cast a spell on curve, by the role of the color it asks for. */
    castChance: { main: number; secondary: number; splash: number };
    /**
     * Share of a color's spell copies its source want must cast on curve at
     * `castChance`, by size (fitted to real decks); at 1 the most demanding spell sets it.
     */
    sourceCover: PerSize<number>;
    /** A non-main color carrying less than this share of the main color's weight is a splash. */
    splashShare: number;
    /** Each color of a multi-color deck holds at least this many spells. */
    minCardsPerColor: PerSize<number>;
    /** Largest share of the land count nonbasics may take, by number of deck colors (2 to 5). */
    nonbasicMaxShare: Record<string, number>;
    /** Added per deck color a land makes beyond the first. */
    producesExtraDeckColor: number;
    /** Tapped lands cost less in multi-color decks, where fixing is worth a slow turn. */
    entersTappedMulticolor: number;
    /** Largest share of the land count that may enter tapped (fetch lands included), by number of deck colors. */
    tappedMaxShare: Record<string, number>;
  };
  /**
   * Land rules on the labeller's reading: clauses that stand in for a tag read
   * on a pack with the reading, as roles' label clauses do (`cardMeets`); a card
   * the labeller did not read whole keeps what its tags give. Each moved after
   * a blind card-level check (`npm run lands:compare`).
   */
  labels?: {
    /**
     * Nonland mana sources for the land count's credits (`landFormula.credits`), in
     * place of `manaSourceKind`'s tags: `land` credits as land ramp, `mana` as a
     * dork on a creature and a rock otherwise.
     */
    manaSource?: { land: LabelClause[]; mana: LabelClause[] };
    /** A multi-color deck's utility land (`nonbasic.utility`), in place of the `utility-land` tag. */
    utility?: LabelClause[];
    /** A one-color deck's land drawback (`mono.drawback`), in place of `mono.drawbackTags`. */
    drawback?: LabelClause[];
    /** By style id, in place of that style's `mono.planTags`. */
    plan?: Record<string, LabelClause[]>;
  };
}

export interface BuilderWeightsConfig {
  version: string;
  objective: {
    curveDeviation: number;
    typeMixDeviation: number;
    roleShortfall: number;
    synergyDensity: number;
    themeHit: number;
    /** Per strength point per copy, so swaps prefer stronger cards when the shape allows. */
    cardStrength: number;
  };
  tiebreaks: ('themeTagHits' | 'strength' | 'statsPerMana' | 'lowerMv' | 'name')[];
  localSearch: {
    maxPasses: number;
    maxSwapsPerPass: number;
  };
  /** Weights of the deck score parts and how each part is scaled. */
  deckScore: {
    weights: {
      strength: number;
      roles: number;
      curve: number;
      typeMix: number;
      synergy: number;
      castability: number;
    };
    /** Average card strength mapped to 0 and 1. */
    strengthRange: [number, number];
    /** Curve or type-mix misses, as a share of spell slots, that score zero. */
    shapeSlack: number;
    /** Weighted enabler and payoff pairs per spell that score one. */
    synergyReference: number;
    /**
     * At sizes that build with the learned plans: weights of closeness to
     * real decks of the plan, card strength, and castability, which then
     * replace the parts above.
     */
    learned?: { closeness: number; strength: number; castability: number };
  };
  /** How many viable archetypes best fit builds and compares. */
  bestFit: { synergyCandidates: number; compositionCandidates: number };
  /** Commander decks. */
  commander: {
    /** Pool minimums of a style for 100 cards, as a multiple of its 60-card minimums. */
    minimumScale: number;
    /** Each role the commander fills needs this many fewer cards in the 99. */
    roleCredit: number;
    /** Deck score points for a style the commander itself enables or rewards. */
    styleBonus: number;
    /** Distinct cards in the commander's colors that make a deep pool. */
    deepPool: number;
  };
  /** Secondary styles: a second theme at a share of its minimums, a shape, or a tribe. */
  secondary: {
    /** Share of a synergy style's minimums a secondary style must reach. */
    minimumShare: number;
    /** Weight of a secondary theme card against a primary theme card. */
    themeHitShare: number;
    /** Cards short, in total, that still show a secondary style as a near miss. */
    nearMiss: number;
    /** Tribe members and type payoffs a tribal secondary style needs, per size. */
    tribal: PerSize<{ enablers: number; payoffs: number }>;
  };
  /** Deck options on the Build page. */
  buildOptions: {
    /** Most builds planned for one set of settings. */
    maxBuilds: number;
    /** Most options shown. */
    maxOptions: number;
    /** Rank points for an option that uses every picked color. */
    allColorsBonus: number;
    /** Rank points for an option that also meets the picked secondary style. */
    secondaryBonus: number;
    /** An option sharing at least this share of its spells with a stronger one is dropped. */
    duplicateShare: number;
    /** Without a picked primary style, at most this many options of any one style. */
    maxPerStyle: number;
  };
  /** How the builder uses the learned plans and card data (config/learned/, data/learned.json). */
  learned?: {
    /**
     * Best fit only builds a theme when the pool holds at least what the
     * lower quarter of its real decks do; a picked style keeps the hand-set minimums.
     */
    quartileMinimums: boolean;
    /** Theme cards fill toward the median of real decks, not only to the minimum. */
    fillToTarget: boolean;
    /**
     * Best fit picks a plan by score, per size (see plan.ts): liftPower
     * scales the theme's lift over bulk, smoothed by liftSmoothing copies;
     * shapeSharpness scales how far the pool's curve sits from a shape's.
     */
    plan: PerSize<{
      /** Whether this size builds with the learned plans at all; off keeps the hand-set builder. */
      use: boolean;
      liftPower: number;
      liftSmoothing: number;
      shapeSharpness: number;
      /** How much a theme card's learned fit to the plan adds to its count (times the log of the fit). */
      cardFit: number;
      /** Plan score points per deck score point when best fit compares the plans it built. */
      deckScoreWeight: number;
    }>;
    /** Not read: the per-commander data it weighed is gone. Kept so the config format stays. */
    commanderShare: number;
    /** A style the commander's own text rewards gets its prior raised by this times its pull. */
    pullBoost: number;
    /** Themes best fit builds, best plan scores first. */
    candidates: number;
    /**
     * Learned card selection per size, in objective points (see select.ts):
     * fit per log of a card's tag and card lift for the plan, pairs per log
     * lift of pairs per spell, cardPair scales draft card pairs against tag
     * pairs, combos per complete combo at bracket weight 1, largeCombos lets
     * three-card combos count at 60, 40, and 20, rules scales the
     * hand-written synergy rules. Commander builds skip learned selection, so
     * the 100 row and `commander` (the per-commander data it weighed is gone)
     * are not read; both stay so the config format stays.
     */
    selection?: PerSize<{
      fit: number;
      commander: number;
      pairs: number;
      cardPair: number;
      combos: number;
      largeCombos: boolean;
      rules: number;
    }>;
    /**
     * Objective points per copy a role or card type sits outside the middle
     * half of real decks of the plan, so each plan keeps its own shape.
     */
    profileWeight: number;
  };
  /**
   * Combos from Commander Spellbook (data/learned.json). The learning script
   * keeps combos with one of these standalone results; the builder weighs a
   * combo by its bracket tag and the deck size.
   */
  combos: {
    results: string[];
    /** Weight per Spellbook bracket tag; Ruthless counts only when the pool holds every piece. */
    brackets: Record<string, number>;
    weight: PerSize<number>;
  };
  /** The grow builder (grow.ts): every deck at every size but secondary styles and tribes below 100 (`growBuilds`). */
  grow: GrowWeights;
  /** The plan picker (grow.ts): one score for best fit, the Build page's options, and the Analyze pane. */
  picker: PickerWeights;
  /**
   * Pick penalties, in card strength points, for spells that strain a
   * multi-color mana base: pips of a secondary or splash color, double pips,
   * and early plays that need the color on turn one or two.
   */
  castability: {
    secondaryPip: number;
    doubleSecondary: number;
    earlySecondary: number;
    splashPip: number;
    splashDouble: number;
    splashEarly: number;
  };
}

/** Judgment constants of the grow builder; why each is set as it is: docs/builder.md. */
export interface GrowWeights {
  /** Best fit: a theme whose pool holds this many times its floors counts in full; less scores less. */
  marginFull: number;
  /** Best fit: richness over plain bulk counts up to this. */
  richnessCap: number;
  /** Seed this much over the payoff floor when both halves of the pool hold twice their floors. */
  richSeed: number;
  /** Copies a commander's theme job counts as; the rules count it as one card. */
  commanderCredit: number;
  /** Best fit: a theme the commander pays off scores this much higher. */
  commanderPlan: number;
  /** Off-plan payoffs at or above this weight need their own setup in the deck. */
  offPlanGateWeight: number;
  /** A theme card whose mana value slot is already at its curve target counts this much. */
  fullSlot: number;
  /** Extra value for the plan's setup in the role and curve fills while the deck sits at its setup floor. */
  setupPull: number;
  /** The setup pull fades to nothing at this multiple of the setup floor. */
  setupTarget: number;
  /** Extra value for the plan's payoffs the setup covers in the role and curve fills, fading out at `setupTarget` times the payoff floor. */
  payoffPull: number;
  /** A plain shape takes creatures first until this share of the way from its creature minimum to its maximum (0 is the minimum). */
  creatureFill: number;
  /** A style whose pool reaches this share of its floors is offered as short (note and nearest deck); below it, left out. */
  nearMargin: number;
}

/** The plan picker's constants (pickScore in grow.ts): how finished decks of different plans compare. */
export interface PickerWeights {
  /** A theme leads a plain shape only when its score is this many times the shape's, so richness noise on plain bulk does not pick it. */
  themeMargin: number;
  /** A theme's setup or payoff counts as deep at this multiple of its floor. */
  depthFull: number;
  /** The share of its score a theme deck gives up for each side (setup, payoff) left at the bare floor. */
  depthWeight: number;
  /** Richness counts above 1 only beyond this many standard errors of its count (z over the square root of the expected theme cards). */
  richnessZ: number;
  /** The share of spells the mana casts on curve counts to this power (0 leaves it out). */
  castWeight: number;
  /** Each color a request's color set has past the first costs this share of the score (not under a commander). */
  colorCost: number;
  /** Scores are rounded to this step; plans within it tie and the tie goes to Midrange, Aggro, Control, then themes. 0 keeps them whole. */
  scoreStep: number;
}

export interface StrengthEffect {
  label: string;
  value: number;
  /** The effect over tags: every card in a pack without the labeller's reading, and the fallback. */
  match: Matcher;
  /** The effect over the labeller's reading, when the pack carries it (`cardHasEffect`). */
  labels?: LabelClause[];
}

/** Weights for the card strength score; see packages/core/src/strength.ts. */
export interface CardStrengthConfig {
  version: string;
  base: number;
  min: number;
  max: number;
  /** Popularity: 1 minus rank over maxRank, times weight; unranked cards get the unranked share. */
  rank: { weight: number; maxRank: number; unranked: number };
  /** Creature stats against expectedPerMv times mana value (at least expectedMin). */
  body: { expectedPerMv: number; expectedMin: number; perPoint: number; min: number; max: number };
  /** Creature keyword values, summed and capped. */
  keywords: Record<string, number>;
  keywordCap: number;
  effects: StrengthEffect[];
  effectCap: number;
  instantSpeed: number;
  /** Noncreature spells: perMv times (pivotMv minus mana value), clamped. */
  cheapSpell: { pivotMv: number; perMv: number; min: number; max: number };
  /** Per colored pip beyond the first. */
  extraPipPenalty: number;
  planeswalker: number;
  /** Theme cards below this strength do not count toward a theme's viability. */
  themeMinStrength: number;
}

export interface BulkBrewConfig {
  deckTemplates: DeckTemplatesConfig;
  curveProfiles: CurveProfilesConfig;
  roles: RolesConfig;
  archetypes: ArchetypesConfig;
  synergyRules: SynergyRulesConfig;
  landRules: LandRulesConfig;
  builderWeights: BuilderWeightsConfig;
  cardStrength: CardStrengthConfig;
  /** Setup and payoff jobs per themed style, read from oracle text, type lines, and tags. */
  themeRules: ThemeRulesFile;
  /** What each ability of a card depends on, read from its rules text (card-needs.ts). */
  cardNeeds: CardNeedsConfig;
  /** Each style's mean tally per bulk card of each color class (config/theme-bulk.json), when bundled. */
  themeBulk?: ThemeBulkConfig;
  /** Plan profiles and tag data learned from real decks (config/learned/), when bundled. */
  learned?: LearnedConfig;
  /**
   * The card score on the reading (config/card-score.json, card-score.ts), when loaded. No
   * builder reads it, so it is not part of the config version and the apps do not bundle it.
   */
  cardScore?: CardScoreConfig;
}

/** File name in config/ for each required bundle key. */
export const CONFIG_FILES: Record<
  Exclude<keyof BulkBrewConfig, 'learned' | 'themeBulk' | 'cardScore'>,
  string
> = {
  deckTemplates: 'deck-templates.json',
  curveProfiles: 'curve-profiles.json',
  roles: 'roles.json',
  archetypes: 'archetypes.json',
  synergyRules: 'synergy-rules.json',
  landRules: 'land-rules.json',
  builderWeights: 'builder-weights.json',
  cardStrength: 'card-strength.json',
  themeRules: 'theme-rules.json',
  cardNeeds: 'card-needs.json',
};

/** The bulk baseline in config/, written by npm run theme:bulk; optional like the learned files. */
export const THEME_BULK_FILE = 'theme-bulk.json';

/** The card score's file in config/; optional, since no builder reads it. */
export const CARD_SCORE_FILE = 'card-score.json';

/** Files in config/learned/ for each part of the learned config. */
export const LEARNED_FILES: Record<keyof LearnedConfig, string> = {
  plans: 'plans.json',
  tags: 'tags.json',
};

/** One string a deck records so a rebuild can be traced to the config that made it. */
export function configVersion(c: BulkBrewConfig): string {
  const learned = c.learned ? [`p${c.learned.plans.version}`, `g${c.learned.tags.version}`] : [];
  return [
    `t${c.deckTemplates.version}`,
    `c${c.curveProfiles.version}`,
    `r${c.roles.version}`,
    `a${c.archetypes.version}`,
    `s${c.synergyRules.version}`,
    `l${c.landRules.version}`,
    `w${c.builderWeights.version}`,
    `k${c.cardStrength.version}`,
    `h${c.themeRules.version}`,
    `n${c.cardNeeds.version}`,
    ...(c.themeBulk ? [`q${c.themeBulk.version}`] : []),
    ...learned,
  ].join('.');
}

/** A per-size value; Commander falls back to the 60-card value. */
export function forSize<T>(table: PerSize<T>, size: number): T {
  if (size === 100) return table['100'] ?? table['60'];
  return table[String(size) as SizeKey];
}

/** A synergy style's pool minimums for a size; Commander scales the 60-card ones unless given. */
export function minimumsFor(
  c: BulkBrewConfig,
  a: SynergyArchetype,
  size: number,
): { enablers: number; payoffs: number } {
  return configMinimums(c, a, size);
}

function configMinimums(
  c: BulkBrewConfig,
  a: SynergyArchetype,
  size: number,
): { enablers: number; payoffs: number } {
  if (size !== 100) return a.minimums[String(size) as SizeKey];
  if (a.minimums['100']) return a.minimums['100'];
  const k = c.builderWeights.commander.minimumScale;
  return {
    enablers: Math.ceil(a.minimums['60'].enablers * k),
    payoffs: Math.ceil(a.minimums['60'].payoffs * k),
  };
}

/** An archetype's role overrides for a size, as written; Commander uses the template's roles. */
export function roleOverridesFor(
  a: Archetype | undefined,
  size: number,
): Record<string, QuotaEntry> | undefined {
  if (size === 100) return undefined;
  return a?.roleOverrides?.[String(size) as SizeKey];
}

/**
 * Whether quotas take their `labels` numbers: the cards come from a pack that
 * carries the labeller's reading (`read`: `CardIndex.read`, `cardIsRead`)
 * and some role reads it. The numbers go with the reading as a whole, not one
 * role: card flow's hold the cards card advantage gave up when it moved.
 */
export function quotasOnLabels(config: BulkBrewConfig, read: boolean): boolean {
  return read && config.roles.roles.some((r) => r.labels);
}

/**
 * The quotas a deck reads from written entries: with `onLabels`
 * (`quotasOnLabels`), an entry's `labels` numbers where it gives them, else
 * its `min` and `target`. A role whose entry has no numbers for the deck is
 * left out: it is not asked for.
 */
export function resolveQuotas(
  entries: Record<string, QuotaEntry>,
  onLabels: boolean,
): Record<string, RoleQuota> {
  const out: Record<string, RoleQuota> = {};
  for (const [id, e] of Object.entries(entries)) {
    if (onLabels && e.labels) out[id] = { ...e.labels };
    else if (e.min !== undefined && e.target !== undefined)
      out[id] = { min: e.min, target: e.target };
  }
  return out;
}

export function templateFor(c: BulkBrewConfig, size: DeckSize): DeckTemplate {
  const t = c.deckTemplates.templates[String(size)];
  if (!t) throw new Error(`no deck template for size ${size}`);
  return t;
}

export function curveProfileFor(c: BulkBrewConfig, id: string): CurveProfile {
  const p = c.curveProfiles.profiles.find((x) => x.id === id);
  if (!p) throw new Error(`no curve profile "${id}"`);
  return p;
}

export function archetypeById(c: BulkBrewConfig, id: string): Archetype {
  const a = c.archetypes.archetypes.find((x) => x.id === id);
  if (!a) throw new Error(`no archetype "${id}"`);
  return a;
}

/** Every tag slug referenced anywhere in the bundle, for checking against the pack. */
export function collectTagReferences(c: BulkBrewConfig): Set<string> {
  const out = new Set<string>();
  const take = (m: Matcher | undefined) => {
    for (const clause of m ?? []) {
      for (const t of clause.anyTags ?? []) out.add(t);
      for (const t of clause.allTags ?? []) out.add(t);
      for (const t of clause.excludeTags ?? []) out.add(t);
    }
  };
  for (const r of c.roles.roles) take(r.match);
  for (const a of c.archetypes.archetypes) {
    if (a.kind === 'synergy') {
      take(a.enablers);
      take(a.payoffs);
    }
  }
  for (const s of c.synergyRules.rules) {
    take(s.enabler);
    take(s.payoff);
  }
  for (const e of c.cardStrength.effects) take(e.match);
  const mono = c.landRules.mono;
  for (const t of [...(mono?.drawbackTags ?? []), ...Object.values(mono?.planTags ?? {}).flat()])
    out.add(t);
  for (const s of Object.values(c.themeRules?.styles ?? {}))
    for (const rule of [...(s.setup ?? []), ...(s.payoff ?? []), ...(s.exclude ?? [])])
      for (const t of [...(rule.anyTags ?? []), ...(rule.allTags ?? []), ...(rule.notTags ?? [])])
        out.add(t);
  for (const t of Object.keys(c.cardNeeds?.credits?.themeTags ?? {})) out.add(t);
  // Learned weights and pairs too: a tag the pack renames would silently lose its weight.
  for (const fit of Object.values(c.learned?.tags.fit ?? {}))
    for (const t of Object.keys(fit)) out.add(t);
  for (const [a, b] of c.learned?.tags.pairs ?? []) out.add(a).add(b);
  for (const t of [...DERIVED_TAGS, ...LAND_TAGS]) out.add(t);
  return out;
}

const CARD_TYPES = new Set<string>([
  'creature',
  'instant',
  'sorcery',
  'enchantment',
  'artifact',
  'planeswalker',
  'battle',
  'land',
  'kindred',
]);

const COLORS = new Set<string>(['W', 'U', 'B', 'R', 'G']);

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function checkMatcher(where: string, m: unknown, problems: string[]): void {
  if (!Array.isArray(m) || m.length === 0) {
    problems.push(`${where}: matcher must be a non-empty list of clauses`);
    return;
  }
  m.forEach((clause: unknown, i) => {
    const w = `${where}[${i}]`;
    if (!clause || typeof clause !== 'object') {
      problems.push(`${w}: clause must be an object`);
      return;
    }
    const c = clause as MatcherClause;
    const keys = Object.keys(c);
    if (keys.length === 0) problems.push(`${w}: empty clause would match every card`);
    const listKeys: (keyof MatcherClause)[] = [
      'anyTags',
      'allTags',
      'excludeTags',
      'anyKeywords',
      'types',
      'anyTypes',
      'excludeTypes',
      'typeLineAny',
      'excludeTypeLine',
    ];
    const knownKeys = new Set<string>([...listKeys, 'derived', 'minMv', 'maxMv']);
    for (const k of keys) {
      if (!knownKeys.has(k))
        problems.push(`${w}: unknown key "${k}" (a typo here would match every card)`);
    }
    for (const k of listKeys) {
      const v = c[k];
      if (v !== undefined && (!Array.isArray(v) || v.some((x) => typeof x !== 'string'))) {
        problems.push(`${w}.${k}: must be a list of strings`);
      }
    }
    for (const k of ['types', 'anyTypes', 'excludeTypes'] as const) {
      for (const t of c[k] ?? []) {
        if (!CARD_TYPES.has(t)) problems.push(`${w}.${k}: unknown card type "${t}"`);
      }
    }
    if (c.derived !== undefined && !DERIVED_PREDICATES.includes(c.derived)) {
      problems.push(`${w}.derived: unknown predicate "${String(c.derived)}"`);
    }
    if (c.minMv !== undefined && !isNum(c.minMv)) problems.push(`${w}.minMv: must be a number`);
    if (c.maxMv !== undefined && !isNum(c.maxMv)) problems.push(`${w}.maxMv: must be a number`);
    const onlyExclusions = keys.every(
      (k) => k === 'excludeTags' || k === 'excludeTypes' || k === 'excludeTypeLine',
    );
    if (onlyExclusions) problems.push(`${w}: clause needs a positive condition`);
  });
}

const LABEL_SIDES = new Set<string>(['yours', 'opponents', 'both']);
const LABEL_SCOPES = new Set<string>(['one', 'several', 'all']);
const LABEL_SPEEDS = new Set<string>(['instant', 'sorcery']);

/** The label fields of a label clause, apart from the clauses over its other labels. */
const LABEL_LIST_KEYS = [
  'anyLabels',
  'kinds',
  'notKinds',
  'sides',
  'scopes',
  'speeds',
  'objects',
  'notObjects',
  'limits',
  'notLimits',
  'notCost',
  'costs',
  'tokenTypes',
  'tokenSubtypes',
  'tokenKeywords',
  'durations',
  'stats',
  'notNeeds',
  'keywords',
  'notKeywords',
] as const;

/** The label clause fields that hold a want of the label's own ability. */
const ABILITY_WANT_KEYS = ['abilityWant', 'notAbilityWant'] as const;

/** The label clause fields that hold a clause over the card's other labels. */
const BESIDE_KEYS = ['sameAbility', 'notSameAbility', 'notSameCard'] as const;

/** The label fields that are not lists of strings. */
const LABEL_OTHER_KEYS = [
  'repeatable',
  'condition',
  'varies',
  'amountX',
  'maxCostMana',
  'maxCostLife',
  'unless',
  'minAmount',
  'maxAmount',
  'minSpent',
  'faces',
  'tokenTemporary',
  'tokenCapped',
  'minUses',
] as const;

function checkLabelFields(w: string, c: LabelClause, problems: string[]): void {
  for (const k of LABEL_LIST_KEYS) {
    const v = c[k];
    if (
      v !== undefined &&
      (!Array.isArray(v) || v.length === 0 || v.some((x) => typeof x !== 'string'))
    )
      problems.push(`${w}.${k}: must be a non-empty list of strings`);
  }
  for (const [k, allowed] of [
    ['sides', LABEL_SIDES],
    ['scopes', LABEL_SCOPES],
    ['speeds', LABEL_SPEEDS],
  ] as const)
    for (const x of c[k] ?? [])
      if (!allowed.has(x)) problems.push(`${w}.${k}: unknown value "${x}"`);
  for (const k of ['limits', 'notLimits', 'stats'] as const)
    for (const re of c[k] ?? []) {
      try {
        new RegExp(re);
      } catch {
        problems.push(`${w}.${k}: bad regular expression "${re}"`);
      }
    }
  for (const k of [
    'repeatable',
    'condition',
    'varies',
    'amountX',
    'tokenTemporary',
    'tokenCapped',
  ] as const)
    if (c[k] !== undefined && typeof c[k] !== 'boolean')
      problems.push(`${w}.${k}: must be true or false`);
  for (const k of [
    'maxCostMana',
    'maxCostLife',
    'minAmount',
    'maxAmount',
    'minSpent',
    'minUses',
  ] as const)
    if (c[k] !== undefined && !isNum(c[k])) problems.push(`${w}.${k}: must be a number`);
  const u = c.unless;
  if (u !== undefined && typeof u !== 'boolean') {
    const bounds = u && typeof u === 'object' && !Array.isArray(u) ? Object.keys(u) : [];
    if (
      !bounds.length ||
      bounds.some((k) => k !== 'minMana' && k !== 'maxMana') ||
      bounds.some((k) => !isNum((u as Record<string, unknown>)[k]))
    )
      problems.push(`${w}.unless: must be true, false, or { minMana, maxMana } with numbers`);
    else if (isNum(u.minMana) && isNum(u.maxMana) && u.minMana > u.maxMana)
      problems.push(`${w}.unless: minMana is above maxMana`);
  }
  if (
    c.faces !== undefined &&
    (!Array.isArray(c.faces) || c.faces.length === 0 || c.faces.some((x) => !isNum(x)))
  )
    problems.push(`${w}.faces: must be a non-empty list of numbers`);
}

const WANT_LIST_KEYS = [
  'events',
  'states',
  'kinds',
  'types',
  'anyTypes',
  'subtypes',
  'limits',
  'notLimits',
  'counters',
  'strengths',
  'who',
  'from',
  'spends',
] as const;
/** The closed values of a want's fields (labeller/wants-grammar.ts). */
const WANT_VALUES: Partial<Record<(typeof WANT_LIST_KEYS)[number], Set<string>>> = {
  strengths: new Set(['needs', 'scales', 'bonus', 'drawback']),
  who: new Set(['you', 'opponent', 'any']),
  from: new Set(['trigger', 'condition', 'cost', 'effect']),
  spends: new Set(['sacrifice', 'discard', 'exile', 'tuck']),
};

/** Problems in a label clause's `want`; its event and state names are checked by npm run config:check. */
function checkWantClause(w: string, c: unknown, problems: string[]): void {
  if (!c || typeof c !== 'object' || Array.isArray(c)) {
    problems.push(`${w}: must be an object`);
    return;
  }
  const want = c as WantClause;
  for (const k of Object.keys(want))
    if (
      !(WANT_LIST_KEYS as readonly string[]).includes(k) &&
      !['self', 'opponents', 'maxThreshold', 'minThreshold', 'atMost'].includes(k)
    )
      problems.push(`${w}: unknown key "${k}"`);
  for (const k of ['maxThreshold', 'minThreshold'] as const)
    if (want[k] !== undefined && (!Number.isInteger(want[k]) || want[k] < 1))
      problems.push(`${w}.${k}: must be a whole number of at least 1`);
  for (const k of WANT_LIST_KEYS) {
    const v = want[k];
    if (v === undefined) continue;
    if (!Array.isArray(v) || v.length === 0 || v.some((x) => typeof x !== 'string')) {
      problems.push(`${w}.${k}: must be a non-empty list of strings`);
      continue;
    }
    for (const x of v as string[])
      if (WANT_VALUES[k] && !WANT_VALUES[k].has(x))
        problems.push(`${w}.${k}: unknown value "${x}"`);
  }
  for (const k of ['limits', 'notLimits'] as const)
    for (const re of want[k] ?? []) {
      try {
        new RegExp(re);
      } catch {
        problems.push(`${w}.${k}: bad regular expression "${re}"`);
      }
    }
  for (const k of ['self', 'opponents', 'atMost'] as const)
    if (want[k] !== undefined && typeof want[k] !== 'boolean')
      problems.push(`${w}.${k}: must be true or false`);
  // Without one of these the clause would take any want at all.
  const positive = [
    'events',
    'states',
    'kinds',
    'types',
    'anyTypes',
    'subtypes',
    'limits',
    'counters',
    'spends',
  ];
  if (!positive.some((k) => want[k as keyof WantClause] !== undefined))
    problems.push(`${w}: needs a positive condition (${positive.join(', ')})`);
}

/** Problems in the clauses that supply a resource: each reads the card's labels or its own wants. */
function checkSupplyLabels(where: string, m: unknown, problems: string[]): void {
  checkLabelMatcher(where, m, problems);
  if (Array.isArray(m))
    m.forEach((c: unknown, i) => {
      const l = c as LabelClause | undefined;
      if (l && typeof l === 'object' && l.anyLabels === undefined && l.want === undefined)
        problems.push(`${where}[${i}]: a supply clause needs "anyLabels" or "want"`);
    });
}

/** The land rules' label clause lists, each with where it sits. */
export function landLabelClauses(lr: LandRulesConfig): [string, LabelClause[]][] {
  const l = lr.labels;
  const out: [string, LabelClause[]][] = [];
  if (l?.manaSource?.land) out.push(['landRules.labels.manaSource.land', l.manaSource.land]);
  if (l?.manaSource?.mana) out.push(['landRules.labels.manaSource.mana', l.manaSource.mana]);
  if (l?.utility) out.push(['landRules.labels.utility', l.utility]);
  if (l?.drawback) out.push(['landRules.labels.drawback', l.drawback]);
  for (const [style, m] of Object.entries(l?.plan ?? {}))
    out.push([`landRules.labels.plan.${style}`, m]);
  return out;
}

/**
 * Problems in a role's label clauses (RoleDef.labels). Label ids and kinds, and
 * want events and states, are checked against config/labels.json and
 * config/labeller.json by npm run config:check, which loads them.
 */
export function checkLabelMatcher(where: string, m: unknown, problems: string[]): void {
  if (!Array.isArray(m) || m.length === 0) {
    problems.push(`${where}: must be a non-empty list of clauses`);
    return;
  }
  m.forEach((clause: unknown, i) => {
    const w = `${where}[${i}]`;
    if (!clause || typeof clause !== 'object') {
      problems.push(`${w}: clause must be an object`);
      return;
    }
    const c = clause as LabelClause;
    const card: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(c)) {
      if (
        (LABEL_LIST_KEYS as readonly string[]).includes(k) ||
        (LABEL_OTHER_KEYS as readonly string[]).includes(k) ||
        (BESIDE_KEYS as readonly string[]).includes(k) ||
        (ABILITY_WANT_KEYS as readonly string[]).includes(k) ||
        k === 'want'
      )
        continue;
      if (['anyTags', 'allTags', 'excludeTags', 'derived'].includes(k))
        problems.push(`${w}: "${k}" reads tags; a label clause may not`);
      else card[k] = v;
    }
    const labelled = c.anyLabels !== undefined;
    if (!labelled && LABEL_LIST_KEYS.some((k) => c[k] !== undefined))
      problems.push(`${w}: label fields need "anyLabels"`);
    for (const k of [...LABEL_OTHER_KEYS, ...BESIDE_KEYS, ...ABILITY_WANT_KEYS] as const)
      if (!labelled && c[k] !== undefined) problems.push(`${w}: "${k}" needs "anyLabels"`);
    // A label or a want is a positive condition, so exclusions alone are fine beside one.
    const positive = labelled || c.want !== undefined;
    if (Object.keys(card).length) {
      const own: string[] = [];
      checkMatcher(w, [card], own);
      problems.push(
        ...own
          .filter((p) => !(positive && p.endsWith('clause needs a positive condition')))
          .map((p) => p.replace(`${w}[0]`, w)),
      );
    } else if (!positive) problems.push(`${w}: empty clause would match every card`);
    checkLabelFields(w, c, problems);
    if (c.want !== undefined) checkWantClause(`${w}.want`, c.want, problems);
    for (const k of ABILITY_WANT_KEYS)
      if (c[k] !== undefined) checkWantClause(`${w}.${k}`, c[k], problems);
    for (const k of BESIDE_KEYS) {
      const s = c[k];
      if (s === undefined) continue;
      if (!s || typeof s !== 'object' || s.anyLabels === undefined)
        problems.push(`${w}.${k}: must be a clause with "anyLabels"`);
      else {
        const extra = Object.keys(s).filter(
          (x) =>
            !(LABEL_LIST_KEYS as readonly string[]).includes(x) &&
            !(LABEL_OTHER_KEYS as readonly string[]).includes(x),
        );
        if (extra.length) problems.push(`${w}.${k}: only label fields, not ${extra.join(', ')}`);
        checkLabelFields(`${w}.${k}`, s, problems);
      }
    }
  });
}

function checkQuota(where: string, q: Partial<RoleQuota>, problems: string[]): void {
  if (!isNum(q.min) || !isNum(q.target) || q.min < 0) {
    problems.push(`${where}: min and target must be numbers, min at least 0`);
  } else if (q.min > q.target) {
    problems.push(`${where}: min ${q.min} exceeds target ${q.target}`);
  }
}

/** Quota entries: `min` and `target` together, `labels`, or both. */
function checkQuotas(
  where: string,
  quotas: Record<string, QuotaEntry> | undefined,
  roleIds: Set<string>,
  problems: string[],
): void {
  for (const [id, q] of Object.entries(quotas ?? {})) {
    if (!roleIds.has(id)) problems.push(`${where}: unknown role "${id}"`);
    if (!q || typeof q !== 'object') {
      problems.push(`${where}.${id}: must be an object`);
      continue;
    }
    const extra = Object.keys(q).filter((k) => !['min', 'target', 'labels'].includes(k));
    if (extra.length) problems.push(`${where}.${id}: unknown keys ${extra.join(', ')}`);
    if (q.min !== undefined || q.target !== undefined || q.labels === undefined)
      checkQuota(`${where}.${id}`, q, problems);
    if (q.labels === undefined) continue;
    if (!q.labels || typeof q.labels !== 'object')
      problems.push(`${where}.${id}.labels: must be an object`);
    else checkQuota(`${where}.${id}.labels`, q.labels, problems);
  }
}

function checkTypeMix(where: string, t: Partial<TypeMix> | undefined, problems: string[]): void {
  if (!t) return;
  for (const [k, v] of Object.entries(t)) {
    if (!isNum(v) || v < 0 || v > 1)
      problems.push(`${where}.${k}: must be a share between 0 and 1`);
  }
  if (isNum(t.creatureMin) && isNum(t.creatureMax) && t.creatureMin > t.creatureMax) {
    problems.push(`${where}: creatureMin exceeds creatureMax`);
  }
}

/** Problems with config/settings.defaults.json, which carries no version; empty means valid. */
export function validateSettings(s: unknown): string[] {
  if (!s || typeof s !== 'object') return ['settings: must be an object'];
  const o = s as Partial<Settings>;
  const problems: string[] = [];
  for (const size of [100, 60, 40, 20] as const) {
    const n = o.maxCopies?.[size];
    if (!isNum(n) || !Number.isInteger(n) || n < 1)
      problems.push(`settings.maxCopies.${size}: must be a whole number of at least 1`);
  }
  for (const k of ['unlimitedBasics', 'includeUnsets', 'showArt'] as const)
    if (typeof o[k] !== 'boolean') problems.push(`settings.${k}: must be true or false`);
  if (
    o.rarities !== undefined &&
    (!Array.isArray(o.rarities) || o.rarities.some((r) => !RARITIES.includes(r)))
  )
    problems.push(`settings.rarities: must be a list of ${RARITIES.join(', ')}`);
  return problems;
}

/** Shape and cross-reference checks. Returns human-readable problems; empty means valid. */
export function validateConfig(c: BulkBrewConfig): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(CONFIG_FILES) as (keyof typeof CONFIG_FILES)[]) {
    const file = c[key] as { version?: unknown } | undefined;
    if (!file || typeof file !== 'object') problems.push(`${key}: missing`);
    else if (typeof file.version !== 'string' || !file.version) {
      problems.push(`${key}: version must be a non-empty string`);
    }
  }
  if (problems.length) return problems;

  const roleIds = new Set<string>();
  for (const r of c.roles.roles) {
    if (roleIds.has(r.id)) problems.push(`roles: duplicate id "${r.id}"`);
    roleIds.add(r.id);
    if (!r.label) problems.push(`roles.${r.id}: label missing`);
    checkMatcher(`roles.${r.id}.match`, r.match, problems);
    if (r.labels !== undefined) checkLabelMatcher(`roles.${r.id}.labels`, r.labels, problems);
  }

  const profileIds = new Set<string>();
  for (const p of c.curveProfiles.profiles) {
    if (profileIds.has(p.id)) problems.push(`curveProfiles: duplicate id "${p.id}"`);
    profileIds.add(p.id);
    if (!Array.isArray(p.shape) || p.shape.length !== 7 || !p.shape.every(isNum)) {
      problems.push(`curveProfiles.${p.id}: shape needs 7 numbers (mana value 1 to 7+)`);
    } else {
      const sum = p.shape.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - 1) > 0.01)
        problems.push(`curveProfiles.${p.id}: shape sums to ${sum.toFixed(3)}, not 1`);
      if (p.shape.some((v) => v < 0))
        problems.push(`curveProfiles.${p.id}: shares cannot be negative`);
    }
  }

  for (const key of [...SIZE_KEYS, '100'] as const) {
    const t = c.deckTemplates.templates[key];
    if (!t) {
      problems.push(`deckTemplates: missing template for ${key}`);
      continue;
    }
    const w = `deckTemplates.${key}`;
    if (t.size !== Number(key)) problems.push(`${w}: size ${t.size} does not match key`);
    if (!isNum(t.baseLands) || t.baseLands <= 0) problems.push(`${w}: baseLands must be positive`);
    const f = t.landFormula;
    if (!f || !isNum(f.referenceMv) || !isNum(f.slopePerMv) || !isNum(f.min) || !isNum(f.max)) {
      problems.push(`${w}.landFormula: referenceMv, slopePerMv, min, max must be numbers`);
    } else {
      if (f.min > t.baseLands || t.baseLands > f.max) {
        problems.push(`${w}.landFormula: baseLands ${t.baseLands} outside [${f.min}, ${f.max}]`);
      }
      if (f.max >= t.size) problems.push(`${w}.landFormula: max lands must leave room for spells`);
      for (const [k, v] of Object.entries(f.credits ?? {})) {
        if (!isNum(v) || v < 0)
          problems.push(`${w}.landFormula.credits.${k}: must be a non-negative number`);
      }
      for (const k of [
        'rockCheap',
        'rockThree',
        'dorkCheap',
        'dorkThree',
        'landRamp',
        'mdfcLand',
      ]) {
        if (!(k in (f.credits ?? {}))) problems.push(`${w}.landFormula.credits: missing ${k}`);
      }
    }
    if (!profileIds.has(t.curveProfile))
      problems.push(`${w}: unknown curve profile "${t.curveProfile}"`);
    checkTypeMix(`${w}.typeMix`, t.typeMix, problems);
    for (const k of [
      'creatureMin',
      'creatureMax',
      'instantSorceryMin',
      'noncreaturePermanentMax',
    ]) {
      if (!(k in (t.typeMix ?? {}))) problems.push(`${w}.typeMix: missing ${k}`);
    }
    checkQuotas(`${w}.roles`, t.roles, roleIds, problems);
    if (!isNum(t.maxCopies) || t.maxCopies < 1) problems.push(`${w}: maxCopies must be at least 1`);
    const cc = t.copyCaps;
    if (!cc || !isNum(cc.legendary) || !isNum(cc.expensiveMv) || !isNum(cc.expensive))
      problems.push(`${w}.copyCaps: legendary, expensiveMv, and expensive must be numbers`);
    else if (cc.legendary < 1 || cc.expensive < 1)
      problems.push(`${w}.copyCaps: limits must be at least 1`);
    const hc = t.halfCast;
    if (
      hc !== undefined &&
      (!isNum(hc.turn) ||
        hc.turn < 1 ||
        !isNum(hc.minChance) ||
        hc.minChance < 0 ||
        hc.minChance > 1)
    )
      problems.push(`${w}.halfCast: turn must be at least 1 and minChance from 0 to 1`);
    if (!t.tolerances || !isNum(t.tolerances.curve) || !isNum(t.tolerances.typeMix)) {
      problems.push(`${w}.tolerances: curve and typeMix must be numbers`);
    }
  }

  const archetypeIds = new Set<string>();
  for (const a of c.archetypes.archetypes) {
    const w = `archetypes.${a.id}`;
    if (archetypeIds.has(a.id)) problems.push(`archetypes: duplicate id "${a.id}"`);
    archetypeIds.add(a.id);
    if (a.kind !== 'synergy' && a.kind !== 'composition') {
      problems.push(`${w}: kind must be synergy or composition`);
      continue;
    }
    if (!a.label || !a.description) problems.push(`${w}: label and description required`);
    if (!profileIds.has(a.curveProfile))
      problems.push(`${w}: unknown curve profile "${a.curveProfile}"`);
    for (const key of SIZE_KEYS) {
      const over = a.roleOverrides?.[key];
      checkQuotas(`${w}.roleOverrides.${key}`, over, roleIds, problems);
      // An override replaces the template's entry whole, so it gives numbers for the same
      // readings: one without `labels` would put tag numbers on a deck read from labels.
      const base = c.deckTemplates.templates[key]?.roles ?? {};
      for (const [id, q] of Object.entries(over ?? {})) {
        const b = base[id];
        if (!q || !b) continue;
        if ((q.labels === undefined) !== (b.labels === undefined))
          problems.push(
            `${w}.roleOverrides.${key}.${id}: gives labels numbers only where the template does`,
          );
        if ((q.min === undefined) !== (b.min === undefined))
          problems.push(
            `${w}.roleOverrides.${key}.${id}: gives tag numbers only where the template does`,
          );
      }
    }
    // roleOverridesFor reads only these sizes; any other key would be ignored without a word.
    for (const key of Object.keys(a.roleOverrides ?? {}))
      if (!(SIZE_KEYS as readonly string[]).includes(key))
        problems.push(`${w}.roleOverrides: size "${key}" is not 60, 40, or 20`);
    checkTypeMix(`${w}.typeMixOverrides`, a.typeMixOverrides, problems);
    // Overrides replace template values one key at a time, so check the merged result
    // (Commander's too: the grow builder merges them there).
    for (const key of [...SIZE_KEYS, '100'] as const) {
      const t = c.deckTemplates.templates[key];
      if (!t?.typeMix || !a.typeMixOverrides) continue;
      const merged = { ...t.typeMix, ...a.typeMixOverrides };
      if (merged.creatureMin > merged.creatureMax)
        problems.push(`${w}.typeMixOverrides: creatureMin exceeds creatureMax for size ${key}`);
      if (merged.creatureMin + merged.instantSorceryMin > 1)
        problems.push(
          `${w}.typeMixOverrides: creature and spell minimums exceed 1 for size ${key}`,
        );
    }
    if (a.kind === 'synergy') {
      checkMatcher(`${w}.enablers`, a.enablers, problems);
      checkMatcher(`${w}.payoffs`, a.payoffs, problems);
      for (const key of [...SIZE_KEYS, '100'] as const) {
        const m = a.minimums?.[key];
        if (key === '100' && m === undefined) continue;
        if (!m || !isNum(m.enablers) || !isNum(m.payoffs)) {
          problems.push(`${w}.minimums.${key}: enablers and payoffs must be numbers`);
        }
      }
      if (!isNum(a.synergyWeight) || a.synergyWeight <= 0)
        problems.push(`${w}: synergyWeight must be positive`);
      for (const col of a.colors ?? [])
        if (!COLORS.has(col)) problems.push(`${w}.colors: unknown color "${col}"`);
    }
  }
  if (!c.archetypes.archetypes.some((a) => a.kind === 'composition')) {
    problems.push('archetypes: at least one composition archetype is needed as a fallback');
  }

  const ruleIds = new Set<string>();
  for (const s of c.synergyRules.rules) {
    const w = `synergyRules.${s.id}`;
    if (ruleIds.has(s.id)) problems.push(`synergyRules: duplicate id "${s.id}"`);
    ruleIds.add(s.id);
    checkMatcher(`${w}.enabler`, s.enabler, problems);
    checkMatcher(`${w}.payoff`, s.payoff, problems);
    if (!isNum(s.weight) || s.weight <= 0) problems.push(`${w}: weight must be positive`);
  }

  const lr = c.landRules;
  for (const col of ['W', 'U', 'B', 'R', 'G'] as Color[]) {
    if (!lr.basics?.names?.[col]) problems.push(`landRules.basics.names: missing ${col}`);
  }
  const nb = lr.nonbasic;
  if (!nb) problems.push('landRules.nonbasic: missing');
  else {
    for (const k of [
      'producesDeckColor',
      'colorlessOnly',
      'entersTapped',
      'utility',
      'minScore',
      'maxShare',
    ] as const) {
      if (!isNum(nb[k])) problems.push(`landRules.nonbasic.${k}: must be a number`);
    }
    if (isNum(nb.maxShare) && (nb.maxShare < 0 || nb.maxShare > 1))
      problems.push('landRules.nonbasic.maxShare: must be a share between 0 and 1');
    // Costs: above 0 they would reward a tapped or colorless land over a basic.
    for (const k of ['entersTapped', 'colorlessOnly'] as const)
      if (isNum(nb[k]) && nb[k] > 0) problems.push(`landRules.nonbasic.${k}: must be 0 or less`);
    for (const key of [...SIZE_KEYS, '100'] as const) {
      if (key === '100' && nb.maxColorlessOnly?.[key] === undefined) continue;
      if (!isNum(nb.maxColorlessOnly?.[key]))
        problems.push(`landRules.nonbasic.maxColorlessOnly.${key}: must be a number`);
    }
  }
  const mono = lr.mono;
  if (!mono) problems.push('landRules.mono: missing');
  else {
    for (const k of [
      'lifeToEnter',
      'lifePerTap',
      'drawback',
      'noDeckColor',
      'colorlessOnly',
    ] as const) {
      if (!isNum(mono[k]) || mono[k] > 0) problems.push(`landRules.mono.${k}: must be 0 or less`);
    }
    for (const key of [...SIZE_KEYS, '100'] as const) {
      const n = mono.maxColorlessOnly?.[key];
      if (!isNum(n) || n < 0)
        problems.push(`landRules.mono.maxColorlessOnly.${key}: must be 0 or more`);
    }
    if (!Array.isArray(mono.drawbackTags) || mono.drawbackTags.some((t) => typeof t !== 'string'))
      problems.push('landRules.mono.drawbackTags: must be a list of tags');
    if (!isNum(mono.planUtility) || mono.planUtility < 0)
      problems.push('landRules.mono.planUtility: must be 0 or more');
    // Above 0, so a land never ties its way past the basic it replaces.
    if (!isNum(mono.minScore) || mono.minScore <= 0)
      problems.push('landRules.mono.minScore: must be above 0');
    const styleIds = new Set([
      ...c.archetypes.archetypes.map((a) => a.id),
      ...Object.keys(c.themeRules?.styles ?? {}),
    ]);
    for (const [style, tags] of Object.entries(mono.planTags ?? {})) {
      if (!styleIds.has(style)) problems.push(`landRules.mono.planTags: unknown style "${style}"`);
      if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string' || !t))
        problems.push(`landRules.mono.planTags.${style}: must be a list of tags`);
    }
  }
  const en = lr.entering;
  if (!en) problems.push('landRules.entering: missing');
  else {
    for (const k of [
      'readsUntapped',
      'basicInPlay',
      'revealFromHand',
      'lowLife',
      'legendInPlay',
    ] as const) {
      if (!isNum(en[k]) || en[k] < 0 || en[k] > 1)
        problems.push(`landRules.entering.${k}: must be a chance between 0 and 1`);
    }
    for (const key of [...SIZE_KEYS, '100'] as const) {
      if (key === '100' && en.landsPlayed?.[key] === undefined) continue;
      if (!isNum(en.landsPlayed?.[key]) || en.landsPlayed[key]! < 1)
        problems.push(`landRules.entering.landsPlayed.${key}: must be 1 or more`);
    }
  }
  if (typeof lr.mdfc?.landFaceCountsAsLand !== 'boolean')
    problems.push('landRules.mdfc.landFaceCountsAsLand: must be true or false');
  for (const [where, m] of landLabelClauses(lr)) checkLabelMatcher(where, m, problems);
  for (const style of Object.keys(lr.labels?.plan ?? {}))
    if (!Object.hasOwn(lr.mono?.planTags ?? {}, style))
      problems.push(`landRules.labels.plan.${style}: no such style in mono.planTags`);
  const ms = lr.labels?.manaSource;
  if (ms !== undefined && (!ms || typeof ms !== 'object' || !ms.land || !ms.mana))
    problems.push('landRules.labels.manaSource: needs "land" and "mana" clause lists');

  const bw = c.builderWeights;
  for (const k of [
    'curveDeviation',
    'typeMixDeviation',
    'roleShortfall',
    'synergyDensity',
    'themeHit',
    'cardStrength',
  ] as const) {
    const v = bw.objective?.[k];
    if (!isNum(v) || v < 0)
      problems.push(`builderWeights.objective.${k}: must be a non-negative number`);
  }
  const tiebreaks = new Set(['themeTagHits', 'strength', 'statsPerMana', 'lowerMv', 'name']);
  if (!Array.isArray(bw.tiebreaks) || bw.tiebreaks.length === 0)
    problems.push('builderWeights.tiebreaks: must be a non-empty list');
  else
    for (const t of bw.tiebreaks)
      if (!tiebreaks.has(t)) problems.push(`builderWeights.tiebreaks: unknown "${t}"`);
  if (
    !bw.localSearch ||
    !isNum(bw.localSearch.maxPasses) ||
    !isNum(bw.localSearch.maxSwapsPerPass)
  ) {
    problems.push('builderWeights.localSearch: maxPasses and maxSwapsPerPass must be numbers');
  }

  const ds = bw.deckScore;
  for (const k of ['strength', 'roles', 'curve', 'typeMix', 'synergy', 'castability'] as const) {
    const v = ds?.weights?.[k];
    if (!isNum(v) || v < 0)
      problems.push(`builderWeights.deckScore.weights.${k}: must be a non-negative number`);
  }
  const weightSum = Object.values(ds?.weights ?? {}).reduce<number>(
    (s, v) => s + (isNum(v) ? v : 0),
    0,
  );
  if (weightSum <= 0) problems.push('builderWeights.deckScore.weights: must not all be zero');
  if (
    !Array.isArray(ds?.strengthRange) ||
    ds.strengthRange.length !== 2 ||
    !ds.strengthRange.every(isNum) ||
    ds.strengthRange[0] >= ds.strengthRange[1]
  )
    problems.push('builderWeights.deckScore.strengthRange: needs two increasing numbers');
  if (!isNum(ds?.shapeSlack) || ds.shapeSlack <= 0)
    problems.push('builderWeights.deckScore.shapeSlack: must be a positive number');
  if (!isNum(ds?.synergyReference) || ds.synergyReference <= 0)
    problems.push('builderWeights.deckScore.synergyReference: must be a positive number');
  if (ds?.learned)
    for (const k of ['closeness', 'strength', 'castability'] as const)
      if (!isNum(ds.learned[k]) || ds.learned[k] < 0)
        problems.push(`builderWeights.deckScore.learned.${k}: must be a non-negative number`);
  if (ds?.learned && !(ds.learned.closeness + ds.learned.strength + ds.learned.castability > 0))
    problems.push('builderWeights.deckScore.learned: the weights must not all be zero');
  const bf = bw.bestFit;
  const count = (v: unknown) => isNum(v) && Number.isInteger(v) && v >= 0;
  if (
    !count(bf?.synergyCandidates) ||
    !count(bf?.compositionCandidates) ||
    bf.synergyCandidates + bf.compositionCandidates < 1
  )
    problems.push(
      'builderWeights.bestFit: synergyCandidates and compositionCandidates must be whole numbers, at least one in total',
    );

  const sec = bw.secondary;
  for (const k of ['minimumShare', 'themeHitShare'] as const) {
    if (!isNum(sec?.[k]) || sec[k] < 0 || sec[k] > 1)
      problems.push(`builderWeights.secondary.${k}: must be between 0 and 1`);
  }
  if (!isNum(sec?.nearMiss) || sec.nearMiss < 0)
    problems.push('builderWeights.secondary.nearMiss: must be a non-negative number');
  for (const key of ['60', '40', '20', '100'] as const) {
    const t = sec?.tribal?.[key];
    if (key === '100' && t === undefined) continue;
    const whole = (v: unknown) => isNum(v) && Number.isInteger(v) && v >= 0;
    if (!t || !whole(t.enablers) || !whole(t.payoffs))
      problems.push(
        `builderWeights.secondary.tribal.${key}: enablers and payoffs must be whole numbers`,
      );
  }

  const cmd = bw.commander;
  for (const k of ['minimumScale', 'roleCredit', 'styleBonus', 'deepPool'] as const) {
    if (!isNum(cmd?.[k]) || cmd[k] < 0)
      problems.push(`builderWeights.commander.${k}: must be a non-negative number`);
  }

  const bo = bw.buildOptions;
  for (const k of ['maxBuilds', 'maxOptions', 'maxPerStyle'] as const) {
    const v = bo?.[k];
    if (!isNum(v) || !Number.isInteger(v) || v < 1)
      problems.push(`builderWeights.buildOptions.${k}: must be a whole number of at least 1`);
  }
  for (const k of ['allColorsBonus', 'secondaryBonus'] as const) {
    if (!isNum(bo?.[k]) || bo[k] < 0)
      problems.push(`builderWeights.buildOptions.${k}: must be a non-negative number`);
  }
  if (!isNum(bo?.duplicateShare) || bo.duplicateShare <= 0 || bo.duplicateShare > 1)
    problems.push('builderWeights.buildOptions.duplicateShare: must be above 0 and at most 1');

  const lw = bw.learned;
  if (lw) {
    for (const k of ['quartileMinimums', 'fillToTarget'] as const)
      if (typeof lw[k] !== 'boolean')
        problems.push(`builderWeights.learned.${k}: must be true or false`);
    for (const k of ['commanderShare', 'pullBoost', 'profileWeight'] as const)
      if (!isNum(lw[k]) || lw[k] < 0)
        problems.push(`builderWeights.learned.${k}: must be a non-negative number`);
    for (const size of ['60', '40', '20', '100'] as const) {
      const p = lw.plan?.[size];
      if (!p && size === '100') continue;
      if (typeof p?.use !== 'boolean')
        problems.push(`builderWeights.learned.plan.${size}.use: must be true or false`);
      for (const k of [
        'liftPower',
        'liftSmoothing',
        'shapeSharpness',
        'cardFit',
        'deckScoreWeight',
      ] as const)
        if (!isNum(p?.[k]) || p[k] < 0)
          problems.push(`builderWeights.learned.plan.${size}.${k}: must be a non-negative number`);
    }
    if (isNum(lw.commanderShare) && lw.commanderShare > 1)
      problems.push('builderWeights.learned.commanderShare: must be at most 1');
    for (const size of ['60', '40', '20', '100'] as const) {
      const sel = lw.selection?.[size];
      if (!lw.selection || (!sel && size === '100')) continue;
      for (const k of ['fit', 'commander', 'pairs', 'cardPair', 'combos', 'rules'] as const)
        if (!isNum(sel?.[k]) || sel[k] < 0)
          problems.push(
            `builderWeights.learned.selection.${size}.${k}: must be a non-negative number`,
          );
      if (typeof sel?.largeCombos !== 'boolean')
        problems.push(
          `builderWeights.learned.selection.${size}.largeCombos: must be true or false`,
        );
    }
    if (!isNum(lw.candidates) || !Number.isInteger(lw.candidates) || lw.candidates < 1)
      problems.push('builderWeights.learned.candidates: must be a whole number of at least 1');
  }

  const combos = bw.combos;
  if (!Array.isArray(combos?.results) || combos.results.some((r) => typeof r !== 'string'))
    problems.push('builderWeights.combos.results: must be a list of result names');
  for (const [k, v] of Object.entries(combos?.brackets ?? {}))
    if (!isNum(v) || v < 0)
      problems.push(`builderWeights.combos.brackets.${k}: must be non-negative`);
  for (const key of ['60', '40', '20', '100'] as const)
    if (!isNum(combos?.weight?.[key]) || combos.weight[key]! < 0)
      problems.push(`builderWeights.combos.weight.${key}: must be a non-negative number`);

  const gw = bw.grow;
  // [key, lowest, highest]: the ranges where each constant still means what its comment says.
  const growRanges: [keyof GrowWeights, number, number][] = [
    ['marginFull', 1, 10],
    ['richnessCap', 1, 10],
    ['richSeed', 1, 3],
    ['commanderCredit', 0, 10],
    ['commanderPlan', 1, 3],
    ['offPlanGateWeight', 0, 10],
    ['fullSlot', 0, 1],
    ['setupPull', 0, 2],
    ['setupTarget', 1, 5],
    ['payoffPull', 0, 2],
    ['creatureFill', 0, 1],
    ['nearMargin', 0, 1],
  ];
  if (!gw || typeof gw !== 'object') problems.push('builderWeights.grow: missing');
  else
    for (const [k, lo, hi] of growRanges)
      if (!isNum(gw[k]) || gw[k] < lo || gw[k] > hi)
        problems.push(`builderWeights.grow.${k}: must be a number from ${lo} to ${hi}`);
  // setupTarget is the fade's upper end; at 1 the pull would divide by zero.
  if (isNum(gw?.setupTarget) && gw.setupTarget <= 1)
    problems.push('builderWeights.grow.setupTarget: must be above 1');

  const pw = bw.picker;
  const pickerRanges: [keyof PickerWeights, number, number][] = [
    ['themeMargin', 1, 3],
    ['depthFull', 1, 5],
    ['depthWeight', 0, 0.5],
    ['richnessZ', 0, 5],
    ['castWeight', 0, 3],
    ['colorCost', 0, 0.5],
    ['scoreStep', 0, 0.1],
  ];
  if (!pw || typeof pw !== 'object') problems.push('builderWeights.picker: missing');
  else
    for (const [k, lo, hi] of pickerRanges)
      if (!isNum(pw[k]) || pw[k] < lo || pw[k] > hi)
        problems.push(`builderWeights.picker.${k}: must be a number from ${lo} to ${hi}`);
  // depthFull is the depth's upper end; at 1 every theme would be deep at its floor.
  if (isNum(pw?.depthFull) && pw.depthFull <= 1)
    problems.push('builderWeights.picker.depthFull: must be above 1');

  const cast = bw.castability;
  for (const k of [
    'secondaryPip',
    'doubleSecondary',
    'earlySecondary',
    'splashPip',
    'splashDouble',
    'splashEarly',
  ] as const) {
    if (!isNum(cast?.[k]) || cast[k] < 0)
      problems.push(`builderWeights.castability.${k}: must be a non-negative number`);
  }
  const lc = c.landRules.colors;
  for (const k of ['main', 'secondary', 'splash'] as const) {
    const v = lc?.castChance?.[k];
    if (!isNum(v) || v <= 0 || v >= 1)
      problems.push(`landRules.colors.castChance.${k}: must be between 0 and 1`);
  }
  for (const key of ['60', '40', '20', '100'] as const) {
    if (key === '100' && lc?.sourceCover?.[key] === undefined) continue;
    const v = lc?.sourceCover?.[key];
    if (!isNum(v) || v <= 0 || v > 1)
      problems.push(`landRules.colors.sourceCover.${key}: must be above 0 and at most 1`);
  }
  if (!isNum(lc?.splashShare) || lc.splashShare < 0 || lc.splashShare > 1)
    problems.push('landRules.colors.splashShare: must be between 0 and 1');
  for (const key of ['60', '40', '20', '100'] as const) {
    if (key === '100' && lc?.minCardsPerColor?.[key] === undefined) continue;
    if (!isNum(lc?.minCardsPerColor?.[key]) || lc.minCardsPerColor[key]! < 0)
      problems.push(`landRules.colors.minCardsPerColor.${key}: must be a non-negative number`);
  }
  for (const n of ['2', '3', '4', '5']) {
    const v = lc?.nonbasicMaxShare?.[n];
    if (!isNum(v) || v < 0 || v > 1)
      problems.push(`landRules.colors.nonbasicMaxShare.${n}: must be between 0 and 1`);
  }
  if (!isNum(lc?.producesExtraDeckColor))
    problems.push('landRules.colors.producesExtraDeckColor: must be a number');
  if (!isNum(lc?.entersTappedMulticolor) || lc.entersTappedMulticolor > 0)
    problems.push('landRules.colors.entersTappedMulticolor: must be 0 or less');
  for (const n of ['2', '3', '4', '5']) {
    const v = lc?.tappedMaxShare?.[n];
    if (!isNum(v) || v < 0 || v > 1)
      problems.push(`landRules.colors.tappedMaxShare.${n}: must be between 0 and 1`);
  }

  const cs = c.cardStrength;
  for (const k of [
    'base',
    'min',
    'max',
    'keywordCap',
    'effectCap',
    'instantSpeed',
    'extraPipPenalty',
    'planeswalker',
    'themeMinStrength',
  ] as const) {
    if (!isNum(cs[k])) problems.push(`cardStrength.${k}: must be a number`);
  }
  if (isNum(cs.min) && isNum(cs.max) && cs.min >= cs.max)
    problems.push('cardStrength: min must be below max');
  const numbersIn = (where: string, o: Record<string, unknown> | undefined, keys: string[]) => {
    for (const k of keys)
      if (!isNum(o?.[k])) problems.push(`cardStrength.${where}.${k}: must be a number`);
  };
  numbersIn('rank', cs.rank, ['weight', 'maxRank', 'unranked']);
  if (isNum(cs.rank?.maxRank) && cs.rank.maxRank <= 0)
    problems.push('cardStrength.rank.maxRank: must be positive');
  numbersIn('body', cs.body, ['expectedPerMv', 'expectedMin', 'perPoint', 'min', 'max']);
  numbersIn('cheapSpell', cs.cheapSpell, ['pivotMv', 'perMv', 'min', 'max']);
  for (const [where, o] of [
    ['body', cs.body],
    ['cheapSpell', cs.cheapSpell],
  ] as const)
    if (isNum(o?.min) && isNum(o?.max) && o.min > o.max)
      problems.push(`cardStrength.${where}: min must not be above max`);
  if (!cs.keywords || typeof cs.keywords !== 'object' || Array.isArray(cs.keywords))
    problems.push('cardStrength.keywords: must be an object of keyword values');
  else
    for (const [k, v] of Object.entries(cs.keywords))
      if (!isNum(v)) problems.push(`cardStrength.keywords.${k}: must be a number`);
  if (!Array.isArray(cs.effects)) problems.push('cardStrength.effects: must be a list');
  else
    cs.effects.forEach((e, i) => {
      if (!e.label) problems.push(`cardStrength.effects[${i}]: label missing`);
      if (!isNum(e.value)) problems.push(`cardStrength.effects[${i}].value: must be a number`);
      checkMatcher(`cardStrength.effects[${i}].match`, e.match, problems);
      if (e.labels !== undefined)
        checkLabelMatcher(`cardStrength.effects[${i}].labels`, e.labels, problems);
    });
  // Card needs credits an effect by its label (strength:<label>), so each names one effect.
  const effectLabels = new Set<string>();
  for (const e of Array.isArray(cs.effects) ? cs.effects : []) {
    if (effectLabels.has(e.label))
      problems.push(`cardStrength.effects: duplicate label "${e.label}"`);
    effectLabels.add(e.label);
  }

  problems.push(...checkThemeRules(c.themeRules, checkLabelMatcher).map((p) => `themeRules: ${p}`));
  const themed = c.archetypes.archetypes.filter((a) => a.kind === 'synergy').map((a) => a.id);
  const ruled =
    c.themeRules.styles && typeof c.themeRules.styles === 'object'
      ? Object.keys(c.themeRules.styles)
      : [];
  for (const id of themed) {
    if (!ruled.includes(id)) {
      problems.push(`themeRules: no rules for the themed style "${id}"`);
      continue;
    }
    // A size without floors would send the style to the classic builder, with no lacks phrase.
    const minimums = c.themeRules.styles[id]?.minimums as Record<string, unknown> | undefined;
    for (const size of THEME_SIZES)
      if (minimums?.[String(size)] === undefined)
        problems.push(`themeRules.styles.${id}.minimums: give floors at ${size} cards`);
  }
  for (const id of ruled)
    if (!themed.includes(id))
      problems.push(`themeRules.styles.${id}: not a synergy archetype in archetypes.json`);
  if (c.themeBulk !== undefined)
    problems.push(...checkThemeBulk(c.themeBulk, c.themeRules).map((p) => `themeBulk: ${p}`));
  problems.push(...checkCardNeeds(c.cardNeeds, c).map((p) => `cardNeeds: ${p}`));
  if (c.cardNeeds && typeof c.cardNeeds === 'object' && c.cardNeeds.wants !== undefined)
    problems.push(
      ...checkWantsPairing(c.cardNeeds.wants, checkWantClause, checkSupplyLabels).map(
        (p) => `cardNeeds: ${p}`,
      ),
    );

  if (c.learned) problems.push(...validateLearnedConfig(c.learned, archetypeIds));
  if (c.cardScore) problems.push(...checkCardScore(c.cardScore).map((p) => `cardScore: ${p}`));

  return problems;
}
