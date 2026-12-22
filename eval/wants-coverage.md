# Wants coverage

Written by `npm run wants:report` from `config/labeller.json` (`wants` version 1) over 34239 cards and 40193 trigger events, conditions, and cost parts. A piece counts as read when one template of `wants` reads every word of it, including the pieces read as wanting nothing (a phase, the card's own payment). What a want is: `docs/guides/wants.md`. The unread shapes and the comparison samples are in `data/review/labels/wants-unread.md` (not committed).

## Pieces read

| Place                | Whole pack      | Without Un-sets | Commons and uncommons, without Un-sets |
| -------------------- | --------------- | --------------- | -------------------------------------- |
| All pieces           | 94.47% of 40193 | 95.46% of 38456 | 97.45% of 20622                        |
| All triggers         | 95.46% of 16103 | 96.13% of 15417 | 98.15% of 8061                         |
| All conditions       | 81.79% of 7591  | 84.90% of 7113  | 90.18% of 3605                         |
| All costs            | 99.34% of 16499 | 99.52% of 15926 | 99.75% of 8956                         |
| trigger              | 95.46% of 16103 | 96.13% of 15417 | 98.15% of 8061                         |
| intervening-if       | 84.44% of 1433  | 86.08% of 1386  | 93.04% of 690                          |
| effect-condition     | 81.10% of 5814  | 84.69% of 5394  | 89.78% of 2750                         |
| activation-condition | 82.56% of 344   | 83.48% of 333   | 84.85% of 165                          |
| activated-cost       | 99.53% of 16043 | 99.69% of 15476 | 99.88% of 8634                         |
| additional-cost      | 90.24% of 328   | 91.61% of 322   | 94.89% of 235                          |
| keyword-cost         | 98.44% of 128   | 98.44% of 128   | 100.00% of 87                          |

## Wants, without Un-sets

19371 of 32913 cards have at least one read want.

| From      | Wants | Met by the card itself | Unread |
| --------- | ----- | ---------------------- | ------ |
| condition | 3884  | 342                    | 1074   |
| cost      | 4415  | 1840                   | 77     |
| effect    | 6697  | 982                    | 0      |
| trigger   | 14040 | 8792                   | 596    |

| Strength | Wants |
| -------- | ----- |
| needs    | 21372 |
| scales   | 4152  |
| bonus    | 1213  |
| drawback | 552   |

| Event or state     | Wants |
| ------------------ | ----- |
| control            | 6516  |
| enters             | 5907  |
| sacrifice          | 2501  |
| attack             | 1867  |
| graveyard          | 1672  |
| dies               | 1427  |
| cast               | 1403  |
| damage             | 989   |
| counters           | 714   |
| discard            | 645   |
| exile              | 334   |
| hand               | 260   |
| library            | 260   |
| life               | 253   |
| leaves             | 238   |
| draw               | 195   |
| block              | 185   |
| gain-life          | 169   |
| tap                | 163   |
| blocked            | 153   |
| turned-face-up     | 126   |
| dealt-damage       | 117   |
| target             | 105   |
| cycle              | 91    |
| revealed           | 89    |
| put-counters       | 85    |
| put-into-graveyard | 73    |
| lose-life          | 58    |
| city-blessing      | 55    |
| devotion           | 54    |
| leaves-graveyard   | 49    |
| monarch            | 37    |
| activate           | 33    |
| mutate             | 32    |
| power              | 32    |
| transform          | 32    |
| copy               | 30    |
| attached           | 29    |
| scry               | 27    |
| untap              | 27    |
| crime              | 26    |
| play               | 25    |
| create-token       | 22    |
| random             | 21    |
| commander          | 17    |
| surveil            | 16    |
| dungeon            | 15    |
| unlock             | 15    |
| expend             | 13    |
| mill               | 13    |
| party              | 11    |
| day-night          | 10    |
| remove-counters    | 10    |
| ring-tempts        | 8     |
| attach             | 6     |
| initiative         | 6     |
| explore            | 4     |
| proliferate        | 4     |
| toughness          | 4     |
| venture            | 4     |
| connive            | 3     |
| search             | 3     |
| bounce             | 1     |

## The 25 most common wants and their makers

Counted over cards without Un-sets; wants on the card's own object ("when ~ enters") are left out. Makers: cards with an effect record or a label that makes the want (by the `makers` rules), and cards that make it by what they are (a land card for a land entering).

| Want                                                 | Cards that want it | Made by records or labels | Made by being it |      |
| ---------------------------------------------------- | ------------------ | ------------------------- | ---------------- | ---- |
| control · you · creature                             | 2698               | 5801                      | 18317            |      |
| graveyard · you · card-in-graveyard(creature)        | 502                | 1773                      | 0                |      |
| graveyard · you · card-in-graveyard                  | 472                | 1773                      | 0                |      |
| sacrifice · you · creature                           | 382                | 1471                      | 0                |      |
| discard · you · card-in-hand                         | 364                | 1096                      | 0                |      |
| cast · you · spell                                   | 355                | 0                         | 31688            |      |
| control · you · creature [another]                   | 335                | 5801                      | 18317            |      |
| control · you · artifact                             | 244                | 5648                      | 3739             |      |
| cast · you · spell [not-type:creature]               | 222                | 0                         | 13386            |      |
| dies · any · creature                                | 213                | 5664                      | 0                |      |
| enters · you · land                                  | 210                | 5428                      | 1225             |      |
| control · you · land                                 | 204                | 5670                      | 1225             |      |
| life · you                                           | 203                | 1959                      | 372              |      |
| attack · you · creature                              | 197                | 0                         | 18317            |      |
| cast · you · spell(instant/sorcery)                  | 176                | 0                         | 7190             |      |
| gain-life · you                                      | 162                | 1960                      | 372              |      |
| draw · you                                           | 157                | 5809                      | 0                |      |
| sacrifice · you · creature [another]                 | 142                | 1471                      | 0                |      |
| graveyard · you · card-in-graveyard(instant/sorcery) | 140                | 1773                      | 0                |      |
| enters · you · creature [another]                    | 137                | 5558                      | 18317            |      |
| attack · you                                         | 116                | 0                         | 0                | none |
| sacrifice · you · artifact                           | 116                | 1408                      | 0                |      |
| sacrifice · you · land                               | 109                | 1401                      | 0                |      |
| attack · any · creature                              | 108                | 0                         | 18317            |      |
| hand · you · card-in-hand                            | 105                | 5763                      | 0                |      |

## Against the old card needs reader

Cards without Un-sets, by whether `cardNeeds` finds a resource reference and whether this reader finds a want (not on the card itself).

| Both | Old reader only | Wants only | Neither |
| ---- | --------------- | ---------- | ------- |
| 7135 | 2179            | 6422       | 17177   |
