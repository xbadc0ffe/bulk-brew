# TODO

Pending work only, ranked within each group. An item is removed when it is built, and its details go to the docs. Measurements, card examples, and what was already tried for the smaller items are in `docs/known-gaps.md`; read the matching entry there before starting one.

## Now: better decks, by a judge we can trust

The judge is built and examined (`docs/judge.md`, "What may decide"). It can approve a change at 60 cards, and at 100 by the owner's rule.

1. **The commander's plan, what is left.** Spellslinger plans are half of all plans and win only 46% of games against the plain deck: find out whether they give up too many creatures or the computer player is poor at them. The plan follows the theme, not the commander's exact words (Feather, Anax, Prompto). About a quarter of commanders have no theme the rules can read. Test on new pools (`docs/judge.md`, "At 100 cards").
2. **A trusted judge at 40 and 20, and a second one at 100.** A second try for any part needs new outside results, not a second look at the old ones. Holes left in the blind panel: it calls a deck decent more often beside a weak deck than beside a strong one, its second judges see the same deck order as the first, and 24 pairs catch a build that loses 60 to 40 only 10% of the time.
3. **Commander wants still missed:** tribal commanders that supply themselves (Ezuri), "creature card in your graveyard" commanders, commanders that want several kinds (Sram).
4. **Cards strength cannot read:** Leveler, City in a Bottle, Apocalypse Chime, False Floor, Explorer's Scope, Iron Mastiff.
5. **Weak points of the land and use prices of 26.0.111,** one at a time, each judged: split cards pay for both halves, creatures that grow lose keyword credit, costs with {X} read as nothing.
6. **Ask judges the known deck test again** on the current builder; they last saw 26.0.113, before the missing color fix. The games have played it on 26.0.117, before Commander decks followed a plan.

## Next: playing Magic in the app

What is settled is in `SPEC.md` (Decisions, Playing decks); what is known about engines is in `docs/known-gaps.md` (Playing Magic in the app).

1. **Goldfishing:** a Play button on every deck and a free table to play it alone. Upright on a phone first. Its first release raises the major version to 1.
2. **Test phase.rs on a real iPhone**, the engine candidate for a computer opponent: load, memory, one full game. First check its history for Forge's GPL card scripts.
3. **Import a deck** (owner, 2026-12-30): bring in a decklist from outside as a deck like any other, without adding its cards to the bulk list. Playing it comes with that.
4. **A sideways layout for the table on a phone.** The owner wants both in the end. The whole screen is the player's own side.
5. **Playing against a computer opponent**, if the engine test passes. On a phone, both sides at once would likely be too small to read: the owner's idea is separate views to switch between (player, opponent, stack, combat), with one open field on desktop and iPad, and perhaps zooming.
6. **More help at the table** (owner: "we will want more in the future"): collect wishes from playing with the first version.

Think about later: having the app play a deck alone and report how it runs. The owner left it out on 2026-12-30: first work out how it would work and what it is worth, as part of the opponent.

## App Store release

What the owner checks on the phone is in `docs/ios.md` ("Check on the device").

- Point a subdomain of badc0ffe.net at GitHub Pages: the owner adds the DNS record and sets the custom domain; then `BASE_PATH` becomes `/`, and the addresses in `packUpdates.ts`, `AboutScreen.tsx`, and `privacy.html` change. Export a backup from the old address first, since browser storage does not follow.
- Then add an `og:image` tag with the absolute address of `social-preview.png` to `apps/web/index.html`.
- Then upload a TestFlight build with the new addresses; that build goes to App Review.
- A short security pass (restored backups, imported lists, opened files, downloaded packs, the content security policy, dependencies) and accessibility pass (VoiceOver on the phone, keyboard and focus order on the web, contrast in every theme).
- The owner's steps in App Store Connect (`apps/web/resources/store/listing.md`): review contact and notes; App Privacy, Data Not Collected; EU trader status; China mainland availability; attach a build and match its version; read every field and image before submitting.
- If the bulk list, decks, or settings do not survive on the phone (`docs/ios.md`, Storage), move the key-value store to the Filesystem plugin (a new dependency; ask first).
- Phone: in landscape the Decks table scrolls sideways inside its box.
- Phone: at 140% text the folder tab labels truncate below about 410 px wide.

