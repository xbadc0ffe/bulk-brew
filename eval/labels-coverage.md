# Labeller coverage

Written by `npm run labels:report` (packages/pipeline/src/labels-report.ts). Pack 2026-12-21, 34239 cards; grammar `config/labeller.json` version 8. The full unread work list is in `data/review/labels/unread.md` (not committed).

A sentence is read when every clause in it is accounted for by the grammar; otherwise it is left unread whole. A card is fully read when every effect sentence on it is read (keyword lines and costs are not sentences).

## Sentences read

| Population                             | Sentences | Read  | Share  | Cards | Fully read | Share  |
| -------------------------------------- | --------- | ----- | ------ | ----- | ---------- | ------ |
| Whole pack                             | 62235     | 56149 | 90.22% | 34239 | 29417      | 85.92% |
| Without Un-sets                        | 58944     | 54325 | 92.16% | 32913 | 28999      | 88.11% |
| Commons and uncommons, without Un-sets | 31671     | 30474 | 96.22% | 20744 | 19675      | 94.85% |

Keyword lines: 13079 keywords on 10359 cards stand for records from the keyword table in `config/labeller.json`; 0 of them have a sentence the reader leaves unread. They are not sentences and do not count above.

## By ability shape

| Shape          | Sentences | Whole pack | Without Un-sets | Commons and uncommons |
| -------------- | --------- | ---------- | --------------- | --------------------- |
| triggered      | 20861     | 91.64%     | 93.14%          | 96.56%                |
| activated      | 14603     | 93.63%     | 94.82%          | 97.48%                |
| spell          | 12769     | 90.14%     | 91.65%          | 95.81%                |
| static         | 10695     | 82.60%     | 86.69%          | 94.36%                |
| mode           | 2405      | 91.27%     | 93.92%          | 96.31%                |
| chapter        | 847       | 90.67%     | 91.26%          | 96.76%                |
| modal          | 55        | 94.55%     | 94.55%          | 88.89%                |
| additionalCost | 0         | -          | -               | -                     |
| keyword        | 0         | -          | -               | -                     |

## Verbs

Records by verb, granted abilities and keyword lines included. The verbs and their meanings are in `config/labeller.json`.

| Verb                  | Whole pack | Commons and uncommons |
| --------------------- | ---------- | --------------------- |
| has-keyword           | 10048      | 5313                  |
| pump                  | 4925       | 3470                  |
| put-counters          | 4920       | 2529                  |
| draw                  | 4268       | 2344                  |
| create-token          | 4159       | 1776                  |
| grant-keyword         | 3744       | 2302                  |
| damage                | 3364       | 2067                  |
| add-mana              | 3088       | 1675                  |
| exile                 | 2599       | 991                   |
| restrict              | 2148       | 1351                  |
| gain-life             | 1994       | 1313                  |
| destroy               | 1844       | 1157                  |
| return-from-graveyard | 1671       | 899                   |
| reveal                | 1336       | 727                   |
| sacrifice             | 1193       | 561                   |
| discard               | 1188       | 738                   |
| shuffle               | 1187       | 641                   |
| lose-life             | 1134       | 601                   |
| search                | 1047       | 615                   |
| put-into-hand         | 1046       | 570                   |
| become-type           | 1043       | 524                   |
| choose                | 1036       | 395                   |
| attach                | 914        | 566                   |
| protect               | 871        | 433                   |
| play-from-zone        | 833        | 337                   |
| enters-tapped         | 830        | 475                   |
| put-onto-battlefield  | 829        | 224                   |
| bounce                | 794        | 531                   |
| tap                   | 788        | 576                   |
| untap                 | 764        | 442                   |
| shrink                | 730        | 572                   |
| grant-ability         | 639        | 380                   |
| look                  | 628        | 317                   |
| cost-change           | 620        | 332                   |
| mill                  | 606        | 328                   |
| pay                   | 590        | 273                   |
| counter               | 530        | 372                   |
| tuck                  | 517        | 287                   |
| prevent-damage        | 514        | 337                   |
| set-stats             | 507        | 215                   |
| arrange               | 487        | 248                   |
| land-to-battlefield   | 480        | 283                   |
| scry                  | 451        | 310                   |
| cast-free             | 410        | 89                    |
| copy                  | 389        | 87                    |
| gain-control          | 387        | 142                   |
| freeze                | 385        | 267                   |
| transform             | 359        | 163                   |
| force-sacrifice       | 356        | 165                   |
| regenerate            | 289        | 228                   |
| surveil               | 250        | 170                   |
| remove-counters       | 238        | 112                   |
| put-into-graveyard    | 211        | 102                   |
| random                | 190        | 70                    |
| lose-abilities        | 172        | 113                   |
| change-rule           | 150        | 93                    |
| fight                 | 149        | 78                    |
| double                | 133        | 31                    |
| alternative-cost      | 118        | 59                    |
| proliferate           | 87         | 52                    |
| move-counters         | 82         | 55                    |
| prepare               | 76         | 43                    |
| goad                  | 75         | 18                    |
| amass                 | 74         | 51                    |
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
| ring-tempts           | 49         | 32                    |
| lose-game             | 45         | 0                     |
| connive               | 44         | 28                    |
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
| same                  | 1          | 1                     |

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
| Remove N time counters from target permanent or suspended card.                                                                                                                          | 3     | 3                     | Fury Charm; Shivan Sand-Mage; Timebender                                               |
| When ~ leaves the battlefield, that creature's controller sacrifices it.                                                                                                                 | 3     | 3                     | Animate Dead; Dance of the Dead; Necromancy                                            |
| While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least N TYPE on the battlefield if able. | 3     | 3                     | Coalition Flag; Coalition Honor Guard; Standard Bearer                                 |
| Any player may have ~ deal N damage to them.                                                                                                                                             | 3     | 2                     | Book Burning; Breaking Point; Browbeat                                                 |
| Exile any number of target players' graveyards.                                                                                                                                          | 3     | 2                     | Stonespeaker Crystal; The Death of Gwen Stacy; Thraben Charm                           |
| If you would roll N or more dice, instead roll that many dice plus N and ignore the lowest roll.                                                                                         | 3     | 2                     | Barbarian Class; Pixie Guide; Wyll, Blade of Frontiers                                 |
| You get {M}{M}{M} , then you may pay any amount of {M}.                                                                                                                                  | 3     | 2                     | Galvanic Discharge; Harnessed Lightning; Wheel of Potential                            |
| ~ attacks or blocks each combat if able.                                                                                                                                                 | 3     | 2                     | Iron Golem; Khârn the Betrayer; Relentless Raptor                                      |
| Mana of any type can be spent to cast spells this way.                                                                                                                                   | 3     | 1                     | Black Cat, Cunning Thief; The Madcap Jester; Vulcan Mind-Meld                          |
| Then those choices are revealed.                                                                                                                                                         | 3     | 1                     | Buzzing Whack-a-Doodle; Call to the Void; Expert-Level Safe                            |

## Speed and determinism

Reading: 280 ms per 1,000 cards (9.6 s for the pack, grammar compiled, fresh cache). SHA-256 of every card's records: `51f5bc08b6c8ebe3`.
