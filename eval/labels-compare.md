# Labels against Scryfall tags

Written by `npm run labels:compare` from `config/labels.json` version 1. Our labels come from the card text alone (`packages/core/src/labeller/labels.ts`); the tags are the pack's Scryfall tags with the local overlay. What each label means: `docs/guides/labels.md`. The cards on each side and the samples to check are in `data/review/labels/compare.md` (not committed).

"Bulk" is commons and uncommons outside the Un-sets. A partial label comes from an ability with a sentence the effect layer could not read.

## Cards per label

| Label            | Whole pack | Of them partial | Bulk  | Of them partial |
| ---------------- | ---------- | --------------- | ----- | --------------- |
| removal          | 3900       | 156             | 2672  | 61              |
| sweeper          | 769        | 41              | 293   | 6               |
| tempo            | 1297       | 40              | 973   | 23              |
| lockdown         | 173        | 2               | 163   | 2               |
| fight            | 219        | 9               | 132   | 3               |
| card-advantage   | 3419       | 168             | 1466  | 24              |
| card-flow        | 2573       | 153             | 1797  | 43              |
| ramp             | 1349       | 41              | 740   | 11              |
| ritual           | 231        | 11              | 155   | 3               |
| mana-token       | 370        | 12              | 170   | 4               |
| counterspell     | 471        | 23              | 340   | 10              |
| discard          | 520        | 29              | 351   | 10              |
| mill             | 555        | 53              | 308   | 17              |
| lifegain         | 2006       | 53              | 1315  | 20              |
| drain            | 374        | 4               | 239   | 1               |
| player-damage    | 2903       | 108             | 1632  | 36              |
| token-maker      | 3587       | 128             | 1581  | 27              |
| pump             | 5570       | 64              | 3832  | 18              |
| counters         | 2675       | 88              | 1462  | 26              |
| protection       | 1186       | 28              | 677   | 9               |
| evasion-grant    | 1430       | 30              | 991   | 5               |
| reanimation      | 498        | 27              | 186   | 6               |
| recursion        | 304        | 20              | 154   | 2               |
| tutor            | 412        | 6               | 167   | 1               |
| sacrifice-outlet | 1262       | 76              | 661   | 9               |
| edict            | 279        | 21              | 131   | 7               |
| steal            | 277        | 21              | 114   | 5               |
| copy             | 570        | 68              | 72    | 6               |
| blink            | 212        | 10              | 84    | 1               |
| land-destruction | 353        | 28              | 191   | 5               |
| stax             | 313        | 3               | 131   | 1               |
| cost-reducer     | 281        | 7               | 121   | 0               |
| wincon           | 64         | 4               | 3     | 1               |
| extra-turn       | 54         | 7               | 1     | 0               |
| extra-combat     | 39         | 4               | 0     | 0               |
| goad             | 71         | 4               | 18    | 0               |
| graveyard-hate   | 337        | 15              | 173   | 1               |
| Any label        | 26552      |                 | 16373 |                 |
| Cards            | 34239      |                 | 20744 |                 |

## Agreement

