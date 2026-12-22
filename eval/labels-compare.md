# Labels against Scryfall tags

Written by `npm run labels:compare` from `config/labels.json` version 6. Our labels come from the card text alone (`packages/core/src/labeller/labels.ts`); the tags are the pack's Scryfall tags with the local overlay. What each label means: `docs/guides/labels.md`. The cards on each side and the samples to check are in `data/review/labels/compare.md` (not committed).

"Bulk" is commons and uncommons outside the Un-sets. A partial label comes from an ability with a sentence the effect layer could not read.

## Cards per label

| Label            | Whole pack | Of them partial | Bulk  | Of them partial |
| ---------------- | ---------- | --------------- | ----- | --------------- |
| removal          | 3846       | 83              | 2691  | 27              |
| sweeper          | 778        | 22              | 291   | 3               |
| tempo            | 1620       | 40              | 1196  | 24              |
| lockdown         | 243        | 4               | 208   | 4               |
| fight            | 329        | 6               | 198   | 2               |
| card-advantage   | 3965       | 152             | 1683  | 19              |
| card-flow        | 3108       | 114             | 2228  | 31              |
| ramp             | 1423       | 27              | 775   | 7               |
| ritual           | 249        | 12              | 143   | 2               |
| mana-token       | 422        | 14              | 201   | 5               |
| counterspell     | 506        | 16              | 354   | 6               |
| discard          | 519        | 17              | 353   | 7               |
| mill             | 766        | 34              | 413   | 6               |
| lifegain         | 2590       | 42              | 1604  | 9               |
| drain            | 394        | 4               | 251   | 1               |
| player-damage    | 2998       | 76              | 1678  | 23              |
| token-maker      | 3898       | 112             | 1705  | 23              |
| pump             | 5881       | 55              | 4013  | 13              |
| counters         | 3271       | 70              | 1822  | 15              |
| minus-counters   | 122        | 3               | 80    | 0               |
| protection       | 1552       | 41              | 922   | 13              |
| evasion-grant    | 1613       | 31              | 1096  | 4               |
| creature-type    | 18         | 0               | 9     | 0               |
| reanimation      | 565        | 22              | 199   | 5               |
| recursion        | 439        | 18              | 233   | 2               |
| tutor            | 495        | 2               | 191   | 0               |
| sacrifice-outlet | 1263       | 37              | 671   | 6               |
| edict            | 318        | 14              | 148   | 3               |
| steal            | 165        | 10              | 53    | 0               |
| copy             | 842        | 64              | 164   | 4               |
| blink            | 160        | 6               | 68    | 0               |
| land-destruction | 293        | 14              | 173   | 2               |
| stax             | 317        | 5               | 127   | 1               |
| cost-reducer     | 285        | 6               | 123   | 0               |
| wincon           | 65         | 4               | 3     | 1               |
| extra-turn       | 55         | 6               | 1     | 0               |
| extra-combat     | 39         | 4               | 0     | 0               |
| goad             | 74         | 2               | 18    | 0               |
| graveyard-hate   | 331        | 9               | 176   | 2               |
| drawback         | 1305       | 10              | 724   | 3               |
| Any label        | 28837      |                 | 17808 |                 |
| Cards            | 34239      |                 | 20744 |                 |

## Agreement

