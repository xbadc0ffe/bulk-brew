# Labeller coverage

Written by `npm run labels:report` (packages/pipeline/src/labels-report.ts). Pack 2026-12-21, 34239 cards; grammar `config/labeller.json` version 1. The full unread work list is in `data/review/labels/unread.md` (not committed).

A sentence is read when every clause in it is accounted for by the grammar; otherwise it is left unread whole. A card is fully read when every effect sentence on it is read (keyword lines and costs are not sentences).

## Sentences read

| Population                             | Sentences | Read  | Share  | Cards | Fully read | Share  |
| -------------------------------------- | --------- | ----- | ------ | ----- | ---------- | ------ |
| Whole pack                             | 62239     | 55180 | 88.66% | 34239 | 28581      | 83.47% |
| Without Un-sets                        | 58948     | 53390 | 90.57% | 32913 | 28184      | 85.63% |
| Commons and uncommons, without Un-sets | 31673     | 30132 | 95.13% | 20744 | 19355      | 93.30% |

## By ability shape

| Shape          | Sentences | Whole pack | Without Un-sets | Commons and uncommons |
| -------------- | --------- | ---------- | --------------- | --------------------- |
| triggered      | 20854     | 90.12%     | 91.60%          | 95.66%                |
| activated      | 14604     | 92.49%     | 93.70%          | 96.69%                |
| spell          | 12768     | 88.53%     | 90.00%          | 94.60%                |
| static         | 10706     | 80.32%     | 84.26%          | 92.58%                |
| mode           | 2405      | 90.35%     | 93.02%          | 95.81%                |
| chapter        | 847       | 88.78%     | 89.32%          | 94.60%                |
| modal          | 55        | 94.55%     | 94.55%          | 88.89%                |
| additionalCost | 0         | -          | -               | -                     |
| keyword        | 0         | -          | -               | -                     |

## Verbs

Records by verb, granted abilities included. The verbs and their meanings are in `config/labeller.json`.

| Verb                  | Whole pack | Commons and uncommons |
| --------------------- | ---------- | --------------------- |
| pump                  | 4696       | 3327                  |
| put-counters          | 4131       | 2107                  |
| create-token          | 3830       | 1645                  |
| draw                  | 3727       | 1980                  |
| grant-keyword         | 3502       | 2179                  |
| damage                | 3280       | 2020                  |
| add-mana              | 2652       | 1479                  |
| exile                 | 2388       | 901                   |
| restrict              | 2147       | 1359                  |
| gain-life             | 1810       | 1215                  |
| destroy               | 1804       | 1142                  |
| return-from-graveyard | 1364       | 724                   |
| reveal                | 1172       | 594                   |
| discard               | 1168       | 725                   |
| lose-life             | 1128       | 600                   |
| shuffle               | 1014       | 494                   |
| choose                | 1012       | 390                   |
| sacrifice             | 917        | 409                   |
| put-into-hand         | 886        | 440                   |
| search                | 860        | 464                   |
| bounce                | 835        | 556                   |
| put-onto-battlefield  | 832        | 227                   |
| enters-tapped         | 828        | 475                   |
| tap                   | 780        | 573                   |
| protect               | 772        | 381                   |
| untap                 | 717        | 403                   |
| shrink                | 693        | 541                   |
| become-type           | 666        | 343                   |
| look                  | 622        | 316                   |
| cost-change           | 612        | 328                   |
| grant-ability         | 595        | 350                   |
| pay                   | 571        | 263                   |
| mill                  | 564        | 311                   |
| counter               | 525        | 368                   |
| play-from-zone        | 492        | 124                   |
| arrange               | 476        | 250                   |
| prevent-damage        | 476        | 318                   |
| tuck                  | 455        | 248                   |
| scry                  | 441        | 307                   |
| set-stats             | 425        | 174                   |
| land-to-battlefield   | 417        | 241                   |
| freeze                | 384        | 266                   |
| gain-control          | 375        | 139                   |
| transform             | 360        | 163                   |
| force-sacrifice       | 322        | 155                   |
| copy                  | 318        | 52                    |
| cast-free             | 293        | 43                    |
| regenerate            | 271        | 215                   |
| surveil               | 250        | 170                   |
| attach                | 226        | 139                   |
| put-into-graveyard    | 219        | 108                   |
| remove-counters       | 185        | 82                    |
| random                | 184        | 69                    |
| fight                 | 145        | 76                    |
| lose-abilities        | 137        | 94                    |
| alternative-cost      | 118        | 59                    |
| change-rule           | 95         | 48                    |
| proliferate           | 87         | 52                    |
| prepare               | 76         | 43                    |
| double                | 75         | 19                    |
| amass                 | 74         | 51                    |
| goad                  | 72         | 18                    |
| emblem                | 69         | 0                     |
| manifest              | 63         | 35                    |
| monarch               | 62         | 14                    |
| venture               | 61         | 38                    |
| extra-turn            | 54         | 1                     |
| sticker               | 51         | 32                    |
| win-game              | 51         | 3                     |
| ring-tempts           | 48         | 32                    |
| lose-game             | 45         | 0                     |
| connive               | 44         | 28                    |
| extra-combat          | 39         | 0                     |
| extra-land-drop       | 39         | 12                    |
| skip                  | 38         | 9                     |
| explore               | 37         | 23                    |
| redirect              | 34         | 19                    |
| learn                 | 21         | 16                    |
| set-life              | 21         | 1                     |
| tax                   | 15         | 8                     |
| end-turn              | 7          | 0                     |
| become-day-night      | 5          | 2                     |
| vote                  | 4          | 1                     |

