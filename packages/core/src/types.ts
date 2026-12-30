// Domain types shared by the data pipeline, the builder, and both app shells.
// Keep this file free of logic. Changes here are schema changes: bump
// DATA_SCHEMA_VERSION when the data pack shape changes in a way older readers
// cannot ignore; an added optional field they ignore needs none.

import type { ThemeFloor } from './theme-rules.ts';

export const DATA_SCHEMA_VERSION = 2;

/** Pack schemas the core reads. Schema 1 lacks the Commander and rank fields; treat them as absent. */
export const SUPPORTED_DATA_SCHEMAS: readonly number[] = [1, 2];

/** The five Magic colors. */
export type Color = 'W' | 'U' | 'B' | 'R' | 'G';

export const COLORS: readonly Color[] = ['W', 'U', 'B', 'R', 'G'];

export const COLOR_LABELS: Record<Color, string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
};

/** Card rarity. Scryfall's special and bonus rarities are stored as rare. */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic';

export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'mythic'];

export const RARITY_LABELS: Record<Rarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  mythic: 'Mythic',
};

/** A color a permanent can produce; 'C' is colorless. */
export type ManaColor = Color | 'C';

/** Supported deck sizes: 100 Commander, 60 constructed, 40 limited-style, 20 Jumpstart packet. */
export type DeckSize = 100 | 60 | 40 | 20;

/** Normalized card types. A card can have several (artifact creature, kindred instant). */
export type CardType =
  | 'creature'
  | 'instant'
  | 'sorcery'
  | 'enchantment'
  | 'artifact'
  | 'planeswalker'
  | 'battle'
  | 'land'
  | 'kindred';

/** One face of a multi-face card (split, adventure, transform, modal DFC, flip, meld). */
export interface CardFace {
  name: string;
  manaCost?: string;
  typeLine: string;
  text?: string;
  colors: Color[];
  power?: string;
  toughness?: string;
  loyalty?: string;
}

/**
 * One card as shipped in the data pack. Keyed on Scryfall oracle_id.
 * Printings, sets, and collector numbers are deliberately absent.
 */
export interface CardRecord {
  /** Scryfall oracle_id. The identity of the card everywhere in the app. */
  id: string;
  /** Full Scryfall name. Multi-face cards use "Front // Back". */
  name: string;
  /** Scryfall layout string (normal, split, adventure, transform, modal_dfc, ...). */
  layout: string;
  /** Mana cost of the card as cast (front face for transforming cards). */
  manaCost?: string;
  /** Mana value as cast. */
  mv: number;
  typeLine: string;
  /** Oracle text. Faces are joined with a line containing only "//". */
  text: string;
  colors: Color[];
  /** Color identity. Mono-color builds use this for candidate selection. */
  identity: Color[];
  keywords: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  /** Mana this permanent can produce, when any. */
  produces?: ManaColor[];
  /** Normalized types derived from the type line. */
  types: CardType[];
  /** Lands only: derived from oracle text. */
  entersTapped?: true;
  /** Un-set, acorn, or otherwise not tournament-legal in any format. Excluded unless enabled. */
  unset?: true;
  /** Set when the card may not be played in Commander: banned, or not legal there (often not yet released). */
  commanderLegality?: 'banned' | 'not_legal';
  /** On the Commander Game Changers list. */
  gameChanger?: true;
  /** Scryfall's popularity rank among Commander decks; 1 is the most played. Absent when unranked. */
  rank?: number;
  /**
   * Lowest rarity among the card's paper printings, as rarity-based formats
   * count it. Absent in schema 1 packs.
   */
  rarity?: Rarity;
  /** Function and synergy tags: Scryfall Tagger slugs plus the local overlay. */
  tags: string[];
  faces?: CardFace[];
  /**
   * Flavor names printed in place of the card's name on some printings, such
   * as Universes Beyond and Godzilla printings ("Bartz Klauser" is Winota,
   * Joiner of Forces). Imports by those names find this card. Absent when the
   * card has none, and in packs built before they were added; an optional
   * field older readers ignore, so it needs no new schema.
   */
  flavorNames?: string[];
  /** Scryfall printing id of the default image. Build URLs with imageUrl(). */
  img: string;
  /**
   * The labeller's labels, what each ability does: entries of
   * `DataPack.labelTable` by index, in order. A negative number -(a + 1) says
   * the entries after it are ability a's; those before any are ability 0's.
   * Read them with `cardLabelsOf` (reading.ts). Absent when the card has none
   * and in packs the pipeline did not label (`DataPack.reading` says which).
   * Optional fields older readers ignore, like `flavorNames`, so no new schema.
   */
  L?: number[];
  /** The labeller's read wants, what each ability depends on: `DataPack.wantTable` entries, as `L`; read them with `cardWantsOf`. */
  W?: number[];
  /**
   * Set when the labeller left part of the card unread: 1 an effect sentence,
   * 2 a trigger, condition, or cost its wants reader could not read, 3 both.
   * Absent on a card read whole.
   */
  unread?: number;
}

