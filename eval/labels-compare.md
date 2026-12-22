# Labels against Scryfall tags

Written by `npm run labels:compare` from `config/labels.json` version 1. Our labels come from the card text alone (`packages/core/src/labeller/labels.ts`); the tags are the pack's Scryfall tags with the local overlay. What each label means: `docs/guides/labels.md`. The cards on each side and the samples to check are in `data/review/labels/compare.md` (not committed).

"Bulk" is commons and uncommons outside the Un-sets. A partial label comes from an ability with a sentence the effect layer could not read.

## Cards per label

| Label            | Whole pack | Of them partial | Bulk  | Of them partial |
| ---------------- | ---------- | --------------- | ----- | --------------- |
| removal          | 3908       | 135             | 2708  | 49              |
| sweeper          | 758        | 28              | 291   | 3               |
| tempo            | 1306       | 40              | 980   | 24              |
| lockdown         | 181        | 3               | 168   | 3               |
| fight            | 235        | 7               | 139   | 3               |
| card-advantage   | 3545       | 167             | 1541  | 21              |
| card-flow        | 2531       | 139             | 1781  | 41              |
| ramp             | 1406       | 36              | 762   | 11              |
| ritual           | 230        | 10              | 154   | 3               |
| mana-token       | 380        | 14              | 171   | 4               |
| counterspell     | 479        | 20              | 343   | 9               |
| discard          | 525        | 28              | 353   | 9               |
| mill             | 565        | 28              | 308   | 5               |
| lifegain         | 2013       | 44              | 1322  | 13              |
| drain            | 375        | 4               | 241   | 1               |
| player-damage    | 2926       | 88              | 1643  | 28              |
| token-maker      | 3654       | 121             | 1596  | 24              |
| pump             | 5552       | 62              | 3830  | 18              |
| counters         | 2713       | 82              | 1484  | 19              |
| protection       | 1409       | 40              | 847   | 14              |
| evasion-grant    | 1496       | 17              | 1031  | 0               |
| reanimation      | 526        | 30              | 192   | 7               |
| recursion        | 292        | 19              | 143   | 2               |
| tutor            | 403        | 5               | 158   | 0               |
| sacrifice-outlet | 1159       | 57              | 627   | 9               |
| edict            | 283        | 18              | 131   | 6               |
| steal            | 276        | 21              | 115   | 5               |
| copy             | 572        | 63              | 73    | 3               |
| blink            | 213        | 8               | 84    | 0               |
| land-destruction | 302        | 17              | 177   | 4               |
| stax             | 323        | 4               | 132   | 1               |
| cost-reducer     | 281        | 7               | 121   | 0               |
| wincon           | 63         | 4               | 3     | 1               |
| extra-turn       | 54         | 6               | 1     | 0               |
| extra-combat     | 39         | 4               | 0     | 0               |
| goad             | 71         | 4               | 18    | 0               |
| graveyard-hate   | 338        | 14              | 177   | 2               |
| Any label        | 26839      |                 | 16578 |                 |
| Cards            | 34239      |                 | 20744 |                 |

## Agreement

