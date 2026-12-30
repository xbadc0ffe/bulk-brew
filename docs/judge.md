# The judge

How Bulk Brew decides whether one deck is better than another, and how the judge itself is tested. The blind panel (`docs/evaluation.md`) is graded by a rubric written in this project, so on its own it is the project checking itself. The judge is four parts that work in different ways and can disagree. Each must first pass an exam whose answers come from outside the project.

The pass marks below were fixed on 2026-12-29, before any part was built or examined. A mark is never lowered after a result has been seen. "Results so far" says where each part stands.

## The four parts

| Part       | What it does                                                                                     | Cannot see                                  |
| ---------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| A. Checks  | Exact mana odds, seeded goldfish hands, dead cards, missing answers. Each finding has a reason   | Whether the cards are good                  |
| B. Results | A model fitted to real draft games (17Lands), using only things true of any card, never its name | Themes and card combinations                |
| C. Games   | Forge's computer player plays the decks against each other. A private tool, outside this repo    | Control and combo played well               |
| D. Critics | A language model says which of two decks wins more games, asked in both orders                   | What they get wrong the same way every time |

A part never uses another part's verdict or the builder's own strength score as its answer key.

## Outside answers

- **40 cards:** 17Lands draft decks. A pair is a deck that won 7 games and one that won 0 or 1, matched on set, rank, and player win rate, from players with 100 or more games. Even a perfect judge gets only about 70 to 75% of plain pairs right, because of luck. The player win rate includes the event being judged, so it is never used for players with fewer games.
- **Wide-gap pairs:** the quarter of those pairs that a card-by-card model, fitted to earlier events of the same set, is surest about. An easier first exam. That model is an examiner only; it is no part of the judge.
- **Every size:** a real deck against a damaged copy, with a third of its spells swapped for random cards of the same colors and mana value from a bulk box. The people who built the deck are the outside source.
- **Winning decks, rebuilt worse (60 and 40):** added 2026-12-29, after the damaged copies turned out to have a doubtful answer at these sizes. Many official 60 and 40-card decks are old starter products, and a random modern common can be an upgrade there. So the real decks here are ones that won or were built to: at 40, draft decks with 7 wins, their swapped cards drawn from the same set; at 60, World Championship, Pro Tour, Event, and Challenger decks. The same share is swapped, by the same rules, and the same mark applies. Results on the first version stay listed.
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
| BCD  | Real deck preferred to its damaged copy, 40 of each size, at 100 and 20              | 80% at that size                 |
| BCD  | Winning deck preferred to its worse rebuild, 40 of each size, at 60 and 40           | 80% at that size                 |
| BCD  | Rank correlation with the 29 precon win rates                                        | 0.37 (chance is ruled out there) |

- For the precons, a part that compares two decks meets each of the 29 with six others drawn by a seed (`judge:precon-round`), and the picks are turned into one strength a deck.
- A pick that changes when the decks swap places counts as half right.
- **What the games do not judge** (added 2026-12-29, after the practice exams and before the sealed one): Forge's computer player almost never casts the cards Forge marks as too hard for it. A pair in which such cards are more than an eighth of either deck's spells, or which holds a card Forge cannot load, is not judged by part C, in an exam or on a builder change. Its mark then counts the pairs it does judge, which must be at least two thirds of them at that size; the result over all pairs is listed beside it. The precon exam leaves nothing out, and a pair Forge cannot play counts as a tie there.
- Every pair of a sealed exam gets 60 games.
- A part is used only at the sizes where it passes. A part that misses its mark on real results may still explain, but never decides. A critic below 55% on plain pairs is dropped as evidence of strength.
- A single check in part A that cannot meet its mark is left out.
- The quarter-of-the-lands mark was added after three missing lands proved too few to see at 60 and 100, where real decks differ by more than that. It was written before that check was built, and does not replace the mark the first one missed.
- Language models see card names in half of the pairs and hidden names in the other half. If names help by 10 points or more, only hidden names are used.

## Auditing the judge

Run again whenever a model, prompt, or line of judge code changes:

- **No grades:** a deck is never called good or decent by itself. The panel's "decent" depended on the deck beside it, and grading one deck against a fixed shelf was tried and failed.
- **Mirror:** every pair is judged in both orders.
- **Clones:** a deck against itself with the cards listed in another order. The picks must split about evenly.
- **Expensive-card trap:** cheap spells swapped for costlier cards that look stronger. The judge must not be drawn to them.
- **Secret sabotage:** some builder changes put to the judge are made worse on purpose. Passing one is a failure of the judge.

## Deciding on a builder change

