# Labeller coverage

Written by `npm run labels:report` (packages/pipeline/src/labels-report.ts). Pack 2026-12-21, 34239 cards; grammar `config/labeller.json` version 10. The full unread work list is in `data/review/labels/unread.md` (not committed).

A sentence is read when every clause in it is accounted for by the grammar; otherwise it is left unread whole. A card is fully read when every effect sentence on it is read (keyword lines and costs are not sentences).

## Sentences read

| Population                             | Sentences | Read  | Share  | Cards | Fully read | Share  |
| -------------------------------------- | --------- | ----- | ------ | ----- | ---------- | ------ |
| Whole pack                             | 62212     | 56915 | 91.49% | 34239 | 30069      | 87.82% |
| Without Un-sets                        | 58924     | 55067 | 93.45% | 32913 | 29641      | 90.06% |
| Commons and uncommons, without Un-sets | 31659     | 30675 | 96.89% | 20744 | 19869      | 95.78% |

Keyword lines: 13140 keywords on 10403 cards stand for records from the keyword table in `config/labeller.json`; 0 of them have a sentence the reader leaves unread. They are not sentences and do not count above.

## By ability shape

| Shape          | Sentences | Whole pack | Without Un-sets | Commons and uncommons |
| -------------- | --------- | ---------- | --------------- | --------------------- |
| triggered      | 20862     | 92.81%     | 94.31%          | 97.14%                |
| activated      | 14603     | 94.54%     | 95.74%          | 97.89%                |
| spell          | 12769     | 91.63%     | 93.20%          | 96.71%                |
| static         | 10671     | 84.36%     | 88.54%          | 95.31%                |
| mode           | 2405      | 91.89%     | 94.60%          | 96.72%                |
| chapter        | 847       | 92.33%     | 92.84%          | 96.76%                |
| modal          | 55        | 94.55%     | 94.55%          | 88.89%                |
| additionalCost | 0         | -          | -               | -                     |
| keyword        | 0         | -          | -               | -                     |

## Verbs

Records by verb, granted abilities and keyword lines included. The verbs and their meanings are in `config/labeller.json`.

| Verb                  | Whole pack | Commons and uncommons |
| --------------------- | ---------- | --------------------- |
| has-keyword           | 10048      | 5313                  |
| put-counters          | 5030       | 2565                  |
| pump                  | 4940       | 3474                  |
| draw                  | 4297       | 2350                  |
| create-token          | 4258       | 1800                  |
| grant-keyword         | 3838       | 2325                  |
| damage                | 3434       | 2098                  |
| add-mana              | 3102       | 1682                  |
| exile                 | 2674       | 1012                  |
| restrict              | 2239       | 1370                  |
| gain-life             | 2020       | 1327                  |
| destroy               | 1863       | 1166                  |
| return-from-graveyard | 1678       | 900                   |
| reveal                | 1382       | 732                   |
| sacrifice             | 1213       | 572                   |
| shuffle               | 1210       | 646                   |
| discard               | 1197       | 743                   |
| lose-life             | 1192       | 625                   |
| search                | 1144       | 630                   |
| put-into-hand         | 1085       | 572                   |
| become-type           | 1075       | 540                   |
| choose                | 1043       | 396                   |
| attach                | 936        | 576                   |
| protect               | 902        | 441                   |
| play-from-zone        | 860        | 341                   |
| put-onto-battlefield  | 849        | 222                   |
| enters-tapped         | 830        | 475                   |
| bounce                | 797        | 534                   |
| tap                   | 788        | 576                   |
| untap                 | 765        | 443                   |
| shrink                | 730        | 572                   |
| grant-ability         | 662        | 394                   |
| look                  | 632        | 320                   |
| cost-change           | 623        | 333                   |
| mill                  | 617        | 328                   |
| pay                   | 609        | 282                   |
| prevent-damage        | 553        | 359                   |
| counter               | 531        | 373                   |
| tuck                  | 518        | 287                   |
| set-stats             | 513        | 217                   |
| arrange               | 511        | 252                   |
| copy                  | 483        | 107                   |
| land-to-battlefield   | 483        | 284                   |
| scry                  | 452        | 310                   |
| cast-free             | 432        | 90                    |
| gain-control          | 397        | 147                   |
| freeze                | 385        | 267                   |
| force-sacrifice       | 363        | 167                   |
| transform             | 341        | 153                   |
| regenerate            | 289        | 228                   |
| surveil               | 252        | 172                   |
| remove-counters       | 238        | 112                   |
| put-into-graveyard    | 214        | 104                   |
| random                | 192        | 70                    |
| lose-abilities        | 174        | 114                   |
| double                | 169        | 33                    |
| change-rule           | 152        | 93                    |
| fight                 | 151        | 79                    |
| alternative-cost      | 118        | 59                    |
| proliferate           | 96         | 52                    |
| move-counters         | 82         | 55                    |
| prepare               | 77         | 43                    |
| amass                 | 75         | 52                    |
| goad                  | 75         | 18                    |
| emblem                | 73         | 0                     |
| redirect              | 72         | 31                    |
| manifest              | 67         | 36                    |
| monarch               | 62         | 14                    |
| venture               | 61         | 38                    |
| extra-turn            | 56         | 1                     |
| skip                  | 52         | 11                    |
| sticker               | 51         | 32                    |
| win-game              | 51         | 3                     |
| explore               | 50         | 28                    |
| ring-tempts           | 49         | 32                    |
| lose-game             | 47         | 0                     |
| connive               | 44         | 28                    |
| extra-combat          | 39         | 0                     |
| extra-land-drop       | 39         | 12                    |
| repeat                | 34         | 5                     |
| vote                  | 33         | 10                    |
| tax                   | 27         | 18                    |
| set-life              | 23         | 1                     |
| learn                 | 21         | 16                    |
| flip                  | 19         | 10                    |
| suspect               | 19         | 13                    |
| end-turn              | 8          | 1                     |
| become-day-night      | 5          | 2                     |

