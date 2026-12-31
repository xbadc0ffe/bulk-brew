# Goldfishing: handoff for a fresh session

Written 2026-12-30 on the Mac by the session that built the deck judge and shipped 26.0.120. You start with no memory of it: this file and the repository are what you have. Delete this file when its work is done and everything in it has a home.

## What this session is for

Let the owner play any deck alone in the app ("goldfishing"): shuffle, draw, mulligan, and take turns on a table with no opponent. Then find out, on a real iPhone, whether the engine we have in mind for a computer opponent can run there at all.

Done means:

- A Play button on a fresh deck, a saved deck, and a packet pairing opens the table, on desktop and phone, with card art on or off, offline.
- The owner has it on the live site.
- A deck from outside can be imported, and the table has a sideways layout on a phone.
- The engine test has its desktop and simulator numbers, ready for the test on the owner's phone.

## Read first, in this order

1. `CLAUDE.md`: binding.
2. `SPEC.md`, Decisions, "Playing decks": the owner's decisions, in full, every line. Also "Images" and "Compliance".
3. `docs/known-gaps.md`, "Playing Magic in the app": what is known about engines, tokens, and imported decks.
4. `TODO.md`, "Next: playing Magic in the app": items 1 to 4 are this work.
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
- **Importing a deck** and **a sideways table** (TODO items 3 and 4) come after the first release, in wave 4.
- **TestFlight:** upload without asking once a version passes all its tests (`/workflow:apple-ship`): after the first release with the table, and after the last of the phase.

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

## Overnight run: Sunday 3 January 2027, 07:01

The owner asked on 2026-12-30 for this work to start by itself at that time and to use parallel agents as fully as it can. No one is there to ask. The plan above says what to build; this section says who builds what, and when. If anything here is already done, start at the first part that is not.

### How to run it

- The main session coordinates: it writes the contract, briefs, reviews, merges, runs the full gate, and pushes. Agents build. Use the Agent tool with `model: "opus"`, each in its own worktree, all of a wave launched in one message.
- **Up to five agents at once.** The Mac has 12 cores and 16 GB, and other projects may be building on it. Agents run only the tests of what they touch, plus typecheck and lint; the full `npm run check` belongs to the main session, one at a time.
- Files must not overlap. The contract gives each agent its own files; `App.tsx`, `nav.ts`, `DeckLayout.tsx`, `packages/ui/src/index.ts`, version files, and docs are the main session's alone.
- Give each agent its own ports (dev server 5181 and up, browser 9351 and up) and its own output folder. An agent commits on its branch as it goes, stages by explicit path, and never pushes. Linked data folders in a worktree are never staged, and the links are removed before the worktree is.
- As soon as an agent finishes, review its diff, merge it, and start the next piece that is ready. Do not wait for a whole wave when the next piece does not need it.
- Time: get as much of the work as possible done before 16:00, so keep all five places filled and start the next piece the moment one is free. 16:00 is not a stop: carry on after it, with new agents where they are needed, until this phase is finished.

### Wave 0: the contract (main session alone, short)

`git fetch`, pull, `npm run data:pull`, `npm run rules:fetch`, and the gate. Then commit to a local branch, not to main:

- `packages/core/src/play/types.ts`: state, card object, zones, every action, and the signatures of `newTable`, `applyTable`, `undo`, `manaAvailable`, and `tokensOf`.
- A sample state (a 60-card game on turn 5, and a Commander game) that the screens can be built on before the real code lands.
- The component props of the shared pieces in wave 1 C.
- One page on the screen, upright and desktop: what sits where, what a tap does, what each sheet holds. It becomes the `docs/DESIGN_BRIEF.md` section.

Every wave 1 agent starts from this commit. If the contract has to change, the main session changes it and tells the agents it affects.

### Wave 1: five agents together

| Agent | Builds                                                                                                                                   | Plan step |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| A     | The table's state and its tests, `packages/core/src/play/table.ts`                                                                       | 1         |
| B     | The phone screen, upright, `apps/web/src/screens/play/PlayPhone.tsx`, and what happens when the phone is turned                          | 2         |
| C     | The shared pieces, `packages/ui/src/play/`: the card on the table (text and art, tapped, counters), piles, zone sheet, card action sheet | 2, 3      |
| D     | The desktop screen, `PlayDesktop.tsx`, with dragging, 1280 and 3440 px                                                                   | 3         |
| E     | The engine test, outside this repository: the search for Forge scripts, then desktop and simulator numbers                               | 6         |