A change ships when at least two of B, C, and D favor the new build, none is significantly against it, and A finds no new flaw. "No worse" means the 95% interval for the new build's share of wins lies above 45%, which takes several hundred pairs, so it comes from the cheap parts. Where fewer than two of B, C, and D have passed at a size, the judge cannot approve a change there by itself; the report says so.

### At 100 cards

The owner decided two things on 2026-12-30, after the exams: a Commander deck follows its commander's plan where the pool supports it, because such a deck is more fun to play, even if it wins no more; and the games may decide alone at 100, with the critics only checking that the plan is there. This is looser than the rule above, which asks for two parts.

A Commander change ships when all of these hold on new plain pools that nobody looked at while building, over at least 48 requests where the decks differ, 100 games each:

- **Games:** the new build is no worse than the shipped one, so the 95% interval of its share of wins, drawn over pairs, lies above 45%.
- **Critics:** they pick the new build more often than not, asked in both orders, with the lower 95% limit above 50%. This shows the plan, not strength.
- **Checks:** no more decks with a finding than the shipped build has.
- **Sabotage:** the same build with its plan cards swapped for the weakest ones the pool has must fail the games line. If it passes, the games could not have seen a loss, and the approval does not count.
- `npm run eval` has no new failure, and decks at 60, 40, and 20 do not change.

The share of requests that get a plan is reported beside it. A commander whose plan the pool cannot fill well keeps the plain deck.

The builder is never tuned to the judge's score. Something tuned to a score learns to please it.

## Results so far

Each final exam is sat once, and every sitting is listed here.

### A. Checks

The app shows the findings of the checks in use on every finished deck, as reasons without a grade (`docs/DESIGN_BRIEF.md`, Deck view). `config/judge.json` lists the sizes of each check, so a check that is off at a size shows nowhere there.

Share of planted flaws caught on the sealed half (sat 2026-12-29, the setup check before its rule for sound creatures). A dash means the check missed its mark at that size and is not used there.

| Flaw                        | 100  | 60   | 40   | 20   |
| --------------------------- | ---- | ---- | ---- | ---- |
| Three lands gone            | -    | -    | 97%  | 100% |
| Three lands too many        | -    | -    | 97%  | 100% |
| A quarter of the lands gone | 100% | 96%  |      |      |
| A quarter more lands        | 99%  | -    |      |      |
| Two off-color cards         | 100% | 97%  | 98%  | -    |
| An illegal card             | 100% | 100% | 100% | 100% |
| A payoff with no setup      | -    | 83%  | 83%  | 87%  |
| The four best answers gone  | -    | -    | -    | -    |

False alarms: 3.9% on 7-win draft decks, 3.8% on precons. The two land rows of a quarter were a second sitting on the same decks, for a flaw not planted before. No check counts answers: real decks differ too much in how many they run. At 40 the land check mostly says that real draft decks run 16 or 17 lands, so a sound deck with 14 lands and very cheap spells would be flagged.

**The setup check** names a card whose needs the deck does not meet, unless the card is a sound play alone. Sound means a creature with at least 2 power whose power plus toughness, with its always-on keywords priced in the same points, is at least 0.15 above what a plain creature gives for the mana (0.9 + 1.55 a mana). The line and the prices are fitted to the 903 printed creatures whose text is only such keywords (`npm run judge:checks -- --fit`), so they come from the cards, not from decks or from the builder's strength score. A card that is hurt or held back while its need is not met ("can't attack unless you control a Knight") is named however big it is. A need the reader could not place in its sentence is no ground for a finding.

**Second sitting of the setup check (2026-12-30).** The rule and this draw were written down before it was sat. The marks are the ones above: 80% of the planted payoffs caught at each of 60, 40, and 20, and at most 5% false alarms on 7-win draft decks and on precons, all checks together. The check is off at a size where it misses. The decks come from the sealed half (`npm run judge:checks -- --half sealed --new --flaw payoff`), and none is a deck a flaw was planted in before, by id or by list:

- 142 decks at 60 and 100 at 20: every precon past the 150 used before, less those held twice or read in the known deck test. Their untouched lists were already counted once, in the first false alarm row.
- 523 at 40: 23 precons, and the first 500 of 12,370 draft decks with 7 wins from seven sets the checks never read (FIN, EOE, TLA, ECL, TMT, SOS, MSH).
- None at 100: all 96 were used, and the check is off there.
- A payoff is planted in the first 150 of a size, or in all there are. The list of payoffs is the one used before.

| Second sitting                     | 60           | 40           | 20           |
| ---------------------------------- | ------------ | ------------ | ------------ |
| A payoff with no setup, caught     | 84.5% of 142 | 85.3% of 150 | 88.0% of 100 |
| False alarms, 7-win drafts, all    |              | 5.0% of 500  |              |
| False alarms, precons, all         | 3.5% of 142  | 0 of 23      | 2.0% of 100  |
| False alarms, the setup check only | 0 of 142     | 1.7% of 523  | 0 of 100     |