/**
 * One entry of the pack's label table: a label without its ability, short
 * keys, defaults left out, no text. `cardLabelsOf` (reading.ts) expands it;
 * the letters are listed there.
 */
export interface PackLabel {
  /** The label id from config/labels.json. */
  l: string;
  /** The label's sub-kind ("destroy", "burn"). */
  k?: string;
  /** The kinds or card types it acts on ("creature", "self"). */
  o?: string[];
  /** Amount: a number or X. */
  n?: number | 'X';
  /** Flags, one letter each (LABEL_FLAGS in reading.ts); absent when none is set. */
  f?: string;
  /** Object limits ("color:R", "power<=2"). */
  m?: string[];
  /** Cost parts beyond casting, one letter each (COST_CODES in reading.ts), in printed order. */
  p?: string;
  /** Mana in that cost ({4}, {T} is 4); absent for none. */
  c?: number;
  /** Life that cost pays ("Pay 50 life" is 50); absent for none. */
  i?: number | 'X';
  /** Generic mana of the way out flag `w` marks ("unless its controller pays {3}" is 3). */
  y?: number | 'X';
  /** What it needs of your own to work ("combat", "creature-you-control"). */
  d?: string[];
  /** The keywords it grants ("trample", "flying"). */
  w?: string[];
  /** Face index of a card with several faces; absent for the first. */
  e?: number;
  /** A pump's stats ("+2/+2", "-X/-X"). */
  s?: string;
  /** How long it lasts ("end-of-turn", "while"). */
  u?: string;
  /**
   * Cards into your hand and out of it: [gained, spent], and a third number, how many of the
   * spent go to your graveyard, when not all do (cards put back on the library: Brainstorm).
   */
  g?: [number, number] | [number, number, number];
  /** The token it makes. */
  t?: PackToken;
  /**
   * The events the ability's trigger watches for, as its wants name them ("enters", "attack";
   * "step" for the beginning of a step or end of combat, "other" for one no want reads); absent
   * when the ability has no trigger. Flags `n` and `x` say more (LABEL_FLAGS in reading.ts).
   */
  r?: string[];
  /** How many times a repeatable ability works where the card fixes it (two Saga chapters). */
  h?: number;
  /** Energy its cost pays ("Pay eight {E}" is 8), a number or X; absent for none. */
  q?: number | 'X';
  /** Counters its cost removes ("Remove three quest counters" is 3; all of them is X); absent for none. */
  b?: number | 'X';
}

/** A token a label's ability makes, as the label table carries it. */
export interface PackToken {
  /** Card types ("artifact", "creature"). */
  t?: string[];
  /** Subtypes ("Treasure", "Soldier"). */
  b?: string[];
  /** Power and toughness as printed ("1", "X"). */
  p?: string;
  h?: string;
  /** How many: a number or X. */
  n?: number | 'X';
  /** Flags (TOKEN_FLAGS in reading.ts): "v" when how many varies, "t" when the same ability takes it away again. */
  f?: string;
  /** The most the ability keeps at once: it makes one only while you control fewer of its kind. */
  m?: number;
  /** Color letters as printed, "C" for colorless ("W", "BR"); absent when the text gives none. */
  c?: string;
  /** Keywords as printed, lower case ("lifelink", "changeling"). */
  w?: string[];
}

/**
 * One entry of the pack's want table: a read want without its ability,
 * short keys, defaults left out, no text. `cardWantsOf` (reading.ts) expands
 * it; the letters are listed there.
 */
