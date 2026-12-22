# Wants coverage

Written by `npm run wants:report` from `config/labeller.json` (`wants` version 1) over 34239 cards and 40149 trigger events, conditions, and cost parts. A piece counts as read when one template of `wants` reads every word of it, including the pieces read as wanting nothing (a phase, the card's own payment). What a want is: `docs/guides/wants.md`. The unread shapes and the comparison samples are in `data/review/labels/wants-unread.md` (not committed).

## Pieces read

| Place                                       | Whole pack      | Without Un-sets | Commons and uncommons, without Un-sets |
| ------------------------------------------- | --------------- | --------------- | -------------------------------------- |
| All pieces                                  | 95.08% of 40149 | 96.08% of 38415 | 97.89% of 20605                        |
| All triggers                                | 95.78% of 16103 | 96.46% of 15417 | 98.34% of 8061                         |
| All conditions                              | 84.27% of 7547  | 87.53% of 7072  | 92.22% of 3588                         |
| All costs                                   | 99.34% of 16499 | 99.52% of 15926 | 99.75% of 8956                         |
| Costs other than mana, tapping, and loyalty | 97.20% of 3896  | 97.96% of 3775  | 99.06% of 2352                         |
| trigger                                     | 95.78% of 16103 | 96.46% of 15417 | 98.34% of 8061                         |
| intervening-if                              | 85.48% of 1433  | 87.16% of 1386  | 93.33% of 690                          |
| effect-condition                            | 83.69% of 5770  | 87.46% of 5353  | 92.13% of 2733                         |
| activation-condition                        | 88.95% of 344   | 90.09% of 333   | 89.09% of 165                          |
| activated-cost                              | 99.53% of 16043 | 99.69% of 15476 | 99.88% of 8634                         |
| additional-cost                             | 90.24% of 328   | 91.61% of 322   | 94.89% of 235                          |
| keyword-cost                                | 98.44% of 128   | 98.44% of 128   | 100.00% of 87                          |

## Wants, without Un-sets

19866 of 32913 cards have at least one read want.

| From      | Wants | Met by the card itself | Unread |
| --------- | ----- | ---------------------- | ------ |
| condition | 3767  | 363                    | 882    |
| cost      | 4355  | 1925                   | 77     |
| effect    | 7675  | 1969                   | 0      |
| trigger   | 14120 | 8619                   | 546    |

| Strength | Wants |
| -------- | ----- |
| needs    | 22119 |
| scales   | 4428  |
| bonus    | 1324  |
| drawback | 541   |

| Event or state     | Wants |
| ------------------ | ----- |
| control            | 8424  |
| enters             | 5922  |
| attack             | 1866  |
| graveyard          | 1828  |
| cast               | 1661  |
| dies               | 1427  |
| sacrifice          | 1217  |
| damage             | 943   |
| counters           | 801   |
| hand               | 643   |
| library            | 386   |
| discard            | 270   |
| life               | 253   |
| leaves             | 238   |
| draw               | 195   |
| block              | 186   |
| exile              | 186   |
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
| copy               | 31    |
| attached           | 29    |
| create-token       | 28    |
| crime              | 27    |
| scry               | 27    |
| untap              | 27    |
| play               | 26    |
| random             | 21    |
| commander          | 17    |
| surveil            | 17    |
| unlock             | 16    |
| dungeon            | 15    |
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

| Want                                                 | Cards that want it | Made by records or labels | Made by being it |     |
| ---------------------------------------------------- | ------------------ | ------------------------- | ---------------- | --- |
| control · you · creature                             | 3243               | 5929                      | 18317            |     |
| graveyard · you · card-in-graveyard(creature)        | 562                | 1780                      | 0                |     |
| control · you · creature [another]                   | 519                | 5929                      | 18317            |     |
| graveyard · you · card-in-graveyard                  | 505                | 1780                      | 0                |     |
| hand · you · card-in-hand                            | 430                | 6166                      | 0                |     |
| control · you · artifact                             | 360                | 5713                      | 3739             |     |
| control · you · land                                 | 357                | 5737                      | 1225             |     |
| cast · you · spell                                   | 351                | 0                         | 31688            |     |
| attack · you · creature                              | 257                | 0                         | 18317            |     |
| cast · you · spell [not-type:creature]               | 242                | 0                         | 13386            |     |
| enters · you · land                                  | 211                | 5591                      | 1225             |     |
| cast · you · spell(instant/sorcery)                  | 210                | 0                         | 7190             |     |
| life · you                                           | 203                | 2434                      | 372              |     |
| dies · any · creature                                | 196                | 5908                      | 0                |     |
| gain-life · you                                      | 162                | 2435                      | 372              |     |
| draw · you                                           | 157                | 6557                      | 0                |     |
| control · you · permanent                            | 150                | 6400                      | 32913            |     |
| graveyard · you · card-in-graveyard(instant/sorcery) | 150                | 1780                      | 0                |     |
| damage · you · creature                              | 142                | 0                         | 18317            |     |
| enters · you · creature [another]                    | 137                | 5715                      | 18317            |     |
| attack · you                                         | 115                | 0                         | 18317            |     |
| control · you · creature [subtype:Sliver]            | 93                 | 5659                      | 172              |     |
| control · you · permanent(artifact/creature)         | 91                 | 5967                      | 20764            |     |
| enters · you · creature                              | 89                 | 5715                      | 18317            |     |
| control · any · creature                             | 85                 | 5929                      | 18317            |     |

## Against the old card needs reader

Cards without Un-sets, by whether `cardNeeds` finds a resource reference and whether this reader finds a want (leaving out events of the card itself, such as "when ~ enters", which the old reader does not record).

| Both | Old reader only | Wants only | Neither |
| ---- | --------------- | ---------- | ------- |
| 7792 | 1522            | 6782       | 16817   |

## Precision, read by hand

150 cards without Un-sets that have a read want (seed `wants-precision-5150`, in the work list), each want judged against the card's text and the guideline by three blind reviewers, 50 cards each. A gap (a want the guideline reads that is missing, or a piece left unread) is counted apart from a wrong want. The second reading is of the same 150 cards after the fixes, by the same reviewers.

| Reading      | Wants judged | Right | Wrong | Unclear | Cards with a wrong want | Gaps |
| ------------ | ------------ | ----- | ----- | ------- | ----------------------- | ---- |
| Before fixes | 201          | 173   | 19    | 9       | 19                      | 27   |
| After fixes  | 204          | 190   | 4     | 10      | 4                       | 24   |

- Wrong before the fixes: who or self on counts and anthems (storm counts every player's spells; an anthem takes in the card itself; a count of another player's hand is not yours), self across exclusive modes and the faces of a modal double-faced card, the strength of a required or an "up to" target, the Nth spell or card each turn, energy symbols, "equipped creature" and "your graveyard" read as anyone's, and two objects whose alternatives the work list did not show (the record was right).
- Two of the four wrong after the fixes were then fixed (Tainted Observer's proliferate is what "if you do" leads to; Tandem Takedown's "up to two" creatures deal the damage). Left: Cunning Bandit's "Spirit or Arcane spell" is read as a creature spell by the effect layer's object reader, and Sauron's amassed Army is not taken to make its own damage trigger (a definition: making a creature is not making its damage).
- Unclear: the madness and coin-flip edges, a library search for a card type, a sacrifice that is itself the harm (Psychic Vortex), damage dealt to the card itself, and self through a token's quoted ability.

## Against the old reader, read by hand

40 cards from each side of the comparison above, drawn with seed `wants-5150` before the fixes (the work list now draws from the smaller sets after them), classified by two blind reviewers against the guideline. Old reader only: the old reader found a reference and this reader found no want beyond the card's own events. Wants only: the reverse. The rows after fixes are this reader's new output on the same cards, checked by hand against the reviewers' verdicts, not a second blind reading.

| Reading                       | Old reader right | This reader right | Difference of definition | This reader wrong | Now read by both |
| ----------------------------- | ---------------- | ----------------- | ------------------------ | ----------------- | ---------------- |
| Old reader only, before fixes | 25               | 6                 | 9                        | 0                 | 0                |
| Old reader only, after fixes  | 7                | 6                 | 9                        | 0                 | 18               |
| Wants only, before fixes      | 0                | 0                 | 35                       | 5                 | 0                |
| Wants only, after fixes       | 0                | 0                 | 35                       | 4                 | 0                |

- The old reader saw what this reader missed in effects on your own things: proliferate, pumps for one creature type, blinking or returning your own permanent, giving cards in your graveyard an ability, cost reducers, card type searches, "half the number of" counts, a first multicolored spell each turn, and a trigger on a Cartouche whose effect returns the card to hand. 18 of the 25 are read now. Still missed: counts inside an object's limits (Ratchet Bomb) or of counters on the card (Yisan), a dig through the top cards, the Snarl lands' reveal, "where X is the number of differently named lands", and two unread pieces.
- Difference of definition, wants only (35): each want is right by the guideline, and the old reader leaves that kind out on purpose: it takes a plain creature, land, spell, or card in hand to be in every deck, records sacrifice and discard costs only as supplies, and skips triggers on drawing, playing, or any player's action, opponents' states, hand size, raid, prowess, convoke, and crew.
- Difference of definition, old reader only (9): mana that can be spent only on one kind of spell, a want inside an emblem's quotes, the commander, a color dig, and one card both readers read the same way.
- This reader wrong (4 left of 5): self through a maker that needs the want first (Infested Fleshcutter), self missed where the card forces the event itself (Kang's goad, Nettling Curse), and "if it isn't a mana ability" dropped (Rings of Brighthearth). Fixed: a damage prevention read as wanting damage (Protection of the Hekma), which now wants nothing and leaves the set.
- Old reader wrong (6, counted as this reader right): counters the card puts on opposing creatures read as its needs, an opponent's sacrifice, a planeswalker's short name read as a subtype, cards outside the game.
