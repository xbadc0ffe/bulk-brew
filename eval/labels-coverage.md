# Labeller coverage

Written by `npm run labels:report` (packages/pipeline/src/labels-report.ts). Pack 2026-12-21, 34239 cards; grammar `config/labeller.json` version 2. The full unread work list is in `data/review/labels/unread.md` (not committed).

A sentence is read when every clause in it is accounted for by the grammar; otherwise it is left unread whole. A card is fully read when every effect sentence on it is read (keyword lines and costs are not sentences).

## Sentences read

| Population                             | Sentences | Read  | Share  | Cards | Fully read | Share  |
| -------------------------------------- | --------- | ----- | ------ | ----- | ---------- | ------ |
| Whole pack                             | 62239     | 55602 | 89.34% | 34239 | 28928      | 84.49% |
| Without Un-sets                        | 58948     | 53797 | 91.26% | 32913 | 28520      | 86.65% |
| Commons and uncommons, without Un-sets | 31673     | 30242 | 95.48% | 20744 | 19454      | 93.78% |

## By ability shape

| Shape          | Sentences | Whole pack | Without Un-sets | Commons and uncommons |
| -------------- | --------- | ---------- | --------------- | --------------------- |
| triggered      | 20854     | 90.83%     | 92.30%          | 96.09%                |
| activated      | 14604     | 92.76%     | 93.98%          | 96.86%                |
| spell          | 12768     | 89.36%     | 90.84%          | 94.99%                |
| static         | 10706     | 81.39%     | 85.41%          | 92.97%                |
| mode           | 2405      | 90.52%     | 93.20%          | 95.89%                |
| chapter        | 847       | 89.96%     | 90.53%          | 95.68%                |
| modal          | 55        | 94.55%     | 94.55%          | 88.89%                |
| additionalCost | 0         | -          | -               | -                     |
| keyword        | 0         | -          | -               | -                     |

## Verbs

Records by verb, granted abilities included. The verbs and their meanings are in `config/labeller.json`.