## Top unread shapes

Names, numbers, types, and mana symbols normalized (N, TYPE, {M}). Cards counts the whole pack; the full list is in the work list.

| Shape                                                                                                                                                                                    | Cards | Commons and uncommons | Examples                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| Ready to run                                                                                                                                                                             | 8     | 0                     | The Bear Force Pilot Runner; The Bus Runner; The Caffeinated Runner                                            |
| Poison Tolerance +N                                                                                                                                                                      | 6     | 0                     | Burn the Phyresis; Drake with Set's Mechanic; Long-Term Phyresis Study                                         |
| it assembles a TYPE.                                                                                                                                                                     | 6     | 0                     | Garbage Elemental; Joyride Rigger; Overt Operative                                                             |
| The Horde casts that card.                                                                                                                                                               | 5     | 5                     | Altar of Mogis; Massacre Totem; Plundered Statue                                                               |
| reveal an additional card from the top of the Horde's library.                                                                                                                           | 5     | 5                     | Altar of Mogis; Massacre Totem; Plundered Statue                                                               |
| you may untap it and remove it from combat.                                                                                                                                              | 5     | 4                     | Gustcloak Harrier; Gustcloak Runner; Gustcloak Sentinel                                                        |
| .                                                                                                                                                                                        | 5     | 0                     | "Ach! Hans, Run!"; Devoted Mardu; Evil Presents                                                                |
| As ~ enters, choose Khans or TYPE.                                                                                                                                                       | 5     | 0                     | Citadel Siege; Frontier Siege; Monastery Siege                                                                 |
| Commander enchantment                                                                                                                                                                    | 5     | 0                     | Taught by Bruce Tarl; Taught by Narset; Taught by Serra                                                        |
| If chaos gets more votes or the vote is tied, chaos ensues.                                                                                                                              | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                                               |
| If planeswalk gets more votes, planeswalk.                                                                                                                                               | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                                               |
| Starting with you, each player votes for planeswalk or chaos.                                                                                                                            | 5     | 0                     | Path of the Animist; Path of the Enigma; Path of the Ghosthunter                                               |
| ~ costs {M} less to cast this way, where X is the greatest mana value of a commander you own on the battlefield or in the command zone.                                                  | 5     | 0                     | Visions of Dominance; Visions of Dread; Visions of Duplicity                                                   |
| ~ gets +N/+N or +N/+N until end of turn.                                                                                                                                                 | 5     | 0                     | Brightling; Endling; Greater Morphling                                                                         |
| Reveal ~ as you draft it and note how many cards you've drafted this draft round, including ~.                                                                                           | 4     | 4                     | Custodi Peacekeeper; Garbage Fire; Lurking Automaton                                                           |
| You choose a nonland card from that player's graveyard or hand and exile it.                                                                                                             | 4     | 3                     | Covetous Urge; Memory Leak; Never Happened                                                                     |
| Lands you control enter untapped.                                                                                                                                                        | 4     | 2                     | Horizon Explorer; Spelunking; The Wandering Minstrel                                                           |
| ~ is also a TYPE, TYPE, TYPE, and TYPE.                                                                                                                                                  | 4     | 2                     | Burakos, Party Leader; Stonework Packbeast; Tajuru Paragon                                                     |
| Cards in graveyards can't be the targets of spells or abilities.                                                                                                                         | 4     | 1                     | Dennick, Pious Apprentice // Dennick, Pious Apparition; Ground Seal; Silent Gravestone                         |
| Change the text of target spell or permanent by replacing all instances of N color word with another.                                                                                    | 4     | 1                     | Alter Reality; Glamerdye; Sleight of Mind                                                                      |
| Create a copy of the card with the chosen name.                                                                                                                                          | 4     | 1                     | Ersta, Friend to All; Garth One-Eye; Interrogation Robot                                                       |
| Each copy targets a different N of those creatures.                                                                                                                                      | 4     | 1                     | Agrus Kos, Eternal Soldier; Ink-Treader Nephilim; Mirrorwing Dragon                                            |
| If you do, it becomes plotted.                                                                                                                                                           | 4     | 1                     | Jace Reawakened; Kellan Joins Up; Lilah, Undefeated Slickshot                                                  |
| Add N {M}.                                                                                                                                                                               | 4     | 0                     | Castle Garenbrig; Chandra, Heart of Fire; Irencrag Feat                                                        |
| As ~ enters, choose an artist.                                                                                                                                                           | 4     | 0                     | Circle of Protection: Art; Drawn Together; Ineffable Blessing                                                  |
| If she is, a TYPE card can also be your commander.                                                                                                                                       | 4     | 0                     | Chandra, Pride of Avishkar; Huatli, Inventor's Inspiration; Nissa, Pride of Zendikar                           |
| If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.                                                                                            | 4     | 0                     | Bolas's Citadel; Gwenom, Remorseless; Inside Information                                                       |
| Choose target non-TYPE creature the active player has controlled continuously since the beginning of the turn.                                                                           | 3     | 3                     | Arcum's Whistle; Nettling Imp; Norritt                                                                         |
| Remove N time counters from target permanent or suspended card.                                                                                                                          | 3     | 3                     | Fury Charm; Shivan Sand-Mage; Timebender                                                                       |
| When ~ leaves the battlefield, that creature's controller sacrifices it.                                                                                                                 | 3     | 3                     | Animate Dead; Dance of the Dead; Necromancy                                                                    |
| While an opponent is choosing targets as part of casting a spell they control or activating an ability they control, that player must choose at least N TYPE on the battlefield if able. | 3     | 3                     | Coalition Flag; Coalition Honor Guard; Standard Bearer                                                         |
| Any player may have ~ deal N damage to them.                                                                                                                                             | 3     | 2                     | Book Burning; Breaking Point; Browbeat                                                                         |
| If you would roll N or more dice, instead roll that many dice plus N and ignore the lowest roll.                                                                                         | 3     | 2                     | Barbarian Class; Pixie Guide; Wyll, Blade of Frontiers                                                         |
| You get {M}{M}{M} , then you may pay any amount of {M}.                                                                                                                                  | 3     | 2                     | Galvanic Discharge; Harnessed Lightning; Wheel of Potential                                                    |
| Then those choices are revealed.                                                                                                                                                         | 3     | 1                     | Buzzing Whack-a-Doodle; Call to the Void; Expert-Level Safe                                                    |
| Until your next turn, whenever a creature attacks you or a planeswalker you control, it gets +N/+N until end of turn.                                                                    | 3     | 1                     | Jace, Reality Sculptor; Tamiyo Meets the Story Circle; Tamiyo, Inquisitive Student // Tamiyo, Seasoned Scholar |
| any opponent may sacrifice a creature of their choice.                                                                                                                                   | 3     | 1                     | Clackbridge Troll; Desecration Demon; Innocent Traveler // Malicious Invader                                   |
| choose a letter.                                                                                                                                                                         | 3     | 1                     | Alpha Guard; Gray Merchant of Alphabet; _____ _____ Rocketship                                                 |
| turn the exiled card face up.                                                                                                                                                            | 3     | 1                     | Clone Shell; Compleated Clone Shell; Summoner's Egg                                                            |
| you and that player each draw that many cards.                                                                                                                                           | 3     | 1                     | Diviner Spirit; Sergeant John Benton; Xyris, the Writhing Storm                                                |

## Speed and determinism

Reading: 753 ms per 1,000 cards (25.8 s for the pack, grammar compiled, fresh cache). SHA-256 of every card's records: `5b404bc00e8decd6`.
