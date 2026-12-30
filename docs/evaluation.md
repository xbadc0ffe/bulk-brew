# Evaluation

How to measure a builder change. How the builder works, and why, is in `docs/builder.md`. Every command here runs offline and gives the same output for the same input. Working data lives in the gitignored `data/review/` and `data/corpus/`; scratch files go in `data/review/scratch/`, never in `packages/*/src`.

## What to run when

| Change                                        | Run                                              | Decides                                          |
| --------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ |
| Any builder or config change                  | `npm run eval`                                   | regressions; a new baseline when a metric moves  |
| Tuning a number against real decks            | `npm run corpus:eval`, train then test           | whether it fits real decks, not just the corpus  |
| A builder change that moves decks players see | the blind panel on new held-out pools            | whether it ships                                 |
| How far the builder is from real decks        | `npm run review:known`                           | where to look next, never whether a change ships |
| Beside the panel                              | `npm run review:check`, `npm run review:agree`   | sanity gates, never a decent rate                |
| A change to the rubric, packets, or judges    | `npm run review:calibrate`, plain and `--themed` | whether the panel can be trusted                 |
| A change to the labeller or its config        | `npm run labels:diff`, the labeller's checks     | which cards moved; coverage, precision           |
| Moving a role from tags to labels             | `npm run roles:compare`, then eval and panel     | whether the role reads labels                    |
| Moving a display tag from tags to labels      | `npm run display-tags:compare`, then eval        | whether the tag reads labels                     |
| Moving a strength effect from tags to labels  | `npm run strength:compare`, then eval and panel  | whether the effect reads labels                  |
| Moving card needs from text to the reading    | `npm run needs:compare`, then eval and panel     | whether a family's needs or supply move          |
| A change to the card score on the reading     | `npm run score:compare`                          | whether it ranks similar cards better            |
| Moving a land rule from tags to labels        | `npm run lands:compare`, eval, held-out mana     | whether the rule reads labels                    |
| Moving a theme job from tags to labels        | `npm run themes:compare`, then eval and panel    | whether a style's setup or payoff reads labels   |

## Principles

- Judge with a yardstick that does not share the builder's definitions; a score and a check built on the same definitions agree and say nothing. Theme counts from the rules are never evidence that a builder is better; the panel is.
- Report paired counts on the same requests, not only averages.
- Plain bulk with nothing hidden in it is the real task. A pool that hides a real deck rewards recovering that deck.
- Keep answer keys outside every folder a judge reads.
- Never let one number decide. Every number in a write-up names the command and output file behind it, and is rerun before it is trusted.
- Real decks are evidence, not targets. Precons are a floor, not a ceiling. Never tune to the owner's own lists.
- A median of real decks counted with our own classifier is a scale check, not proof.

## npm run eval

```sh
npm run eval                      # best fit for every pool, size, and color the scan allows, plus two commanders per pool
npm run eval -- --baseline        # the same run, written into eval/results as a new baseline
npm run eval -- --styles          # also every viable style (large files; keep them local)
npm run eval -- --colors pairs    # also every two-color set ("all": one to five colors)
npm run eval -- --dir test-bulk --combine --colors all   # the owner's lists as one pool; results stay there
```

It builds from `eval/pools/*.txt`, scores each deck with `metrics.ts` (table in `eval/README.md`), and exits 1 when a build fails or a deck breaks a hard invariant. `synergy`, `filler`, and `score` are the classic deck score's measures, which grow decks do not build to, so a move in them describes the decks rather than judges them. `theme short` counts decks that miss their own style's theme floors when the theme rules count their cards plainly, as `review:check` does; the grow builder finishes a theme deck only when it meets them by its own count, which also checks card needs, so a deck counted here is a disagreement to read, and the run lists each one with the floors it misses.

**Baselines.** `eval/results/` holds the current baseline, one JSON from a full best-fit run named `<date>-<commit>.json`, and a README with the history of earlier baselines. Only `npm run eval -- --baseline` writes there, and it refuses every other option. Every other run goes to the gitignored `data/eval/` (a `--dir` run stays beside its pools, `--out` goes where it says). A run prints per-size deltas against the committed baseline, over the pools both runs have; a `--styles` or `--colors` run, which has no committed baseline, compares with the latest earlier local run with the same options. When a change moves a metric, run `--baseline`, commit the new file with the change, delete the old one, add a row to the history, and put the deltas in the commit body.

**What a delta means.** The eval is deterministic, so every delta is a real change in the decks, never noise; only build time varies with the machine. "Better" and "worse" say which way a metric moved, not whether the decks improved: that is the panel's question. Compare per-size rows, not the overall row.

## The reference corpus

```sh
npm run corpus:fetch -- --drafts FDN,DSK,BLB,OTJ,MKM,LCI,WOE,MOM,ONE,DMU,DFT,TDM,FIN,EOE,TLA,ECL,TMT,SOS --local test-bulk
npm run corpus:eval                                 # about 20 minutes
npm run corpus:eval -- --sizes 100 --split train    # quick iteration
```

`corpus:fetch` collects official precons (MTGJSON) and Arena draft decks with their records (17Lands) into `data/corpus/decks.json`. `corpus:eval` shuffles each real deck into about 3,000 random bulk cards, builds at its size, and compares; its options are in the script header, and `--rescore <file>` measures an earlier run's builds with the current styles. Results go to `data/corpus/results/`.

