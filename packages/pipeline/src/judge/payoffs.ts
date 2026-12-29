// Payoff cards for planting: cards that pay a deck for something it must
// bring, each with a plain test for what that is. Picked and tested by hand
// from the printed text, not with the card needs reader or the theme rules, so
// the exam does not use the definition it examines. Cards that make their own
// setup, or are fine without it, are left out.

export interface Payoff {
  name: string;
  /** Matches the type line and text of a card that feeds the payoff. */
  setup: RegExp;
}

const tribe = (type: string, plural = `${type}s`): RegExp =>
  new RegExp(
    `\\b(?:${type}|${plural})\\b|changeling|every creature type|creature type of your choice`,
    'i',
  );

const TRIBES: [RegExp, string[]][] = [
  [tribe('Elf', 'Elves'), ['Elvish Archdruid', 'Lys Alana Huntmaster', 'Elvish Promenade']],
  [tribe('Goblin'), ['Goblin Chieftain', 'Goblin Grenade']],
  [tribe('Zombie'), ['Death Baron', 'Lord of the Accursed', 'Diregraf Captain']],
  [tribe('Vampire'), ['Captivating Vampire', 'Legion Lieutenant']],
  [tribe('Merfolk', 'Merfolk'), ['Merfolk Sovereign', 'Lord of Atlantis', 'Merfolk Mistbinder']],
  [tribe('Knight'), ['Knight Exemplar', 'Inspiring Veteran', 'Valiant Knight']],
  [tribe('Dragon'), ["Dragonlord's Servant", 'Crucible of Fire', "Sarkhan's Triumph"]],
  [tribe('Spirit'), ['Drogskol Captain', 'Supreme Phantom']],
  [tribe('Faerie', 'Faeries'), ['Scion of Oona']],
  [tribe('Pirate'), ['Dire Fleet Neckbreaker']],
  [tribe('Wall'), ['Rolling Stones']],
  [tribe('Kithkin', 'Kithkin'), ['Wizened Cenn']],
  [tribe('Warrior'), ['Chief of the Edge']],
  [tribe('Angel'), ['Youthful Valkyrie', 'Bishop of Wings']],
  [tribe('Elemental'), ['Incandescent Soulstoke']],
  [tribe('Squirrel'), ['Squirrel Sovereign']],
];

const ARTIFACT =
  /\bArtifact\b|artifact token|\b(?:Treasure|Clue|Food|Blood|Map|Powerstone|Thopter|Servo)\b/i;
const ENCHANTMENT = /\bEnchantment\b|\bRoles? token/i;
const EQUIPMENT = /\bEquipment\b/i;
const AURA = /\bAuras?\b|\bRoles? token/i;
const LIFE = /\bgains? (?:\w+ )*life\b|\blifelink\b|\bFood\b/i;
const CYCLING = /\bcycling\b|\bcycle\b/i;
const FLYING = /\bflying\b/i;
const INSTANT = /\b(?:Instant|Sorcery)\b/i;

const RESOURCES: [RegExp, string[]][] = [
  [
    ARTIFACT,
    [
      'Reckless Fireweaver',
      'Vedalken Archmage',
      'Tempered Steel',
      'Chief of the Foundry',
      'Disciple of the Vault',
      'Ghirapur Aether Grid',
      "Tezzeret's Touch",
    ],
  ],
  [
    ENCHANTMENT,
    [
      'Mesa Enchantress',
      'Sigil of the Empty Throne',
      'Blightcaster',
      'Argothian Enchantress',
      'Verduran Enchantress',
      'Blessed Spirits',
      "Ajani's Chosen",
    ],
  ],
  [EQUIPMENT, ['Puresteel Paladin', 'Leonin Shikari', 'Stone Haven Outfitter', 'Fighter Class']],
  [AURA, ['Kor Spiritdancer', 'Rabid Wombat', 'Champion of the Flame']],
  [
    LIFE,
    [
      "Ajani's Pridemate",
      'Sanguine Bond',
      'Marauding Blight-Priest',
      'Epicure of Blood',
      'Angelic Accord',
      'Well of Lost Dreams',
      'Twinblade Paladin',
    ],
  ],
  [CYCLING, ['Drake Haven', 'Flourishing Fox', 'Faith of the Devoted']],
  [FLYING, ['Favorable Winds', 'Thunderclap Wyvern', 'Warden of Evos Isle']],
  [
    INSTANT,
    [
      'Young Pyromancer',
      'Guttersnipe',
      'Talrand, Sky Summoner',
      'Murmuring Mystic',
      'Electrostatic Field',
    ],
  ],
  [/\bGates?\b/, ['Gatebreaker Ram', 'Gate Colossus', 'Saruli Gatekeepers']],
  [/\bSnow\b|\{S\}/i, ['Boreal Outrider', 'Abominable Treefolk']],
];

export const PAYOFFS: readonly Payoff[] = [...TRIBES, ...RESOURCES].flatMap(([setup, names]) =>
  names.map((name) => ({ name, setup })),
);
