# Labels

What each card label means. A label says what one ability of a card does, read from its rules text alone; it never says how good the card is, and it never reads the pack's Scryfall tags. Feeds `config/labels.json`, read by `cardLabels` in `packages/core/src/labeller/labels.ts`. How the labels compare with the tags, label by label: `eval/labels-compare.md`.

The labeller reads a card in three layers. The structure layer splits the text into abilities; the effects layer reads each sentence into effect records (`config/labeller.json`); the label layer matches the records against the rules in `config/labels.json`. A label rule names the verbs it takes and what their objects must be; logic the rules cannot say (does an exiled card come back, does a mana ability make more than it costs) lives in named tests in `labels.ts`. Only the "Makes" side is read: what an ability does, not what triggers it. The trigger and the cost travel with each label as printed, for the "Wants" side to read later.

Every example below was checked against the pinned data pack; most of them are tests in `packages/core/test/labels.test.ts`.

## Attributes

Each label sits on one ability and carries what the card says about it, never a guess:

| Attribute    | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repeatable` | The ability can work more than once: an activated ability whose cost does not sacrifice, exile, or discard the card itself; a trigger that opens with "Whenever" or "At", or "When ... and whenever" (Rendmaw, Creaking Nest); a static ability; a Saga chapter that names two or more chapters (Summon: Knights of Round's I, II, III, IV). A spell, a trigger that opens with "When" (enters, dies, leaves), a one-chapter Saga line, a Power-up or Exhaust ability (Ultron Drone), and an ability whose effect always sacrifices, exiles, or transforms the card (Trickster's Talisman) work once. A mode takes its header's. |
| `speed`      | `instant` or `sorcery`, where the card says: a spell by its type; an activated ability is instant speed unless it says "Activate only as a sorcery" or is a loyalty ability; a permanent's own enters trigger has the speed the permanent is cast at (instant with Flash). Left out otherwise.                                                                                                                                                                                                                                                                                                                                   |
| `cost`       | The cost as printed and its parts: mana, tap, untap, energy, loyalty, sacrifice (another permanent), sacrifice-self, discard, discard-self, exile, exile-self, life, counters, tap-other, return, return-self, other.                                                                                                                                                                                                                                                                                                                                                                                                            |
| `trigger`    | The trigger event as printed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `scope`      | `one`, `several` (a count above one, X, or "up to" more than one), or `all` (each, all).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `side`       | Whose things it acts on: `yours`, `opponents`, or `both`. A targeted effect with no owner named goes to the side the label aims at (removal at opponents, a pump at yours). A symmetric or self-harming effect keeps its label and says so in its side: Wrath of God is a sweeper on both sides, Night's Whisper's life loss is player damage on yours.                                                                                                                                                                                                                                                                          |
| `limits`     | What the object is limited to, straight from the record: `not-color:B`, `power>=4`, `mv<=X`, `another`, `supertype:basic`. Restricted mana adds a `spend-only` limit. Two limits are the label layer's own: `holder`, the permanent a quoted ability is given to, where it says "this creature"; `made-here`, tokens the same ability made ("Those tokens gain haste").                                                                                                                                                                                                                                                          |
| `condition`  | The ability's and the record's conditions as printed ("if it's red", "unless its controller pays {3}").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `amount`     | The record's amount: a number, X, or the words ("its power").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `kind`       | The label's own sub-kind, where its rule sets one (removal: destroy, exile, tuck, burn, shrink).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `partial`    | The same ability holds a sentence the effects layer could not read, so the reading is incomplete. A card with any unread sentence is told apart from a fully read one by `fullyRead` and `unreadAbilities`.                                                                                                                                                                                                                                                                                                                                                                                                                      |

An ability that does two kinds of one label carries it twice, once per kind (Frost Breath taps and freezes; Overrun pumps and grants trample). A quoted ability a card grants is read as the card's own and marked `granted`; given to an opponent or their permanent, its "you" is that opponent, so its sides turn round (Ob Nixilis Reignited's emblem is player damage to opponents). Its "this creature" is what it is given to, marked `holder`: Armor Sliver's "{2}: This creature gets +0/+1" is a pump on every Sliver, side both. The card's own name still means the card (Trickster's Talisman sacrifices the Talisman). A grant until end of turn from a one-shot works once; one on the tokens a repeatable ability makes works again with each token (Launch the Fleet once, Splinter Twin repeatable).

Repeatability is per ability, not per branch: Doom Foretold's "If that player can't, ... then you sacrifice this enchantment" leaves the whole trigger repeatable, the Knight included.

## Removal and answers

**removal**: takes an opposing nonland permanent off the battlefield for good. Destroy, exile (unless the same ability returns it, which is a blink), shuffle into or put under its library, damage (`burn`, with the amount), or lowered toughness (`shrink`, from -N/-N or -1/-1 counters). Any target that may be a permanent counts: Lightning Bolt is removal and player damage. A hoser is still removal, with its limit recorded: Doom Blade (`not-color:B`), Red Elemental Blast (`color:U`). Not removal: a bounce (tempo), a fight (fight), an edict (edict), a steal, an Aura that only stops a creature (lockdown), a land (land destruction), a replacement that changes another event ("If a card would be put into a graveyard, exile it instead": Rest in Peace, Containment Priest), and removing a token the same ability made (Splinter Twin, Kindred Charge). A kicked "destroy all other creatures instead" is no replacement. Examples: Murder, Swords to Plowshares, Disfigure, Journey to Nowhere, Mogg Fanatic, Celestial Purge (`color:B|R`).

**sweeper**: removal of every creature or permanent of some kind at once (each, all). Its side says whether it spares yours: Wrath of God and Pyroclasm hit both; In Garruk's Wake and Massacre Wurm hit only opponents. A sweeper is not also removal. Not a sweeper: Armageddon (land destruction), an edict for each player (edict), one that hits only your own creatures (Cinder Giant). Examples: Wrath of God, Day of Black Sun (`mv<=X`), Elspeth, Sun's Champion's -3 (`power>=4`), Pestilence (repeatable).

**tempo**: an answer that does not last. Return to hand or to the top of the library, tap, keep from untapping next turn, or stop attacking or blocking for a turn. Not tempo: returning your own permanent (Kor Skyfisher), a lasting "doesn't untap" Aura (lockdown). Examples: Unsummon, Frost Breath, Icy Manipulator (repeatable), Mystic Confluence's second mode.

**lockdown**: a lasting answer that leaves an opposing permanent in place but stops it: it can't attack or block, its abilities can't be activated, or it doesn't untap. Usually an Aura. Examples: Pacifism, Arrest.

**fight**: a creature you control fights an opposing creature, or deals damage equal to its power to one (kind `bite`). It needs a creature, recorded in `needs`: `creature-you-control`, or `self` when the card fights. Not fight: a creature dealing a fixed amount (removal), and a creature that deals damage through a quoted ability it was given (Bladeback Sliver's ping is removal and player damage), which is the creature acting on its own. Examples: Prey Upon, Ram Through (bite), Go for Blood, Ulvenwald Tracker (repeatable).

**edict**: an opponent, or every player, sacrifices permanents of their choice. Side both when you sacrifice too. Examples: Diabolic Edict, Fleshbag Marauder (both), Liliana of the Veil's -2.

**steal**: you gain control of an opposing permanent, for good, while the card stays, or until end of turn (`duration`). The haste and untap that come with a threaten are part of the steal, not a pump. Examples: Control Magic, Act of Treason, Sower of Temptation.

**land-destruction**: destroys or exiles an opposing land, or a permanent that may be a land (scope all for every land). Vindicate and Beast Within are removal and land destruction. A permanent limited by color, mana value, power, or to tokens is no land: Celestial Purge is removal only. Examples: Stone Rain, Armageddon (both, all), Sinkhole.

**counterspell**: counters a spell or ability. A counter the caster can pay for keeps that as its condition. Examples: Counterspell, Mystic Confluence's first mode ("unless its controller pays {3}"), Hydroblast's first mode ("if it's red").

**discard**: an opponent, or every player, discards. Discarding your own cards is card flow or a cost, not this. Examples: Mind Rot, Thoughtseize, Liliana of the Veil's +1 (both).

**graveyard-hate**: exiles cards from an opponent's graveyard or every graveyard. Examples: Bojuka Bog, Rest in Peace.

**stax**: a rule that holds back the opponents or every player as a group: taxes attacks or spells, makes spells cost more, stops casting, playing lands, attacking or untapping, makes their permanents enter tapped, or skips their steps. Kind says which. Not stax: a lock on one permanent (lockdown). Examples: Thalia, Guardian of Thraben (cost, both), Ghostly Prison (tax), Rule of Law (both), Stonehorn Dignitary (skip).

**goad**: goads opposing creatures. Examples: Disrupt Decorum (all), Jeering Homunculus.

## Cards

Card advantage and card flow count cards per unit: all the lines of a spell face count together; every mode and every other ability counts alone; a quoted ability a card grants counts alone. Cards gained: draws (an amount the text leaves open counts as two), a searched or looked-at card put into your hand ("all Goblin cards revealed this way" counts as two: Goblin Ringleader), a card returned from your graveyard to your hand, a card exiled that you may play. A grant that works once on several creatures counts once per creature (Warriors' Lesson: two). Cards spent: your own discards, a discard in the cost, cards put back from your hand. A discard the card lets you avoid ("unless you attacked this turn") is not spent: Chart a Course is 2 for 0. The card itself is not counted. Its `cards` attribute holds both numbers.

**card-advantage**: you end with more cards than you spent: a net of two or more, or one on a repeatable ability, or one you chose (a search to hand, a return from your graveyard). Kind is the first gain: draw, search, regrowth, impulse, look. Examples: Divination (2 for 0), Phyrexian Arena (repeatable), Mulldrifter's enters trigger, Demonic Tutor (search), Gravedigger (regrowth), Light Up the Stage (impulse).

**card-flow**: the ability moves cards without gaining any by that count: a one-shot draw of one (a cantrip), looting and rummaging, scry, surveil, ordering looked-at cards, explore (kind `explore`: Merfolk Branchwalker), clash (kind `clash`: Broken Ambitions). Not card flow: putting a searched card on top of the library (tutor), cards put on the bottom in a random order. Examples: Opt, Brainstorm (3 for 2), Faithless Looting (2 for 2), Merfolk Looter (repeatable 1 for 1), Viscera Seer (scry), Mind Stone's draw.

**tutor**: searches your library for a card that is not only a land. Kind says where it goes: hand, battlefield, library-top, graveyard. A search for lands alone is ramp or card advantage. Examples: Demonic Tutor (hand), Vampiric Tutor (library-top), Entomb (graveyard), Worldly Tutor.

**mill**: cards from the top of a library into its owner's graveyard; side says whose library. Examples: Tome Scour (opponents), Stitcher's Supplier (yours).

## Mana

**ramp**: mana that lasts beyond the turn, from a card that is not a land: a mana ability that makes more mana than it costs (kind `mana`), a land put onto the battlefield (`land`, a Lander token too: Dauntless Scrapbot), an extra land drop (`land-drop`), or a mana stone token (`token`). The land back face of a transforming card counts, since the card was not played as a land (Arguel's Blood Fast // Temple of Aclazotz). Not ramp: a land's own mana ability, a filter that makes no more than it costs (Prismite), a land given "{T}: Add one mana of any color", which makes no more than before (Abundant Growth, fixing), a land that fetches a land (Evolving Wilds), one-shot mana (ritual). Examples: Llanowar Elves, Sol Ring, Azorius Signet, Rampant Growth, Cultivate, Wild Growth, Sakura-Tribe Elder (a one-shot land).

**ritual**: mana once: a spell or a one-shot ability, from a card that is not a land. Examples: Dark Ritual, Lotus Petal.

**mana-token**: makes tokens you sacrifice for mana: Treasure, Gold, or a token whose own quoted ability sacrifices it for mana. Examples: Big Score, Smothering Tithe (repeatable).

**cost-reducer**: your spells or abilities cost less (not the card's own cost). Not a cost reducer: Thalia, which taxes (stax). Example: Foundry Inspector.

## Life

**lifegain**: a player gains life, or your creatures gain lifelink (kind `lifelink`). The side says who: Swords to Plowshares is lifegain on the opponents' side, and for the same reason Path to Exile's land is no ramp of yours: what "its controller" puts onto the battlefield from their own library is on that player's side. Not lifegain: a replacement that adds to life you would gain (Honor Troll). Examples: Soul Warden, Charming Prince's third mode, Approach of the Second Sun.

**drain**: in one ability, opponents lose life or are dealt damage and you gain life. When every player gains and loses, it is no drain (Collapsing Borders: lifegain and player damage, both sides). Examples: Zulaport Cutthroat, Blood Artist, Gray Merchant of Asphodel.

**player-damage**: a player loses life or is dealt damage, including any target that may be a player. A cost in your own life is side yours. Examples: Lightning Bolt, Pestilence (both), Massacre Wurm's trigger, Night's Whisper (yours).

## Creatures and the board

**token-maker**: creates tokens, with the token's facts (count, types, power and toughness, keywords). Kind says creature, noncreature, or `copy` for a token copy, whose types the text does not give (Splinter Twin, Kindred Charge). What the same ability then does to its tokens ("Those tokens gain haste", "exile them at the next end step") is part of the token maker, not a pump or removal. Examples: Raise the Alarm, Bitterblossom (repeatable), Elspeth, Sun's Champion's +1, Big Score (Treasure).

**pump**: your creatures get bigger (kind `stats`, doubled power too) or gain a combat keyword (kind `keyword`: first strike, double strike, deathtouch, trample, vigilance, haste, reach, infect, wither). Duration says temporary or lasting; scope says one or the team. A keyword counter on your creature grants that keyword (kind `counter`: Void Beckoner's deathtouch counter). Not pump: +1/+1 counters (counters), protective keywords (protection), evasion (evasion grant), haste for tokens the same ability made. Examples: Giant Growth, Glorious Anthem, Overrun, Lightning Greaves's haste.

**counters**: puts +1/+1 counters on your creatures, the card itself included; proliferates (scope several); amasses; explores (kind `explore`, a counter when the card is not a land). Examples: Travel Preparations, Ajani's Pridemate, Carrion Feeder, Evolution Sage (proliferate), Merfolk Branchwalker (explore). Not counters: Hardened Scales, which changes how many are put.

**protection**: keeps your permanents safe: hexproof, shroud, indestructible, protection, ward, shield and other keyword counters (Daring Fiendbonder's indestructible counter), phasing out, regeneration, or damage prevented. A fog ("Prevent all combat damage that would be dealt this turn") keeps every creature safe: kind `prevent`, side both, scope all (Lull). Not protection: keeping you, the player, safe (Leyline of Sanctity, Circle of Protection: Red). Examples: Heroic Intervention, Lightning Greaves's shroud, Golgari Charm's regeneration mode, Life Matrix's granted regeneration.

**evasion-grant**: makes your creatures hard to block: flying, menace, fear, intimidate, shadow, skulk, horsemanship, landwalk, can't be blocked, or a counter of one of them. Examples: Jump, Rogue's Passage, Elspeth, Sun's Champion's emblem.

**reanimation**: puts a card other than itself from a graveyard onto the battlefield. Not reanimation: a creature given "When this creature dies, return it to the battlefield" (Feign Death), which brings back only the holder. Examples: Reanimate, Zombify, Animate Dead (partial: its Aura sentences are unread).

**recursion**: the card returns itself from the graveyard. Example: Reassembling Skeleton. Not recursion: Gravedigger, which returns another card (card advantage).

**blink**: exiles a permanent and returns it to the battlefield in the same ability. Examples: Cloudshift, Ephemerate, Restoration Angel, Felidar Guardian.

**copy**: copies a spell or ability (kind `spell`), makes a permanent a copy (`permanent`), or makes a token copy (`token`). Examples: Twincast, Dualcaster Mage.

**sacrifice-outlet**: lets you sacrifice permanents other than the card itself, as a cost (one of two alternatives counts: Final Payment's "pay 5 life or sacrifice a creature or enchantment"), as the act that lifts an "unless" (Bog Elemental's "sacrifice this creature unless you sacrifice a land"), or as part of the effect. "All Slivers have 'Sacrifice this permanent: ...'" is an outlet for each of them (Mindlash Sliver). A card that sacrifices only itself is no outlet, and nor is "sacrifice it at the beginning of the next end step" for what the same ability made or brought in (Sneak Attack, Fatal Frenzy), a Treasure or Spawn sacrificing itself, or an upkeep "sacrifice this creature unless you pay" put on another's creature (Pendrell Flux). Examples: Viscera Seer, Carrion Feeder, Village Rites, Bone Splinters, Fling. Not an outlet: Sakura-Tribe Elder, Mogg Fanatic, Lotus Petal.

## Turns and the game

**wincon**: you win, or an opponent loses, usually under a condition the label keeps. Examples: Laboratory Maniac, Approach of the Second Sun.

**extra-turn**: a player takes an extra turn. Example: Time Warp.

**extra-combat**: an additional combat phase. Example: Relentless Assault.

## Not labelled

Meanings consumers use that the labels cannot carry, and why:

- A creature's own evasion, lifelink, hexproof, and other keywords, and cycling, landcycling, ninjutsu, and other keyword actions: the effects layer keeps a keyword line as a keyword with no records, so the label layer has nothing to read. Keywords are on the card record already.
- Effects on the subject of a trigger ("Whenever a creature enters, destroy it"): "it" points at the trigger event, which the Makes side does not read.
- Untapping a land for mana (Arbor Elf): no mana is added, so it is not ramp.
- Body facts: finisher, early creature, multiple bodies, vanilla creatures and Auras, drawbacks. They are about the card's stats and types, or about how good it is, not about what an ability does.
- Investigate and Clues, Food, the monarch, and the initiative as card advantage or life: the label is token maker or nothing; the token's own ability is not followed.