export interface PackWant {
  /** The event it wants ("dies", "draw"). */
  e?: string;
  /** The state it wants ("control", "graveyard"). */
  s?: string;
  /** The object's kind ("creature", "self", "card-in-graveyard"). */
  o?: string;
  /** How the object is chosen ("target", "each", "chosen"); left out for the card itself. */
  g?: string;
  /** The object's card types, when it names several or heads a card, spell, or permanent. */
  t?: string[];
  /** The object's limits ("subtype:Elf", "another", "power<=2"). */
  m?: string[];
  /** The object's alternatives, each with its own limits ("a creature or Vehicle"). */
  x?: PackAlternative[];
  /** How many objects the text names ("two target creatures"): a number or X. */
  h?: number | 'X';
  /** Flags, one letter each (WANT_FLAGS in reading.ts); absent when none is set. */
  f?: string;
  /** How many the text asks for, or each one. */
  n?: number | 'each';
  /** The kind of counter ("+1/+1"). */
  k?: string;
  /** A color the state names (devotion). */
  c?: string;
  /** Qualifiers ("this-turn", "first-each-turn"). */
  q?: string[];
  /** What a cost or effect pays with the object ("sacrifice", "discard"). */
  p?: string;
  /** The card's other abilities that make it. */
  y?: number[];
  /** Where in the ability it stands ("trigger", "alternative-cost"); absent for an effect or a keyword. */
  w?: string;
}

/** One alternative of a want's object: its type, its own limits, and its own side when they differ. */
export interface PackAlternative {
  t: string;
  m?: string[];
  w?: string;
}

/** The labeller configs a pack's labels and wants were read with (config/labeller.json, config/labels.json). */
export interface LabellerVersions {
  grammar: string;
  labels: string;
  wants: string;
}

/** The header of a pack that carries the labeller's reading: its form (READING_FORM in reading.ts) and the configs it was read with. */
export interface PackReading extends LabellerVersions {
  form: number;
}

/** The whole shipped database. */
export interface DataPack {
  /** One of SUPPORTED_DATA_SCHEMAS; new packs are written with DATA_SCHEMA_VERSION. */
  schema: number;
  /** Pack version: the Scryfall bulk data date it was built from (YYYY-MM-DD). */
  version: string;
  builtAt: string;
  cardCount: number;
  /**
   * Present when the pipeline labelled the cards: the form of the reading and
   * the config versions it was read with. A pack without it, or in a form
   * this build does not read, reads as having no labels or wants at all.
   */
  reading?: PackReading;
  /** The distinct labels of the pack, most used first; cards point into it (`CardRecord.L`). */
  labelTable?: PackLabel[];
  /** The distinct read wants of the pack, most used first; cards point into it (`CardRecord.W`). */
  wantTable?: PackWant[];
  cards: CardRecord[];
}

/** Pinned pointer to a published data pack. Lives in data/manifest.json. */
export interface DataManifest {
  schema: number;
  version: string;
  url: string;
  sha256: string;
  bytes: number;
  cardCount: number;
}

/** Which printing to show art for. Only ever used for images, never for building. */
export interface PrintingHint {
  /** Scryfall set code, lower case. */
  set: string;
  collectorNumber?: string;
}

export interface PoolEntry {
  cardId: string;
  qty: number;
  printing?: PrintingHint;
}

/** The user's active pool of available cards. Stored locally only. */
export interface Pool {
  entries: Record<string, PoolEntry>;
  updatedAt: string;
}

export interface DeckCard {
  cardId: string;
  qty: number;
  printing?: PrintingHint;
  /** Short reason the builder chose this card: a role, a theme slot, a curve need, or filler. */
  why?: string;
}

export interface Deck {
  id: string;
  name: string;
  size: DeckSize;
  /** The main color. Mono decks have only this; older saved decks always do. */
  color: Color;
  /** Every deck color, main first, when the deck has more than one. */
  colors?: Color[];
  archetype: string;
  /** Secondary style id, when one was asked for (see BuildRequest.secondary). */
  secondary?: string;
  /** The commander's card id (100-card decks); the card is also in `cards`. */
  commander?: string;
  /** Spells and nonbasic lands. */
  cards: DeckCard[];
  /** Basic land counts by color. */
  basics: Partial<Record<Color, number>>;
  /** True once the deck's cards were removed from the pool. */
  committed: boolean;
  /** Set when the commit also removed basics (basics were tracked), so a return puts them back. */
  basicsTaken?: true;
  createdAt: string;
  configVersion: string;
  dataVersion: string;
  /** Version of the card-level learned data the build used, when it had any. */
  learnedVersion?: string;
  explanation?: BuildExplanation;
}

