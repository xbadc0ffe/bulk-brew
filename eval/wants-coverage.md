# Wants coverage

Written by `npm run wants:report` from `config/labeller.json` (`wants` version 3) over 34239 cards and 41391 trigger events, conditions, and cost parts. A piece counts as read when one template of `wants` reads every word of it, including the pieces read as wanting nothing (a phase, the card's own payment). What a want is: `docs/guides/wants.md`. The unread shapes and the comparison samples are in `data/review/labels/wants-unread.md` (not committed).

## Pieces read

| Place                                       | Whole pack      | Without Un-sets | Commons and uncommons, without Un-sets |
| ------------------------------------------- | --------------- | --------------- | -------------------------------------- |
| All pieces                                  | 95.24% of 41391 | 96.22% of 39611 | 97.85% of 21213                        |
| All triggers                                | 96.27% of 16563 | 96.93% of 15857 | 98.57% of 8239                         |
| All conditions                              | 83.79% of 7621  | 87.04% of 7140  | 91.34% of 3614                         |
| All costs                                   | 99.31% of 17207 | 99.48% of 16614 | 99.73% of 9360                         |
| Costs other than mana, tapping, and loyalty | 97.16% of 4192  | 97.88% of 4061  | 99.01% of 2522                         |
| In abilities given in quotes                | 95.68% of 1089  | 95.88% of 1044  | 96.25% of 534                          |
| trigger                                     | 96.27% of 16563 | 96.93% of 15857 | 98.57% of 8239                         |
| intervening-if                              | 83.81% of 1464  | 85.50% of 1414  | 91.05% of 704                          |
| effect-condition                            | 83.48% of 5812  | 87.26% of 5392  | 91.51% of 2745                         |
| activation-condition                        | 88.99% of 345   | 90.12% of 334   | 89.70% of 165                          |
| activated-cost                              | 99.50% of 16599 | 99.66% of 16015 | 99.88% of 8955                         |
| additional-cost                             | 90.24% of 328   | 91.61% of 322   | 94.89% of 235                          |
| alternative-cost                            | 98.40% of 125   | 98.36% of 122   | 96.92% of 65                           |
| keyword-cost                                | 98.71% of 155   | 98.71% of 155   | 100.00% of 105                         |

## Wants, without Un-sets

22081 of 32913 cards have at least one read want.

| From      | Wants | Met by the card itself | Unread |
| --------- | ----- | ---------------------- | ------ |
| condition | 4092  | 439                    | 925    |
| cost      | 4719  | 2041                   | 86     |
| effect    | 11869 | 2906                   | 0      |
| trigger   | 14882 | 9595                   | 487    |

| Strength | Wants |
| -------- | ----- |
| needs    | 27025 |
| scales   | 4876  |
| bonus    | 1795  |
| drawback | 368   |

| Event or state     | Wants |
| ------------------ | ----- |
| control            | 12935 |
| enters             | 6047  |
| attack             | 2066  |
| graveyard          | 2049  |
| cast               | 1977  |
| dies               | 1646  |
| damage             | 1067  |
| hand               | 1060  |
| counters           | 953   |
| library            | 791   |
| life               | 270   |
| block              | 268   |
| leaves             | 251   |
| draw               | 212   |
| discard            | 204   |
| blocked            | 180   |
| gain-life          | 175   |
| tap                | 173   |
| dealt-damage       | 152   |
| revealed           | 144   |
| sacrifice          | 143   |
| turned-face-up     | 126   |
| target             | 109   |
| cycle              | 92    |
| put-counters       | 87    |
| put-into-graveyard | 66    |
| lose-life          | 64    |
| city-blessing      | 55    |
| devotion           | 54    |
| leaves-graveyard   | 50    |
| monarch            | 38    |
| activate           | 34    |
| exile              | 32    |
| mutate             | 32    |
| power              | 32    |
| transform          | 32    |
| copy               | 31    |
| create-token       | 31    |
| attached           | 29    |
| untap              | 28    |
| crime              | 27    |
| scry               | 27    |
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
| attach             | 7     |
| choose-modes       | 7     |
| initiative         | 6     |
| exert              | 5     |
| explore            | 4     |
| proliferate        | 4     |
| toughness          | 4     |
| venture            | 4     |
| connive            | 3     |
| search             | 3     |
| bounce             | 1     |

## The 40 most common wants and their makers

Counted over cards without Un-sets; wants on the card's own object ("when ~ enters") are left out. Makers: cards with an effect record that makes the want by the `makers` rules, where for a want of a kind (a card type or subtype) the rule must check that the record's object or token is of that kind; a label counts only for a want of no kind, card or counter (drawing, gaining life). Made by being it: cards that are the thing (a land card for a land entering).

| Want                                                 | Cards that want it | Made by records or labels | Made by being it |      |
| ---------------------------------------------------- | ------------------ | ------------------------- | ---------------- | ---- |
| control · you · creature                             | 5327               | 3382                      | 18317            |      |
| control · you · creature [another]                   | 698                | 3382                      | 18317            |      |
| graveyard · you · card-in-graveyard(creature)        | 584                | 0                         | 18317            |      |
| hand · you · card-in-hand                            | 565                | 6314                      | 32913            |      |
| graveyard · you · card-in-graveyard                  | 525                | 1825                      | 32913            |      |
| control · you · land                                 | 469                | 484                       | 1225             |      |
| cast · you · spell                                   | 395                | 0                         | 31688            |      |
| control · you · artifact                             | 395                | 1270                      | 3739             |      |
| attack · you · creature                              | 289                | 43                        | 18317            |      |
| cast · you · spell(instant/sorcery)                  | 276                | 0                         | 7190             |      |
| cast · you · spell [not-type:creature]               | 264                | 0                         | 13386            |      |
| enters · you · land                                  | 219                | 476                       | 1225             |      |
| life · you                                           | 216                | 2487                      | 372              |      |
| control · you · permanent                            | 212                | 6544                      | 25732            |      |
| dies · any · creature                                | 181                | 1389                      | 0                |      |
| draw · you                                           | 170                | 6673                      | 0                |      |
| gain-life · you                                      | 167                | 2487                      | 372              |      |
| damage · you · creature                              | 158                | 0                         | 18317            |      |
| graveyard · you · card-in-graveyard(instant/sorcery) | 156                | 0                         | 7225             |      |
| enters · you · creature [another]                    | 139                | 3198                      | 18317            |      |
| library · you · card-in-library(creature)            | 133                | 0                         | 18317            |      |
| cast · you · spell(creature)                         | 121                | 0                         | 18302            |      |
| attack · you                                         | 115                | 126                       | 18317            |      |
| dies · you · creature                                | 114                | 1248                      | 0                |      |
| control · you · permanent(artifact/creature)         | 111                | 4233                      | 20764            |      |
| library · you · card-in-library                      | 105                | 0                         | 32913            |      |
| enters · you · creature                              | 96                 | 3198                      | 18317            |      |
| control · you · creature [subtype:Sliver]            | 93                 | 8                         | 172              |      |
| counters · you · energy                              | 92                 | 120                       | 0                |      |
| control · you · creature [type:artifact]             | 82                 | 338                       | 1292             |      |
| control · any · creature                             | 81                 | 3441                      | 18317            |      |
| counters · you                                       | 81                 | 4381                      | 0                |      |
| hand · you · card-in-hand(creature)                  | 77                 | 0                         | 18317            |      |
| cast · opponent · spell                              | 73                 | 0                         | 0                | none |
| control · you · land [subtype:Forest]                | 72                 | 47                        | 43               |      |
| cast · any · spell                                   | 71                 | 0                         | 31688            |      |
| graveyard · you · card-in-graveyard(land)            | 69                 | 0                         | 1225             |      |
| control · you · creature [token]                     | 68                 | 2490                      | 0                |      |
| library · you · card-in-library [not-type:land]      | 68                 | 0                         | 31688            |      |
| control · you · creature [supertype:legendary]       | 67                 | 5                         | 3694             |      |

## Against the old card needs reader

Cards without Un-sets, by whether `cardNeeds` finds a resource reference and whether this reader finds a want (leaving out events of the card itself, such as "when ~ enters", which the old reader does not record).

| Both | Old reader only | Wants only | Neither |
| ---- | --------------- | ---------- | ------- |
| 8426 | 888             | 9812       | 13787   |

## Precision and recall, read by hand

150 cards without Un-sets that have a read want and are in no gold set (seed `wants-precision-6160`, in the work list), each want judged against the card's text and the guideline by three blind reviewers, 50 cards each, who also listed the wants the reader missed. Recall is right wants over right and missed. The second reading is of the same 150 cards after the fixes, by three fresh reviewers whose packets also showed each card's type line and stats.

| Reading      | Wants judged | Right | Wrong | Unclear | Cards with a wrong want | Missed | Precision | Recall |
| ------------ | ------------ | ----- | ----- | ------- | ----------------------- | ------ | --------- | ------ |
| Before fixes | 219          | 197   | 16    | 6       | 15                      | 23     | 92.5%     | 89.5%  |
| After fixes  | 223          | 217   | 3     | 3       | 3                       | 13     | 98.6%     | 94.3%  |

- Wrong before the fixes: self (an event or target that takes in the card, "whenever you attack" on a creature; becoming blocked; a card cast from a graveyard; "a creature or Vehicle" on a noncreature artifact; a maker that needs a target the card cannot be), who on a trigger that punishes the player who set it off (Bonecrusher Giant), a damage replacement read as its recipient (Jaya, Venerated Firemage), a shield replacement (Living Conundrum), "+3/-3" read as a help, delve without what it spends, and a blocker's kind dropped (Ghost Hounds). Missed and now read: discover, imprint and cheats from your hand, energy paid by an effect, a search by name, your creatures returned.
- Left wrong after the fixes: Brain Gorgers' cast trigger, which an opponent's sacrifice turns into a counter; Savvy Trader, whose own ability lets you cast a spell from outside your hand but no maker rule says so. Nesting Wurm's search by name was read as a bonus and is now needed, fixed after the reading.
- Missed after the fixes: mostly sentences the effect layer leaves unread (Ajani's Aid, Venerated Teacher, Way of the Pyromancer, Donatello, Territorial Aetherkite), counts of kinds or of events this turn (Bribe Taker, Nevinyrral, Obsessive Pursuit, Geralf), a lord over spells (Hatchery Sliver), and a second target the effect layer does not record (Brass Squire).
- Unclear: who for a game-wide day and night change, whether giving an opponent a token is a harm (Skyclave Apparition), and whether a plain "becomes blocked" is the opponents' (now settled: yours).

## Precision, read by hand (earlier sample)

150 cards without Un-sets that have a read want (seed `wants-precision-5150`, drawn by an earlier version of the report), each want judged against the card's text and the guideline by three blind reviewers, 50 cards each. A gap (a want the guideline reads that is missing, or a piece left unread) is counted apart from a wrong want. The second reading is of the same 150 cards after the fixes, by the same reviewers.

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
