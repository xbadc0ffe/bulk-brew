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

When that check fails, Scryfall renamed or dropped a tag that config names (in `config/`, `config/learned/tags.json` included), and the run stopped before publishing anything. Build the new pack locally (`npm run data:fetch`, `npm run data:build`), compare its tags with the old pack's, and fix the names until `npm run config:check` passes: bump the version of each edited config file, rerun `npm run theme:bulk`, and in `config/learned/tags.json` recompute `version`, which `learn:build` makes a hash of the content. Then push and run the workflow by hand at once: until it finishes, the site pairs the new config with the old pack.

Scryfall asks that bulk files be fetched no more than once a day, so the fetch script skips files whose `updated_at` is unchanged.

`learned.json` holds what the builder learned from real decks for cards the data covers well: how much each card fits each style, card pairs from draft decks, and combos. Its `commanders` list stays empty for older app builds, which refuse a file without it. It is rebuilt with `npm run learn:build` (after `corpus:fetch` with the draft sets in `docs/evaluation.md`, and `spellbook:fetch`) and committed. `data:pull` and `data:build` copy it beside the pack in `apps/web/public/data/`. The tag and style level part lives in `config/learned/`.