/** User settings. Defaults live in config/settings.defaults.json. */
export interface Settings {
  maxCopies: Record<DeckSize, number>;
  unlimitedBasics: boolean;
  includeUnsets: boolean;
  showArt: boolean;
  /** Rarities the builder may use. Absent means all; basic lands are never filtered. */
  rarities?: Rarity[];
}

export interface BuildRequest {
  size: DeckSize;
  /** One to five colors. The builder uses every one of them. */
  colors: Color[];
  /**
   * Archetype id. Without `requireStyle` it is one plan of a list (a Build
   * page option, an Analyze deck): the grow builder builds it or throws a
   * BuildError when the pool cannot; with a secondary style the classic
   * builder uses it when viable, otherwise the strongest viable one.
   */
  style?: string;
  /**
   * The player asked for this style; a style the pool cannot support is
   * answered with the nearest deck and a note, never a best fit in disguise.
   * The grow builder takes these requests (see buildDeck); the classic path
   * still throws a BuildError for a style it cannot build.
   */
  requireStyle?: boolean;
  /** Commander card id; required for 100-card decks, which take its color identity. */
  commander?: string;
  /**
   * Secondary style, used only with a style: another archetype id, or
   * "tribal:<Type>" for a creature type such as "tribal:Bird".
   */
  secondary?: string;
  settings: Settings;
  /** Deck id and timestamp come from the caller so the core stays free of clocks and randomness. */
  id?: string;
  createdAt?: string;
}

export interface RoleCount {
  have: number;
  want: number;
}

/** How good a built deck looks: each part from 0 to 1, the total from 0 to 100. */
export interface DeckScore {
  total: number;
  /** Average card strength, scaled between the config's strength range. */
  strength: number;
  /** Share of role targets met. */
  roles: number;
  curve: number;
  typeMix: number;
  /** Weighted enabler and payoff pairs per spell against the config reference. */
  synergy: number;
  /** Share of spells the mana base casts on curve at the color's target chance. Absent on older decks. */
  castability?: number;
  /** How close the deck sits to real decks of its plan (learned), when the score is the learned one. */
  closeness?: number;
}

/** Why the builder made the deck it made. Also the builder's debugging output. */
export interface BuildExplanation {
  archetype: string;
  /** Which builder made the deck: grow, or classic (a secondary style, a thin pool's fallback). Absent on older decks. */
  builder?: 'grow' | 'classic';
  /**
   * Set when the style asked for could not be built and the nearest one was:
   * the style asked for, and what the bulk list lacks for it in a plain sentence.
   */
  nearest?: { requested: string; lacks: string };
  /** The secondary style asked for, and whether the deck reached its minimums. */
  secondary?: { id: string; label: string; met: boolean };
  /**
   * Spell count per mana value, index 0 through 7 (7 means seven or more).
   * Curve profiles cover 1 through 7-plus; zero-cost spells are compared
   * against the 1 bucket.
   */
  curve: number[];
  roles: Record<string, RoleCount>;
  lands: {
    count: number;
    averageMv: number;
    cheapManaSources: number;
    nonbasics: number;
    /** Lands that make each deck color (multi-color decks). */
    sources?: Partial<Record<Color, number>>;
  };
  synergies: string[];
  notes: string[];
  /** The classic builder's deck score; absent on grow decks and on decks built before deck scores existed. */
  score?: DeckScore;
  /**
   * A grow deck's theme as the builder counted it (theme rules): each floor
   * of the alternative it built to, what the finished deck earns against what
   * the floor asks. The Roles bars count the deck again against these floors.
   */
  theme?: { style: string; floors: FloorCount[] };
  /**
   * The plan picker's score (`pickScore` in grow.ts): one number that ranks
   * the finished decks of every plan at every size, for best fit, the Build
   * page's options, and the Analyze pane. Internal, never shown. Absent on
   * decks with a secondary style, a classic best fit no plan could fill, and
   * older decks.
   */
  pick?: PickScore;
}