For each label with tags to compare, the cards both sides mark, the cards only we mark, and the cards only the tags mark. Agreement is both over all three. "Unread" counts the theirs-only cards with a sentence the effect layer could not read, where a miss may be the reading and not the rule. "Related" counts the theirs-only cards that carry another of our labels holding the same meaning (the mapping's `related`); "near" counts the ours-only cards that carry a neighbouring tag (`nearTags`).

### Whole pack

| Label            | Both | Ours only | Theirs only | Agreement | Unread | Related | Near |
| ---------------- | ---- | --------- | ----------- | --------- | ------ | ------- | ---- |
| removal          | 3711 | 67        | 1632        | 69%       | 374    | 1187    | 0    |
| sweeper          | 730  | 48        | 234         | 72%       | 133    | 91      | 0    |
| tempo            | 1361 | 259       | 275         | 72%       | 123    | 135     | 0    |
| lockdown         | 169  | 74        | 50          | 58%       | 11     | 35      | 0    |
| fight            | 277  | 52        | 36          | 76%       | 18     | 14      | 0    |
| card-advantage   | 3334 | 591       | 2276        | 54%       | 495    | 1658    | 0    |
| card-flow        | 1952 | 1124      | 436         | 56%       | 94     | 201     | 0    |
| ramp             | 1239 | 184       | 283         | 73%       | 105    | 27      | 161  |
| ritual           | 137  | 112       | 20          | 51%       | 13     | 6       | 81   |
| mana-token       | 201  | 25        | 14          | 84%       | 12     | 0       | 0    |
| counterspell     | 504  | 2         | 51          | 90%       | 26     | 0       | 0    |
| discard          | 501  | 18        | 208         | 69%       | 80     | 0       | 0    |
| mill             | 313  | 6         | 155         | 66%       | 63     | 0       | 0    |
| lifegain         | 2506 | 58        | 127         | 93%       | 102    | 0       | 0    |
| drain            | 386  | 8         | 31          | 91%       | 10     | 26      | 0    |
| player-damage    | 2504 | 37        | 233         | 90%       | 164    | 0       | 0    |
| token-maker      | 1786 | 108       | 155         | 87%       | 110    | 2       | 0    |
| pump             | 3007 | 1019      | 1377        | 56%       | 265    | 732     | 0    |
| counters         | 3193 | 78        | 251         | 91%       | 173    | 0       | 0    |
| minus-counters   | 72   | 50        | 3           | 58%       | 2      | 0       | 0    |
| protection       | 920  | 132       | 300         | 68%       | 124    | 26      | 110  |
| evasion-grant    | 880  | 15        | 268         | 76%       | 98     | 26      | 0    |
| creature-type    | 16   | 2         | 4           | 73%       | 1      | 0       | 0    |
| reanimation      | 525  | 40        | 280         | 62%       | 187    | 1       | 0    |
| recursion        | 344  | 95        | 165         | 57%       | 47     | 19      | 0    |
| tutor            | 471  | 24        | 126         | 76%       | 113    | 17      | 0    |
| sacrifice-outlet | 1245 | 18        | 245         | 83%       | 54     | 0       | 0    |
| edict            | 305  | 13        | 128         | 68%       | 75     | 6       | 0    |
| steal            | 159  | 6         | 205         | 43%       | 80     | 47      | 0    |
| copy             | 576  | 266       | 136         | 59%       | 112    | 0       | 0    |
| blink            | 159  | 1         | 42          | 79%       | 22     | 0       | 0    |
| land-destruction | 280  | 13        | 237         | 53%       | 72     | 0       | 0    |
| stax             | 157  | 160       | 167         | 32%       | 94     | 38      | 0    |
| cost-reducer     | 231  | 54        | 104         | 59%       | 90     | 0       | 0    |
| wincon           | 65   | 0         | 18          | 78%       | 16     | 0       | 0    |
| extra-turn       | 55   | 0         | 5           | 92%       | 5      | 0       | 0    |
| extra-combat     | 39   | 0         | 10          | 80%       | 10     | 0       | 0    |
| graveyard-hate   | 308  | 23        | 122         | 68%       | 60     | 0       | 0    |
| drawback         | 937  | 368       | 870         | 43%       | 151    | 0       | 0    |

### Bulk

| Label            | Both | Ours only | Theirs only | Agreement | Unread | Related | Near |
| ---------------- | ---- | --------- | ----------- | --------- | ------ | ------- | ---- |
| removal          | 2623 | 46        | 973         | 72%       | 112    | 805     | 0    |
| sweeper          | 257  | 34        | 33          | 79%       | 16     | 12      | 0    |
| tempo            | 994  | 202       | 136         | 75%       | 32     | 88      | 0    |
| lockdown         | 147  | 61        | 23          | 64%       | 4      | 15      | 0    |
| fight            | 170  | 28        | 14          | 80%       | 5      | 8       | 0    |
| card-advantage   | 1358 | 313       | 1286        | 46%       | 96     | 1141    | 0    |
| card-flow        | 1441 | 777       | 239         | 59%       | 31     | 102     | 0    |
| ramp             | 733  | 42        | 71          | 87%       | 14     | 13      | 41   |
| ritual           | 94   | 49        | 7           | 63%       | 3      | 3       | 32   |
| mana-token       | 59   | 13        | 3           | 79%       | 3      | 0       | 0    |
| counterspell     | 353  | 1         | 16          | 95%       | 7      | 0       | 0    |
| discard          | 342  | 11        | 78          | 79%       | 16     | 0       | 0    |
| mill             | 165  | 3         | 28          | 84%       | 6      | 0       | 0    |
| lifegain         | 1537 | 50        | 32          | 95%       | 19     | 0       | 0    |
| drain            | 250  | 1         | 12          | 95%       | 3      | 11      | 0    |
| player-damage    | 1458 | 12        | 80          | 94%       | 41     | 0       | 0    |
| token-maker      | 494  | 24        | 28          | 90%       | 12     | 0       | 0    |
| pump             | 1913 | 717       | 774         | 56%       | 79     | 395     | 0    |
| counters         | 1762 | 60        | 84          | 92%       | 44     | 0       | 0    |
| minus-counters   | 48   | 32        | 1           | 59%       | 1      | 0       | 0    |
| protection       | 540  | 94        | 121         | 72%       | 37     | 8       | 86   |
| evasion-grant    | 582  | 8         | 129         | 81%       | 29     | 10      | 0    |
| creature-type    | 9    | 0         | 2           | 82%       | 0      | 0       | 0    |
| reanimation      | 192  | 7         | 26          | 85%       | 21     | 0       | 0    |
| recursion        | 190  | 43        | 59          | 65%       | 11     | 3       | 0    |
| tutor            | 182  | 9         | 19          | 87%       | 18     | 2       | 0    |
| sacrifice-outlet | 667  | 4         | 121         | 84%       | 11     | 0       | 0    |
| edict            | 143  | 5         | 34          | 79%       | 14     | 3       | 0    |
| steal            | 49   | 4         | 37          | 54%       | 6      | 13      | 0    |
| copy             | 67   | 97        | 20          | 36%       | 9      | 0       | 0    |
| blink            | 68   | 0         | 8           | 89%       | 1      | 0       | 0    |
| land-destruction | 171  | 2         | 86          | 66%       | 8      | 0       | 0    |
| stax             | 49   | 78        | 65          | 26%       | 15     | 35      | 0    |
| cost-reducer     | 95   | 28        | 15          | 69%       | 15     | 0       | 0    |
| wincon           | 3    | 0         | 3           | 50%       | 2      | 0       | 0    |
| extra-turn       | 1    | 0         | 0           | 100%      | 0      | 0       | 0    |
| extra-combat     | 0    | 0         | 1           | 0%        | 1      | 0       | 0    |
| graveyard-hate   | 171  | 5         | 43          | 78%       | 12     | 0       | 0    |
| drawback         | 561  | 163       | 509         | 45%       | 26     | 0       | 0    |

### Tags compared

A card is theirs when it has any of the tags and none of the "not with" ones. A card with a "left out" tag is in neither list: the tags cannot tell (a sweeper tag on a card that also has single-target removal). Our labels count only with the attributes named.

| Label            | Tags (any of)                                                                                                                                                                                                                                                                                                                     | Not with                           | Cards left out | Our labels counted             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------- | ------------------------------ |
| removal          | removal-creature, removal-planeswalker, removal-artifact, removal-enchantment, removal-battle, removal-nonland, removal-permanent, removal-token, removal-equipment, removal-aura, removal-vehicle, removal-spacecraft                                                                                                            | -                                  | sweeper        | all                            |
| sweeper          | sweeper                                                                                                                                                                                                                                                                                                                           | -                                  | -              | all                            |
| tempo            | removal-bounce, tapper, freeze, prevent-blocker, threaten                                                                                                                                                                                                                                                                         | -                                  | -              | all                            |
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
| minus-counters   | gains-m1-m1-counters                                                                                                                                                                                                                                                                                                              | -                                  | -              | all                            |
| protection       | protects-creature, protects-all, protects-permanent, protects-artifact, protects-planeswalker, protects-enchantment, protects-land, gives-indestructible, gives-hexproof, gives-shroud, gives-protection, gives-ward, damage-prevention-creature, damage-prevention-permanent, damage-prevention-planeswalker, fog, fog-selective | -                                  | -              | not on itself                  |
| evasion-grant    | gives-evasion, gives-flying, gives-menace, gives-unblockable, gives-landwalk, gives-fear, gives-intimidate, gives-skulk                                                                                                                                                                                                           | -                                  | -              | not on itself                  |
| creature-type    | gives-changeling, becomes-changeling, gains-changeling                                                                                                                                                                                                                                                                            | -                                  | -              | all                            |
| reanimation      | reanimate                                                                                                                                                                                                                                                                                                                         | reanimate-self                     | -              | all                            |
| recursion        | recursion-self, reanimate-self, regrowth-self                                                                                                                                                                                                                                                                                     | -                                  | -              | all                            |
| tutor            | tutor                                                                                                                                                                                                                                                                                                                             | tutor-land                         | -              | all                            |
| sacrifice-outlet | sacrifice-outlet                                                                                                                                                                                                                                                                                                                  | -                                  | -              | all                            |
| edict            | removal-sacrifice                                                                                                                                                                                                                                                                                                                 | -                                  | -              | all                            |
| steal            | theft-creature, theft-permanent, theft-artifact, theft-mass, theft-land, theft-enchantment, theft-nonland, theft-planeswalker, exchange-control                                                                                                                                                                                   | -                                  | -              | all                            |
| copy             | copy-spell, copy-instant, copy-sorcery, copy-ability, copy-creature, copy-permanent, copy-artifact, copy-enchantment, copy-land, copy-planeswalker, copy-nonland, copy-token, copy-permanent-spell, clone                                                                                                                         | -                                  | -              | all                            |
| blink            | flicker                                                                                                                                                                                                                                                                                                                           | -                                  | -              | all                            |
| land-destruction | removal-land                                                                                                                                                                                                                                                                                                                      | -                                  | -              | all                            |
| stax             | cost-increaser, prevent-cast, silence, stasis, kismet-effect, tax-attack, tax-block, prevent-activation                                                                                                                                                                                                                           | -                                  | -              | all                            |
| cost-reducer     | cost-reducer                                                                                                                                                                                                                                                                                                                      | -                                  | -              | all                            |
| wincon           | alternate-win-condition                                                                                                                                                                                                                                                                                                           | -                                  | -              | all                            |
| extra-turn       | extra-turn                                                                                                                                                                                                                                                                                                                        | -                                  | -              | all                            |
| extra-combat     | extra-combat-phase                                                                                                                                                                                                                                                                                                                | -                                  | -              | all                            |
| graveyard-hate   | hate-graveyard                                                                                                                                                                                                                                                                                                                    | -                                  | -              | all                            |
| drawback         | drawback                                                                                                                                                                                                                                                                                                                          | -                                  | -              | all                            |

Labels with no tag to compare: goad.

## Checked by hand

The 10 labels with the most disagreement in the whole pack each got a seeded sample of 20 fully read cards from each one-sided list. Each card was read against its printed text and given a verdict: we are right (the tag misses the card or marks it wrongly), the tag is right (our label is wrong, or misses the card), or a definition difference (both are right under their own meanings). The verdicts, with a note on each card, live in `eval/labels-compare-checked.json` and count as given at the check; "moved" counts checked cards no longer on that side, because a rule was fixed after the check.

| Label            | Side        | Checked | we are right | the tag is right | definition difference | Moved |
| ---------------- | ----------- | ------- | ------------ | ---------------- | --------------------- | ----- |
| removal          | ours only   | 20      | 3            | 9                | 8                     | 15    |
| removal          | theirs only | 20      | 0            | 1                | 19                    | 1     |
| card-advantage   | ours only   | 20      | 1            | 2                | 17                    | 3     |
| card-advantage   | theirs only | 20      | 0            | 2                | 18                    | 3     |
| card-flow        | ours only   | 20      | 0            | 4                | 16                    | 4     |
| card-flow        | theirs only | 20      | 0            | 5                | 15                    | 4     |
| ramp             | ours only   | 20      | 1            | 3                | 16                    | 8     |
| ramp             | theirs only | 20      | 0            | 8                | 12                    | 7     |
| lifegain         | ours only   | 20      | 10           | 6                | 4                     | 9     |
| lifegain         | theirs only | 20      | 0            | 17               | 3                     | 20    |
| token-maker      | ours only   | 20      | 7            | 10               | 3                     | 12    |
| token-maker      | theirs only | 20      | 0            | 12               | 8                     | 15    |
| pump             | ours only   | 20      | 2            | 0                | 18                    | 0     |
| pump             | theirs only | 20      | 0            | 2                | 18                    | 2     |
| counters         | ours only   | 20      | 1            | 0                | 19                    | 0     |
| counters         | theirs only | 20      | 0            | 17               | 3                     | 17    |
| protection       | ours only   | 20      | 3            | 17               | 0                     | 16    |
| protection       | theirs only | 20      | 0            | 12               | 8                     | 11    |
| sacrifice-outlet | ours only   | 20      | 3            | 17               | 0                     | 17    |
| sacrifice-outlet | theirs only | 20      | 1            | 14               | 5                     | 9     |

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
