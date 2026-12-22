# Wants coverage

Written by `npm run wants:report` from `config/labeller.json` (`wants` version 1) over 34239 cards and 39258 trigger events, conditions, and cost parts. A piece counts as read when one template of `wants` reads every word of it, including the pieces read as wanting nothing (a phase, the card's own payment). What a want is: `docs/guides/wants.md`. The unread shapes and the comparison samples are in `data/review/labels/wants-unread.md` (not committed).

## Pieces read

| Place                | Whole pack      | Without Un-sets | Commons and uncommons, without Un-sets |
| -------------------- | --------------- | --------------- | -------------------------------------- |
| All pieces           | 95.53% of 39258 | 96.23% of 37725 | 97.80% of 20410                        |
| All triggers         | 95.46% of 16103 | 96.13% of 15417 | 98.15% of 8061                         |
| All conditions       | 86.25% of 6656  | 88.23% of 6382  | 91.84% of 3393                         |
| All costs            | 99.34% of 16499 | 99.52% of 15926 | 99.75% of 8956                         |
| trigger              | 95.46% of 16103 | 96.13% of 15417 | 98.15% of 8061                         |
| intervening-if       | 84.44% of 1433  | 86.08% of 1386  | 93.04% of 690                          |
| effect-condition     | 87.05% of 4879  | 89.21% of 4663  | 91.96% of 2538                         |
| activation-condition | 82.56% of 344   | 83.48% of 333   | 84.85% of 165                          |
| activated-cost       | 99.53% of 16043 | 99.69% of 15476 | 99.88% of 8634                         |
| additional-cost      | 90.24% of 328   | 91.61% of 322   | 94.89% of 235                          |
| keyword-cost         | 98.44% of 128   | 98.44% of 128   | 100.00% of 87                          |

## Wants, without Un-sets

19228 of 32913 cards have at least one read want.

| From      | Wants | Met by the card itself | Unread |
| --------- | ----- | ---------------------- | ------ |
| condition | 3435  | 318                    | 751    |
| cost      | 4415  | 1956                   | 77     |
| effect    | 6522  | 1026                   | 0      |
| trigger   | 14045 | 8773                   | 596    |

| Strength | Wants |
| -------- | ----- |
| needs    | 21228 |
| scales   | 3952  |
| bonus    | 1291  |
| drawback | 522   |

| Event or state     | Wants |
| ------------------ | ----- |
| control            | 6290  |
| enters             | 5906  |
| sacrifice          | 2508  |
| attack             | 1863  |
| graveyard          | 1655  |
| dies               | 1425  |
| cast               | 1404  |
| damage             | 988   |
| counters           | 706   |
| discard            | 645   |
| exile              | 363   |
| library            | 276   |
| hand               | 256   |
| life               | 250   |
| leaves             | 237   |
| draw               | 194   |
| block              | 185   |
| tap                | 163   |
| gain-life          | 161   |
| blocked            | 153   |
| turned-face-up     | 126   |
| dealt-damage       | 118   |
| target             | 105   |
| revealed           | 99    |
| cycle              | 91    |
| put-into-graveyard | 73    |
| put-counters       | 68    |
| lose-life          | 60    |
| city-blessing      | 52    |
| leaves-graveyard   | 49    |
| activate           | 33    |
| monarch            | 33    |
| mutate             | 32    |
| power              | 32    |
| transform          | 32    |
| copy               | 30    |
| attached           | 28    |
| untap              | 27    |
| crime              | 26    |
| scry               | 26    |
| play               | 25    |
| create-token       | 21    |
| random             | 21    |
| commander          | 16    |
| surveil            | 16    |
| unlock             | 15    |
| expend             | 13    |
| mill               | 13    |
| dungeon            | 11    |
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
| control · you · creature                             | 2689               | 5801                      | 18317            |      |
| graveyard · you · card-in-graveyard(creature)        | 494                | 1773                      | 0                |      |
| graveyard · you · card-in-graveyard                  | 467                | 1773                      | 0                |      |
| sacrifice · you · creature                           | 382                | 1471                      | 0                |      |
| discard · you · card-in-hand                         | 364                | 1096                      | 0                |      |
| cast · you · spell                                   | 355                | 0                         | 31688            |      |
| control · you · creature [another]                   | 323                | 5801                      | 18317            |      |
| control · you · artifact                             | 232                | 5648                      | 3739             |      |
| cast · you · spell [not-type:creature]               | 222                | 0                         | 13386            |      |
| dies · any · creature                                | 211                | 5664                      | 0                |      |
| enters · you · land                                  | 210                | 5428                      | 1225             |      |
| life · you                                           | 203                | 1959                      | 0                |      |
| attack · you · creature                              | 193                | 0                         | 18317            |      |
| cast · you · spell(instant/sorcery)                  | 176                | 0                         | 7190             |      |
| control · you · land                                 | 168                | 5670                      | 1225             |      |
| draw · you                                           | 156                | 5809                      | 0                |      |
| gain-life · you                                      | 155                | 1960                      | 0                |      |
| sacrifice · you · creature [another]                 | 142                | 1471                      | 0                |      |
| enters · you · creature [another]                    | 137                | 5558                      | 18317            |      |
| graveyard · you · card-in-graveyard(instant/sorcery) | 136                | 1773                      | 0                |      |
| attack · you                                         | 116                | 0                         | 0                | none |
| sacrifice · you · artifact                           | 116                | 1408                      | 0                |      |
| sacrifice · you · land                               | 111                | 1401                      | 0                |      |
| attack · any · creature                              | 108                | 0                         | 18317            |      |
| damage · any · creature                              | 104                | 0                         | 18317            |      |

## Against the old card needs reader

Cards without Un-sets, by whether `cardNeeds` finds a resource reference and whether this reader finds a want (not on the card itself).

| Both | Old reader only | Wants only | Neither |
| ---- | --------------- | ---------- | ------- |
| 6918 | 2396            | 6447       | 17152   |