It passed at all three sizes, so the check stays on there. The draft decks stand exactly at the 5% limit (25 of 500; precons together 2.6% of 265), mostly from the color check (3.0%). The planted payoffs are the same cards in both sittings and on the design half, so this shows that the check holds on new decks, not on payoffs it never met.

### B. Results model

| Exam (sat 2026-12-29)                             | Right                | Mark        |
| ------------------------------------------------- | -------------------- | ----------- |
| 4,768 plain pairs, sealed sets                    | 60.5% (59.1 to 61.8) | passed      |
| Damaged copies at 100                             | 92.5%                | passed      |
| Damaged copies at 60, 40, 20                      | 60%, 40%, 65%        | missed      |
| 29 precon win rates                               | 0.20                 | missed 0.37 |
| Winning decks rebuilt worse, 60 (33 pairs) and 40 | 63.6% and 47.5%      | missed      |

So it has passed at no size in full: it may explain a deck, and never decides. On 500 further rebuilt pairs from the choosing sets it gets 63.8% at 40. A card model fitted to the very set being judged gets 82.6% there, so the 80% mark at 40 is close to the best anyone can do; it stands, and a miss by a few points should be read with that in mind. On the same sealed pairs the builder's strength score gets 57.5%, and it does better than the model on the precons (0.55) and on the damaged copies (76%); it cannot be a judge, since the builder picks cards by it. The model gives rarity no weight: with it, results improve by three points, but the model then prefers decks whose cheap spells were swapped for random expensive rares.

### C. Games

Final sat 2026-12-29, 60 games a pair. The practice column is the same kind of exam on the design data.

| Exam                            | Right                           | Practice | Mark        |
| ------------------------------- | ------------------------------- | -------- | ----------- |
| 100 wide-gap pairs, 40          | 63% (53 to 72)                  | 73.5%    | missed 65   |
| Winning decks rebuilt worse, 60 | 87% of 27 judged, 86% of all 33 | 93%      | passed      |
| Winning decks rebuilt worse, 40 | 72.5% of 40                     | 79%      | missed 80   |
| Damaged copies at 100           | 89.5% of 38 judged, 89% of 40   | 89%      | passed      |
| Damaged copies at 20            | 66% of 37 judged                | 64%      | missed 80   |
| 29 precon win rates             | 0.45                            |          | passed 0.37 |
| Same seed, same game; no result | 682 of 682; under 1%            |          | passed      |

So the games are used at 100 and 60, and not at 40 or 20. They are the only part that has passed on real Commander results. That exam is small: 29 decks, two players a game, where the win rates come from tables of four. The games also favor what a simple computer player does well, which is attacking with creatures.

**Does a plan win games?** The practice sets that the critics judged below, played out. These are shares of games, with intervals over pairs. The first two rows are real decks against a copy with that share of the spells swapped for equally popular cards that ignore the plan. The others start from 16 or 17 of the builder's own decks.

| Commander                                                     | Games won            | Critics |
| ------------------------------------------------------------- | -------------------- | ------- |
| Real deck against its copy 15% off plan                       | 49.3% (46.5 to 52.1) | 93%     |
| Real deck against its copy 33% off plan                       | 54.5% (51.7 to 57.3) | 95%     |
| Ten plan cards swapped in, against the untouched deck         | 49.1% (45.6 to 52.2) | 88%     |
| Ten strong loose cards swapped in, against the untouched deck | 45.2% (40.8 to 49.9) | 32%     |
| Ten plan cards against ten strong loose cards                 | 51.7% (48.7 to 54.6) | 100%    |
| The builder's theme deck against its best fit                 | 47.0% (41.3 to 53.0) | 72%     |
| The builder's theme deck against the real deck                | 44.7% (39.1 to 50.6) | 0%      |

The critics see a plan and reward it; the games barely do. Losing a third of a plan costs about 4.5 points in 100, and moving ten cards toward one gains nothing that shows. Two readings fit: the critics reward a look that does not win, or Forge's computer player cannot use a plan as a person would. Nothing here tells them apart, so a plan is not shown to win games.

**The builder's decks against real ones.** The 96 pairs of the known deck test (`docs/evaluation.md`), built on 26.0.117, 100 games each: the builder's best fit against the real deck hidden in the same pool.

