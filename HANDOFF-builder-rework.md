# Builder rework: handoff for a fresh session

Written 2026-12-28 on the Mac by the session that built the card labeller, moved the builder's consumers onto it, and measured the card score. You start with no memory of it: this file and the repository are what you have. Delete this file when its work is done and everything in it has a home.

## What this session is for

Make the app build stronger decks by reworking the deck builder. This is an open-ended task and you may run for a long time on it: diagnose, fix the largest cause, judge it, merge it, and go on to the next cause. There is no fixed end. Stop when the remaining causes are small or need the owner, and report then.

The headroom is known. In every calibration run, blind judges preferred real, human-built decks to the builder's decks about 15 times in 18. "Done" for any one step is a fix whose deck panel does not go against it; progress overall is that real decks win less often against ours on fresh pools.

## Read first, in this order

1. `CLAUDE.md`: binding. Its rules on agents, git, docs and versions apply to every step.
2. `docs/todo.md`, section "Builder defects": the first three items are this work, the owner's test method, and the order of work. Read them in full. Then the rest of that section and "Measurement gaps".
3. `docs/builder.md`: how the builder works, every recorded panel, and "Tried and dropped". Read the panel records closely; they name the causes found so far.
4. `docs/evaluation.md`, in full: `npm run eval`, the reference corpus (`corpus:eval`), the blind pair panel, plain and themed calibration, ship rules, card and deck diagnostics.
5. `SPEC.md`: "Deckbuilding rules" and "Status".
6. `git log --oneline -20`: check what landed before assuming anything below.

## Where things stand

- Main is at 26.0.109 (`4a0fb43`), pushed, CI and the deploy green. No worktrees, branches or stashes are left over. Nothing is uncommitted except this handoff's own commit.
- The labeller is built and in maintenance. Reading versions: grammar 11, labels 9, wants 6. The same builder on the pack with the reading beat the pack without it 47 to 13 on best fit (26.0.105). Roles, quotas, most strength effects, tribe, death and draw needs, mana-source land rules and six theme jobs read it; the rest read tags, each with its candidate and reason on the pages `eval/*-on-labels.md`.
- The card score is a measurement tool only (`packages/core/src/card-score.ts`, `npm run score:compare`). No builder reads it. A builder switch that ranked within-slot choices by it lost its panel 21 to 39 and was removed.
- The eval baseline is `eval/results/2026-12-23-6d4668d.json`.
- The weekly pack job (`.github/workflows/data-refresh.yml`) publishes the pack with the reading. On 2026-12-28 the latest data release was still `data-2026-12-21`, which has no reading. Check whether a newer release exists; until one does, the live site builds from tags only.
- Lost: the judged panel packets, keys and judges' written reasons from earlier panels lived in gitignored `data/review/` folders of agent worktrees that were removed. Only the summaries in `docs/builder.md` survive. The main checkout's `data/review/` holds card-check data only. A diagnosis from judges' reasons therefore needs a fresh judged run.
- `eval/score-winrates.json` in the main checkout is gitignored and unpublished. Never commit it; the owner has not approved the `ATTRIBUTION.md` wording that would go with it.
- Local packs in `data/packs/` and `apps/web/public/data/` are labelled with the current labeller (`npm run labels:apply`).

## The owner's decisions

Settled; do not reopen. The lasting ones live in `docs/todo.md` ("Builder defects", first three items) and `SPEC.md`.

- 2026-12-28: the builder is next. Labeller fixes happen only when a builder or theme change needs that reading. The card score stays parked, and comes back only if the diagnosis shows the builder loses on picks between similar cards within a slot.
- 2026-12-28, the test method, in the owner's words: "we should give it big pools of random cards and check what it builds, keep a known good deck in the random set of cards so we can compare if we build that deck. If we do not build the known good deck, it does not mean our deck is bad, it coudl be better too, or equal."
- 2026-12-28: "it can run for a long time working on this, it is an open ended task."
- 2026-12-21: the card score is "a utility for the deck builder to pick between multiple similar cards that fits what it is already trying to build", never a way to "go find the highest scoring cards and use just them".
- Standing: no TestFlight upload unless asked; ask before changing the data pack schema, a config file format, `ATTRIBUTION.md` or `LICENSE`; ask before adding a dependency.

## The plan

