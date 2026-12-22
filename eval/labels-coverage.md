# Labeller coverage

Written by `npm run labels:report` (packages/pipeline/src/labels-report.ts). Pack 2026-12-21, 34239 cards; grammar `config/labeller.json` version 7. The full unread work list is in `data/review/labels/unread.md` (not committed).

A sentence is read when every clause in it is accounted for by the grammar; otherwise it is left unread whole. A card is fully read when every effect sentence on it is read (keyword lines and costs are not sentences).

## Sentences read

| Population                             | Sentences | Read  | Share  | Cards | Fully read | Share  |
| -------------------------------------- | --------- | ----- | ------ | ----- | ---------- | ------ |
| Whole pack                             | 62231     | 55808 | 89.68% | 34239 | 29103      | 85.00% |
| Without Un-sets                        | 58940     | 53995 | 91.61% | 32913 | 28693      | 87.18% |
| Commons and uncommons, without Un-sets | 31670     | 30310 | 95.71% | 20744 | 19516      | 94.08% |

Keyword lines: 13023 keywords on 10327 cards stand for records from the keyword table in `config/labeller.json`; 0 of them have a sentence the reader leaves unread. They are not sentences and do not count above.

## By ability shape

| Shape          | Sentences | Whole pack | Without Un-sets | Commons and uncommons |
| -------------- | --------- | ---------- | --------------- | --------------------- |
| triggered      | 20854     | 91.26%     | 92.75%          | 96.31%                |
| activated      | 14604     | 93.08%     | 94.28%          | 97.06%                |
| spell          | 12767     | 89.60%     | 91.09%          | 95.28%                |
| static         | 10699     | 81.63%     | 85.67%          | 93.07%                |
| mode           | 2405      | 91.14%     | 93.79%          | 96.22%                |
| chapter        | 847       | 90.44%     | 91.02%          | 96.40%                |
| modal          | 55        | 94.55%     | 94.55%          | 88.89%                |
| additionalCost | 0         | -          | -               | -                     |
| keyword        | 0         | -          | -               | -                     |

## Verbs

Records by verb, granted abilities and keyword lines included. The verbs and their meanings are in `config/labeller.json`.

| Verb                  | Whole pack | Commons and uncommons |
| --------------------- | ---------- | --------------------- |
| has-keyword           | 10048      | 5313                  |
| pump                  | 4894       | 3455                  |
| put-counters          | 4854       | 2486                  |
| draw                  | 4260       | 2342                  |
| create-token          | 4152       | 1771                  |
| grant-keyword         | 3699       | 2277                  |
| damage                | 3326       | 2039                  |
| add-mana              | 3083       | 1673                  |
| exile                 | 2575       | 985                   |
| restrict              | 2136       | 1343                  |
| gain-life             | 1991       | 1311                  |
| destroy               | 1825       | 1155                  |
| return-from-graveyard | 1625       | 868                   |
| reveal                | 1327       | 725                   |
| sacrifice             | 1191       | 560                   |
| discard               | 1188       | 738                   |
| shuffle               | 1178       | 639                   |
| lose-life             | 1133       | 600                   |
| put-into-hand         | 1038       | 568                   |
| choose                | 1033       | 394                   |
| search                | 1032       | 612                   |
| become-type           | 956        | 474                   |
| attach                | 913        | 566                   |
| protect               | 859        | 426                   |
| play-from-zone        | 831        | 336                   |
| enters-tapped         | 830        | 475                   |
| put-onto-battlefield  | 818        | 221                   |
| bounce                | 805        | 543                   |
| tap                   | 786        | 576                   |
| untap                 | 759        | 439                   |
| shrink                | 727        | 569                   |
| look                  | 628        | 317                   |
| cost-change           | 617        | 330                   |
| grant-ability         | 610        | 359                   |
| mill                  | 591        | 318                   |
| pay                   | 590        | 273                   |
| counter               | 530        | 372                   |
| tuck                  | 514        | 285                   |
| arrange               | 486        | 248                   |
| prevent-damage        | 485        | 319                   |
| set-stats             | 481        | 196                   |
| land-to-battlefield   | 480        | 283                   |
| scry                  | 450        | 310                   |
| cast-free             | 397        | 89                    |
| copy                  | 387        | 87                    |
| freeze                | 385        | 267                   |
| gain-control          | 378        | 140                   |
| transform             | 359        | 163                   |
| force-sacrifice       | 353        | 164                   |
| regenerate            | 288        | 227                   |
| surveil               | 250        | 170                   |
| remove-counters       | 238        | 112                   |
| put-into-graveyard    | 211        | 102                   |
| random                | 191        | 70                    |
| lose-abilities        | 151        | 99                    |
| change-rule           | 150        | 93                    |
| fight                 | 149        | 78                    |
| double                | 133        | 31                    |
| alternative-cost      | 118        | 59                    |
| proliferate           | 87         | 52                    |
| move-counters         | 82         | 55                    |
| prepare               | 76         | 43                    |
| amass                 | 74         | 51                    |
| goad                  | 73         | 18                    |
| redirect              | 72         | 31                    |
| emblem                | 71         | 0                     |
| manifest              | 63         | 35                    |
| monarch               | 62         | 14                    |
| venture               | 61         | 38                    |
| extra-turn            | 54         | 1                     |
| skip                  | 52         | 11                    |
| sticker               | 51         | 32                    |
| win-game              | 51         | 3                     |
| explore               | 49         | 28                    |
| ring-tempts           | 48         | 32                    |
| connive               | 44         | 28                    |
| lose-game             | 44         | 0                     |
| extra-combat          | 39         | 0                     |
| extra-land-drop       | 39         | 12                    |
| repeat                | 34         | 5                     |
| vote                  | 33         | 10                    |
| tax                   | 27         | 18                    |
| learn                 | 21         | 16                    |
| set-life              | 21         | 1                     |
| suspect               | 19         | 13                    |
| end-turn              | 7          | 0                     |
| become-day-night      | 5          | 2                     |