| Size | Ours won             | Real decks         | The games passed here |
| ---- | -------------------- | ------------------ | --------------------- |
| 100  | 47.4% (43.8 to 51.0) | precons            | yes                   |
| 60   | 59.5% (52.6 to 65.9) | precons of any age | yes                   |
| 40   | 42.4% (34.4 to 50.4) | 7-win draft decks  | no                    |
| 20   | 53.1% (42.2 to 63.8) | Jumpstart packets  | no                    |

Blind judges had picked the real deck in all 24 pairs at 100 (on builds up to 26.0.113). In games the builder's Commander decks are at most a little behind: a precon beats a copy of itself with a third of its spells swapped for bulk 63% of the time, and beats ours 53%. Real decks hold more cards the computer player never casts, but where the two sides are about even in them the result is the same at 100 (46.8%) and closer at 60 (56.3%). A pool that hides a real deck flatters the builder, so on plain bulk the gap is wider by an unknown amount.

**The commander's plan, final test (2026-12-30).** The first change judged by the rule for 100 cards, on 84 new plain pools (`cpf1`), four commanders each, against 26.0.119. The new build gave 102 of 336 requests (30%) a deck that follows its commander's plan; the other 234 kept their deck card for card.

| Line                                | Result                                               | Mark                |        |
| ----------------------------------- | ---------------------------------------------------- | ------------------- | ------ |
| Games, 87 of 102 pairs judged       | 48.2% (46.5 to 50.0)                                 | above 45%           | passed |
| Critics, 102 pairs in both orders   | 60.3% (50.6 to 69.2)                                 | above 50%           | passed |
| Checks                              | no deck with a finding on either side                | no more than before | passed |
| Sabotage, 81 of 102 pairs judged    | 36.5% (34.6 to 38.3)                                 | must miss 45%       | missed |
| `npm run eval`, and the other sizes | no new failure; 504 decks at 60, 40, and 20 the same | the same            | passed |

So a plan is no gain in games: it more likely costs a point or two in 100 than nothing. The cost sits in Spellslinger, 46 of the 87 judged pairs, at 46.3% (43.8 to 48.9); the other 41 pairs come out even, at 50.4%. Forge's computer player may be poor at a spell deck, or the plan may give up too many creatures for it; the games cannot say which. The critics passed by under one point. Requests from one pool are not fully independent; drawn over the 57 pools instead of the pairs, the games' interval is the same to a tenth or two (46.4 to 50.1).

### What may decide

| Size | Parts that passed there                   | Can the judge approve a change alone?     |
| ---- | ----------------------------------------- | ----------------------------------------- |
| 100  | C. Critics passed only the damaged copies | No: one part. The games can still veto it |
| 60   | C and D, on the rebuilt decks alone       | Yes, with no real results behind it       |
| 40   | None in full. D passed the plain pairs    | No                                        |
| 20   | D, on the damaged copies alone            | No                                        |

### D. Critics

Final sat 2026-12-29, every pair in both orders, with one plain question ("which deck wins more games?") at the lowest effort. Six other prompts, stronger effort, and findings from separate critics who attacked, piloted, or opposed the deck gained nothing on practice pairs, and were removed; so were grades.

| Exam                                | Right                    | Mark                   |
| ----------------------------------- | ------------------------ | ---------------------- |
| 200 plain pairs                     | 61.0% (54.1 to 67.5)     | passed                 |
| 100 wide-gap pairs                  | 66.5%                    | missed 70              |
| Same pick when swapped, plain, wide | 81%, 83%                 | missed 85%             |
| Winning decks rebuilt worse, 60, 40 | 98.5% of 33, 66.3% of 40 | passed, missed         |
| Damaged copies at 100 and 20        | 100%, 94%                | passed                 |
| 29 precon win rates                 | 0.17                     | missed 0.37            |
| Same grade on a second run          | 87%                      | missed, grades dropped |

Star Trek pairs, from after the models' training, go as well as the others, and hidden names change nothing, so the picks do not come from memory.

**What they can see.** Two practice sets show where the critics are strong. They are no exam, since the harm is ours by construction.

| Commander, one real deck and its copy with                  | Critics  | Builder's strength score |
| ----------------------------------------------------------- | -------- | ------------------------ |
| 5% of the spells swapped for random bulk                    | 40 of 40 | 95% (all three shares)   |
| 15% swapped for equally popular cards that ignore the plan  | 37 of 40 | 49% (both shares)        |
| 33% the same way                                            | 38 of 40 |                          |
| 15% the same way, decks released after the models' training | 40 of 40 | 60%                      |

So they see a lost plan that the strength score cannot, and they tell two versions of one deck apart. They cannot rank different good decks by how often they win. That a plan wins games is not shown by this; the games are for that.

A single deck cannot be graded: the 7-win deck got the higher grade in 21 of 40 pairs, a coin toss. So nothing here says whether a deck is "decent".