1. **Build the owner's test.** `npm run corpus:eval` already hides each real deck (official precons, Arena draft decks with records) in about 3,000 random bulk cards, builds at the deck's size, and reports recall and profile distance. Extend it into the owner's method: for a held-out sample of pools, pair the builder's deck with the hidden known deck and have blind judges pick, with the pair panel's rubric and packets. Overlap alone is not the verdict: a low-recall build can be better, equal or worse. Report three numbers per size: recall, how often judges prefer ours, and how often ours is a decent deck. Update the corpus section of `docs/evaluation.md`, which today says no judge reads corpus builds. Keep the train and test split.
2. **Diagnose before changing anything.** Run that test on fresh pools at 100, 60, 40 and 20 and group the judges' reasons for every pair the known deck wins: mana and curve, removal count, dead or uncastable cards, theme payoffs missing, wrong style picked, weak card in a slot where a stronger similar one sat in the pool, lands. Rank causes by pairs lost. Confirm each top cause by rebuilding with the suspect rule changed and seeing the deck move. Save the judged data somewhere that survives a worktree removal (the main checkout's gitignored `data/review/`), and put the ranked causes in `docs/todo.md`.
3. **Fix the largest cause by principle**, in config where it is a number and in `packages/core` where it is logic. Find every path that shares the behaviour. Then `npm run eval` against the baseline, `corpus:eval` train then test, and a blind pair panel of the change against main on fresh pools. Merge only if the panel does not go against it; take a new eval baseline; record the panel in `docs/builder.md`.
4. **Repeat step 3** for the next cause, re-running the diagnosis when the ranking is stale.
5. **Known suspects to weigh in the diagnosis**, each with its evidence in `docs/todo.md`: 20-card decks (never calibrated; calibrate that size first, about 18 requests); themed decks at 40 cards short on payoffs; uncastable expensive cards without ramp; strength for looters and token bodies; Plan rewards priced on pool supply; the Aristocrats theme move, which leaned against on plain decks.
6. **If the diagnosis points at within-slot picks**, and only then, take the card score up again at role picks, after it reads conditions against the deck. Its state is in `docs/todo.md`, item "Card score on the reading".

## What not to do

- Do not merge a builder or reading change on card-level checks alone. One reading pass did, and then lost its deck panel 19 to 41. The deck panel is the gate; the card check is a first filter.
- Do not tune a number until a symptom stops. Root cause first.
- Do not treat a low recall of the known deck as a failure by itself, or a high one as success.
- Do not run open-ended labeller passes. Fix a misread only when a builder change needs it, and judge it at deck level like any other change.
- Do not delete judged panel data with a worktree before its findings are recorded.
- Do not read `data/review/labels/gold-misses-held-out.md`, `gold-misses-final.md`, or files under `eval/labels/held-out/` and `eval/labels/final/`.
- Do not reuse a pool prefix or batch name; the tables in `docs/evaluation.md` list the used ones.

## How to verify and record

- Gate: `npm run check` before every commit. Every push to main deploys the web app, so push only commits that pass it. After each push, check the GitHub runs; `gh` is not logged in on the Mac, but the public API at `api.github.com/repos/<owner>/<repo>/actions/runs` shows them.
- On 2026-12-28 the local gate failed once and passed unchanged on the next run and on CI; the log was not kept, so the cause is unknown. If it fails again without a cause, keep the log and find the flaky test before pushing.
- After a builder or config change: `npm run eval` and the per-size deltas against the baseline in `eval/results/`; `npm run config:check`.
- Panels: calibrate once on fresh pools (`review:calibrate` with `--check`, and `--themed` for themed requests), then reuse that calibration for the panels of the same period. A calibrated panel costs 300 to 400 judge calls, and the weekly usage limit was reached once by running about ten in two days. Sample pairs from requests whose decks differ.
- Machine limits: the Mac ran out of memory once when panels and a large download ran together. One heavy node process at a time, judge waves of at most 6.
- Agents: Opus agents do the work in their own worktrees; the main session briefs, reviews, merges, then removes the worktree and branch. Agent briefs must forbid `git add -A` and `git -C`, and must name the files other agents own.
- Docs per step: `docs/builder.md` (how it works now, panel records), `docs/evaluation.md` (method, pool and batch tables), `docs/todo.md` (finished items removed, new findings added), `SPEC.md` when a decision changes. Version: bump the minor in the root `package.json`, `apps/web/package.json`, `packages/ui/package.json` and `package-lock.json` with each merged change.
- A commit and a push per verified step.

## Questions for the owner

1. Should `eval/score-winrates.json` (per-card win rates computed from 17Lands public data, used only by a developer script) be committed to the public repo together with a sentence in `ATTRIBUTION.md` saying so? The earlier session proposed wording and got no answer. Nothing in the builder rework depends on it.
