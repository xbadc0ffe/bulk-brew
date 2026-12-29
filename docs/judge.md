# The judge

How Bulk Brew decides whether one deck is better than another, and how the judge itself is tested. The blind panel (`docs/evaluation.md`) is graded by a rubric written in this project, so on its own it is the project checking itself. The judge is four parts that work in different ways and can disagree. Each must first pass an exam whose answers come from outside the project.

The pass marks below were fixed on 2026-12-29, before any part was built or examined. A mark is never lowered after a result has been seen. "Results so far" says where each part stands.

## The four parts

| Part       | What it does                                                                                     | Cannot see                                  |
| ---------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| A. Checks  | Exact mana odds, seeded goldfish hands, dead cards, missing answers. Each finding has a reason   | Whether the cards are good                  |
| B. Results | A model fitted to real draft games (17Lands), using only things true of any card, never its name | Themes and card combinations                |
| C. Games   | Forge's computer player plays the decks against each other. A private tool, outside this repo    | Control and combo played well               |
| D. Critics | Language models that attack a deck, pilot it, play against it, and pick between two decks        | What they get wrong the same way every time |

A part never uses another part's verdict or the builder's own strength score as its answer key.

## Outside answers

- **40 cards:** 17Lands draft decks. A pair is a deck that won 7 games and one that won 0 or 1, matched on set, rank, and player win rate, from players with 100 or more games. Even a perfect judge gets only about 70 to 75% of plain pairs right, because of luck. The player win rate includes the event being judged, so it is never used for players with fewer games.
- **Wide-gap pairs:** the quarter of those pairs that a card-by-card model, fitted to earlier events of the same set, is surest about. An easier first exam. That model is an examiner only; it is no part of the judge.
- **Every size:** a real deck against a damaged copy, with a third of its spells swapped for random cards of the same colors and mana value from a bulk box. The people who built the deck are the outside source.
- **100 cards:** win rates of 29 stock precons, from Playgroup.gg's published statistics (CC BY 4.0). A small set that covers mostly the best and the worst, so it can show a large failure, not fine skill.
- **60 and 20 cards:** no real results were found. Only the damaged copies speak there.

## Which data may be used for what

| Use                    | 17Lands sets                           |
| ---------------------- | -------------------------------------- |
| Design and fitting     | FDN, BLB, TDM, FIN, EOE, TLA, ECL, TMT |
| Choosing between ideas | SOS, MSH                               |
| Final exam, sealed     | HOB, FRA, TRK                          |

The sealed sets are read only by the tool that makes the exam, which prints counts and nothing else. Each part sits the final exam once. A part that fails needs new data for a second try, not a second look at the same pairs. Every look is listed under "Results so far". Star Trek (TRK) came out after the language models were trained, so its pairs also show whether the critics judge cards or remember them.

Precons and other real decks are split in half by a hash of the deck's id: one half to design with, one half sealed.

## Pass marks

| Part | Exam                                                                                 | Pass                             |
| ---- | ------------------------------------------------------------------------------------ | -------------------------------- |
| A    | Planted land, color, and legality flaws, 50 of each on real decks                    | 95% caught                       |
| A    | A quarter of the lands gone, or a quarter too many, at 60 and 100 (added 2026-12-29) | 95% caught                       |
| A    | Other planted flaws (payoff with no setup, the four best answers removed)            | 80% caught                       |
| A    | False alarms on 7-win draft decks and on precons, all checks together                | at most 5%                       |
| B    | Plain pairs from sets it was not fitted to                                           | lower 95% limit above 57%        |
| C    | 200 games: same seed, same game; games with no result                                | all; at most 2%                  |
| C    | 100 wide-gap pairs                                                                   | 65 right                         |
| D    | 100 wide-gap pairs                                                                   | 70 right                         |
| D    | 200 plain pairs                                                                      | 60% right, lower limit above 53% |
| D    | Same pick when the two decks swap places                                             | 85%                              |
| D    | Same grade for one deck on a second run                                              | 90%                              |
| BCD  | Real deck preferred to its damaged copy, 40 of each size                             | 80% at that size                 |
| BCD  | Rank correlation with the 29 precon win rates                                        | 0.37 (chance is ruled out there) |

- A pick that changes when the decks swap places counts as half right.
- A part is used only at the sizes where it passes. A part that misses its mark on real results may still explain, but never decides. A critic below 55% on plain pairs is dropped as evidence of strength.
- A single check in part A that cannot meet its mark is left out.
- The quarter-of-the-lands mark was added after three missing lands proved too few to see at 60 and 100, where real decks differ by more than that. It was written before that check was built, and does not replace the mark the first one missed.
- Language models see card names in half of the pairs and hidden names in the other half. If names help by 10 points or more, only hidden names are used.

## Auditing the judge

Run again whenever a model, prompt, or line of judge code changes:

- **Neighbor test:** the same deck beside a weak deck and beside a strong one. Its own grade may change in at most 10% of cases. Decks are therefore graded alone, never in a pair.
- **Mirror:** every pair is judged in both orders.
- **Clones:** a deck against itself with the cards listed in another order. The picks must split about evenly.
- **Expensive-card trap:** cheap spells swapped for costlier cards that look stronger. The judge must not be drawn to them.
- **Secret sabotage:** some builder changes put to the judge are made worse on purpose. Passing one is a failure of the judge.

## Deciding on a builder change

A change ships when at least two of B, C, and D favor the new build, none is significantly against it, and A finds no new flaw. "No worse" means the 95% interval for the new build's share of wins lies above 45%, which takes several hundred pairs, so it comes from the cheap parts. Where fewer than two of B, C, and D have passed at a size, the judge cannot approve a change there by itself; the report says so.

The builder is never tuned to the judge's score. Something tuned to a score learns to please it.

## Results so far

None yet. No part has sat an exam.