B and D use plain stand-ins for C's pieces until C is merged, so C commits its props and a first version early. When A is done, start F in its place: tokens, `play/tokens.ts` and the token form (plan step 4).

For E: read and search the code, and measure the project's own published web build in a headless browser. This Mac has no Rust; do not install a toolchain or run the project's build scripts. What cannot be measured that way is noted, not forced.

### Wave 2: join it up (main session)

Merge, wire the Play button and navigation, extend `npm run smoke`, run the full gate.

### Wave 3: fresh reviewers together, given the code and not the conclusions

1. Code review of the whole change: lost or doubled cards, undo, a saved deck with a card the pack lacks, two-sided cards, partners, packets.
2. Phone screenshots: 390 px, dark and light, 100% and 140% text, art on and off, long names, 10 or more cards in hand, 25 permanents.
3. Desktop screenshots: 768, 1280, and 3440 px, the same cases, and Firefox.
4. A player: drives the real app for five full games at each of 100, 60, 40, and 20 cards, counts every card after every turn, and notes each thing that takes too many taps.

Fix what they find, then have the ones who found something serious look again.

### Release

Plan step 5. The version is `27.1.0`. Push to main once the gate and all smoke runs pass; pushing the site is approved. Then upload it to TestFlight with `/workflow:apple-ship`; if the signing keychain is locked, note it and go on. No GitHub release.

### Wave 4: the rest of the phase (after the first release)

TODO items 3 and 4, two agents together, each reviewed by a fresh one and released with the next minor version. Either may start earlier in a free place, as long as its files do not overlap with work in progress.

- **Import a deck.** It becomes a deck like any other, so it needs nothing special to be played. Paste or open a decklist, name it, and it is a saved deck marked as imported. Its cards never enter the bulk list and never leave it: no Accept, no "Cards in bulk list" badge, and Remove only deletes. Reuse the parser and the live check of Import. A commander is read from the list where it is marked, else asked for. A list of an odd size is still playable. Any new field on a saved deck is optional, so decks and backups saved before still read, and a test shows it.
- **A sideways layout for the table on a phone,** about 844 by 390 px. All of it is the player's own side: leave no room for an opponent (`TODO.md`, item 5, says how that may look one day; build none of it now).

### Decisions already made

- A choice of layout, wording, icon, or gesture: take the simplest that follows `docs/DESIGN_BRIEF.md`, and list it in the report.
- A new dependency, a pack schema or config format change, `ATTRIBUTION.md`, `LICENSE`: not in this run. Work without it and note it.
- The order when places are short: phone before desktop, then tokens, then dragging. Release the table as soon as it works, then go on. A broken one is not released, and stays on a pushed branch.
- Question 1 below waits for the owner.
- The phase ends with wave 4. The computer opponent waits for the test on the owner's phone, and the rest of `TODO.md` is not part of this run.

### When something fails

Find the cause and fix it if the fix is small and inside the plan. Otherwise undo that step's own edits (`git restore -- <its files>`, and delete the files it made; never `git reset --hard`, `git checkout .`, or `git clean`), note it, and go on with what does not depend on it. Never weaken a test or the gate. A refused or unanswered permission is noted and worked around by leaving that step out, not by another route to the same thing.

### Report

In plain words, as the last message: whether it is live and which version, two or three things to try first, what was left out or failed and why, the engine's numbers, and the questions for the owner. If work is left, add its state to this file and commit it; if not, delete this file once everything in it has a home. Remove the run's worktrees, branches, and scratch files.

## What not to do

- Do not enforce rules, refuse a play, or automate what cards do.
- Do not change `judge/goldfish.ts` or its results for the table's sake.
- Do not add a dependency, change the pack schema, or change a config format without asking. phase.rs is a dependency.
- Do not have the app play the deck by itself or report on it.
- Do not touch the builder: a Commander or deck change needs the tests in `docs/judge.md`.

## How to verify and record

- `npm run check` before every push; pushing to main publishes the site.
- `npm run smoke` on desktop and with `SMOKE_PHONE=1`, and a check in Firefox (`npm run smoke` cannot drive it).
- One commit or merge per step, with its docs.

## Questions for the owner

1. For step 6 only: how should the engine test reach your phone? Either a TestFlight build with a hidden test screen, or a separate test page opened in Safari. Recommended: the TestFlight build, since the app is where it has to work. Ask when the desktop numbers are in, not before.