## Top unread shapes

Names, numbers, types, and mana symbols normalized (N, TYPE, {M}). Cards counts the whole pack; the full list is in the work list.

| Shape                                                                                                                                                                                    | Cards | Commons and uncommons | Examples                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------- | -------------------------------------------------------------------------------------- |
| Ready to run                                                                                                                                                                             | 8     | 0                     | The Bear Force Pilot Runner; The Bus Runner; The Caffeinated Runner                    |
| Poison Tolerance +N                                                                                                                                                                      | 6     | 0                     | Burn the Phyresis; Drake with Set's Mechanic; Long-Term Phyresis Study                 |
| it assembles a TYPE.                                                                                                                                                                     | 6     | 0                     | Garbage Elemental; Joyride Rigger; Overt Operative                                     |
| The Horde casts that card.                                                                                                                                                               | 5     | 5                     | Altar of Mogis; Massacre Totem; Plundered Statue                                       |
| reveal an additional card from the top of the Horde's library.                                                                                                                           | 5     | 5                     | Altar of Mogis; Massacre Totem; Plundered Statue                                       |
| you may untap it and remove it from combat.                                                                                                                                              | 5     | 4                     | Gustcloak Harrier; Gustcloak Runner; Gustcloak Sentinel                                |
| .                                                                                                                                                                                        | 5     | 0                     | "Ach! Hans, Run!"; Devoted Mardu; Evil Presents                                        |
| As ~ enters, choose Khans or TYPE.                                                                                                                                                       | 5     | 0                     | Citadel Siege; Frontier Siege; Monastery Siege                                         |
| Commander enchantment                                                                                                                                                                    | 5     | 0                     | Taught by Bruce Tarl; Taught by Narset; Taught by Serra                                |
| If chaos gets more votes or the vote is tied, chaos ensues.                                                                                                                              | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| If planeswalk gets more votes, planeswalk.                                                                                                                                               | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| Starting with you, each player votes for planeswalk or chaos.                                                                                                                            | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| ~ costs {M} less to cast this way, where X is the greatest mana value of a commander you own on the battlefield or in the command zone.                                                  | 5     | 0                     | Visions of Dominance; Visions of Dread; Visions of Duplicity                           |
| ~ gets +N/+N or +N/+N until end of turn.                                                                                                                                                 | 5     | 0                     | Brightling; Endling; Greater Morphling                                                 |
| Reveal ~ as you draft it and note how many cards you've drafted this draft round, including ~.                                                                                           | 4     | 4                     | Custodi Peacekeeper; Garbage Fire; Lurking Automaton                                   |
| You choose a nonland card from that player's graveyard or hand and exile it.                                                                                                             | 4     | 3                     | Covetous Urge; Memory Leak; Never Happened                                             |
| Lands you control enter untapped.                                                                                                                                                        | 4     | 2                     | Horizon Explorer; Spelunking; The Wandering Minstrel                                   |
| ~ is also a TYPE, TYPE, TYPE, and TYPE.                                                                                                                                                  | 4     | 2                     | Burakos, Party Leader; Stonework Packbeast; Tajuru Paragon                             |
| Activated abilities of sources with the chosen name can't be activated unless they're mana abilities.                                                                                    | 4     | 1                     | Disruptor Flute; Petrified Hamlet; Pithing Needle                                      |
| Cards in graveyards can't be the targets of spells or abilities.                                                                                                                         | 4     | 1                     | Dennick, Pious Apprentice // Dennick, Pious Apparition; Ground Seal; Silent Gravestone |
| Change the text of target spell or permanent by replacing all instances of N color word with another.                                                                                    | 4     | 1                     | Alter Reality; Glamerdye; Sleight of Mind                                              |
| Create a copy of the card with the chosen name.                                                                                                                                          | 4     | 1                     | Ersta, Friend to All; Garth One-Eye; Interrogation Robot                               |
| Each copy targets a different N of those creatures.                                                                                                                                      | 4     | 1                     | Agrus Kos, Eternal Soldier; Ink-Treader Nephilim; Mirrorwing Dragon                    |
| If you do, it becomes plotted.                                                                                                                                                           | 4     | 1                     | Jace Reawakened; Kellan Joins Up; Lilah, Undefeated Slickshot                          |
| Search target opponent's graveyard, hand, and library for up to N cards with that name and exile them.                                                                                   | 4     | 1                     | Ancient Vendetta; The Rise of Sozin // Fire Lord Sozin; The Stone Brain                |
| Add N {M}.                                                                                                                                                                               | 4     | 0                     | Castle Garenbrig; Chandra, Heart of Fire; Irencrag Feat                                |
| As ~ enters, choose an artist.                                                                                                                                                           | 4     | 0                     | Circle of Protection: Art; Drawn Together; Ineffable Blessing                          |
| If she is, a TYPE card can also be your commander.                                                                                                                                       | 4     | 0                     | Chandra, Pride of Avishkar; Huatli, Inventor's Inspiration; Nissa, Pride of Zendikar   |
| If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.                                                                                            | 4     | 0                     | Bolas's Citadel; Gwenom, Remorseless; Inside Information                               |
| Choose target non-TYPE creature the active player has controlled continuously since the beginning of the turn.                                                                           | 3     | 3                     | Arcum's Whistle; Nettling Imp; Norritt                                                 |
| Enchanted artifact is a creature with base power and toughness N/N in addition to its other types.                                                                                       | 3     | 3                     | Ensoul Artifact; Mightstone's Animation; Tezzeret's Touch                              |
| If ~ was kicked, it deals N damage instead.                                                                                                                                              | 3     | 3                     | Burst Lightning; Roil Eruption; Shivan Fire                                            |
| Remove N time counters from target permanent or suspended card.                                                                                                                          | 3     | 3                     | Fury Charm; Shivan Sand-Mage; Timebender                                               |
| When ~ leaves the battlefield, that creature's controller sacrifices it.                                                                                                                 | 3     | 3                     | Animate Dead; Dance of the Dead; Necromancy                                            |
| While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least N TYPE on the battlefield if able. | 3     | 3                     | Coalition Flag; Coalition Honor Guard; Standard Bearer                                 |
| Any player may have ~ deal N damage to them.                                                                                                                                             | 3     | 2                     | Book Burning; Breaking Point; Browbeat                                                 |
| Exile any number of target players' graveyards.                                                                                                                                          | 3     | 2                     | Stonespeaker Crystal; The Death of Gwen Stacy; Thraben Charm                           |
| If you do, that land becomes a N/N TYPE creature with haste that's still a land.                                                                                                         | 3     | 2                     | Cyclone Sire; Noyan Dar, Roil Shaper; Wall of Resurgence                               |
| If you would roll N or more dice, instead roll that many dice plus N and ignore the lowest roll.                                                                                         | 3     | 2                     | Barbarian Class; Pixie Guide; Wyll, Blade of Frontiers                                 |
| You get {M}{M}{M} , then you may pay any amount of {M}.                                                                                                                                  | 3     | 2                     | Galvanic Discharge; Harnessed Lightning; Wheel of Potential                            |

## Speed and determinism

Reading: 244 ms per 1,000 cards (8.3 s for the pack, grammar compiled, fresh cache). SHA-256 of every card's records: `e4d00586fea1470c`.