It reports recall, plan recall (the share of the deck's theme cards the build used), profile distance from real decks of the plan, style match as decks gained and lost, self fail, and ours and real pairs for lands, mana value, and creatures. `classic score`, `classic ref score`, and `classic ref ahead` compare the classic deck score of the two builds where both carry one; grow builds carry none, so they read `-`.

**Train and test.** One deck in five is the test split (`splitOf` in `corpus.ts`). Tune on `--split train`; keep a change only if `--split test` is not worse, and record both per size in the commit body. Draft win correlations are under 0.07 either way, so they are tiebreakers, never reasons for a big change.

Recall says how much of the known deck the builder rebuilt, not which deck is better. The known deck test below has judges compare the two.

### The known deck test

```sh
npm run review:known -- --batch <name> --seed-prefix <p> [--split train] [--sizes 100,60,40,20] [--per-size 12] [--version head]
npm run review:known -- --report <name>        # once every packet is answered
```

The owner's test of the builder (2026-12-28): hide a known good deck in a big pool of random cards, look at what the builder makes, and compare. Each pair is a real deck, picked by the anchor rules (Anchors, below) from one split of the corpus and spread over years, kinds, sets, or products, and the builder's best fit from 3,000 random bulk copies plus that deck, in its colors and under its commander. Judges compare the two as a blind pair by the panel's rubric. Every card of the known deck was in the pool, so a lost pair comes from the builder's choices and never from what the pool lacked.

The report (`data/review/results/<name>.md`) gives three numbers per size: recall (the share of the known deck's spell copies the build plays, commander left out), how often judges prefer ours, and how often each side is a decent deck. A low recall is no failure by itself: the build can be better, equal, or worse. Below them are both sides' makeup and every judged pair with its reason, for a diagnosis.

Diagnose on `--split train` and confirm on `--split test`, each time with a new prefix. It measures the gap to real decks; it does not decide whether a change ships, since a pool that hides a real deck rewards recovering that deck. The blind panel on plain bulk decides that.

| Prefix | Batch       | Split | Use            |
| ------ | ----------- | ----- | -------------- |
| `ka1`  | `known-ka1` | train | diagnosis      |
| `kb1`  | `known-kb1` | test  | after 26.0.113 |

The same pairs were also played out as games, with a different answer at 100 (`docs/judge.md`, C. Games).

**sources:fit** prints how far real multi-color decks fall short of each candidate `landRules.colors.sourceCover`, per size and split, and the strictest cover at which the median train deck is short in no color. `--dev` lists what the configured covers move on the development pools.

## The blind panel

A builder change that moves decks a player sees ships on the panel: fresh agents, blind to which build is which, judge decks by `eval/panel-rubric.md` on pools nobody looked at while building. The main measure is paired: two builds of the same request side by side, the judge picks the better one, and a sign test says whether the picks lean one way by more than chance.

1. Make held-out pools with a new seed prefix (`review:pools`).
2. Write the requests every version gets (`review:requests`).
3. Build every version on them (`review:build`), and the real decks (`review:anchors`) once.
4. Calibrate (`review:calibrate`, and with `--themed` for a panel of theme or tribe requests) when the rubric, the packet format, or the judges' model has changed since the last passing calibration.
5. Draw a batch from a sampling plan with pair entries (`review:packets`), and judge it.
6. Collate (`review:collate`) and read the rows the ship rule names.

### Pools

```sh
npm run review:pools -- --seed-prefix <p> --plain 12 [--themes 1 --rotate-themes] [--tribes 6]
```

- **plain:** `noisePool` over every card a bulk box can hold, 3,000 copies at 55% common, 30% uncommon, 12% rare, 3% mythic. Nothing is hidden in them; this is the main test.
- **theme:** a plain base plus 120 copies of one style's matcher cards. `--themes <n>` per style; `--rotate-themes` spreads styles over the bases.
- **tribe:** a base of its own plus 120 copies of one creature type's cards and each commander that names it; `--tribes <n>` takes the top types by commanders times members.
- **public:** `eval/pools/*.txt`. **owner:** `test-bulk/*.txt`, local only, printed as counts only.

A prefix changes the seed text (`hash32('review:<prefix>:plain:' + n)`), giving a new set made the same way; a pool kind is refused as a prefix. Reruns are byte-identical. Pools record the pack and config that made them, and the command warns on a mismatch.

| Set    | Pools                                   | Made with                                                             | Use                           |
| ------ | --------------------------------------- | --------------------------------------------------------------------- | ----------------------------- |
| none   | `plain-01` to `plain-10`, theme, public | `review:pools`                                                        | development                   |
| none   | `plain-11` to `plain-30`                | `review:pools`                                                        | held out, used                |
| `h1`   | 12 plain, 54 theme                      | `--seed-prefix h1 --plain 12`                                         | held out, used                |
| `h2`   | 12 plain, 18 theme                      | `--seed-prefix h2 --plain 12 --themes 1 --rotate-themes`              | held out, used                |
| `h3`   | 12 plain, 6 tribe                       | `--seed-prefix h3 --plain 12 --themes 0 --tribes 6`                   | held out, used                |
| `d5a`  | 5 plain, in `data/review/pools/d5a/`    |                                                                       | development                   |
| `d5b`  | 12 plain, 6 tribe                       | `--seed-prefix d5b --plain 12 --themes 0 --tribes 6`                  | development                   |
| `cf1`  | 12 plain                                | `--seed-prefix cf1 --plain 12 --themes 0`                             | held out, used                |
| `lf1`  | 12 plain                                | `--seed-prefix lf1 --plain 12 --themes 0`                             | held out, used                |
| `sl1`  | 12 plain                                | `--seed-prefix sl1 --plain 12 --themes 0`                             | held out, used                |
| `ix1`  | 12 plain                                | `--seed-prefix ix1 --plain 12 --themes 0`                             | rubric development            |
| `ix2`  | 12 plain                                | `--seed-prefix ix2 --plain 12 --themes 0`                             | calibration, used             |
| `rj1`  | 12 plain                                | `--seed-prefix rj1 --plain 12 --themes 0`                             | held out, used                |
| `nw1`  | 12 plain                                | `--seed-prefix nw1 --plain 12 --themes 0`                             | held out, used                |
| `nw2`  | 6 plain, 18 theme, 6 tribe              | `--seed-prefix nw2 --plain 6 --themes 1 --rotate-themes --tribes 6`   | held out, used                |
| `kc1`  | 12 plain                                | `--seed-prefix kc1 --plain 12 --themes 0`                             | calibration, used             |
| `kc2`  | 12 plain                                | `--seed-prefix kc2 --plain 12 --themes 0`                             | calibration, used             |
| `kp1`  | 12 plain                                | `--seed-prefix kp1 --plain 12 --themes 0`                             | held out, used                |
| `kt1`  | 6 plain, 18 theme, 6 tribe              | `--seed-prefix kt1 --plain 6 --themes 1 --rotate-themes --tribes 6`   | held out, used                |
| `kp2`  | 12 plain                                | `--seed-prefix kp2 --plain 12 --themes 0`                             | held out, used                |
| `kt2`  | 6 plain, 18 theme, 6 tribe              | `--seed-prefix kt2 --plain 6 --themes 1 --rotate-themes --tribes 6`   | held out, used                |
| `tc1`  | 12 plain                                | `--seed-prefix tc1 --plain 12 --themes 0`                             | calibration, used             |
| `tl1`  | 12 plain, 18 theme, 6 tribe             | `--seed-prefix tl1 --plain 12 --themes 1 --rotate-themes --tribes 6`  | held out, used                |
| `tc1`  | 6 plain, 18 theme, 6 tribe              | `--seed-prefix tc1 --plain 6 --themes 1 --rotate-themes --tribes 6`   | calibration, used             |
| `pz1`  | 12 plain                                | `--seed-prefix pz1 --plain 12 --themes 0`                             | calibration, used             |
| `rn1`  | 12 plain, 18 theme, 6 tribe             | `--seed-prefix rn1 --plain 12 --themes 1 --rotate-themes --tribes 6`  | held out, used                |
| `rn2`  | 30 plain                                | `--seed-prefix rn2 --plain 30 --themes 0`                             | held out, used                |
| `thc1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix thc1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | calibration, used             |
| `thp1` | 12 plain, 36 theme, 8 tribe             | `--seed-prefix thp1 --plain 12 --themes 2 --rotate-themes --tribes 8` | held out, used                |
| `thq1` | 6 plain, 18 theme                       | `--seed-prefix thq1 --plain 6 --themes 1 --rotate-themes --tribes 0`  | held out, used                |
| `zc1`  | 12 plain                                | `--seed-prefix zc1 --plain 12 --themes 0`                             | calibration, used             |
| `zp1`  | 12 plain                                | `--seed-prefix zp1 --plain 12 --themes 0`                             | held out, used                |
| `nd1`  | 12 plain                                | `--seed-prefix nd1 --plain 12 --themes 0`                             | calibration, used             |
| `nd2`  | 6 plain, 18 theme, 6 tribe              | `--seed-prefix nd2 --plain 6 --themes 1 --rotate-themes --tribes 6`   | calibration, used             |
| `nd3`  | 12 plain, 18 theme, 6 tribe             | `--seed-prefix nd3 --plain 12 --themes 1 --rotate-themes --tribes 6`  | held out, used                |
| `nd4`  | 30 plain                                | `--seed-prefix nd4 --plain 30 --themes 0`                             | held out, used                |
| `zr1`  | 12 plain                                | `--seed-prefix zr1 --plain 12 --themes 0`                             | calibration, used             |
| `zo1`  | 12 plain                                | `--seed-prefix zo1 --plain 12 --themes 0`                             | held out, used                |
| `zb1`  | 12 plain                                | `--seed-prefix zb1 --plain 12 --themes 0`                             | held out, used                |
| `luc1` | 12 plain                                | `--seed-prefix luc1 --plain 12 --themes 0`                            | calibration, used             |
| `lut1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix lut1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | calibration, used             |
| `lup1` | 12 plain                                | `--seed-prefix lup1 --plain 12 --themes 0`                            | held out, used                |
| `luq1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix luq1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | held out, used                |
| `rpc1` | 12 plain                                | `--seed-prefix rpc1 --plain 12 --themes 0`                            | calibration, used             |
| `rpt1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix rpt1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | calibration, used             |
| `rpp1` | 24 plain                                | `--seed-prefix rpp1 --plain 24 --themes 0`                            | held out, used                |
| `rpq1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix rpq1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | held out, used                |
| `fxc1` | 12 plain                                | `--seed-prefix fxc1 --plain 12 --themes 0`                            | calibration, used             |
| `fxt1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix fxt1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | calibration, used             |
| `fxp1` | 16 plain                                | `--seed-prefix fxp1 --plain 16 --themes 0`                            | held out, used                |
| `fxq1` | 6 plain, 18 theme, 18 tribe             | `--seed-prefix fxq1 --plain 6 --themes 1 --rotate-themes --tribes 18` | held out, used                |
| `gtc1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix gtc1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | calibration, used             |
| `gpc1` | 12 plain                                | `--seed-prefix gpc1 --plain 12 --themes 0`                            | calibration, used             |
| `gtp1` | 12 plain, 36 theme, 8 tribe             | `--seed-prefix gtp1 --plain 12 --themes 2 --rotate-themes --tribes 8` | held out, used                |
| `gtp2` | 6 plain, 18 theme                       | `--seed-prefix gtp2 --plain 6 --themes 1 --rotate-themes --tribes 0`  | held out, used                |
| `rgc1` | 12 plain                                | `--seed-prefix rgc1 --plain 12 --themes 0`                            | calibration, used             |
| `rgt1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix rgt1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | calibration, used             |
| `rgp1` | 16 plain                                | `--seed-prefix rgp1 --plain 16 --themes 0`                            | held out, used                |
| `rgq1` | 6 plain, 18 theme, 18 tribe             | `--seed-prefix rgq1 --plain 6 --themes 1 --rotate-themes --tribes 18` | held out, used                |
| `rgr1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix rgr1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | held out, used                |
| `pz2`  | 12 plain                                | `--seed-prefix pz2 --plain 12 --themes 0`                             | calibration, used             |
| `suc1` | 12 plain                                | `--seed-prefix suc1 --plain 12 --themes 0`                            | calibration, used             |
| `suc2` | 12 plain                                | `--seed-prefix suc2 --plain 12 --themes 0`                            | calibration, used             |
| `sup1` | 16 plain                                | `--seed-prefix sup1 --plain 16 --themes 0`                            | held out, used                |
| `sut1` | 6 plain, 18 theme, 6 tribe              | `--seed-prefix sut1 --plain 6 --themes 1 --rotate-themes --tribes 6`  | calibration, used             |
| `suq1` | 6 plain, 18 theme, 18 tribe             | `--seed-prefix suq1 --plain 6 --themes 1 --rotate-themes --tribes 18` | held out, used                |
| `srp1` | 20 plain, 54 theme                      | `--seed-prefix srp1 --plain 20`                                       | held out, used                |
| `sxp1` | 20 plain                                | `--seed-prefix sxp1 --plain 20 --themes 0`                            | held out, used                |
| `sap1` | 24 plain                                | `--seed-prefix sap1 --plain 24 --themes 0`                            | held out, used                |
| `scp1` | 24 plain                                | `--seed-prefix scp1 --plain 24 --themes 0`                            | held out, used at 100         |
| `scq1` | 40 plain                                | `--seed-prefix scq1 --plain 40 --themes 0`                            | held out, used at 100         |
| `sct1` | 6 plain, 36 theme, 6 tribe              | `--seed-prefix sct1 --plain 6 --themes 2 --rotate-themes --tribes 6`  | held out, used at 100         |
| `scl1` | 30 plain                                | `--seed-prefix scl1 --plain 30 --themes 0`                            | held out, used at 100, 60, 40 |
| `sth1` | 40 plain                                | `--seed-prefix sth1 --plain 40 --themes 0`                            | held out, used at 100         |
| `sti1` | 40 plain                                | `--seed-prefix sti1 --plain 40 --themes 0`                            | held out, used at 100         |
| `cpd1` | 12 plain                                | `--seed-prefix cpd1 --plain 12 --themes 0`                            | development                   |
| `cpd2` | 12 plain                                | `--seed-prefix cpd2 --plain 12 --themes 0`                            | development                   |
| `cpd3` | 30 plain                                | `--seed-prefix cpd3 --plain 30 --themes 0`                            | development                   |
| `cpf1` | 84 plain                                | `--seed-prefix cpf1 --plain 84 --themes 0`                            | final, commander plan         |

**The held-out rule.** While building, never open, print, or summarize a held-out pool (h1, h2, h3, and any new set) beyond its file name and card count, and leave its `themes-<p>.json` and `tribes-<p>.json` unread. Never tune on a set a panel has used; each new panel takes a new prefix, and so does each calibration. A tool that must run on held-out pools during a step, such as `review:agree`, prints counts and style ids only.

### Requests

```sh
npm run review:requests -- --prefix h3 --sizes 100,20 --versions head,shipped,shipped-web,random --bestfit --tribe-versions head,shipped --two-color-sizes 20 --commanders 3 --out data/review/jobs-h3
```

The same rules for every version:

1. **Colors.** Below 100, every mono color; a public pool takes the colors its first comment line names; plain pools add the ten two-color pairs at `--two-color-sizes` (default 60,40). At 100, the commander's identity.
2. **Styles.** Best fit, every style the current scan calls viable (shapes first), and a theme pool's enriched style. `--bestfit` asks for best fit only and drops color sets the scan cannot build.
3. **Commanders.** The first `--commanders` (2) of the core's commander list, partners and commanders short of cards left out; when neither pick on a theme pool has the theme's best color, the second gives way to one that does. A tribe pool asks for its tribe under the first `--tribe-commanders` (4) that name it.
4. **Seeds and versions.** Seed 1, but 1 and 2 for `random`. The `--bestfit-only` versions (default `head-web,random`) get best fit alone; `--tribe-versions` adds the tribe requests for them.
5. **Order.** 60 then 100 in `main-<version>.json`, 40 then 20 in `small-<version>.json`; then pool kind, pool, colors, style, seed.

A job adds `reason` (`bestfit`, `shape`, `viable`, `enriched`, `tribe`), `slice`, `commanderName`, and `deck` (the file the runner writes) to the runner's fields. Keep job files as written during a round: their commanders and scans come from the core that wrote them.

### Versions and the runner

`packages/pipeline/src/review/versions.ts` registers `head` (the current `buildDeck`), `head-web` (the web Build page's first option, from `deckOptionSearch`), `shipped` and `shipped-web` (the same two at another commit), `random`, the calibration rungs `diluted` and `weakened`, the themed calibration rungs `hollow` and `unsupported`, and `tags` (below). `real` decks come from `review:anchors`.

`tags` is `head` with theme jobs back on their tag and text rules: the theme rules' `labels` blocks are left out and the bulk baseline's `read` block is computed again for the rules that remain, while roles, strength, card needs, and lands keep the reading. `REVIEW_TAGS_STYLES` names what goes back (`tokens,tribes`, or `aristocrats.payoff` for one side; every style when unset), and the deck notes record it, so give each choice its own `--out`. On the labelled pack it is the arm that judges theme jobs on the reading, and with one style named it rebuilds a request with that style's change undone. On a pack without the reading it builds the same decks as `head`.

A version is a `BuilderVersion` (`version.ts`): a `BuildContext` in, a `BuiltDeck` out. It throws the core's `BuildError` to decline, and must give the same deck for the same pool, request, and seed, with no network and no clock. To add one, write `algos/<name>.ts` default-exporting a `BuilderVersion` whose `id` is the name, and add a line to `REGISTRY`.

```sh
npm run review:build -- --pool eval/pools/bulk-red.txt --colors R [--size 60] [--version head] [--style <id>] [--secondary <id>] [--commander Lathril] [--seed 1] [--twice] [--print]
npm run review:build -- --jobs data/review/jobs-h3/small-head.json [--force] [--out data/review/decks]
npm run review:build -- --jobs data/review/jobs-h3/small-head.json --compare head-web
```

Decks are stored as `data/review/decks/<version>/<pool>-<colors>-<size>-<style or bestfit>[+<secondary>][-<commander>]-s<seed>.json`, with characters Windows forbids as dashes (`tribal-Elf`). A batch skips a job whose file holds the same pool, request, data pack, and version notes. `head` notes a hash of `packages/core/src` and the config, `shipped` the worktree's commit, so a changed core or a moved worktree rebuilds without `--force`. `--twice` checks determinism. `--compare` builds both versions in memory and lists requests whose cards, basics, or decline differ (exit 1): it proves best fit and the web's first option are one deck.

### The shipped worktree

`shipped` and `shipped-web` load another commit's core, its config (through that commit's own `loadConfigDir`), its settings, and its `data/learned.json`, on the current data pack. Older builders run only through this worktree runner.

```sh
git worktree add --detach ../bulk-brew-shipped <commit>
git -C ../bulk-brew-shipped checkout --detach <commit>
```

- The path comes from `REVIEW_WORKTREE_SHIPPED`, default `../bulk-brew-shipped`. From a worktree under `.claude/worktrees/`, set it to the full path.
- It needs no `npm install`: a resolve hook sends the worktree's core imports to its own core.
- The adapter refuses uncommitted changes to tracked files, a loaded file not tracked at that commit, another data pack schema, and a config that fails that core's `validateConfig`.
- Its requests are written out in `algos/shipped-core.ts` (`toShippedBuildRequest`, `toShippedOptionsRequest`); update them when the commit's requests differ.
- Older baselines: 26.0.30 is `97757fa` (before the learned data), 26.0.35 is `e8b05fa` (the last before seed and grow). Decks stored under `v26.0.30` and `v26.0.35` keep those folder names.

### Anchors

- **Random piles** (`random`): spells drawn uniformly from the cards the builder could legally use in the colors, basics split by pips, lands by the builder's formula. They have a normal land count, curve, and creature share, so they fail on card quality and coherence, not on shape. They should fail.
- **Real decks** (`npm run review:anchors`, version `real`): 40 one-commander Commander precons over release years, 40 60-card precons over kinds, 60 draft decks with 7 or more wins in at most 9 games over sets, 30 Jumpstart packets over products, each size seeded with `hash32('review:real:' + size)`. Never the owner's lists, two-commander precons, or 40-card precons. Colors below 100 come from the pips the spells must pay. They should pass.
- **Hand-built decks** in `data/review/decks/hand/` can join a batch through `--also` as an upper reference.

A batch may still carry anchors (`--anchors`, or plan entries for `random` and `real`), and collation reports how they fared, but the instrument is checked by calibration.

### Calibration

```sh
npm run review:requests -- --prefix <p> --pools plain --sizes 100,60,40 --versions head --bestfit --out data/review/jobs-<p>
npm run review:calibrate -- --batch cal-<p> --jobs data/review/jobs-<p> --prefix <p> [--per-size 6] [--sizes 100,60,40] [--seed 1] [--two-judges 0.125]
npm run review:calibrate -- --check cal-<p>
```

Calibration shows the panel a ladder of decks whose order is known and checks that the judges find it. For each picked best-fit request (spread over pools and colors, 6 per size by default), it builds five rungs:

| Rung | Version    | Deck                                                                                                                                                                                         |
| ---- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | `random`   | a random legal pile in the colors                                                                                                                                                            |
| 1    | `diluted`  | the weakened deck, then a third of the builder's spell copies left in it, drawn at random, swapped for random unused on-color cards that hold no removal, sweeper, or cheap interaction role |
| 2    | `weakened` | the builder's deck with 4 copies (3 at 40 and 20) of its strongest spells, by its own strength, swapped for the weakest unused on-color cards                                                |
| 3    | `head`     | the builder's deck                                                                                                                                                                           |
| 4    | `real`     | a real deck of the size, in the same colors where one exists                                                                                                                                 |

Both middle rungs keep the lands and the commander (`algos/ladder.ts`). The diluted deck is built on the weakened one: it makes every swap the weakened deck makes, then dilutes a third of the rest with random cards that answer nothing, so its order below the weakened rung does not hang on chance. A diluted rung of random pool cards on the builder's deck often brought in real removal and beat the weakened deck (weakened over diluted 10 of 18); one that swapped in the pool's weakest cards lost to random piles (diluted over random 8 of 18, on `kc1`). Each adjacent pair of rungs becomes one pair packet: same request for rungs 0 to 3, same size for 3 and 4. A request where two rungs build one deck, or a rung declines, is skipped and noted.

`--check` collates the batch, writes `data/review/results/<batch>.md` and `.json` with the rule on top, and exits 1 unless every line holds:

- at least 90% of packets have a valid answer;
- random piles are judged decent at most 25% of the time;
- the builder's decks and the real decks are judged decent at least two times in three;
- for each adjacent pair of the known rungs (0 to 3), pooled over sizes, the higher rung wins at least 70% of the pairs with a two-sided sign test p below 0.05.

The real decks against the builder's are reported, not gated: real decks are a floor for the builder (Principles), not a known step above it, and a 40-card draft deck comes from one draft's cards where the builder picks from a 3,000-card pool. Per-size rows are reported, not gated: with 6 pairs per size, only 6 of 6 reaches p below 0.05. A calibration batch is about 80 judge calls. Each one uses a new prefix: a calibration's pools are used once, like a panel's.

The current rubric, pair packets, and ladder passed on `kc2` (batch `cal-kc2`, 80 judge calls, 8 of them second judges): random piles decent 0 of 18, the builder's decks 16 of 18, real decks 14 of 18; diluted over random 17 of 18, weakened over diluted 18 of 18, the builder's deck over weakened 18 of 18 (p 0.000008). Second judges picked the same deck in 8 of 8 pairs, and judges picked A in 31 of 72 (39 of 72 on `kc1`, so 70 of 144 over the two). Real decks beat the builder's 6 of 6 at 100 and at 60 and 3 of 6 at 40. The ladder before it, with the diluted rung's swaps toward the pool's weakest cards, failed on `kc1` only on diluted over random (8 of 18); the rubric passed on `ix2` with the first ladder. The current judges passed again on `tc1` (batch `cal-tc1`, 56 judge calls, 8 of them second judges) at 100 and 60 only, since that run had no 40-card draft decks for the real rung: random piles decent 0 of 12, the builder's decks 11 of 12, real decks 11 of 12; each known rung over the one below 12 of 12 (p 0.0005); real decks over the builder's 11 of 12. Second judges picked the same deck in 8 of 8 pairs, and judges picked A in 26 of 48. It passed again on `cq1` (80 judge calls, 8 of them second judges): random piles decent 1 of 18, the builder's decks 13 of 18, real decks 17 of 18; diluted over random 16 of 18, weakened over diluted 18 of 18, the builder's deck over weakened 18 of 18, and real decks over the builder's 14 of 18; second judges picked the same deck in 8 of 8 pairs, and judges picked A in 29 of 72. It passed on `zc1` (80 judge calls, 8 of them second judges): random piles decent 0 of 18, the builder's decks 13 of 18, real decks 13 of 18; diluted over random, weakened over diluted, and the builder's deck over weakened 17 of 18 each, and real decks over the builder's 12 of 18; second judges picked the same deck in 8 of 8 pairs, and judges picked A in 30 of 72. It passed again on `nd1` (80 judge calls, 8 of them second judges): random piles decent 1 of 18, the builder's decks 13 of 18, real decks 16 of 18; diluted over random 15 of 18 (p 0.008), weakened over diluted 18 of 18, the builder's deck over weakened 18 of 18, and real decks over the builder's 15 of 18; second judges picked the same deck in 6 of 8 pairs, and judges picked A in 36 of 72. With Opus 5.5 judges it passed on `zr1` (80 packets, 8 of them second judges): random piles decent 0 of 18, the builder's decks 15 of 18, real decks 15 of 18; diluted over random 16 of 18 (p 0.001), weakened over diluted and the builder's deck over weakened 17 of 18 each (p 0.0001), and real decks over the builder's 13 of 18; second judges picked the same deck in 8 of 8 pairs, and judges picked A in 30 of 72. With Opus 5.5 judges it passed again on `fxc1` (80 packets, 8 of them second judges): random piles decent 1 of 18, the builder's decks 13 of 18, real decks 17 of 18; diluted over random 16 of 18 (p 0.001), weakened over diluted 17 of 18 (p 0.0001), the builder's deck over weakened 18 of 18 (p 0.000008), and real decks over the builder's 15 of 18; second judges picked the same deck in 8 of 8 pairs, and judges picked A in 32 of 72. It passed again on `gpc1` (80 packets, 8 of them second judges; real decks from precons and the FDN, BLB, and TDM drafts): random piles decent 0 of 18, the builder's decks 16 of 18, real decks 17 of 18; diluted over random 17 of 18 (p 0.0001), weakened over diluted and the builder's deck over weakened 18 of 18 each (p 0.000008), and real decks over the builder's 11 of 18; second judges picked the same deck in 6 of 8 pairs, and judges picked A in 41 of 72. With Opus 5.5 judges it passed again on `rgc1` (batch `cal-rgc1`, 80 packets, 8 of them second judges; the same real deck sources): random piles decent 2 of 18, the builder's decks 14 of 18, real decks 15 of 18; diluted over random 14 of 18 (p 0.031), weakened over diluted and the builder's deck over weakened 18 of 18 each (p 0.000008), and real decks over the builder's 16 of 18 (p 0.001); second judges picked the same deck in 8 of 8 pairs, and judges picked A in 32 of 72. With Opus 5.6 judges it failed on `suc1` (80 packets, 8 of them second judges), on one line: the builder's decks decent 10 of 18, where 12 are needed. Every pair line held (diluted over random and weakened over diluted 17 of 18 each, the builder's deck over weakened 18 of 18), random piles were decent 0 of 18, real decks 17 of 18, and real decks beat the builder's 17 of 18. Its builder's decks came from an unjudged candidate build, which the decent line cannot be read on: draw a calibration with the shipped builder. Drawn again with the shipped builder it passed on `suc2` (80 packets, 8 of them second judges, Opus 5.6): random piles decent 1 of 18, the builder's decks 13 of 18, real decks 18 of 18; diluted over random 17 of 18 (p 0.0001), weakened over diluted and the builder's deck over weakened 18 of 18 each (p 0.000008), and real decks over the builder's 17 of 18 (p 0.0001); second judges picked the same deck in 8 of 8 pairs. Over every judgment the two runs called 19 and 22 of 40 of the builder's decks decent, so these judges sit near the decent line's cutoff for our decks: read a panel's decent rates as close, and its picks as the measure.

At 20 cards the ladder passes with 18 requests (`pz2`, batch `cal-pz2`, 80 judge calls, 8 of them second judges, Opus 5.6): random piles decent 0 of 18, the builder's decks 13 of 18, real decks (Jumpstart packets) 16 of 18; diluted over random 14 of 18 (p 0.031), weakened over diluted 18 of 18, the builder's deck over weakened 16 of 18; real decks over the builder's 11 of 18, not a clear preference. An earlier run on 6 requests (`pz1`, `cal-pz1`) could not pass: with one size a line has only its own pairs, so calibrate 20 cards with 18.

### Themed calibration

```sh
npm run review:requests -- --prefix <p> --pools theme,tribe --sizes 100,60,40 --versions head --out data/review/jobs-<p>
npm run review:calibrate -- --themed --batch cal-<p> --jobs data/review/jobs-<p> --prefix <p> [--per-size 6] [--sizes 100,60,40] [--seed 1] [--two-judges 0.125]
npm run review:calibrate -- --check cal-<p>
```

A themed request can fail in a way best fit cannot: good cards that do not play the theme asked for. `--themed` checks that judges see it, on a ladder of its own from theme and tribe requests (the builder's deck in the requested style; tribe and theme requests taking turns, spread over pools and colors, 6 per size):

| Rung | Version       | Deck                                                                                                                   |
| ---- | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 0    | `random`      | a random legal pile in the colors, standing as an answer to the requested style                                        |
| 1    | `unsupported` | the builder's deck with every copy of its theme setup swapped for an unused on-color card the theme rules do not match |
| 1    | `hollow`      | the same, for its theme payoffs                                                                                        |
| 2    | `weakened`    | as in the plain ladder                                                                                                 |
| 3    | `head`        | the builder's deck                                                                                                     |

Setup and payoff are the theme rules' own sides (`matchCard`, riders left alone). Each replacement has the same mana value bucket, is a creature exactly when the card it replaces is, holds an answer role only where that card did, and is nearest in strength; the commander, the lands, and copies with no replacement stay (`algos/themed-ladder.ts`). So the swaps keep curve, creature count, answers, and card strength, and take away only the theme: on `tc1` the hollow and unsupported decks' mean spell strength stayed within half a point of the builder's. A request whose swap moves fewer than an eighth of its spell copies is skipped (a style whose cards the rules read almost all as one side), as is one the builder declines or builds in another style; the notes count them.

Each request gives six same-request pairs. Gated, pooled over sizes, at least 70% to the first with sign test p below 0.05: head over hollow, head over unsupported, hollow over random, unsupported over random, and head over weakened. Hollow against unsupported is reported, not gated: which of the two a deck misses more is not a known order. `--check` also gates answered packets (90%), random piles decent (at most 25%), and the builder's decks decent (at least two in three), and reports decent of their style: the builder's decks at least two in three, hollow and unsupported decks at most a quarter. A themed calibration is about 120 judge calls.

The batch gets the rubric's section for themed requests: test 7, Theme, counts the cards that serve the theme and asks whether its payoffs have what they need, with fail lines per size; `decent_of_style` is a decent deck that passes it, and in a pair a deck that passes it beats one that fails it. `review:packets --themed` gives a panel batch the same section. Batches without the flag never see it: `readRubric(false)` (`packets.ts`) cuts it out between its marker lines, leaving byte for byte the rubric `cq1` passed on (a test pins its hash), and every tool that pastes the rubric reads it through `readRubric`.

It passed on `tc1` (batch `cal-tc1`, 120 judge calls, 12 of them second judges; 18 requests, 4 of them tribes at 100): random piles decent 0 of 18 and the builder's decks 15 of 18; head over hollow 18 of 18, head over unsupported 18 of 18, hollow over random 18 of 18, unsupported over random 16 of 18, head over weakened 18 of 18 (p 0.000008 for each 18 of 18, 0.001 for 16), and hollow over unsupported 15 of 18 (reported). Decent of their style: the builder's decks 12 of 18, hollow 3 of 18, unsupported 0 of 18. Second judges picked the same deck in 12 of 12 pairs, and judges picked A in 54 of 108. Of the six builder decks not judged decent of their style (landfall and enchantments at 40, Auras, tokens, and graveyard at 60, graveyard at 100), five failed test 7, mostly on payoffs, and one passed it but was not decent. It passed again on `nd2` (batch `cal-nd2`, 120 judge calls, 12 of them second judges; 18 requests, 8 of them tribes: 6 at 100 and one each at 60 and 40): random piles decent 1 of 18 and the builder's decks 15 of 18; head over hollow 17 of 18, head over unsupported 18 of 18, hollow over random 17 of 18, unsupported over random 16 of 18, head over weakened 18 of 18, and hollow over unsupported 14 of 18 (reported). Decent of their style: the builder's decks 12 of 18, hollow 2 of 18, unsupported 0 of 18. Second judges picked the same deck in 11 of 12 pairs, and judges picked A in 49 of 108. With Opus 5.6 judges it passed on `sut1` (batch `cal-sut1`, 120 packets, 12 of them second judges, the shipped builder's decks): random piles decent 0 of 18 and the builder's decks 16 of 18; head over hollow 17 of 18 (p 0.0001), head over unsupported, hollow over random, unsupported over random, and head over weakened 18 of 18 each (p 0.000008), and hollow over unsupported 16 of 18 (reported). Decent of their style: the builder's decks 14 of 18, hollow 3 of 18, unsupported 0 of 18.

It passed again on `thc1` (batch `cal-thc1`, 120 judge calls, 12 of them second judges; 18 requests), with theme jobs on the reading: random piles decent 0 of 18 and the builder's decks 18 of 18; head over hollow 17 of 18, head over unsupported 18 of 18, hollow over random 18 of 18, unsupported over random 17 of 18, head over weakened 18 of 18 (p 0.0001 or below for each), and hollow over unsupported 11 of 18 (reported). Decent of their style: the builder's decks 16 of 18, hollow 3 of 18, unsupported 0 of 18. Second judges picked the same deck in 11 of 12 pairs, and judges picked A in 48 of 108. With Opus 5.5 judges it passed on `fxt1` (batch `cal-fxt1`, 120 packets, 12 of them second judges; 18 requests, 8 of them tribes: 5 at 100, 1 at 60, 2 at 40): random piles decent 0 of 18 and the builder's decks 18 of 18; head over hollow, head over unsupported, and head over weakened 18 of 18 each (p 0.000008), hollow over random and unsupported over random 17 of 18 each (p 0.0001), and hollow over unsupported 11 of 18 (reported). Decent of their style: the builder's decks 17 of 18, hollow 4 of 18, unsupported 2 of 18. Second judges picked the same deck in 12 of 12 pairs, and judges picked A in 53 of 108. With Opus 5.5 judges it passed again on `gtc1` (batch `cal-gtc1`, 120 packets, 12 of them second judges; 18 requests, 5 of them tribes): random piles decent 1 of 18 and the builder's decks 14 of 18; head over hollow 17 of 18 (p 0.0001), head over unsupported, hollow over random, and head over weakened 18 of 18 each (p 0.000008), unsupported over random 14 of 18 (p 0.031), and hollow over unsupported 12 of 18 (reported). Decent of their style: the builder's decks 11 of 18 (6 of 6 at 100, 3 of 6 at 60, 2 of 6 at 40; reported), hollow 1 of 18, unsupported 0 of 18. Second judges picked the same deck in 12 of 12 pairs, and judges picked A in 47 of 108. With Opus 5.5 judges it passed again on `rgt1` (batch `cal-rgt1`, 120 packets, 12 of them second judges; 18 requests, 8 of them tribes: 4 at 100, 2 at 60, 2 at 40): random piles decent 0 of 18 and the builder's decks 18 of 18; head over hollow 17 of 18 (p 0.0001), head over unsupported, hollow over random, unsupported over random, and head over weakened 18 of 18 each (p 0.000008), and hollow over unsupported 15 of 18 (p 0.008, reported). Decent of their style: the builder's decks 15 of 18, hollow 2 of 18, unsupported 1 of 18. Second judges picked the same deck in 12 of 12 pairs, and judges picked A in 53 of 108.

What is calibrated now: best fit on plain pools at 100, 60, and 40 (`cq1`, again on `zc1` and `nd1`, and with Opus 5.5 judges on `fxc1`, `gpc1`, and `rgc1`, and with Opus 5.6 judges on `suc2`) and at 20 (`pz2`, Opus 5.6), and theme and tribe requests at 100, 60, and 40 judged with the themed section (`tc1`, again on `thc1` and `nd2`, and with Opus 5.5 judges on `fxt1`, `gtc1`, and `rgt1`, and with Opus 5.6 judges on `sut1`; tribes mostly at 100, where most tribe requests are). Not calibrated: themed 20-card requests, two-style requests (a style with a secondary), and theme styles the swap share skips.

### Sampling a batch

```sh
npm run review:packets -- --batch <name> --plan data/review/plans/<name>.json --decks "data/review/decks/*/h3-*.json" --two-judges 0.125 --no-anchors
```

Flags: `--batch` (judges see it, so name no version in it), `--quota <n>` or `--plan <file>`, `--decks` and a repeatable `--also`, `--seed 1`, `--two-judges 0.25` (the share of singles and of pairs copied for a second judge), `--anchors 25` or `--no-anchors`, `--themed` to give the judges the rubric's section for themed requests (for a batch of theme and tribe requests; never mix best fit into such a batch), and `--force` to replace a batch.

A plan is a JSON array of entries. Each needs `version` and `count`, and narrows with `size`, `kinds`, `styles` (`bestfit` for best fit), `poolPrefix`, and `substituted`. These fields steer it:

- `requests`: a jobs file. The entry draws requests, not decks, so nothing a version built or declined moves the pick. A picked request a version declined, built in another style, or has no deck for gets no packet and counts as not decent.
- `differsFrom`: with `requests`, a version name. Only requests where both versions built a deck in the requested style and the two decks differ are drawn; the notes say how many of how many differ.
- `sameAs`: an earlier entry's number. This version's decks for the same requests, in pick order.
- `pair`: with `sameAs`, show each of this version's decks beside the earlier entry's deck for the same request, in one pair packet, instead of alone. Two identical builds make no pair: the earlier deck is judged alone, and the pick records `same deck` and shares its verdict.
- `spread`: every pool once before any pool twice, with the color letters level.

A head-to-head panel of a change against the shipped commit:

```json
[
  {
    "version": "head",
    "size": 60,
    "requests": "data/review/jobs-rj1/main-head.json",
    "differsFrom": "shipped",
    "spread": true,
    "count": 24
  },
  { "version": "shipped", "sameAs": 1, "pair": true, "count": 24 },
  { "version": "random", "sameAs": 1, "pair": true, "count": 2 }
]
```

with the same three entries at 100 (12) and at 40 (`small-head.json`, 24). The two `random` pairs per size cost 6 calls and show in the same batch that the judges still prefer the builder to a random pile.

A deck built in another style than requested counts as declined: a plain deck can be decent whatever was asked for, so it could otherwise pass as the theme.

A single packet shows the size, the deck's colors, the requested style in the config's words, the commander, and each card's cost, type, stats, and oracle text. A pair packet shows both lists, every card once with its copies in each deck, and, when the decks share at least half their cards, a Differences list of the cards whose copies differ; it shows the requested style only for two builds of one request. Packets hide the version, pool, deck name, archetype, every `why`, the explanation, the file name, and everything the builder thinks of a card (tags, roles, styles, strength, rarity, rank). A seeded coin per pair decides which deck is A. Packet numbers are a seeded shuffle; the same decks and flags give byte-identical packets and key.

### Judging

`data/review/packets/<batch>/PROMPT.md` holds the whole rubric and the task. For each id in `index.json`, give one fresh agent the prompt with `{{packetId}}` filled in, in waves of about 10; it reads only its packet and writes `data/review/judgments/<batch>/<id>.json`. A coordinating agent can run the waves: it reads `index.json` and lists which answer files exist, and never opens a packet, an answer, or the key.

The rubric runs six tests with stated fail lines (mana, curve, answers, a way to win, cards to cut, plan); a deck is decent when it fails none. In a pair the judge runs them on both decks, picks the better one with no tie, and says whether the margin is `clear` or `slight`. A judge uses about 55,000 to 70,000 tokens on a 40- or 60-card pair and more on a 100-card one; a panel of about 75 pairs is about 5 million tokens.

`eval/panel-rubric.md` is pasted into every prompt, its themed section only in `--themed` batches, and `collate.ts` enforces its answer shapes, failure values, and consistency rules: change its wording only together with `collate.ts`, and calibrate again after any change.

### Collating

```sh
npm run review:collate -- --batch <name> [--decks <spec>] [--also <spec>]... [--out data/review/results]
```

An error (bad JSON, a missing key, a `decent` that does not match the score, a tie) makes an answer invalid and lists it for a rerun; a warning (a name not in the deck, a score that does not match the failures, more cut copies than the limit without `cuts`) is listed and the answer counts. Each deck counts once: its own packet's answer, or else its side of its first pair. Output: `data/review/results/<batch>.json` and `.md`. The rows to read:

- **Head to head:** per version pair, size, and match (`same-request`, `same-size`), with an `all` row pooled over sizes: pairs, wins and losses (clear ones in brackets), win share, the exact two-sided sign test p, and requests where both versions built the same deck. Same-size rows are never pooled with same-request ones.
- **Picked requests:** per version, size, and request kind, decent out of every picked request, with declined, another style, and no deck counted as not decent; then the requests every version took, and each picked request.
- **Decent by size, kind, and style**, mean cut copies, failures by test, **Anchors**, **Judge agreement** (decks and pairs judged twice: same decent call, same pick, same margin), and the order check (how often A was picked).

### Ship rules and what a panel shows

A change ships at a size when, on held-out best-fit requests where its deck differs from the shipped one (`differsFrom`), judged in same-request pairs with a calibration that passed for the current rubric and judges:

- **Not worse:** the shipped build does not win significantly, at that size or pooled: no row where it wins more than half the pairs with p below 0.05. Each side's decent rate is read beside it, within the noise below.
- **Better**, when a change claims it (a new style, a fix meant to improve decks): the new build wins with p below 0.05 pooled over sizes.
- **Requested themed styles:** the same pair rules on themed requests in a `--themed` batch, with a themed calibration that passed, plus decent of its style at least as often.
- A size or request kind that fails stays on its present path; the sizes that pass ship.

What a panel can show: whether judges reading the rubric prefer one build to another on the same requests, when the preference is large. At 24 pairs per size the sign test needs 18 to 6 (75%) for p below 0.05; at 60 pairs pooled, about 39 to 21 (65%). Calibration shows the judges order decks a fixed amount apart: a random pile, the builder's deck with its 3 or 4 best spells gone and a third of the rest random cards that answer nothing, and the builder's deck with only its 3 or 4 best spells gone; and on themed requests, the builder's deck with its theme payoffs or its theme setup swapped for off-theme cards of the same cost and strength.

What it cannot show: a small difference (a true 55% preference needs about 800 pairs for an even chance of p below 0.05); how decks play, since no games are played and judges read printed text only; anything outside what calibration covered (under Themed calibration: themed 20-card and two-style requests are uncalibrated); and errors the judges share. Every judge is the same model with the same rubric, so two judges agreeing shows the answers are stable, not that they are right, and a blind spot of that model (a card it misreads, a plan it overrates) lands on every packet alike. A panel is evidence beside `npm run eval`, never a replacement for it.

Noise on a decent rate: about 20 points at 40 judged decks per cell, 25 to 30 at about 20, 35 to 40 at about 12.

**Style mix** (the owner's rule, 2026-11-11). Best fit means the best deck. There is no target mix: Aggro and Midrange being common from bulk is fine, as long as the other buildable styles stay in the list. A skew caused by a scoring artifact, such as a loose matcher or a score that rewards one style's cards, is a regression. A skew that reflects what the bulk builds best is fine. The mix is reported, not gated; the style-mix skews `corpus:eval` lists follow a mechanical rule from before this one (`eval/README.md`) and are prompts to look for an artifact, not a gate.

## review:check

```sh
npm run review:check                                     # every deck under data/review/decks
npm run review:check -- --decks "data/review/decks/*/h3-*.json"
npm run review:check -- --decks data/review/decks/head --rebuild
```

Other flags: `--out`, `--force` (otherwise a stored result is reused while the deck's `builtAt` and the stamp match), and `--rules <file>`. The stamp is the checker version (5) with the pack, config, and theme rules versions. Results go to `data/review/checks/<version>/`, with a summary of that run's decks only.

Seven checks: legality (size, copies, colors, illegal cards, the commander), mana (land count, sources per color against `colorWants`, castability), curve, interaction and threats (a proxy from the builder's own roles), theme counts from `config/theme-rules.json`, determinism and build time, and dead cards (a proxy). Flags: `size`, `copies`, `colors`, `illegal-card`, `lands-low`, `lands-high`, `sources-short`, `curve-top-heavy`, `curve-flat`, `no-removal`, `no-threat`, `theme-no-setup`, `theme-no-payoff`, `theme-unbalanced`, `nondeterministic`, `slow`. Every threshold is in `THRESHOLDS` in `check.ts`.

The thresholds were set so the 170 real-deck anchors mostly pass. `sources-short` reads castability below 0.6, not the `colorWants` gap, which still leaves 35% to 49% of real multi-color decks short and so stays a reported number. Never tune the checks to a builder; recheck them against the anchors and the panel. They are sanity gates, never a decent rate: random piles raised no flag in 87% of 60-card decks. `head-web` times the whole option search, so it is `slow` by design.

## review:agree

```sh
npm run review:agree -- --dev     # eval/pools, plain-01 to plain-10, unprefixed theme pools
npm run review:agree -- [--sizes 60,40,20,100] [--commanders 2] <pool files...>
```

On best fit's requests per pool, it checks that the scan, the Analyze pane, the Build page, and the builder name the same viable styles, that each can be built, and that each deck's views show the setup and payoff counts its builder counted. It prints counts and style ids only, so it can run on held-out pools, and exits 1 on any disagreement.

## The labeller's checks

Whoever changes the labeller does not read `eval/labels/held-out/`, `eval/labels/final/`, or the `gold-misses-held-out.md` and `gold-misses-final.md` reports under `data/review/labels/`: they stay blind sets. The labeller is measured on its own, before any deck: `npm run labels:diff` (the cards an edit to it or its config changes), `labels:report` and `wants:report` (coverage and the unread work lists), `labels:gold` (precision and recall on blind, hand-written gold sets: `eval/labels/README.md`), and `labels:compare` (our labels beside the Scryfall tags that mean the same). What each writes is in `config/README.md`. Agreement with the tags is never the goal; an unexplained jump in disagreement on a new pack is the alarm. Label accuracy is not deck quality: a consumer that moves from tags to labels still ships on its own card check and the deck measures its section below names (`npm run eval`, the panel).

## roles:compare

```sh
npm run roles:compare -- --packets   # blind packets in data/review/roles/packets/, key beside them
npm run roles:compare -- --collect   # the judges' answers from data/review/roles/answers/ into eval/roles-on-labels.json
npm run roles:compare                # counts and verdicts into eval/roles-on-labels.md
npm run roles:compare -- --packets --roles removal,sweeper --seed <new seed>   # judge roles again on a fresh sample
npm run roles:compare -- --packets --roles ramp --unjudged   # only the sampled cards no judge has answered yet
```

It needs a pack with the labeller's reading (`labels:apply`). For each role with label clauses in `config/roles.json`, or a `candidate` in the verdict file, every card falls on one side: both, tags only, or labels only, the labels read as a deck reads them (a card the labeller did not read whole keeps the tags' roles its labels miss). Each one-sided group gets a seeded sample of 30, commons and uncommons first. A fresh agent per role judges its packet blind, by the role's purpose (`PURPOSES` in `roles-compare.ts`; a new role needs one) and the card's text alone: does the card have the role? A yes on a tags-only card says the tags were right; a no says the labels are. A role reads labels only when the labels are right clearly more often (two to one) on both groups; otherwise its definition is fixed by principle and judged again, or it stays on tags with its judged clauses kept as `candidate` in the verdict file. A role judged again gets a new seed, kept in the verdict file as its own `seed`, so its fresh sample was never looked at while its definition was fixed; on `--collect` its new answers replace the old ones. When a reading change moves a few cards into a sample, `--unjudged` packs just those for a fresh judge. The command exits 1 when a role on labels fails its sample. Then run `npm run eval` on the labelled and the unlabelled pack and the blind panel, `shipped` on the commit before the move and the labelled pack.

## display-tags:compare

```sh
npm run display-tags:compare -- --packets   # blind packets in data/review/display-tags/packets/, key beside them
npm run display-tags:compare -- --collect   # the judges' answers into eval/display-tags-on-labels.json
npm run display-tags:compare                # counts and verdicts into eval/display-tags-on-labels.md
npm run display-tags:compare -- --packets --tags removal,tutor --seed <new seed>   # judge tags again on a fresh sample
```

The same method as `roles:compare`, for the short tags in `config/display-tags.json`: each tag with label clauses (its own, its `roleLabels` role's, or a `candidate` in the verdict file) and a matcher, read alone, with its roles and styles counted on both sides. The judge reads what the tag is meant to tell a player looking at the card (`PURPOSES` in `display-tags-compare.ts`) and answers whether the card should show it. The same two-to-one rule on both groups decides; a group smaller than the sample is judged whole, so a fresh seed draws it again unchanged and only a definition fix can move it. A tag that means "makes or rewards" (Sacrifice, Tokens, +1/+1, Graveyard) reads the card's wants through want clauses (`config/README.md`, "Roles"); its fixes stay by principle, never by card. Display tags never reach the builder, so `npm run eval` on the labelled and the unlabelled pack must show no deltas; there is no panel. The eval prints per-size averages; to show no deck moved, compare each run's metrics, keyed by pool, size, colors, style, and commander, with the baseline's.

## strength:compare

```sh
npm run strength:compare -- --packets   # blind packets in data/review/strength/packets/, key beside them
npm run strength:compare -- --collect   # the judges' answers into eval/strength-on-labels.json
npm run strength:compare                # counts, verdicts, and score moves into eval/strength-on-labels.md
npm run strength:compare -- --packets --effects card-draw,recursion --seed <new seed>   # judge effects again on a fresh sample
```

The same method as `roles:compare`, for the effects in `config/card-strength.json`: each effect with label clauses (or a `candidate` in the verdict file) against its tag matcher, over the cards the score reads effects on (lands left out but modal double-faced ones). Effects go by id, the label with every run of other characters a dash (`repeatable-1-1-counters`). The judge reads what the effect is meant to capture in the score (`PURPOSES` in `strength-compare.ts`) and answers whether the card has it; the same two-to-one rule on both groups decides. The page also compares each card's score with the effects on labels against the same config with every effect on tags: the spread of changes, each kind of move (the effects lost and gained), the 40 largest moves each way among commons and uncommons, and the rank correlation within each mana value and card type. A large move should be the labels right and the tags wrong; any other is a misread or a bad clause. Strength reaches the builder, so then run `npm run eval` on the labelled and the unlabelled pack and the blind panel, as for a role.

## needs:compare

```sh
npm run needs:compare -- --packets   # blind packets and their key in data/review/needs-wants/
npm run needs:compare -- --collect   # the judges' answers into eval/needs-on-wants.json
npm run needs:compare                # counts and verdicts into eval/needs-on-wants.md
npm run needs:compare -- --packets --items need-death,supply-discard --seed <new seed>   # judge items again on a fresh sample
```

The same method as `roles:compare`, for card needs on the labeller's reading (`config/card-needs.json`, `wants`). Each family of resources has two items: `need-<family>` (what a card needs from the rest of the deck) and `supply-<family>` (what it supplies, at 60 cards), each read by the text reader and by the wants and labels as a deck reads them, over the read cards of the labelled pack. A card where the two readings name different resources falls in both one-sided groups and is drawn in the first. Each card in a packet carries its own question naming what the one side says and the other does not ("Does this card depend on cards of the creature type Elf from the rest of the deck to do its job?"). The need packets state the rule of what a need is (`docs/builder.md`, "What a need is"): ordinary play (creatures dying, a draw each turn, a land, casting creature spells, attacking) is no need unless the card asks for more of it, and a lord's own copy does not supply its kind. Two readings that name resources a deck counts alike ("cast:tribe:Elf" and "tribe:Elf") agree. The same two-to-one rule on both groups decides each item: a family's needs read wants when its need item passes, its supply reads labels when its supply item passes. A failing item gets its pairing fixed by principle and a fresh seed, at most three rounds, or stays on the text reader with the reason in the family's `why`. Card needs reach the builder, so then run `npm run eval` on the labelled and the unlabelled pack and the blind panel, as for a role.

## themes:compare

```sh
npm run themes:compare -- --packets   # blind packets in data/review/themes/packets/, key beside them
npm run themes:compare -- --collect   # the judges' answers into eval/themes-on-labels.json
npm run themes:compare                # counts and verdicts into eval/themes-on-labels.md
npm run themes:compare -- --packets --jobs tokens-payoff,spells-setup --seed <new seed>   # judge jobs again on a fresh sample
```

The same method as `roles:compare`, for the theme jobs in `config/theme-rules.json`: each style's setup and payoff side (`<style>-<side>`, the tribe template as `tribes`) with rules over the reading (its own `labels`, or a `themeCandidate` in the verdict file) against its tag and text rules, over the read cards of the labelled pack outside the Un-sets, at 60 or at 100 cards, each form with its own exclude rules. A tribe card is on a side when it is for any creature type it names. The judge reads the job's purpose (`PURPOSES` in `themes-compare.ts`, from `docs/builder.md` "Per style") and answers whether the card does it; the same two-to-one rule on both groups decides. A failing side gets its rules fixed by principle and a fresh seed, at most two rounds, or keeps its tag and text rules, with its candidate and the reason in the verdict file. Theme jobs reach the builder and the bulk baseline, so then run `npm run theme:bulk`, `npm run eval` on the labelled and the unlabelled pack, and the blind panel with themed and tribe requests.

`roles:compare`, `display-tags:compare`, `strength:compare`, `needs:compare`, and `themes:compare` share their sampling, packets, and collecting (`on-labels.ts`); each keeps its own purposes and page.

## score:compare

```sh
npm run score:compare                 # eval/score-compare.md from the committed evidence
npm run score:compare -- --design     # every round's design half, on the console, with the pairs the new score gets wrong
npm run score:compare -- --fit        # the fit on the design halves, on the console
npm run score:compare -- --unread     # the mean worth of a read ability by kind and rarity, for unread.values
npm run score:compare -- --winrates   # eval/score-winrates.json from the 17Lands game data (corpus:fetch -- --drafts <sets>)
npm run score:compare -- --pairs | --sanity | --packets <batch> | --collect <batch> [--round <n>]   # build the judged pairs (main, second, weak spots, sanity)
```

Measures the card score on the reading (`docs/guides/card-strength.md`, "Card score on the reading") against card strength, only within a group: a role (removal, sweeper, card advantage, card flow, ramp, cheap interaction that is not removal) or a creature slot by mana value, with the two cards at most one mana value apart. A role is scored in the role view, a creature slot in the body view. Cards fall in a design half and a held-out half by a hash of their oracle id (`score-evidence.ts`); fit and design read only the design halves.

The evidence comes in rounds (`ROUNDS` in `score-compare.ts`; `--round <n>` builds and collects one), each a fresh sample judged once:

- **Round 1** (`eval/score-pairs.json`): 400 seeded pairs of commons and uncommons, plus a sanity panel of held-out pairs where the first version and strength disagreed.
- **Round 2** (`eval/score-pairs-2.json`): 400 more pairs with no card round 1 judged, plus 120 weak-spot pairs (`WEAK_SPOTS` in `score-evidence.ts`): a creature against a spell of its role, an X spell against a fixed-cost spell of its role, and two removal cards of one mana value that differ in terms.

Judges are fresh agents, 20 pairs to a packet, who see the cards' text with names hidden and no score ("in an ordinary deck that wants this effect, which card would you rather have, or about equal?"); a fifth of each round is answered again by a second judge who sees each pair the other way round. `eval/score-winrates.json` holds each bulk card's 17Lands games-in-hand win rate per set less its color's one-color mean, paired at random within a set, a group, and a half.

The page leads with the newest round's held-out half, the clean test: agreement (pairs ordered as the evidence orders them) per group for the new score, today's strength, and today's without popularity, with sign tests head to head, then the weak spots and the split by mana value. Earlier rounds' held-out halves follow, marked as seen, then the design halves, the sanity panel, the 40 largest rank changes within a group with each score's largest parts, and the clean held-out pairs a judge called clear that the new score gets wrong. A held-out half is measured once, after the score is final; the next change needs a new round. The fit (`fit` in `score-report.ts`) tries the two mana rates together on a grid, then moves one of 14 numbers at a time by a few multiples, on judges and win rates of the design halves weighted equally, keeping a move only for half a point of agreement or more, never past half or twice its hand-set value.

## lands:compare

```sh
npm run lands:compare -- --packets   # blind packets in data/review/lands/packets/, key beside them
npm run lands:compare -- --collect   # the judges' answers into eval/lands-on-labels.json
npm run lands:compare                # counts and verdicts into eval/lands-on-labels.md
npm run lands:compare -- --packets --items utility --seed <new seed>   # judge a rule again on a fresh sample
```

The same method as `roles:compare`, for the land rules' label clauses (`landRules.labels`, or a `candidate` in the verdict file): the land count's mana sources over nonland cards, and the nonbasic land rules over nonbasic lands. The judge reads what the rule is for (`purpose` in `lands-compare.ts`) and answers whether the card fits it; the same two-to-one rule on both groups decides. The page also lists every land rule tag read that has no label to compare and why. Land choices are hard for a blind deck panel to judge, so a move is proved instead by `npm run eval` on the labelled and the unlabelled pack (the unlabelled pack must not move a deck) and by building held-out plain pools both ways, the land rules on tags (`landRules.labels` left out) and as configured: no deck may come out shorter of a color's sources than its spells want (`sourceCheck` in `review/check.ts`, the core's `colorWants`), printed as counts only.

## Card and deck diagnostics

```sh
npm run review:cards -- "Faithless Looting" --style graveyard
npm run -s review:cards -- --tag mill-self --limit 0 --json > mill-self.json
npm run needs:report
npm run needs:decks -- --label <name> [--pools <substring>]
```

- `review:cards` prints a card's facts from the data pack and the core's view of it: roles, its theme rule jobs at 60 cards, what the card needs reader finds in each ability and what the card supplies, the classic builder's styles and synergy rules (labelled classic), strength, and why the builder leaves it out. `--style` adds which of a style's classic matcher clauses it meets; `--file`, `--tag`, `--json`, and `--compact` also work. Use it instead of card text from memory.
- `needs:report` measures the card needs reader over the pack and writes the committed `eval/needs-coverage.md` plus `data/review/needs/unparsed.md`. Rerun it after a card needs change.
- `needs:decks` builds best fit, each viable theme, and the shapes on the eval pools and `plain-01` to `plain-10`, and counts unsupported cards and roles below minimum per builder.

## Test fixtures

The core tests read real card records copied from the data pack, never made-up card facts: the `.ts` files in `packages/core/test` whose header says so (`needs-cards.ts`, `land-cards.ts`, `tribe-cards.ts`, and the rest), and the `record` of each card in `needs-expected.json`. Each header names the pack the records came from.

```sh
npm run fixtures -- "Lo and Li, Twin Tutors"    # the card's record in the current pack, as JSON (names or oracle ids)
npm run fixtures -- --check --ignore rank,img   # every fixture record that differs from the current pack
```

- To add a card, print its record and paste it into the file's list, then run `npm run format`. Records in `needs-expected.json` leave `flavorNames` out, and a record without them is not held to them.
- `--check` lists each drifted record with the fields that differ (tags as added and removed) and exits 1 on any drift or a record no longer in the pack. Popularity rank and image ids move every week; `--ignore` hides them.
- It only reports. Refresh a record by hand together with the tests that read it: a changed tag or text can change what a test expects.

## Files

```text
data/review/pools/<kind>/<id>.json      pools (known/ holds the known deck test's), plus index.json, themes-<p>.json, tribes-<p>.json
data/review/jobs-<p>/                    main-<version>.json, small-<version>.json, index.json
data/review/decks/<version>/             one ReviewDeck per build
data/review/plans/<batch>.json           sampling plans
data/review/packets/<batch>/             p-0001.md, pair-0001.md, index.json, PROMPT.md
data/review/keys/<batch>.json            answer keys, never read by a judge
data/review/judgments/<batch>/<id>.json  one answer per packet
data/review/results/<batch>.json, .md    collations
data/review/checks/                      review:check results
data/review/score/                       score:compare packets, keys, and answers (batches main, second, sanity; round 2 in round-2/)
```

Batch names already used: `calib`, `main`, `small`, `tooltest`, `phase1`, `phase2`, `phase3`, `x0`, `x1`, `x3`, `cal-ix2`, `rj1`, `nw1-pairs`, `nw2-pairs`, `cal-kc1`, `cal-kc2`, `pk1`, `pt1`, `pk2`, `pt2`, `cal-zc1`, `zp1`, `cal-thc1`, `thp1-themes`, `thp1-plain`, `thq1-counters`, `cal-nd1`, `cal-nd2`, `nd3`, `nd4`, `cal-zr1`, `pairs-zo1`, `pairs-zb1`, `cal-luc1`, `cal-lut1`, `pairs-lup1`, `themes-luq1`, `cal-rpc1`, `cal-rpt1`, `pairs-rpp1`, `themes-rpq1`, `cal-fxc1`, `cal-fxt1`, `pairs-fxp1`, `themes-fxq1`, `cal-gtc1`, `cal-gpc1`, `themes-gtp1`, `pairs-gtp1`, `themes-gtp2`, `cal-rgc1`, `cal-rgt1`, `pairs-rgp1`, `themes-rgq1`, `themes-rgr1`, `known-ka1`, `cal-pz2`, `cal-suc1`, `cal-suc2`, `pairs-sup1`, `cal-sut1`, `pairs-suq1`, `pairs-srp1`, `shapes-sxp1`, `pairs-sap1`, `pairs-scp1`, `pairs-scq1`, `pairs-sct1`, `pairs-scl1`, `shapes-sth1`, `shapes-sti1`, `pairs-srt1` (themed, on the `srp1` theme pools).