## Builder

- The deck check: its section sits below the card list on a phone, so a serious finding needs a scroll. It names a lone payoff in about one of eight of our decks at 60 and 40, against one in a hundred real ones: have the builder pass over a payoff whose setup the deck lacks when its body is no sound play.
- Secondary styles in the grow builder (the owner wants them kept), as a second, smaller set of floors; then remove the classic builder and what only it uses (config formats and `ATTRIBUTION.md`: ask first).
- The picker: near ties flip on the last few basics, and plain shapes score too close together to rank.
- The scan can plan a style the deck cannot hold; the last-resort best fit can name a theme the rules call short.
- Tribe floors at 100 are untuned.
- 20-card packets: themes can fill most of a packet; decks leaned worse on the labeller's reading (4 to 8); a removal spell is not guaranteed.
- Curve: cheap-heavy pools overshoot one-drops (13 against a target of 8).
- Mana: off-color kicker and disguise costs keep cards out; split cards, pathways, and Thriving lands count wrongly; one-color fetch lands are skipped; restricted mana lowers the land count; real decks splash on fewer sources than our target.
- Theme rules: makers of evasive tokens earn no Evasion job; some sub-floors cannot be written; Mill and Group hug at 100 need a commander rule; granted quotes read from the wrong side.
- Roles: cantrips fill card advantage, bounce alone counts as removal, Defenders count as early creatures.
- Shape numbers the theme guide recommended were never applied; decide with a judged test.
- Strong creatures with no role are rarely played; symmetric and self-harming cards are not seen as such.
- Decide how to treat double-faced cards with a land on the back.
- Judgment numbers in code and unread config keys (a config format change; ask first).

## Labeller

Labeller fixes come only when a builder change needs that reading (owner, 2026-12-28).

- Read more sentences: 97.0% on commons and uncommons and 91.6% of the pack, against aims of 98% and 95%.
- Unresolved references, rarer keywords, wants, and the reader misreads listed in `docs/known-gaps.md`.
- Consumers still on tags: a few strength effects, display tags, the land utility rule.
- A script that derives the role quotas from the corpus.
- The subtag filter lists "Ramp" twice.
- For the App Store release after the current one: a new pack schema with the reading required, then drop the tags once no shipped build reads them.

## Measurement

- A judged test of `picker.themeMargin` and `picker.richnessZ`: best fit is a plain shape about 90% of the time.
- Themed 20-card and two-style requests have no passing calibration.
- Replace the classic deck score measures in `npm run eval`.
- Refresh the 40 drifted test fixtures; rebuild the learned plan profiles' label view.
- The 708 theme rule examples exist only outside the repo; rebuild them as a committed test.
- Re-measure the Analyze search on a 3,000-card five-color list, and recheck its two-color default.

## Later

- Batch balanced mode: several decks of similar strength from one pool.
- Download images for the pool for full offline use; rulings from Scryfall on demand.
- Replace on saved decks.
- Commander: Partner, Background, and similar pairs; colorless commanders; a role for answers to artifacts and enchantments; ramp cheaper than the commander; extra copies of a commander whose text allows any number.
- Prefer spreading copies across more distinct cards when the pool allows.
- Drain as a theme style, with payoffs real drain decks run.
- Tune `config/display-tags.json` (Blink and -1/-1 match few cards, Artifacts and Graveyard many).
- Design: the Bulk List grouped by mana value; a separate text and accent color if ink reads flat in light mode.
- Code: split the large files, one loader for pipeline scripts, one config file list, hook tests in a DOM environment (needs jsdom; ask first), word lists into config (ask first), the Commander list's checks in a worker if the list stutters.