For each label with tags to compare, the cards both sides mark, the cards only we mark, and the cards only the tags mark. Agreement is both over all three. "Unread" counts the theirs-only cards with a sentence the effect layer could not read, where a miss may be the reading and not the rule. "Related" counts the theirs-only cards that carry another of our labels holding the same meaning (the mapping's `related`); "near" counts the ours-only cards that carry a neighbouring tag (`nearTags`).

### Whole pack

| Label            | Both | Ours only | Theirs only | Agreement | Unread | Related | Near |
| ---------------- | ---- | --------- | ----------- | --------- | ------ | ------- | ---- |
| removal          | 3771 | 66        | 1572        | 70%       | 451    | 1013    | 0    |
| sweeper          | 691  | 67        | 273         | 67%       | 168    | 97      | 0    |
| tempo            | 1224 | 82        | 289         | 77%       | 139    | 134     | 0    |
| lockdown         | 141  | 40        | 78          | 54%       | 18     | 57      | 0    |
| fight            | 218  | 17        | 95          | 66%       | 21     | 50      | 0    |
| card-advantage   | 3128 | 384       | 2482        | 52%       | 636    | 1152    | 0    |
| card-flow        | 1799 | 709       | 589         | 58%       | 129    | 229     | 0    |
| ramp             | 1219 | 187       | 303         | 71%       | 117    | 21      | 158  |
| ritual           | 121  | 109       | 36          | 45%       | 15     | 5       | 84   |
| mana-token       | 200  | 20        | 15          | 85%       | 13     | 0       | 0    |
| counterspell     | 475  | 4         | 80          | 85%       | 40     | 0       | 0    |
| discard          | 497  | 28        | 212         | 67%       | 99     | 0       | 0    |
| mill             | 265  | 1         | 203         | 57%       | 92     | 0       | 0    |
| lifegain         | 1937 | 50        | 696         | 72%       | 225    | 0       | 0    |
| drain            | 367  | 8         | 50          | 86%       | 13     | 28      | 0    |
| player-damage    | 2423 | 33        | 314         | 87%       | 210    | 0       | 0    |
| token-maker      | 1689 | 108       | 252         | 82%       | 165    | 2       | 0    |
| pump             | 2956 | 952       | 1428        | 55%       | 360    | 672     | 0    |
| counters         | 2664 | 49        | 780         | 76%       | 266    | 0       | 0    |
| protection       | 796  | 147       | 424         | 58%       | 160    | 52      | 127  |
| evasion-grant    | 831  | 10        | 317         | 72%       | 136    | 31      | 0    |
| reanimation      | 477  | 49        | 328         | 56%       | 219    | 1       | 0    |
| recursion        | 248  | 44        | 261         | 45%       | 61     | 23      | 0    |
| tutor            | 380  | 23        | 217         | 61%       | 186    | 21      | 0    |
| sacrifice-outlet | 1137 | 22        | 353         | 75%       | 72     | 0       | 0    |
| edict            | 277  | 6         | 156         | 63%       | 89     | 8       | 0    |
| steal            | 271  | 5         | 170         | 61%       | 98     | 0       | 0    |
| copy             | 467  | 105       | 245         | 57%       | 206    | 0       | 0    |
| blink            | 156  | 57        | 45          | 60%       | 28     | 0       | 0    |
| land-destruction | 280  | 22        | 237         | 52%       | 76     | 0       | 0    |
| stax             | 147  | 176       | 177         | 29%       | 105    | 35      | 0    |
| cost-reducer     | 228  | 53        | 107         | 59%       | 93     | 0       | 0    |
| wincon           | 63   | 0         | 20          | 76%       | 18     | 0       | 0    |
| extra-turn       | 54   | 0         | 6           | 90%       | 6      | 0       | 0    |
| extra-combat     | 39   | 0         | 10          | 80%       | 10     | 0       | 0    |
| graveyard-hate   | 303  | 35        | 127         | 65%       | 82     | 0       | 0    |

### Bulk

| Label            | Both | Ours only | Theirs only | Agreement | Unread | Related | Near |
| ---------------- | ---- | --------- | ----------- | --------- | ------ | ------- | ---- |
| removal          | 2654 | 33        | 942         | 73%       | 162    | 689     | 0    |
| sweeper          | 249  | 42        | 41          | 75%       | 21     | 14      | 0    |
| tempo            | 916  | 64        | 151         | 81%       | 44     | 90      | 0    |
| lockdown         | 133  | 35        | 37          | 65%       | 10     | 26      | 0    |
| fight            | 132  | 7         | 52          | 69%       | 5      | 28      | 0    |
| card-advantage   | 1338 | 192       | 1306        | 47%       | 118    | 725     | 0    |
| card-flow        | 1350 | 423       | 330         | 64%       | 40     | 121     | 0    |
| ramp             | 714  | 48        | 90          | 84%       | 15     | 10      | 43   |
| ritual           | 85   | 69        | 16          | 50%       | 4      | 3       | 52   |
| mana-token       | 58   | 12        | 4           | 78%       | 4      | 0       | 0    |
| counterspell     | 342  | 1         | 27          | 92%       | 13     | 0       | 0    |
| discard          | 341  | 12        | 79          | 79%       | 24     | 0       | 0    |
| mill             | 150  | 0         | 43          | 78%       | 9      | 0       | 0    |
| lifegain         | 1260 | 47        | 309         | 78%       | 41     | 0       | 0    |
| drain            | 240  | 1         | 22          | 91%       | 4      | 10      | 0    |
| player-damage    | 1416 | 11        | 122         | 91%       | 61     | 0       | 0    |
| token-maker      | 461  | 23        | 61          | 85%       | 24     | 0       | 0    |
| pump             | 1897 | 684       | 790         | 56%       | 132    | 357     | 0    |
| counters         | 1446 | 38        | 400         | 77%       | 67     | 0       | 0    |
| protection       | 471  | 107       | 190         | 61%       | 51     | 31      | 99   |
| evasion-grant    | 558  | 4         | 153         | 78%       | 48     | 15      | 0    |
| reanimation      | 177  | 15        | 41          | 76%       | 26     | 0       | 0    |
| recursion        | 129  | 14        | 120         | 49%       | 17     | 5       | 0    |
| tutor            | 152  | 6         | 49          | 73%       | 25     | 3       | 0    |
| sacrifice-outlet | 618  | 9         | 170         | 78%       | 18     | 0       | 0    |
| edict            | 127  | 4         | 50          | 70%       | 19     | 4       | 0    |
| steal            | 112  | 3         | 28          | 78%       | 9      | 0       | 0    |
| copy             | 57   | 16        | 30          | 55%       | 19     | 0       | 0    |
| blink            | 66   | 18        | 10          | 70%       | 3      | 0       | 0    |
| land-destruction | 171  | 6         | 86          | 65%       | 10     | 0       | 0    |
| stax             | 47   | 85        | 67          | 24%       | 17     | 34      | 0    |
| cost-reducer     | 93   | 28        | 17          | 67%       | 17     | 0       | 0    |
| wincon           | 3    | 0         | 3           | 50%       | 2      | 0       | 0    |
| extra-turn       | 1    | 0         | 0           | 100%      | 0      | 0       | 0    |
| extra-combat     | 0    | 0         | 1           | 0%        | 1      | 0       | 0    |
| graveyard-hate   | 168  | 9         | 46          | 75%       | 24     | 0       | 0    |

### Tags compared

A card is theirs when it has any of the tags and none of the "not with" ones. A card with a "left out" tag is in neither list: the tags cannot tell (a sweeper tag on a card that also has single-target removal). Our labels count only with the attributes named.

| Label            | Tags (any of)                                                                                                                                                                                                                                                                                                                     | Not with                           | Cards left out | Our labels counted             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------- | ------------------------------ |
| removal          | removal-creature, removal-planeswalker, removal-artifact, removal-enchantment, removal-battle, removal-nonland, removal-permanent, removal-token, removal-equipment, removal-aura, removal-vehicle, removal-spacecraft                                                                                                            | -                                  | sweeper        | all                            |
| sweeper          | sweeper                                                                                                                                                                                                                                                                                                                           | -                                  | -              | all                            |
| tempo            | removal-bounce, tapper, freeze, prevent-blocker                                                                                                                                                                                                                                                                                   | -                                  | -              | all                            |
| lockdown         | lockdown, pacifism, lockdown-creature, lockdown-artifact, lockdown-land, lockdown-permanent, lockdown-planeswalker                                                                                                                                                                                                                | -                                  | -              | all                            |
| fight            | removal-fight, one-sided-fight                                                                                                                                                                                                                                                                                                    | -                                  | -              | all                            |
| card-advantage   | card-advantage                                                                                                                                                                                                                                                                                                                    | cantrip                            | -              | side yours or both             |
| card-flow        | cantrip, loot, rummage, scry, surveil, top-deck-manipulation                                                                                                                                                                                                                                                                      | -                                  | -              | side yours or both             |
| ramp             | mana-dork, mana-rock, land-ramp, tutor-land-to-battlefield, extra-land, multi-land-ramp, repeatable-powerstones, mana-increaser                                                                                                                                                                                                   | donate-mana, donate-rampant-growth | -              | all                            |
| ritual           | ritual, mana-egg, mana-dork-egg, ritual-untap                                                                                                                                                                                                                                                                                     | -                                  | -              | all                            |
| mana-token       | repeatable-treasures, repeatable-gold                                                                                                                                                                                                                                                                                             | -                                  | -              | repeatable                     |
| counterspell     | counterspell                                                                                                                                                                                                                                                                                                                      | -                                  | -              | all                            |
| discard          | hand-disruption                                                                                                                                                                                                                                                                                                                   | -                                  | -              | all                            |
| mill             | mill-opponent, mill-each, mill-any                                                                                                                                                                                                                                                                                                | -                                  | -              | side opponents or both         |
| lifegain         | lifegain                                                                                                                                                                                                                                                                                                                          | -                                  | -              | side yours or both             |
| drain            | drain-life                                                                                                                                                                                                                                                                                                                        | -                                  | -              | all                            |
| player-damage    | burn-player, opponent-loses-life, burn-player-each                                                                                                                                                                                                                                                                                | -                                  | -              | side opponents or both         |
| token-maker      | repeatable-token-generator                                                                                                                                                                                                                                                                                                        | -                                  | -              | side yours or both, repeatable |
| pump             | combat-trick, anthem, power-boost-to-all, toughness-boost-to-all, keyword-anthem, enlarge, gives-haste, gives-trample, gives-first-strike, gives-double-strike, gives-deathtouch, gives-vigilance, gives-reach, vanilla-aura, french-vanilla-aura, vanilla-equipment, french-vanilla-equipment, ethereal-armor                    | -                                  | -              | not on itself                  |
| counters         | gives-p1-p1-counters, gains-p1-p1-counters, gives-p1-p1-counters-to-all, repeatable-p1-p1-counters, repeatable-proliferate                                                                                                                                                                                                        | -                                  | -              | all                            |
| protection       | protects-creature, protects-all, protects-permanent, protects-artifact, protects-planeswalker, protects-enchantment, protects-land, gives-indestructible, gives-hexproof, gives-shroud, gives-protection, gives-ward, damage-prevention-creature, damage-prevention-permanent, damage-prevention-planeswalker, fog, fog-selective | -                                  | -              | not on itself                  |
| evasion-grant    | gives-evasion, gives-flying, gives-menace, gives-unblockable, gives-landwalk, gives-fear, gives-intimidate, gives-skulk                                                                                                                                                                                                           | -                                  | -              | not on itself                  |
| reanimation      | reanimate                                                                                                                                                                                                                                                                                                                         | reanimate-self                     | -              | all                            |
| recursion        | recursion-self, reanimate-self, regrowth-self                                                                                                                                                                                                                                                                                     | -                                  | -              | all                            |
| tutor            | tutor                                                                                                                                                                                                                                                                                                                             | tutor-land                         | -              | all                            |
| sacrifice-outlet | sacrifice-outlet                                                                                                                                                                                                                                                                                                                  | -                                  | -              | all                            |
| edict            | removal-sacrifice                                                                                                                                                                                                                                                                                                                 | -                                  | -              | all                            |
| steal            | theft-creature, theft-permanent, theft-artifact, theft-mass, theft-land, theft-enchantment, theft-nonland, theft-planeswalker, threaten, exchange-control                                                                                                                                                                         | -                                  | -              | all                            |
| copy             | copy-spell, copy-instant, copy-sorcery, copy-ability, copy-creature, copy-permanent, copy-artifact, copy-enchantment, copy-land, copy-planeswalker, copy-nonland, copy-token, copy-permanent-spell, clone                                                                                                                         | -                                  | -              | all                            |
| blink            | flicker                                                                                                                                                                                                                                                                                                                           | -                                  | -              | all                            |
| land-destruction | removal-land                                                                                                                                                                                                                                                                                                                      | -                                  | -              | all                            |
| stax             | cost-increaser, prevent-cast, silence, stasis, kismet-effect, tax-attack, tax-block, prevent-activation                                                                                                                                                                                                                           | -                                  | -              | all                            |
| cost-reducer     | cost-reducer                                                                                                                                                                                                                                                                                                                      | -                                  | -              | all                            |
| wincon           | alternate-win-condition                                                                                                                                                                                                                                                                                                           | -                                  | -              | all                            |
| extra-turn       | extra-turn                                                                                                                                                                                                                                                                                                                        | -                                  | -              | all                            |
| extra-combat     | extra-combat-phase                                                                                                                                                                                                                                                                                                                | -                                  | -              | all                            |
| graveyard-hate   | hate-graveyard                                                                                                                                                                                                                                                                                                                    | -                                  | -              | all                            |

Labels with no tag to compare: goad.

## Checked by hand

The 10 labels with the most disagreement in the whole pack each got a seeded sample of 20 fully read cards from each one-sided list. Each card was read against its printed text and given a verdict: we are right (the tag misses the card or marks it wrongly), the tag is right (our label is wrong, or misses the card), or a definition difference (both are right under their own meanings). The verdicts, with a note on each card, live in `eval/labels-compare-checked.json` and count as given at the check; "moved" counts checked cards no longer on that side, because a rule was fixed after the check.

| Label            | Side        | Checked | we are right | the tag is right | definition difference | Moved |
| ---------------- | ----------- | ------- | ------------ | ---------------- | --------------------- | ----- |
| removal          | ours only   | 20      | 3            | 9                | 8                     | 14    |
| removal          | theirs only | 20      | 0            | 1                | 19                    | 3     |
| card-advantage   | ours only   | 20      | 1            | 2                | 17                    | 2     |
| card-advantage   | theirs only | 20      | 0            | 2                | 18                    | 1     |
| card-flow        | ours only   | 20      | 0            | 4                | 16                    | 3     |
| card-flow        | theirs only | 20      | 0            | 5                | 15                    | 3     |
| ramp             | ours only   | 20      | 1            | 3                | 16                    | 8     |
| ramp             | theirs only | 20      | 0            | 8                | 12                    | 3     |
| lifegain         | ours only   | 20      | 10           | 6                | 4                     | 9     |
| lifegain         | theirs only | 20      | 0            | 17               | 3                     | 1     |
| token-maker      | ours only   | 20      | 7            | 10               | 3                     | 9     |
| token-maker      | theirs only | 20      | 0            | 12               | 8                     | 5     |
| pump             | ours only   | 20      | 2            | 0                | 18                    | 0     |
| pump             | theirs only | 20      | 0            | 2                | 18                    | 1     |
| counters         | ours only   | 20      | 1            | 0                | 19                    | 0     |
| counters         | theirs only | 20      | 0            | 17               | 3                     | 2     |
| protection       | ours only   | 20      | 3            | 17               | 0                     | 15    |
| protection       | theirs only | 20      | 0            | 12               | 8                     | 12    |
| sacrifice-outlet | ours only   | 20      | 3            | 17               | 0                     | 17    |
| sacrifice-outlet | theirs only | 20      | 1            | 14               | 5                     | 2     |

Telling examples:

- **removal**: only we mark Acid Web Spider (Destroys target Equipment, an opposing artifact; Scryfall tags removal-equipment, which the compared list leaves out.); we were wrong on Biting Tether (rule: the upkeep -1/-1 counter lands on a creature this Aura made yours; the steal label already carries the answer.); we miss Lethal Vapors (trigger: in 'Whenever a creature enters, destroy it', 'it' is the trigger's subject, read as kind object, so no rule matches.); definition: Burn Down the House (The Devil tokens' death ping (1 damage to any target) fits ours; the sweeper tag drops its removal-creature tag.); definition: Braids, Cabal Minion (Each player sacrifices a permanent of their choice each upkeep; our edict label carries forced sacrifice.).
- **card-advantage**: only we mark Eye of Vecna (The upkeep draw is repeatable. The card has the card-advantage tag, but the comparison drops it for cantrip.); we were wrong on Goblin Guide (rule: put-into-hand takes its side from the card's owner field ('their library' read as any player, each), so side both; only the defending player gains, side opponents, scope one.); we miss Sphinx of Lost Truths (rule: a discard under a condition ('if it wasn't kicked') is always counted as spent; kicked, the trigger nets three cards, card advantage.); we miss Violent Echoes (reader: 'empower Jace X' is read only as loyalty counters; the Jace token it makes, with a repeatable '[-3]: Draw a card', is not recorded.); definition: Demonic Collusion (A search to hand is chosen card advantage by our count; the tag family covers draws and leaves searches to tutor.); definition: Airship Crash (Cycling is a once draw of one, card flow by our definition; the keyword line is unread, so no label.).
- **card-flow**: we were wrong on Dusk Urchins (reader: 'draw a card for each -1/-1 counter on it' is read as amount 1 with the for-each left as text; a variable count is card advantage.); we miss Broken Ambitions (rule: clash (reveal your top card, keep it on top or put it on the bottom) is a scry 1; the clash reveal record is not counted.); we miss Emissary of Sunrise (rule: explore (land to hand, else keep or mill the card) is read as an explore record, but the card count ignores that verb.); definition: Botanical Plaza (Sacrifice to draw one is a once draw of one, our card flow; Scryfall files it under draw, not cantrip.); definition: April, Reporter of the Weird (Draw that many, discard one nets one or more on a repeatable trigger, card advantage by our count.).
- **ramp**: only we mark Ramos, Dragon Engine (Repeatable ten-mana ability on an artifact creature; Scryfall tags like counter-fed creatures (Crystalline Crawler) mana-dork.); we were wrong on Abundant Growth (rule: a land granted '{T}: Add one mana of any color' makes no more mana than before; fixing, not ramp.); we miss Arbor Elf (rule: '{T}: Untap target Forest' is a mana dork in effect; untapping your land is not counted as mana.); we miss Arguel's Blood Fast // Temple of Aclazotz (rule: a nonland card that transforms into a land is an extra land; landSource is read per face.); definition: Black Market (Adds B per charge counter every first main phase, lasting mana; an enchantment, so no dork or rock tag.); definition: Angel of Indemnity (Returns any permanent card with mana value 4 or less; a land is incidental, reanimation carries it.).
- **lifegain**: only we mark A.I.M. Labs (Gains you 1 life on entering; Scryfall leaves the gain land cycle without the lifegain tag.); we were wrong on Alhammarret's Archive (rule: a replacement that doubles life you would gain is labelled as a gain; it gains nothing alone.); we miss Ambitious Farmhand // Seasoned Cathar (keyword: Lifelink on the back face, Seasoned Cathar; keyword line only.); we miss Archfiend's Vessel (keyword: Lifelink sits on its keyword line, which has no records.); definition: Ajani, Inspiring Leader (Plus two gains you 2 life; the mapping drops it for the opponent-lifegain tag its minus three earns.); definition: Fell the Pheasant (Makes a Food; the gain is the token's own ability, which token-maker carries, as with Clue.).
- **token-maker**: only we mark Akim, the Soaring Wind (Makes a 1/1 flying Bird each turn you make tokens, repeatable; Scryfall files it only as token-increaser.); we were wrong on Doom Foretold (rule: the Knight comes in the branch that also sacrifices the enchantment, so once; repeatable reads self-sacrifice only in a cost.); we miss City of Death (rule: 'II, III, IV, V, VI' copy a token on five chapters, but a chapter ability is always labelled once.); we miss Ekthi, Contaminator Priest (keyword: granted living weapon makes a Germ token as each Equipment enters; the keyword has no records.); definition: Ajani Goldmane (Every loyalty ability is repeatable by ours, the -6 ultimate too; Scryfall sees a one-time ultimate.); definition: Barad-dûr (Amass belongs to our counters label; the Army token is made only when you have none.).
- **pump**: only we mark Cardboard Carapace (An Aura whose only line is a +1/+1 boost per copy: a vanilla Aura like Endless Scream, left untagged.); we miss Loxodon Partisan (keyword: Battle cry gives each other attacking creature +1/+0, a team pump; the keyword line has no records.); we miss Void Beckoner (rule: a keyword counter (deathtouch, first strike, trample, vigilance, reach) on your creature grants that keyword, but put-counters is never read as a keyword grant.); definition: Anaba Ancestor ({T}: another Minotaur gets +1/+1; a tap-ability pump on a permanent has no compared tag.); definition: Avalanche Caller (Haste comes with animating a land into a 4/4; pump boosts creatures, animation is outside it.).
- **counters**: only we mark Sterling Supplier (Enters trigger puts a +1/+1 counter on another creature you control; gives-p1-p1-counters is missing.); we miss Amalia Benavides Aguirre (rule: explore is not counted, though it puts a +1/+1 counter on the creature when a nonland is revealed.); we miss Barging Sergeant (keyword: Mentor puts a +1/+1 counter on an attacking creature of yours on each attack.); definition: Ate-o'-Clock (Proliferate on a spell, copied by replicate but still once; only repeatable proliferate is tagged.); definition: Explore the Underdark (The counters come from the Undercity's Forge room through the initiative, not from the card's own text.).
- **protection**: only we mark Ebony Horse (Prevents all combat damage to your attacking creature, saving it each turn; protects-creature fits and is missing.); we were wrong on Conservator (rule: prevents 2 damage to you; player-only prevention is counted though the definition names permanents.); we miss Daring Fiendbonder (rule: an indestructible counter grants indestructible, but put-counters with keyword counters is not matched by protection.); we miss Dawnstrider (rule: a repeatable global fog with no recipient; the prevent rule needs an object whose yours.); definition: Bind // Liberate (Liberate blinks your creature to save it; our blink label carries that, our protection list leaves out flicker.).
- **sacrifice-outlet**: only we mark Horned Stoneseeker (Leaves trigger makes you sacrifice a Powerstone you choose; Scryfall tags the same pattern on Alpine Guide.); we were wrong on Blastoneuron (rule: 'Sacrifice it at the beginning of the next end step' cleans up the token it made; no outlet.); we miss A Little Chat (keyword: Casualty 1, an optional sacrifice of a creature as you cast, is kept as a keyword only.); we miss Abundant Maw (keyword: Emerge sacrifices a creature as an alternative cost; kept as a keyword only.); definition: Anowon, the Ruin Sage (Each player sacrifices a non-Vampire creature; edict with side both carries it.).
