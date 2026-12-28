# Eval baselines

This folder holds the current baseline only: one JSON from a full best-fit run, named `<date>-<commit>.json`. `npm run eval` prints per-size deltas against it and writes its own results to the gitignored `data/eval/`. When a builder or config change moves a metric on purpose, run `npm run eval -- --baseline`, which writes the new run here, commit it and delete the old file, then add a row to the history below. How to read the deltas: `docs/evaluation.md`.

## History

Overall averages from each earlier baseline, oldest first. The files themselves were removed in the 2026-11 tidy-up and are still at the `pre-audit` git tag.

Read down the table with care:

- The deck count changes when pools or sizes were added (100-card Commander decks arrive in the fifth row), so compare a row only with its neighbors.
- Score is the classic builder's deck score. Decks from the grow builder do not carry it, so the column ends when best fit moved to the grow builder.
- Unsupported counts cards whose needs the deck does not meet. It was added on 2026-11-17, and the card needs gate brought it to 0.
- Why each change was made, and what was tried and dropped, is in `docs/builder.md`.

| Date       | Change measured                                                     | Decks | Lands | Curve deviation | Roles below minimum | Synergy density | Filler | Strength | Score | Unsupported |
| ---------- | ------------------------------------------------------------------- | ----- | ----- | --------------- | ------------------- | --------------- | ------ | -------- | ----- | ----------- |
| 2026-11-03 | Add the deck evaluation harness                                     | 32    | 15.44 | 1.03            | 0.13                | 0.96            | 3.75   |          |       |             |
| 2026-11-04 | Score card strength and pick best fit by building                   | 32    | 15.03 | 0.94            | 0.13                | 0.88            | 3.97   | 5.48     | 73.1  |             |
| 2026-11-04 | Build decks of one to five colors                                   | 32    | 15.25 | 0.78            | 0.13                | 0.96            | 3.41   | 5.39     | 70.43 |             |
| 2026-11-04 | Add secondary styles, tribes, and four new styles                   | 32    | 15.19 | 0.69            | 0.13                | 0.99            | 3.41   | 5.37     | 71.14 |             |
| 2026-11-04 | Add Commander: 100-card singleton decks led by a commander          | 48    | 22.08 | 2.48            | 0.58                | 0.88            | 7.25   | 5.27     | 67.44 |             |
| 2026-11-04 | Keep themed decks on theme and make Finisher mean Commander finisher | 48    | 22.06 | 2.65            | 0.65                | 0.87            | 7.63   | 5.27     | 66.87 |             |
| 2026-11-04 | Fix review findings from the second cleanup round                   | 48    | 22.1  | 2.6             | 0.65                | 0.87            | 7.6    | 5.28     | 66.91 |             |
| 2026-11-04 | Fix review findings on the Curse change                             | 48    | 22.1  | 2.6             | 0.65                | 0.87            | 7.63   | 5.28     | 66.91 |             |
| 2026-11-05 | Let reference decks build from their own cards                      | 49    | 22.18 | 2.84            | 0.65                | 0.85            | 7.65   | 5.27     | 66.41 |             |
| 2026-11-05 | Add Commander plans: tribes, Tappers, and the commander's own style | 49    | 22.16 | 2.86            | 0.65                | 0.86            | 7.67   | 5.27     | 66.51 |             |
| 2026-11-05 | Shape decks like the reference decks at every size                  | 49    | 22.69 | 2.37            | 0.69                | 0.86            | 7.82   | 5.24     | 66.92 |             |
| 2026-11-05 | Pick the plan a pool leans to and build it like real decks          | 66    | 21.77 | 1.97            | 0.52                | 0.82            | 7.88   | 5.16     | 66.24 |             |
| 2026-11-05 | Choose cards by what they add to the plan                           | 66    | 21.91 | 2               | 0.52                | 0.69            | 7.42   | 5.19     | 63.19 |             |
| 2026-11-05 | Score decks by how close they sit to real decks of their plan       | 66    | 21.94 | 1.98            | 0.52                | 0.69            | 7.44   | 5.19     | 76.84 |             |
| 2026-11-17 | Same builder, run again with the unsupported count added            | 66    | 21.94 | 1.98            | 0.52                | 0.69            | 7.44   | 5.19     | 76.84 | 1.18        |
| 2026-11-17 | Build every style the scan plans, on thin pools too                 | 64    | 21.41 | 1.45            | 0.38                | 0.42            | 8.2    | 5.59     | 81.75 | 0.13        |
| 2026-11-17 | Feed below a role minimum only at 20, and hold a would-be commander | 64    | 21.45 | 1.33            | 0.36                | 0.29            | 7.7    | 5.79     |       | 0           |
| 2026-11-19 | One-color utility lands, and the bulk baseline on the 2026-11-16 pack | 64    | 21.45 | 1.33            | 0.36                | 0.29            | 7.75   | 5.79     |       | 0           |
| 2026-12-18 | Counter tags renamed by the 2026-12-14 pack, and the bulk baseline on it | 64    | 21.45 | 1.33            | 0.36                | 0.3             | 7.81   | 5.79     |       | 0           |
| 2026-12-18 | Granted quotes read as riders, the other reader fixes, and fetch lands | 64    | 21.45 | 1.33            | 0.36                | 0.3             | 7.8    | 5.79     |       | 0           |
| 2026-12-21 | Card advantage and ramp read the labeller's labels (2026-12-21 pack) | 64    | 21.44 | 1.31            | 0.39                | 0.3             | 8.58   | 5.79     |       | 0           |
| 2026-12-22 | Card advantage quotas on labels, and card flow for cantrips and looters | 64    | 21.48 | 1.23            | 0.38                | 0.3             | 8.11   | 5.79     |       | 0           |
| 2026-12-22 | Label fixes for removal, steals, and land untaps; connive, learn, and the monarch counted | 64    | 21.48 | 1.23            | 0.33                | 0.3             | 8.03   | 5.78     |       | 0           |
| 2026-12-22 | Removal, sweeper, and cheap interaction read the labeller's labels  | 64    | 21.41 | 1.2             | 0.42                | 0.3             | 9.27   | 5.77     |       | 0           |
| 2026-12-22 | Label fixes, and card flow reads the labeller's labels              | 64    | 21.41 | 1.2             | 0.42                | 0.3             | 8.64   | 5.79     |       | 0           |
| 2026-12-22 | Card strength effects read the labeller's labels | 64    | 21.42 | 1.31            | 0.42                | 0.32            | 8.33   | 5.74     |       | 0           |
| 2026-12-22 | Label fixes, and more strength effects read labels | 64 | 21.45 | 1.3 | 0.42 | 0.32 | 8.27 | 5.72 | | 0 |
| 2026-12-22 | Card needs of the families that passed the card check read wants and labels | 64 | 21.45 | 1.27 | 0.42 | 0.32 | 8.28 | 5.72 | | 0 |
| 2026-12-22 | Read more wants, token facts, and sentence shapes in the labeller | 64 | 21.48 | 1.27 | 0.42 | 0.32 | 8.31 | 5.72 | | 0 |
| 2026-12-22 | Ordinary play is no card need, a lord counts its own kind, and a label under a granted condition earns no role | 64 | 21.44 | 1.25 | 0.42 | 0.32 | 8.38 | 5.7 | | 0 |
| 2026-12-22 | Base-setting weaken Auras are removal, a card's own kind meets its count, deaths counted this turn are ordinary, and anthem reads tags | 64 | 21.42 | 1.2 | 0.42 | 0.31 | 8.34 | 5.71 | | 0 |
| 2026-12-22 | The land count's cheap mana sources read labels | 64 | 21.52 | 1.33 | 0.42 | 0.31 | 8.27 | 5.71 | | 0 |
| 2026-12-22 | Theme jobs that passed the card check and the panel read the labeller's reading | 64 | 21.53 | 1.25 | 0.42 | 0.31 | 8.28 | 5.71 | | 0 |
| 2026-12-22 | The labeller reads gates, way outs, and more sentence shapes | 64 | 21.56 | 1.2 | 0.42 | 0.31 | 8.3 | 5.71 | | 0 |
| 2026-12-22 | Tokens, Aristocrats, Burn, Landfall, and +1/+1 counters jobs back on tags after the themed panel | 64 | 21.58 | 1.23 | 0.42 | 0.31 | 8.27 | 5.7 | | 0 |
| 2026-12-22 | A creature dying needs deaths again, a death that only scales is a soft need, and a maker that only adds to others' tokens does not meet its count | 64 | 21.59 | 1.22 | 0.42 | 0.31 | 8.23 | 5.71 | | 0 |
| 2026-12-22 | Counterspell and repeatable card advantage read labels, after a fresh card check of every item | 64 | 21.56 | 1.3 | 0.42 | 0.3 | 8.36 | 5.69 | | 0 |
| 2026-12-23 | The labeller reads at grammar 10, with sweepers, exchanges of control, and drawbacks fixed after its panel | 64 | 21.56 | 1.3 | 0.42 | 0.3 | 8.41 | 5.68 | | 0 |
| 2026-12-23 | Aristocrats and Voltron jobs read the reading at grammar 10 after the third themed panel | 64 | 21.56 | 1.3 | 0.42 | 0.3 | 8.31 | 5.68 | | 0 |
| 2026-12-23 | The labeller reads at grammar 11: from-among puts and casts, exchanges you give a permanent in, and the attacked player | 64 | 21.56 | 1.3 | 0.42 | 0.3 | 8.25 | 5.68 | | 0 |
| 2026-12-28 | Strength prices what an effect costs to use, and a card's value its lands | 64 | 21.59 | 1.2 | 0.42 | 0.32 | 8.48 | 5.6 | | 0 |
| 2026-12-28 | Best fit takes Aggro at 60 and 40 only on a lead past the picker's noise | 64 | 21.64 | 1.2 | 0.42 | 0.31 | 8.55 | 5.59 | | 0 |
| 2026-12-28 | Commander decks built toward what the commander asks for | 64 | 21.64 | 1.2 | 0.42 | 0.31 | 8.58 | 5.59 | | 0 |
| 2026-12-28 | A missing color priced as a delay | 64 | 21.67 | 1.2 | 0.42 | 0.31 | 8.61 | 5.59 | | 0 |

The last row is the current baseline, `2026-12-28-016c588.json`.
