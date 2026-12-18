# Data

| Path            | Contents                                                                    | In git |
| --------------- | --------------------------------------------------------------------------- | ------ |
| `raw/`          | Scryfall bulk files downloaded by `npm run data:fetch`.                     | no     |
| `packs/`        | Data packs from `npm run data:build` or `npm run data:pull`.                | no     |
| `manifest.json` | Pinned pointer to the published data pack: version, URL, checksum, size.    | yes    |
| `learned.json`  | Card-level learned data from `npm run learn:build`; the apps serve it.      | yes    |
| `corpus/`       | Reference decks and eval results from the `corpus:*` scripts.               | no     |
| `edhrec/`       | EDHREC pages cached by `npm run edhrec:fetch` (refetched at most weekly).   | no     |
| `spellbook/`    | Commander Spellbook's combo file from `npm run spellbook:fetch`.            | no     |
| `review/`       | Panel pools (held out too), decks, packets, and keys; `docs/evaluation.md`. | no     |

Published packs live as GitHub release assets tagged `data-YYYY-MM-DD`. A weekly workflow refreshes the raw files, rebuilds the pack, checks config against it with `npm run config:check`, publishes it, commits the `manifest.json` bump with a rebuilt `config/theme-bulk.json`, and redeploys the web app. `npm run data:pull` downloads the pinned pack and installs it under each app's `public/data/` for local development and for the deploy build.

When that check fails, Scryfall renamed or dropped a tag that config names (in `config/`, `config/learned/tags.json` included), and the run stopped before publishing anything. Build the new pack locally (`npm run data:fetch`, `npm run data:build`), compare its tags with the old pack's, and fix the names until `npm run config:check` passes: bump the version of each edited config file, rerun `npm run theme:bulk`, and in `config/learned/tags.json` recompute `version`, which `learn:build` makes a hash of the content. Then push and run the workflow by hand at once: until it finishes, the site pairs the new config with the old pack.

Scryfall asks that bulk files be fetched no more than once a day, so the fetch script skips files whose `updated_at` is unchanged.

`learned.json` holds what the builder learned from real decks for cards the data covers well: how much each card fits each style, the plans each commander's decks run and the cards they play more than other decks of their colors, card pairs from draft decks, and combos. It is rebuilt with `npm run learn:build` (after `corpus:fetch`, `edhrec:fetch`, and `spellbook:fetch`) and committed. `data:pull` and `data:build` copy it beside the pack in each app's `public/data/`. The tag and style level part lives in `config/learned/`.
