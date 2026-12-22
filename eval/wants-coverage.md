# Wants coverage

Written by `npm run wants:report` from `config/labeller.json` (`wants` version 1) over 34239 cards and 40139 trigger events, conditions, and cost parts. A piece counts as read when one template of `wants` reads every word of it, including the pieces read as wanting nothing (a phase, the card's own payment). What a want is: `docs/guides/wants.md`. The unread shapes and the comparison samples are in `data/review/labels/wants-unread.md` (not committed).

## Pieces read

| Place                                       | Whole pack      | Without Un-sets | Commons and uncommons, without Un-sets |
| ------------------------------------------- | --------------- | --------------- | -------------------------------------- |
| All pieces                                  | 95.03% of 40139 | 96.03% of 38405 | 97.87% of 20602                        |
| All triggers                                | 95.72% of 16103 | 96.39% of 15417 | 98.34% of 8061                         |
| All conditions                              | 84.12% of 7537  | 87.37% of 7062  | 92.13% of 3585                         |
| All costs                                   | 99.34% of 16499 | 99.52% of 15926 | 99.75% of 8956                         |
| Costs other than mana, tapping, and loyalty | 97.20% of 3896  | 97.96% of 3775  | 99.06% of 2352                         |
| trigger                                     | 95.72% of 16103 | 96.39% of 15417 | 98.34% of 8061                         |
| intervening-if                              | 85.48% of 1433  | 87.16% of 1386  | 93.33% of 690                          |
| effect-condition                            | 83.49% of 5760  | 87.25% of 5343  | 92.01% of 2730                         |
| activation-condition                        | 88.95% of 344   | 90.09% of 333   | 89.09% of 165                          |
| activated-cost                              | 99.53% of 16043 | 99.69% of 15476 | 99.88% of 8634                         |
| additional-cost                             | 90.24% of 328   | 91.61% of 322   | 94.89% of 235                          |
| keyword-cost                                | 98.44% of 128   | 98.44% of 128   | 100.00% of 87                          |

## Wants, without Un-sets

19836 of 32913 cards have at least one read want.

| From      | Wants | Met by the card itself | Unread |
| --------- | ----- | ---------------------- | ------ |
| condition | 3764  | 352                    | 892    |
| cost      | 4355  | 1920                   | 77     |
| effect    | 7662  | 1994                   | 0      |
| trigger   | 14115 | 8606                   | 556    |

| Strength | Wants |
| -------- | ----- |
| needs    | 21847 |
| scales   | 4400  |
| bonus    | 1565  |
| drawback | 559   |

| Event or state     | Wants |
| ------------------ | ----- |
| control            | 8404  |
| enters             | 5919  |
| attack             | 1867  |
| graveyard          | 1821  |
| cast               | 1625  |
| dies               | 1427  |
| sacrifice          | 1217  |
| damage             | 943   |
| counters           | 836   |
| hand               | 642   |
| library            | 386   |
| discard            | 270   |
| life               | 253   |
| leaves             | 238   |
| draw               | 195   |
| block              | 185   |
| exile              | 185   |
| gain-life          | 169   |
| tap                | 163   |
| blocked            | 153   |
| turned-face-up     | 126   |
| dealt-damage       | 117   |
| revealed           | 113   |
| target             | 105   |
| cycle              | 92    |
| put-counters       | 85    |
| put-into-graveyard | 65    |
| lose-life          | 58    |
| city-blessing      | 55    |
| devotion           | 54    |
| leaves-graveyard   | 50    |
| monarch            | 37    |
| activate           | 33    |
| mutate             | 32    |
| power              | 32    |
| transform          | 32    |
| copy               | 30    |
| attached           | 29    |
| crime              | 27    |
| scry               | 27    |
| untap              | 27    |
| play               | 26    |
| create-token       | 22    |
| random             | 21    |
| commander          | 17    |
| surveil            | 17    |
| dungeon            | 15    |
| unlock             | 15    |
| expend             | 13    |
| mill               | 13    |
| party              | 11    |
| day-night          | 10    |
| remove-counters    | 10    |
| ring-tempts        | 8     |
| choose-modes       | 7     |
| attach             | 6     |
| initiative         | 6     |
| exert              | 5     |
| explore            | 4     |
| proliferate        | 4     |
| toughness          | 4     |
| venture            | 4     |
| connive            | 3     |
| search             | 3     |
| tuck               | 2     |
| bounce             | 1     |

## The 25 most common wants and their makers

Counted over cards without Un-sets; wants on the card's own object ("when ~ enters") are left out. Makers: cards with an effect record or a label that makes the want (by the `makers` rules), and cards that make it by what they are (a land card for a land entering).

| Want                                                 | Cards that want it | Made by records or labels | Made by being it |      |
| ---------------------------------------------------- | ------------------ | ------------------------- | ---------------- | ---- |
| control · you · creature                             | 3236               | 5801                      | 18317            |      |
| graveyard · you · card-in-graveyard(creature)        | 556                | 1773                      | 0                |      |
| control · you · creature [another]                   | 520                | 5801                      | 18317            |      |
| graveyard · you · card-in-graveyard                  | 503                | 1773                      | 0                |      |
| hand · you · card-in-hand                            | 430                | 5763                      | 0                |      |
| control · you · land                                 | 357                | 5670                      | 1225             |      |
| control · you · artifact                             | 356                | 5648                      | 3739             |      |
| cast · you · spell                                   | 341                | 0                         | 0                | none |
| attack · you · creature                              | 257                | 0                         | 18317            |      |
| cast · you · spell [not-type:creature]               | 242                | 0                         | 13386            |      |
| enters · you · land                                  | 210                | 5428                      | 1225             |      |
| cast · you · spell(instant/sorcery)                  | 203                | 0                         | 7190             |      |
| life · you                                           | 203                | 1959                      | 372              |      |
| dies · any · creature                                | 196                | 5664                      | 0                |      |
| gain-life · you                                      | 162                | 1960                      | 372              |      |
| draw · you                                           | 157                | 5809                      | 0                |      |
| control · you · permanent                            | 150                | 6247                      | 32913            |      |
| graveyard · you · card-in-graveyard(instant/sorcery) | 150                | 1773                      | 0                |      |
| damage · you · creature                              | 142                | 0                         | 18317            |      |
| enters · you · creature [another]                    | 137                | 5558                      | 18317            |      |
| attack · you                                         | 116                | 0                         | 18317            |      |
| control · you · creature [subtype:Sliver]            | 93                 | 5601                      | 172              |      |
| control · you · permanent(artifact/creature)         | 91                 | 5601                      | 0                |      |
| counters · you · energy                              | 89                 | 2807                      | 0                |      |
| enters · you · creature                              | 89                 | 5558                      | 18317            |      |

## Against the old card needs reader

Cards without Un-sets, by whether `cardNeeds` finds a resource reference and whether this reader finds a want (leaving out events of the card itself, such as "when ~ enters", which the old reader does not record).

| Both | Old reader only | Wants only | Neither |
| ---- | --------------- | ---------- | ------- |
| 7788 | 1526            | 6763       | 16836   |