For each label with tags to compare, the cards both sides mark, the cards only we mark, and the cards only the tags mark. Agreement is both over all three. "Unread" counts the theirs-only cards with a sentence the effect layer could not read, where a miss may be the reading and not the rule. "Related" counts the theirs-only cards that carry another of our labels holding the same meaning (the mapping's `related`); "near" counts the ours-only cards that carry a neighbouring tag (`nearTags`).

### Whole pack

| Label            | Both | Ours only | Theirs only | Agreement | Unread | Related | Near |
| ---------------- | ---- | --------- | ----------- | --------- | ------ | ------- | ---- |
| removal          | 3689 | 211       | 1627        | 67%       | 474    | 984     | 0    |
| sweeper          | 690  | 79        | 274         | 66%       | 171    | 91      | 0    |
| tempo            | 1214 | 83        | 299         | 76%       | 144    | 131     | 0    |
| lockdown         | 140  | 33        | 79          | 56%       | 17     | 56      | 0    |
| fight            | 208  | 11        | 105         | 64%       | 25     | 54      | 0    |
| card-advantage   | 3039 | 380       | 2571        | 51%       | 701    | 1237    | 0    |
| card-flow        | 1789 | 784       | 599         | 56%       | 141    | 193     | 0    |
| ramp             | 1098 | 251       | 374         | 64%       | 128    | 23      | 200  |
| ritual           | 121  | 110       | 36          | 45%       | 15     | 5       | 86   |
| mana-token       | 195  | 20        | 20          | 83%       | 17     | 0       | 0    |
| counterspell     | 467  | 4         | 88          | 84%       | 40     | 0       | 0    |
| discard          | 493  | 27        | 216         | 67%       | 108    | 0       | 0    |
| mill             | 257  | 1         | 211         | 55%       | 103    | 0       | 0    |
| lifegain         | 1902 | 78        | 690         | 71%       | 242    | 0       | 0    |
| drain            | 365  | 9         | 52          | 86%       | 17     | 30      | 0    |
| player-damage    | 2405 | 34        | 332         | 87%       | 218    | 0       | 0    |
| token-maker      | 1656 | 128       | 285         | 80%       | 189    | 4       | 0    |
| pump             | 2923 | 964       | 1446        | 55%       | 379    | 619     | 0    |
| counters         | 2626 | 49        | 818         | 75%       | 277    | 0       | 0    |
| protection       | 653  | 75        | 544         | 51%       | 172    | 71      | 0    |
| evasion-grant    | 773  | 13        | 375         | 67%       | 143    | 63      | 0    |
| reanimation      | 467  | 31        | 338         | 56%       | 224    | 2       | 0    |
| recursion        | 247  | 57        | 262         | 44%       | 62     | 22      | 0    |
| tutor            | 378  | 34        | 219         | 60%       | 184    | 20      | 0    |
| sacrifice-outlet | 1126 | 136       | 364         | 69%       | 80     | 0       | 0    |
| edict            | 273  | 6         | 160         | 62%       | 95     | 8       | 0    |
| steal            | 201  | 76        | 161         | 46%       | 92     | 0       | 0    |
| copy             | 467  | 103       | 245         | 57%       | 206    | 0       | 0    |
| blink            | 154  | 58        | 47          | 59%       | 29     | 0       | 0    |
| land-destruction | 276  | 77        | 241         | 46%       | 84     | 0       | 0    |
| stax             | 144  | 169       | 180         | 29%       | 109    | 34      | 0    |
| cost-reducer     | 228  | 53        | 107         | 59%       | 93     | 0       | 0    |
| wincon           | 64   | 0         | 19          | 77%       | 17     | 0       | 0    |
| extra-turn       | 54   | 0         | 6           | 90%       | 6      | 0       | 0    |
| extra-combat     | 39   | 0         | 10          | 80%       | 10     | 0       | 0    |
| graveyard-hate   | 300  | 37        | 130         | 64%       | 85     | 0       | 0    |

### Bulk

| Label            | Both | Ours only | Theirs only | Agreement | Unread | Related | Near |
| ---------------- | ---- | --------- | ----------- | --------- | ------ | ------- | ---- |
| removal          | 2593 | 79        | 981         | 71%       | 166    | 675     | 0    |
| sweeper          | 249  | 44        | 41          | 75%       | 21     | 14      | 0    |
| tempo            | 911  | 62        | 156         | 81%       | 45     | 87      | 0    |
| lockdown         | 133  | 30        | 37          | 67%       | 8      | 25      | 0    |
| fight            | 129  | 3         | 55          | 69%       | 6      | 29      | 0    |
| card-advantage   | 1281 | 185       | 1363        | 45%       | 140    | 771     | 0    |
| card-flow        | 1341 | 456       | 339         | 63%       | 49     | 97      | 0    |
| ramp             | 661  | 79        | 126         | 76%       | 16     | 10      | 56   |
| ritual           | 85   | 70        | 16          | 50%       | 4      | 3       | 54   |
| mana-token       | 57   | 11        | 5           | 78%       | 5      | 0       | 0    |
| counterspell     | 339  | 1         | 30          | 92%       | 13     | 0       | 0    |
| discard          | 340  | 11        | 80          | 79%       | 25     | 0       | 0    |
| mill             | 150  | 0         | 43          | 78%       | 9      | 0       | 0    |
| lifegain         | 1246 | 54        | 308         | 77%       | 48     | 0       | 0    |
| drain            | 238  | 1         | 24          | 90%       | 7      | 12      | 0    |
| player-damage    | 1407 | 11        | 131         | 91%       | 64     | 0       | 0    |
| token-maker      | 456  | 26        | 66          | 83%       | 26     | 0       | 0    |
| pump             | 1874 | 677       | 804         | 56%       | 136    | 311     | 0    |
| counters         | 1424 | 38        | 422         | 76%       | 67     | 0       | 0    |
| protection       | 371  | 32        | 281         | 54%       | 58     | 44      | 0    |
| evasion-grant    | 523  | 6         | 188         | 73%       | 47     | 40      | 0    |
| reanimation      | 172  | 14        | 46          | 74%       | 26     | 0       | 0    |
| recursion        | 129  | 25        | 120         | 47%       | 17     | 5       | 0    |
| tutor            | 150  | 17        | 51          | 69%       | 26     | 3       | 0    |
| sacrifice-outlet | 606  | 55        | 182         | 72%       | 21     | 0       | 0    |
| edict            | 127  | 4         | 50          | 70%       | 19     | 3       | 0    |
| steal            | 60   | 54        | 26          | 43%       | 7      | 0       | 0    |
| copy             | 57   | 15        | 30          | 56%       | 19     | 0       | 0    |
| blink            | 66   | 18        | 10          | 70%       | 3      | 0       | 0    |
| land-destruction | 169  | 22        | 88          | 61%       | 10     | 0       | 0    |
| stax             | 47   | 84        | 67          | 24%       | 17     | 33      | 0    |
| cost-reducer     | 93   | 28        | 17          | 67%       | 17     | 0       | 0    |
| wincon           | 3    | 0         | 3           | 50%       | 2      | 0       | 0    |
| extra-turn       | 1    | 0         | 0           | 100%      | 0      | 0       | 0    |
| extra-combat     | 0    | 0         | 1           | 0%        | 1      | 0       | 0    |
| graveyard-hate   | 167  | 6         | 47          | 76%       | 26     | 0       | 0    |

### Tags compared

| Label            | Tags (any of)                                                                                                                                                                                                                                                                                  | Not with                           | Our labels counted     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------- |
| removal          | removal-creature, removal-planeswalker, removal-artifact, removal-enchantment, removal-battle, removal-nonland, removal-permanent                                                                                                                                                              | sweeper                            | all                    |
| sweeper          | sweeper                                                                                                                                                                                                                                                                                        | -                                  | all                    |
| tempo            | removal-bounce, tapper, freeze, prevent-blocker                                                                                                                                                                                                                                                | -                                  | all                    |
| lockdown         | lockdown, pacifism, lockdown-creature, lockdown-artifact, lockdown-land, lockdown-permanent, lockdown-planeswalker                                                                                                                                                                             | -                                  | all                    |
| fight            | removal-fight, one-sided-fight                                                                                                                                                                                                                                                                 | -                                  | all                    |
| card-advantage   | card-advantage                                                                                                                                                                                                                                                                                 | cantrip                            | all                    |
| card-flow        | cantrip, loot, rummage, scry, surveil, top-deck-manipulation                                                                                                                                                                                                                                   | -                                  | all                    |
| ramp             | mana-dork, mana-rock, land-ramp, tutor-land-to-battlefield, extra-land, multi-land-ramp, repeatable-powerstones                                                                                                                                                                                | donate-mana, donate-rampant-growth | all                    |
| ritual           | ritual, mana-egg, mana-dork-egg, ritual-untap                                                                                                                                                                                                                                                  | -                                  | all                    |
| mana-token       | repeatable-treasures, repeatable-gold                                                                                                                                                                                                                                                          | -                                  | repeatable             |
| counterspell     | counterspell                                                                                                                                                                                                                                                                                   | -                                  | all                    |
| discard          | hand-disruption                                                                                                                                                                                                                                                                                | -                                  | all                    |
| mill             | mill-opponent, mill-each, mill-any                                                                                                                                                                                                                                                             | -                                  | side opponents or both |
| lifegain         | lifegain                                                                                                                                                                                                                                                                                       | opponent-lifegain                  | side yours or both     |
| drain            | drain-life                                                                                                                                                                                                                                                                                     | -                                  | all                    |
| player-damage    | burn-player, opponent-loses-life, burn-player-each                                                                                                                                                                                                                                             | -                                  | side opponents or both |
| token-maker      | repeatable-token-generator                                                                                                                                                                                                                                                                     | -                                  | repeatable             |
| pump             | combat-trick, anthem, power-boost-to-all, toughness-boost-to-all, keyword-anthem, enlarge, gives-haste, gives-trample, gives-first-strike, gives-double-strike, gives-deathtouch, gives-vigilance, gives-reach, vanilla-aura, french-vanilla-aura, vanilla-equipment, french-vanilla-equipment | -                                  | not on itself          |
| counters         | gives-p1-p1-counters, gains-p1-p1-counters, gives-p1-p1-counters-to-all, repeatable-p1-p1-counters, repeatable-proliferate                                                                                                                                                                     | -                                  | all                    |
| protection       | protects-creature, protects-all, protects-permanent, protects-artifact, protects-planeswalker, protects-enchantment, protects-land, gives-indestructible, gives-hexproof, gives-shroud, gives-protection, gives-ward                                                                           | -                                  | not on itself          |
| evasion-grant    | gives-evasion, gives-flying, gives-menace, gives-unblockable, gives-landwalk, gives-fear, gives-intimidate, gives-skulk                                                                                                                                                                        | -                                  | not on itself          |
| reanimation      | reanimate                                                                                                                                                                                                                                                                                      | reanimate-self                     | all                    |
| recursion        | recursion-self, reanimate-self, regrowth-self                                                                                                                                                                                                                                                  | -                                  | all                    |
| tutor            | tutor                                                                                                                                                                                                                                                                                          | tutor-land                         | all                    |
| sacrifice-outlet | sacrifice-outlet                                                                                                                                                                                                                                                                               | -                                  | all                    |
| edict            | removal-sacrifice                                                                                                                                                                                                                                                                              | -                                  | all                    |
| steal            | theft-creature, theft-permanent, theft-artifact, theft-mass, theft-land, theft-enchantment, theft-nonland, theft-planeswalker                                                                                                                                                                  | -                                  | all                    |
| copy             | copy-spell, copy-instant, copy-sorcery, copy-ability, copy-creature, copy-permanent, copy-artifact, copy-enchantment, copy-land, copy-planeswalker, copy-nonland, copy-token, copy-permanent-spell, clone                                                                                      | -                                  | all                    |
| blink            | flicker                                                                                                                                                                                                                                                                                        | -                                  | all                    |
| land-destruction | removal-land                                                                                                                                                                                                                                                                                   | -                                  | all                    |
| stax             | cost-increaser, prevent-cast, silence, stasis, kismet-effect, tax-attack, tax-block, prevent-activation                                                                                                                                                                                        | -                                  | all                    |
| cost-reducer     | cost-reducer                                                                                                                                                                                                                                                                                   | -                                  | all                    |
| wincon           | alternate-win-condition                                                                                                                                                                                                                                                                        | -                                  | all                    |
| extra-turn       | extra-turn                                                                                                                                                                                                                                                                                     | -                                  | all                    |
| extra-combat     | extra-combat-phase                                                                                                                                                                                                                                                                             | -                                  | all                    |
| graveyard-hate   | hate-graveyard                                                                                                                                                                                                                                                                                 | -                                  | all                    |

Labels with no tag to compare: goad.

## Checked by hand

The 10 labels with the most disagreement in the whole pack each get a seeded sample of 20 fully read cards from each one-sided list. Each card was read against its printed text and given a verdict: we are right (the tag misses it or marks it wrongly), the tag is right (our rule is wrong), or a definition difference (both are right under their own definitions). The verdicts live in `eval/labels-compare-checked.json`; "moved" counts checked cards that are no longer on that side, because a rule was fixed after the check.

| Label            | Side        | Checked | we are right | the tag is right | definition difference | Moved |
| ---------------- | ----------- | ------- | ------------ | ---------------- | --------------------- | ----- |
| card-advantage   | ours only   | 0       | 0            | 0                | 0                     | 0     |
| card-advantage   | theirs only | 0       | 0            | 0                | 0                     | 0     |
| pump             | ours only   | 0       | 0            | 0                | 0                     | 0     |
| pump             | theirs only | 0       | 0            | 0                | 0                     | 0     |
| removal          | ours only   | 0       | 0            | 0                | 0                     | 0     |
| removal          | theirs only | 0       | 0            | 0                | 0                     | 0     |
| card-flow        | ours only   | 0       | 0            | 0                | 0                     | 0     |
| card-flow        | theirs only | 0       | 0            | 0                | 0                     | 0     |
| counters         | ours only   | 0       | 0            | 0                | 0                     | 0     |
| counters         | theirs only | 0       | 0            | 0                | 0                     | 0     |
| lifegain         | ours only   | 0       | 0            | 0                | 0                     | 0     |
| lifegain         | theirs only | 0       | 0            | 0                | 0                     | 0     |
| ramp             | ours only   | 0       | 0            | 0                | 0                     | 0     |
| ramp             | theirs only | 0       | 0            | 0                | 0                     | 0     |
| protection       | ours only   | 0       | 0            | 0                | 0                     | 0     |
| protection       | theirs only | 0       | 0            | 0                | 0                     | 0     |
| sacrifice-outlet | ours only   | 0       | 0            | 0                | 0                     | 0     |
| sacrifice-outlet | theirs only | 0       | 0            | 0                | 0                     | 0     |
| token-maker      | ours only   | 0       | 0            | 0                | 0                     | 0     |
| token-maker      | theirs only | 0       | 0            | 0                | 0                     | 0     |