## Top unread shapes

Names, numbers, types, and mana symbols normalized (N, TYPE, {M}). Cards counts the whole pack; the full list is in the work list.

| Shape                                                                                                                                                                                    | Cards | Commons and uncommons | Examples                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------- | -------------------------------------------------------------------------------------- |
| Ready to run                                                                                                                                                                             | 8     | 0                     | The Bear Force Pilot Runner; The Bus Runner; The Caffeinated Runner                    |
| The same is true for creature spells you control and creature cards you own that aren't on the battlefield.                                                                              | 7     | 1                     | Arcane Adaptation; Biotransference; Conspiracy                                         |
| Poison Tolerance +N                                                                                                                                                                      | 6     | 0                     | Burn the Phyresis; Drake with Set's Mechanic; Long-Term Phyresis Study                 |
| it assembles a TYPE.                                                                                                                                                                     | 6     | 0                     | Garbage Elemental; Joyride Rigger; Overt Operative                                     |
| The Horde casts that card.                                                                                                                                                               | 5     | 5                     | Altar of Mogis; Massacre Totem; Plundered Statue                                       |
| reveal an additional card from the top of the Horde's library.                                                                                                                           | 5     | 5                     | Altar of Mogis; Massacre Totem; Plundered Statue                                       |
| .                                                                                                                                                                                        | 5     | 0                     | "Ach! Hans, Run!"; Devoted Mardu; Evil Presents                                        |
| As ~ enters, choose Khans or TYPE.                                                                                                                                                       | 5     | 0                     | Citadel Siege; Frontier Siege; Monastery Siege                                         |
| Commander enchantment                                                                                                                                                                    | 5     | 0                     | Taught by Bruce Tarl; Taught by Narset; Taught by Serra                                |
| If chaos gets more votes or the vote is tied, chaos ensues.                                                                                                                              | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| If planeswalk gets more votes, planeswalk.                                                                                                                                               | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| Starting with you, each player votes for planeswalk or chaos.                                                                                                                            | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| ~ becomes a TYPE TYPE with base power and toughness N/N.                                                                                                                                 | 5     | 0                     | Ascendant Spirit; Evolved Sleeper; Figure of Destiny                                   |
| ~ costs {M} less to cast this way, where X is the greatest mana value of a commander you own on the battlefield or in the command zone.                                                  | 5     | 0                     | Visions of Dominance; Visions of Dread; Visions of Duplicity                           |
| ~ gets +N/+N or +N/+N until end of turn.                                                                                                                                                 | 5     | 0                     | Brightling; Endling; Greater Morphling                                                 |
| Each opponent attacking that player does the same.                                                                                                                                       | 4     | 4                     | Curse of Disturbance; Curse of Opulence; Curse of Verbosity                            |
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
| Starting with you, each player may pay any amount of mana.                                                                                                                               | 4     | 0                     | Alliance of Arms; Collective Voyage; Minds Aglow                                       |
| ~ enters under the control of an opponent of your choice.                                                                                                                                | 4     | 0                     | Abby, Merciless Soldier; Captive Audience; Pendant of Prosperity                       |
| Choose target non-TYPE creature the active player has controlled continuously since the beginning of the turn.                                                                           | 3     | 3                     | Arcum's Whistle; Nettling Imp; Norritt                                                 |
| Enchanted artifact is a creature with base power and toughness N/N in addition to its other types.                                                                                       | 3     | 3                     | Ensoul Artifact; Mightstone's Animation; Tezzeret's Touch                              |
| If ~ was kicked, it deals N damage instead.                                                                                                                                              | 3     | 3                     | Burst Lightning; Roil Eruption; Shivan Fire                                            |
| Remove N time counters from target permanent or suspended card.                                                                                                                          | 3     | 3                     | Fury Charm; Shivan Sand-Mage; Timebender                                               |
| When ~ leaves the battlefield, that creature's controller sacrifices it.                                                                                                                 | 3     | 3                     | Animate Dead; Dance of the Dead; Necromancy                                            |
| While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least N TYPE on the battlefield if able. | 3     | 3                     | Coalition Flag; Coalition Honor Guard; Standard Bearer                                 |
| Any player may have ~ deal N damage to them.                                                                                                                                             | 3     | 2                     | Book Burning; Breaking Point; Browbeat                                                 |

## Speed and determinism

Reading: 182 ms per 1,000 cards (6.2 s for the pack, grammar compiled, fresh cache). SHA-256 of every card's records: `2e01bd6efd6f6cef`.