| Verb                  | Whole pack | Commons and uncommons |
| --------------------- | ---------- | --------------------- |
| pump                  | 4701       | 3329                  |
| put-counters          | 4142       | 2112                  |
| create-token          | 3903       | 1663                  |
| draw                  | 3734       | 1983                  |
| grant-keyword         | 3544       | 2196                  |
| damage                | 3321       | 2034                  |
| add-mana              | 2651       | 1479                  |
| exile                 | 2392       | 899                   |
| restrict              | 2218       | 1411                  |
| gain-life             | 1822       | 1223                  |
| destroy               | 1809       | 1142                  |
| return-from-graveyard | 1457       | 762                   |
| reveal                | 1183       | 602                   |
| discard               | 1173       | 727                   |
| lose-life             | 1130       | 600                   |
| choose                | 1031       | 394                   |
| shuffle               | 1014       | 499                   |
| sacrifice             | 924        | 412                   |
| put-into-hand         | 890        | 444                   |
| search                | 868        | 472                   |
| enters-tapped         | 830        | 475                   |
| bounce                | 802        | 543                   |
| tap                   | 781        | 573                   |
| protect               | 774        | 381                   |
| put-onto-battlefield  | 772        | 196                   |
| untap                 | 721        | 406                   |
| shrink                | 695        | 541                   |
| become-type           | 685        | 345                   |
| look                  | 628        | 317                   |
| cost-change           | 617        | 330                   |
| grant-ability         | 595        | 350                   |
| pay                   | 578        | 264                   |
| mill                  | 575        | 311                   |
| counter               | 524        | 368                   |
| play-from-zone        | 492        | 124                   |
| arrange               | 486        | 248                   |
| prevent-damage        | 486        | 320                   |
| land-to-battlefield   | 461        | 267                   |
| tuck                  | 457        | 259                   |
| scry                  | 441        | 307                   |
| set-stats             | 426        | 172                   |
| freeze                | 385        | 267                   |
| gain-control          | 374        | 139                   |
| transform             | 359        | 163                   |
| force-sacrifice       | 327        | 155                   |
| copy                  | 320        | 53                    |
| cast-free             | 304        | 43                    |
| regenerate            | 271        | 215                   |
| surveil               | 250        | 170                   |
| put-into-graveyard    | 227        | 109                   |
| attach                | 226        | 139                   |
| random                | 191        | 70                    |
| remove-counters       | 185        | 82                    |
| fight                 | 147        | 78                    |
| lose-abilities        | 139        | 94                    |
| alternative-cost      | 118        | 59                    |
| double                | 116        | 25                    |
| change-rule           | 98         | 48                    |
| proliferate           | 87         | 52                    |
| prepare               | 76         | 43                    |
| amass                 | 74         | 51                    |
| goad                  | 72         | 18                    |
| redirect              | 72         | 31                    |
| emblem                | 70         | 0                     |
| manifest              | 63         | 35                    |
| monarch               | 62         | 14                    |
| venture               | 61         | 38                    |
| extra-turn            | 54         | 1                     |
| skip                  | 52         | 11                    |
| sticker               | 51         | 32                    |
| win-game              | 51         | 3                     |
| ring-tempts           | 48         | 32                    |
| connive               | 44         | 28                    |
| lose-game             | 44         | 0                     |
| extra-combat          | 39         | 0                     |
| extra-land-drop       | 39         | 12                    |
| explore               | 37         | 23                    |
| repeat                | 34         | 5                     |
| vote                  | 33         | 10                    |
| learn                 | 21         | 16                    |
| set-life              | 21         | 1                     |
| tax                   | 15         | 8                     |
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
| .                                                                                                                                                                                        | 5     | 0                     | "Ach! Hans, Run!"; Devoted Mardu; Evil Presents                                        |
| As ~ enters, choose Khans or TYPE.                                                                                                                                                       | 5     | 0                     | Citadel Siege; Frontier Siege; Monastery Siege                                         |
| Commander enchantment                                                                                                                                                                    | 5     | 0                     | Taught by Bruce Tarl; Taught by Narset; Taught by Serra                                |
| If chaos gets more votes or the vote is tied, chaos ensues.                                                                                                                              | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| If planeswalk gets more votes, planeswalk.                                                                                                                                               | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| Starting with you, each player votes for planeswalk or chaos.                                                                                                                            | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                       |
| ~ becomes a TYPE TYPE with base power and toughness N/N.                                                                                                                                 | 5     | 0                     | Ascendant Spirit; Evolved Sleeper; Figure of Destiny                                   |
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
| ~ enters under the control of an opponent of your choice.                                                                                                                                | 4     | 0                     | Abby, Merciless Soldier; Captive Audience; Pendant of Prosperity                       |
| Choose target non-TYPE creature the active player has controlled continuously since the beginning of the turn.                                                                           | 3     | 3                     | Arcum's Whistle; Nettling Imp; Norritt                                                 |
| Enchanted artifact is a creature with base power and toughness N/N in addition to its other types.                                                                                       | 3     | 3                     | Ensoul Artifact; Mightstone's Animation; Tezzeret's Touch                              |
| If ~ was kicked, it deals N damage instead.                                                                                                                                              | 3     | 3                     | Burst Lightning; Roil Eruption; Shivan Fire                                            |
| Remove N time counters from target permanent or suspended card.                                                                                                                          | 3     | 3                     | Fury Charm; Shivan Sand-Mage; Timebender                                               |
| When ~ leaves the battlefield, that creature's controller sacrifices it.                                                                                                                 | 3     | 3                     | Animate Dead; Dance of the Dead; Necromancy                                            |
| While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least N TYPE on the battlefield if able. | 3     | 3                     | Coalition Flag; Coalition Honor Guard; Standard Bearer                                 |
| Any player may have ~ deal N damage to them.                                                                                                                                             | 3     | 2                     | Book Burning; Breaking Point; Browbeat                                                 |
| Exile any number of target players' graveyards.                                                                                                                                          | 3     | 2                     | Stonespeaker Crystal; The Death of Gwen Stacy; Thraben Charm                           |
| If you do, return ~ from your graveyard to the battlefield tapped and attacking.                                                                                                         | 3     | 2                     | Interceptor, Shadow's Hound; Persistent Marshstalker; Warcry Phoenix                   |
| If you do, that land becomes a N/N TYPE creature with haste that's still a land.                                                                                                         | 3     | 2                     | Cyclone Sire; Noyan Dar, Roil Shaper; Wall of Resurgence                               |

## Speed and determinism

Reading: 218 ms per 1,000 cards (7.5 s for the pack, grammar compiled, fresh cache). SHA-256 of every card's records: `002d9660e3a36167`.
