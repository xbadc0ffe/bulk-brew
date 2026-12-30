# CLAUDE.md

Bulk Brew: bulk Magic cards in, playable decks out: 60, 40, and 20 cards in one to five colors, and 100-card Commander. One web app for desktop and phone, on one TypeScript core; the iOS app wraps it with Capacitor and reaches the owner's phone through TestFlight. Open source, MIT.

- Gate: `npm run check`. Every push to main deploys the web app to GitHub Pages, so push only commits that pass it.
- TODO: `TODO.md`. Docs: `SPEC.md` and `docs/` (see Authority below).
- Version: `version` in the root `package.json`; `apps/web` and `packages/ui` carry the same number.

## Authority

- `SPEC.md` is the source of truth for scope, data, and architecture. Read it before changing behavior; update it when a decision changes.
- `config/` holds every tunable number and rule. Logic lives in `packages/core`; judgment lives in config.
- `docs/builder.md` explains how the builder works and why.
- `docs/evaluation.md` says how to measure a builder change.
- `docs/judge.md` says how decks are judged and how the judge itself is tested, with its pass marks.
- `docs/DESIGN_BRIEF.md` describes the screens and flows as built.
- `docs/ios.md` says how the iOS app is built and shipped, and lists what the owner checks on a phone.
- `TODO.md` is the one ranked backlog, short items only. Open items go there, not into code comments; an item is removed when it is built.
- `docs/known-gaps.md` holds what is known about the smaller weak points (measurements, examples, what was tried).

## Tech stack

TypeScript 6, npm workspaces, Node 24 (scripts run `.ts` directly, so core and pipeline use erasable syntax only). React 19 + Vite 8 + Tailwind 4 for the app. Vitest for tests. ESLint + Prettier. GitHub Pages for the web app, Capacitor for iOS.

## Working style

- Read source first, configs second.
- The owner tries changes on the live site (https://xbadc0ffe.github.io/bulk-brew/), so a change is in their hands only once it is pushed and deployed.

## Decision authority

Stop and ask before: changing the data pack schema, changing a config file format, or changing anything in `ATTRIBUTION.md` or `LICENSE`.

## Hard invariants

- Cards are keyed on Scryfall `oracle_id`. Sets and printings exist only as art hints.
- The builder is deterministic: same pool, settings, config version, and data version give the same deck.
- The core has no DOM, Node, or network access.
- No user data ever leaves the device. The only network calls are Scryfall images, the optional set-specific art lookup, and the data pack and learned data downloads.
- Scryfall images are never cropped, distorted, recolored, or watermarked.
- Raw Scryfall bulk files and the Comprehensive Rules are never committed.

## Do not invent

Card facts, rules text, and tag meanings come from the data files and `docs/rules/`, not from memory. Search the rules text on demand; never load it wholesale.

## Conventions

- User-facing text has no em-dashes.
- Commit titles are plain and in the imperative.
- Line endings LF, two-space indent, single quotes (Prettier enforces).

## Running and verifying

```sh
npm run check            # the single gate: typecheck, lint, format, test, build
npm run data:pull        # pinned card data pack into data/packs and apps/web/public/data
npm run dev              # web app on 5173
npm run ios              # build the web app for iOS (base /) and copy it into apps/web/ios (cap sync)
npm run ios:open         # open the iOS project in Xcode (needs a GUI session on the Mac)
npm run data:fetch       # Scryfall bulk files into data/raw/ (at most daily)
npm run data:build       # rebuild the card data pack from data/raw/
npm run symbols:fetch    # Scryfall symbol images into packages/ui/src/symbols (only when new symbols appear)
npm run config:check     # validate config/, check theme-bulk.json was built from the pinned pack, and print role and archetype match counts
npm run demo:build -- <pool.txt> <W|U|B|R|G> [60|40|20] [style]
npm run eval             # score decks from every pool in eval/pools; exits 1 on failures
npm run eval -- --baseline   # the same, written into eval/results as a new baseline (other runs go to data/eval/)
npm run corpus:fetch     # reference decks into data/corpus/ (official precons; -- --drafts <sets> adds Arena draft decks); needed before corpus:eval and learn:build
npm run corpus:eval      # build every reference deck from bulk plus its cards (about 20 minutes)
npm run spellbook:fetch  # Commander Spellbook's combo file into data/spellbook/
npm run learn:build      # learned data: config/learned/ and data/learned.json
npm run theme:bulk       # config/theme-bulk.json, the bulk baseline; rerun after a theme rules edit or a new data pack
npm run fixtures -- <name>   # a card's record from the pack for a test fixture; --check lists fixture records that drifted
npm run judge:checks     # the judge's checks on flaws planted in real decks: caught, and false alarms (docs/judge.md); --half sealed only for an exam
npm run judge:builds-exam -- --seed-prefix <p> --old <checkout>   # this build's Commander best fits against another checkout's, and the sabotaged ones, as judge exams
npm run labels:report    # the labeller's coverage; also labels:gold (accuracy against hand-written sets), labels:compare (against Scryfall's tags), labels:diff (cards an edit changed), wants:report
npm run labels:apply     # write the labeller's reading into the local pack, as the pack build does
```

After any builder or config change, run `npm run eval` and compare the per-size deltas with the committed baseline in `eval/results/`.

The blind panel scripts (`npm run review:*`) are described in `docs/evaluation.md`.

Browser check of the real app (headless Edge or Chrome):

```sh
npm run build -w @bulk-brew/web
npx -w @bulk-brew/web vite preview --port 4173 --strictPort   # in the background
npm run smoke                                                  # or: npm run smoke -- https://xbadc0ffe.github.io/bulk-brew/
```

The smoke test imports `eval/pools/white-bulk.txt`, opens the strongest deck option, replaces a card in it, accepts it, and checks the Bulk List and Decks screens. Environment variables pick other paths: `SMOKE_COLORS=White,Blue`, `SMOKE_STYLE` and `SMOKE_SECONDARY` for the style drop-downs, `SMOKE_SIZE=100` with `SMOKE_COMMANDER=<part of a name>` for Commander, `SMOKE_ART=1` for card art, `SMOKE_PHONE=1` for the phone layout (an emulated 390 px touch phone, with checks of the two-line rows and the sheets), `SMOKE_WIDTH=420` for a narrow window (it will not go below about 500 px), and `SMOKE_TEXT=140` (or 90, 110, 125) to pick that Text size on Settings first. For two runs at once, give each its own `SMOKE_CDP_PORT` (the browser's debugging port, 9333 by default) and output folder (the fourth argument, after the pool file). It also checks that `data/learned.json` loads and that About credits its sources. The Commander tribe check runs the Elf pool: `SMOKE_SIZE=100 SMOKE_COMMANDER=Lathril SMOKE_STYLE='Elf tribe' npm run smoke -- <url> eval/pools/elf-tribe.txt`. Screenshots land in `.smoke/` (gitignored).

## Environment notes

- iOS builds run on the Mac mini; the steps are in `docs/ios.md`.
- To run the Pages build locally in Git Bash: `MSYS_NO_PATHCONV=1 BASE_PATH=/bulk-brew/ npm run build -w @bulk-brew/web`.
- Publishing a data release (`gh release create`) may need the user to run it; the weekly workflow normally does it.

## Session start

`SPEC.md` "Status" and `TODO.md` say where the work stands. If `data/packs/` is empty, run `npm run data:pull` first.
