# Goldfishing: handoff for a fresh session

Written 2026-12-30 on the Mac by the session that built the deck judge and shipped 26.0.120. You start with no memory of it: this file and the repository are what you have. Delete this file when its work is done and everything in it has a home.

## What this session is for

Let the owner play any deck alone in the app ("goldfishing"): shuffle, draw, mulligan, and take turns on a table with no opponent. Then find out, on a real iPhone, whether the engine we have in mind for a computer opponent can run there at all.

Done means:

- A Play button on a fresh deck, a saved deck, and a packet pairing opens the table, on desktop and phone, with card art on or off, offline.
- The owner has it on the live site.
- The engine test has an answer: it fits on an iPhone, or it does not, with numbers.

## Read first, in this order

1. `CLAUDE.md`: binding.
2. `SPEC.md`, Decisions, "Playing decks": the owner's decisions, in full, every line. Also "Images" and "Compliance".
3. `docs/known-gaps.md`, "Playing Magic in the app": what is known about engines, tokens, and imported decks.
4. `TODO.md`, "Next: playing Magic in the app": items 1 and 2 are this work.
5. `docs/DESIGN_BRIEF.md`: "Look", "Phone layout", "Deck view", "Constraints".
6. Code: `apps/web/src/nav.ts`, `App.tsx`, and `screens/DeckLayout.tsx` (where Play goes); `packages/ui/src/components/Sheet.tsx`, `overlay.ts`, `CardImage.tsx`, `TextCard.tsx`; `packages/core/src/decks.ts` (`deckEntries`), `packages/core/src/judge/goldfish.ts` and `mana.ts`.
7. `git log --oneline -20`: check what landed before assuming anything below. If a new year has started, card data will have moved on too: run `npm run data:pull`.

## Where things stand

- Nothing of the table is built. main is clean and pushed; no branches, worktrees, or stashes are left over.
- 26.0.120 is live and on TestFlight (build 202612301235). The owner checked it on 2026-12-30: "the basics all look good".
- `judge/goldfish.ts` already has a one-player game (`newGame`, `legalActions`, `applyAction`), but it allows only plays it understands and blanks the rest. It is the pattern to copy, not the code to extend: a state of plain data, an action, a new state, seeded random numbers inside the state.

## The owner's decisions

The lasting ones are in `SPEC.md` (Playing decks). For this work alone:

- **Version:** the owner has approved the new major. The first release with the table is `26.1.0`, or `27.1.0` if it ships in 2027. Set it in every file that carries the version: the root, `apps/web`, and `packages/ui` `package.json`, the lock file, and `MARKETING_VERSION` in the Xcode project.
- **Importing a deck** is wanted, and is TODO item 3: not part of this work.
- **TestFlight:** the owner tries it on the live site first. Upload when they ask.

## The plan

Push each step that passes the gate. The Play button appears only from step 2, when the table is usable.

1. **The table's state, in the core** (`packages/core/src/play/`, no DOM). Every physical card is its own object with an id, so two copies can differ.
   - Zones: library, hand, battlefield, graveyard, exile, and the command zone at 100.
   - Actions: draw, mulligan and keep, move any card to any zone (library top or bottom included), tap and untap, turn over a two-sided card, add and remove counters, make a token, change life, shuffle, next turn (untap all, draw), start again.
   - Undo, by keeping earlier states.
   - Life starts at 20, or 40 at 100 cards. Count how often the commander was cast from the command zone and show the extra cost.
   - Take the mulligan rule and the first turn's draw from the Comprehensive Rules (`npm run rules:fetch`, then search `docs/rules/`), not from memory.
   - Mana available: count from untapped permanents with `tapMana`. It is a hint, so say where it can be wrong.
   - Check: unit tests, among them that no action ever loses or doubles a card, that the same seed gives the same game, and that undo returns the exact state.
2. **The table on a phone, upright.** The battlefield fills the page, lands apart from the rest; the hand sits at the bottom; library, graveyard, exile, and command zone are small piles with counts that open as sheets; life, turn, and Next turn stay in view.
   - A tap does the usual thing (play from hand, tap on the battlefield). A sheet holds every other action, so nothing depends on dragging or on a long press.
   - Art is off by default, so design the text version of a card first. With art on, a tapped card may be turned, never cropped or covered (`SPEC.md`, Images).
   - Turning the phone gives the desktop layout at about 390 px tall. It need not be good yet, but it must work, and the game must survive the turn.
   - Leaving a game in progress asks first. A game is kept in memory only: nothing new is stored, so no saved format or backup changes.
3. **The table on desktop,** with dragging as an extra. Check 1280 and 3440 px.
4. **Tokens.** Offer what the card's labels say it makes; always allow one typed by hand (name, power, toughness). As text: the pack holds no token images.
5. **Release:** a Play path in `npm run smoke` for desktop, phone, and Commander; `SPEC.md` (Screens, Status), `docs/DESIGN_BRIEF.md`, and `docs/ios.md` (what to check on the phone); remove TODO item 1; the version. Then tell the owner it is live and name two or three things to try.
6. **The engine test,** on its own, after the owner has the table.
   - Search the whole tree and history of phase.rs for Forge's card scripts first. If any are left in what we would ship, stop and report.
   - Build it outside this repository. Measure load time and memory for one full game with only that game's cards, on the desktop and in the iOS simulator.
   - Only a real phone settles it, and only the owner has one: see question 1.
   - Record the numbers in `docs/known-gaps.md` and update TODO items 2 and 5.

Plan the screen before building it, and have a fresh agent review the screenshots at 390, 768, 1280, and 3440 px, dark and light, at 100% and 140% text.

## What not to do

- Do not enforce rules, refuse a play, or automate what cards do.
- Do not change `judge/goldfish.ts` or its results for the table's sake.
- Do not add a dependency, change the pack schema, or change a config format without asking. phase.rs is a dependency.
- Do not have the app play the deck by itself or report on it.
- Do not touch the builder: a Commander or deck change needs the tests in `docs/judge.md`.

## How to verify and record

- `npm run check` before every push; pushing to main publishes the site.
- `npm run smoke` on desktop and with `SMOKE_PHONE=1`, and a check in Firefox (`npm run smoke` cannot drive it).
- One commit per step, with its docs.

## Questions for the owner

1. For step 6 only: how should the engine test reach your phone? Either a TestFlight build with a hidden test screen, or a separate test page opened in Safari. Recommended: the TestFlight build, since the app is where it has to work. Ask when the desktop numbers are in, not before.