/** The parts of the plan picker's score; `score` is their product, rounded to `picker.scoreStep`. */
export interface PickScore {
  score: number;
  /** Mean quality of the spells among the pool's cards of the same mana value and kind, rank for rank. */
  quality: number;
  /** Share of the shape's role minimums, curve slots, and creature count the deck reaches. */
  fit: number;
  /** Share of the spell copies the deck supports. */
  clean: number;
  /** Share of the spells (commander included) the mana base casts on curve; 1 in one color. */
  cast?: number;
  /** The color set's factor, (1 - picker.colorCost) per color past the first; absent for one color or a commander. */
  colors?: number;
  /** Themes: the pool's margin over the floors, counted in full at `grow.marginFull`. */
  margin?: number;
  /** Themes: setup and payoff over plain bulk of the same colors, capped. */
  richness?: number;
  /** Themes: setup and payoff depth above the floors. */
  depth?: number;
  /** A theme or tribe the commander rewards; above 2 for the commander's own plan (`plan`). */
  lead?: number;
  /** The deck follows its commander's own plan, on good cards, which ranks it before every other deck. */
  plan?: true;
  /** Best fit only: every plan it compared, best first. */
  ranked?: { style: string; score: number }[];
}

export interface BuildResult {
  deck: Deck;
  explanation: BuildExplanation;
}

/** The theme rules' floor kinds (config/theme-rules.json minimums). */
export type ThemeFloorKey = keyof ThemeFloor;

/** One floor of a theme: what a pool or deck holds against what the floor asks. */
export interface FloorCount {
  floor: ThemeFloorKey;
  have: number;
  need: number;
}

/** Viability of one archetype for one color and deck size. */
export interface ArchetypeReport {
  archetype: string;
  label: string;
  kind: 'synergy' | 'composition';
  viable: boolean;
  /** Synergy archetypes count enablers and payoffs; composition ones count spells against slots. */
  enablers: RoleCount;
  payoffs: RoleCount;
  /** How far above the minimums the pool sits, as a ratio; negative means short. */
  margin: number;
  notes: string[];
  /**
   * At every size, what the grow builder plans from: for a synergy style the
   * rules describe at the size, the pool against their floors (growViability), for a
   * plain shape whether the size can be built at all. `viable` is false when
   * the size cannot be built (`possible`), so the apps read this one field.
   * `margin` is have over need, 1 or more viable; it is 0 when the size cannot
   * be built, and below `builderWeights.grow.nearMargin` the style is left
   * out. `lacks` says what is missing in a plain phrase, empty when viable.
   * `floors` are the pool's counts for the floor alternative it meets best,
   * as the builder counts them (empty for a plain shape).
   */
  rules?: { viable: boolean; margin: number; lacks: string; floors: FloorCount[] };
}

export interface ScanReport {
  /** The first color of the set; the only one for mono scans. */
  color: Color;
  colors: Color[];
  size: DeckSize;
  /** Available spell copies that fit the color. */
  candidates: number;
  /** Of those, copies whose color identity is the color itself (not colorless). */
  colored: number;
  /** Distinct spell cards that fit the color. */
  distinct: number;
  lands: number;
  /** Spell slots the template leaves after its base land count. */
  spellSlots: number;
  /** Fewest spells that still build: the slots left at the template's most lands. */
  minSpells: number;
  /** Whether a deck of this size can be built at all. */
  possible: boolean;
  archetypes: ArchetypeReport[];
  /**
   * Copies that could earn each role the size's template asks a minimum of,
   * counted as the plain shapes count them: only where the pool's supply meets
   * the role's needs. Under a commander, the color set's counts.
   */
  roles: Record<string, number>;
  /** Creature types with at least a few members: members (changelings included) and type payoffs. */
  tribes?: TribeReport[];
  /**
   * At 100 under a commander: each tribe its text names ("tribal:Elf",
   * grow.ts `namedTribes`), the pool against the tribe rules' floors as the
   * builder counts it, the commander credited once; the same shape as
   * `ArchetypeReport.rules`.
   */
  leadTribes?: { style: string; label: string; rules: NonNullable<ArchetypeReport['rules']> }[];
  notes: string[];
}

/** A creature type in the pool, for tribal secondary styles. */
export interface TribeReport {
  type: string;
  members: number;
  payoffs: number;
}
