# Data

| Path            | Contents                                                                    | In git |
| --------------- | --------------------------------------------------------------------------- | ------ |
| `raw/`          | Scryfall bulk files downloaded by `npm run data:fetch`.                     | no     |
| `packs/`        | Data packs from `npm run data:build` or `npm run data:pull`.                | no     |
| `manifest.json` | Pinned pointer to the published data pack: version, URL, checksum, size.    | yes    |
| `learned.json`  | Card-level learned data from `npm run learn:build`; the apps serve it.      | yes    |
| `corpus/`       | Reference decks and eval results from the `corpus:*` scripts.               | no     |
| `spellbook/`    | Commander Spellbook's combo file from `npm run spellbook:fetch`.            | no     |
| `review/`       | Panel pools (held out too), decks, packets, and keys; `docs/evaluation.md`. | no     |

Published packs live as GitHub release assets tagged `data-YYYY-MM-DD`. A weekly workflow refreshes the raw files, rebuilds and labels the pack, checks config against it with `npm run config:check`, publishes it, commits the `manifest.json` bump with a rebuilt `config/theme-bulk.json`, redeploys the web app, and last puts the labeller's report numbers in the run's summary (a failing report never fails the run). `npm run data:pull` downloads the pinned pack and installs it under `apps/web/public/data/` for local development and for the deploy build; `npm run labels:apply` then labels that copy and the one in `packs/` with the labeller as it stands, as a build would, replacing any reading they carried (SPEC "Pipeline"). Until then a pack whose reading is in an older form reads as unlabelled (SPEC "Data pack").

Scryfall renames, merges, and deletes tags. `config/tag-ids.json` pins every tag name we use to Scryfall's id for it, which survives a rename, so the build (`packages/pipeline/src/tag-pins.ts`) keeps our name on a renamed tag's cards (its new name comes along too) and gives a deleted tag the cards the last pack gave it. A deleted tag, or one that lost more than half its cards, is listed in `packs/tag-warnings.txt`. After config names a new tag, run `npm run tags:pin` on fresh files from `data:fetch`; `config:check` fails on a name with no id. Never remove a name from the file: installed apps refuse a pack that lacks a tag their config uses.

The workflows tell the owner through a GitHub issue assigned to them, which GitHub sends by email (`.github/workflows/alert.yml`): when a refresh or a deploy fails, and when the refresh has tag warnings. An open issue with the same title gets a comment instead, and only for something new.

Scryfall asks that bulk files be fetched no more than once a day, so the fetch script skips files whose `updated_at` is unchanged.

`learned.json` holds what the builder learned from real decks for cards the data covers well: how much each card fits each style, card pairs from draft decks, and combos. Its `commanders` list stays empty for older app builds, which refuse a file without it. It is rebuilt with `npm run learn:build` (after `corpus:fetch` with the draft sets in `docs/evaluation.md`, and `spellbook:fetch`) and committed. `data:pull` and `data:build` copy it beside the pack in `apps/web/public/data/`. The tag and style level part lives in `config/learned/`.
