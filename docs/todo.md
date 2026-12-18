# Backlog

Ranked within each group. The current work is at the top. One line per item. Finished items are removed, not struck through.

## Next up: phone layout and iOS

The iOS app comes first: `docs/ios.md` is the brief for it, written for a session on the Mac. The phone items below wait until it runs on the phone.

One app: `apps/web` has a phone layout below 768 px and Capacitor will wrap it (SPEC "Decisions"). Done so far: folder tabs, the sheet, the Bulk List, deck options, the deck view, Decks, the dialogs as sheets, 44 px controls, Import, Settings, the Build form, and touch versions of hover cues.

- Phone: the sheet's drag and the 16 px fields are checked only in an emulated browser; try them on a real iPhone.
- Before the App Store build, point a subdomain of badc0ffe.net at GitHub Pages: the owner adds the DNS record and sets the custom domain in the Pages settings; then `BASE_PATH` becomes `/`, and the addresses in `packUpdates.ts`, `AboutScreen.tsx`, and `privacy.html` change. Export a backup from the old address first, since browser storage does not follow.
- iOS: pick the bundle identifier with the owner (for example com.<name>.bulkbrew).
- iOS: confirm IndexedDB persistence in the WebView, or move the key-value store to the Filesystem plugin (a new dependency; ask first).
- iOS: check on the phone that external links open in Safari (Capacitor hands them to the system, per its source), and that the sheet's Back handling does no harm where there is no Back.
- Remove `apps/mobile`, its scripts, and the `phone` variants in `packages/ui` that only it uses, once the iOS project wraps `apps/web`; then drop the Mobile app from `docs/DESIGN_BRIEF.md`, the README, and CLAUDE.md.

## Builder defects

- Teach the grow builder secondary styles (a tribe as the secondary included): the owner wants secondary styles kept (2026-11-18), and they are the only reason the apps still reach the classic builder. Build a secondary style as a second, smaller set of floors, judge it on new held-out pools, then remove the classic builder as below.
- Removing the classic builder, once the grow builder builds secondary styles: route thin-pool plain shapes at 60, 40, and 100 to land padding as at 20; move the 11 helpers `grow.ts` imports out of `builder.ts`; keep or recount `styleCounts` and `deckThemes` for saved classic decks; delete `buildClassic`, `plan.ts`, `select.ts`, and their tests.
- Follow-up to that removal (config formats and `ATTRIBUTION.md`; ask first): the classic-only `builderWeights` keys (`learned.commanderShare`, `learned.selection.100`, and each size's `selection.commander` are already unread), `config/learned`, the `archetypes.json` matchers, and the learned data scripts; the site keeps serving a `data/learned.json` older app builds can load.
- Until then, classic decks skip the card needs gate (unsupported copies per deck 1.0 at 60, 0.88 at 40, 2.33 at 100), keep the old matchers' false friends (surveil 1 on removal, charge and energy counters, Sphinx's Tutelage, nine player Auras as Voltron, Treasure and Food as outlets, Shrines), and can swap out a color's minimum in local search.
- Learned selection (corpus fit and pairs, Commander Spellbook combos) runs only on the classic path at 60 and 20, so it shapes secondary-style decks alone while About credits Commander Spellbook for the builder; `configVersion` (`config.ts`) still includes the learned versions, so a relearn changes every deck's recorded config version.
- Card strength's popularity term (`cardStrength.rank`, weight 2, and the one-color land order in `lands.ts`) reads the pack's `rank`, which `transform.ts` copies from Scryfall's `edhrec_rank` field: EDHREC's popularity rank, passed on by Scryfall. Decide whether it stays under the 2026-12-18 decision on reference data; dropping it moves every deck and the eval baseline.
- That last-resort classic best fit (`bestFit` in `grow.ts`) can name a deck after a theme the rules call short, with no `nearest` note (`grow.test.ts` asserts Graveyard on a pool with 0 of 6 payoffs); pad with lands or refuse.
- Plain pools read low on richness, mostly from the baseline's mix and the min of two sides, not the pool rule: on plain-01 to plain-10 at 60 the pool rule moves a side 3% at most (Mill setup 0.88 against 0.91 counting every theme card), and a supply of all bulk meets nearly every need, so a pool-rule baseline changes little; `theme-bulk.json` weighs commons and uncommons equally while pools hold rares (Tokens payoff 0.74, Goad payoff 0.38), and the smaller of two noisy sides reads two-sided themes low (0.78 to 0.96 against Evasion's 1.05). Decide with a panel whether richness should correct either.
- The scan can plan a style the deck cannot hold: rechecked after the `holdable` rule on 500 thinned copies of plain-01 to plain-10, 2 of 5,410 viable themed requests at 60 and 40 end short (Graveyard at 40 with payoff weight met exactly: Myr Reservoir's half payoff needs five Myr the deck never holds), answered with the nearest deck and a note. Hypothesis: a pool count that holds a job only where a deck-sized supply meets it closes it; test that the thinned count reaches 0 and no development best fit moves.
- `holdable` counts a spell's supply only when one copy holds alone, so Foundry Inspector, Urza's Tome, and Golem Foundry supply no artifacts to other cards. Tried a second pass (a spell holds where the held cards meet its needs): it put back 93% of the supply left out but moved none of 2,690 development decks and added one planned style a deck could not build on 500 thinned pools, so it was not kept. Chillerpillar's lost Counters job is right (its {S} reads as any snow card, and its own copies make no snow mana); Fodder Launch keeps its job.
- Tribe floors at 100 (20 setup, 10 payoff) are untuned: they refused 4 of 20 panel tribe requests the classic builder built decently, and tribe decks stay at the setup floor (both `elf-tribe` decks: 20 setup with 13 and 14 payoffs). Traced under Harald: the core seeds payoffs only to the floor (the pool is not rich, setup margin 1.5), so setup grows only to 20; the fills then add payoffs at `grow.payoffPull` 0.5 while setup's `grow.setupPull` 0.25 loses to stronger off-tribe cards. Tune with a panel.
- The source want counts the commander as one copy though it is cast every game (the split's second aim, what every copy needs, does cover it). Tried its own need as a floor on its colors' want: 7 of 193 development Commander decks moved a basic or two and one best fit flipped on a near tie, and hybrid pips read as the main color (Don & Raph's {U/R}{U/R} raised blue, which red pays as well), so it was not kept; fix the hybrid reading first. (The commander counting once toward theme jobs is a settled decision, SPEC "Deckbuilding rules".)
- Mill at 100 has plain floors though the theme guide offers it only under a milling commander, and Group hug at 100 assumes a hugging commander; decide both.
- Theme rules cannot hold some sub-floors (cheap Artifacts and Enchantments sources, Ramp payoffs at mana value 6 or more, Evasion attackers at power 2 or more, Landfall's lasting payoffs) or deck-dependent weights (Graveyard entomb and creature cycling when reanimating), and the Aristocrats value-outlet rule is not encoded.
- The 20-card theme core can fill most of a packet (Lifegain 10.5 of 12 spells, Spellslinger 9.1); a spell budget that leaves room for role minimums is not built.
- `halfCast` splits a packet's lands evenly whatever its spells ask, checks color sets one at a time, reads printed mana value (Ghalta, Primal Hunger and Gorex, the Tombshell stay out), and counts an "or pay" cost without its extra mana. Measured over the pack in one and two colors: the "or pay" mana would change one card (Surtland Elementalist's pay {2} at mana value 7), while printed mana value keeps about 80 self-reducing cards at 8 or more out (Blasphemous Act, the Avatars), which needs the board a candidate filter cannot see.
- Cheap-heavy pools overshoot the low curve: bulk-black 60 best fit (Aggro) plays 13 one-drops against a target of 8. Cause: the role fill picks by value with no curve room (Aggro's 10 early creatures went to nine one-drops before the curve fill). The theme core's `grow.fullSlot` room factor on role picks cut curve deviation (1.06 to 0.69 at 60, 0.63 to 0.56 at 40, 0.19 to 0 at 20) for 0.04 to 0.06 card strength, but moved 1,546 of 2,690 development decks and 254 best fits; judge it with a panel.
- Off-color kicker and disguise costs keep 62 cards out of decks without that color (`playableWith` asks every rules-text symbol and the color identity), though real draft decks play them unkicked; role credit must ignore the kicker first: the reader takes their kicked clauses as unconditional (Desolation Giant's sweeper, Archangel of Wrath's removal), and a card's own kicker supplies `kicked` whatever the deck's colors.
- Draft splashes run on fewer sources than the 75% splash target, so half of real multi-color draft decks read as stretched; a lower splash chance fits better but `castChance` also drives classic castability.
- The picker's near ties flip on the last few basics, which keeps out the cast split (10% to 20% of best fits moved); make the picker robust to them.
- Multi-color mana: split cards count only their first half's pips (Fire // Ice asks no blue), pathway lands count for both colors, and Thriving lands count for every color in 3+ color decks.
- One-color fetch lands: the mana base skips every fetch in one color, so a mono Landfall deck never plays Evolving Wilds, while Replace may rank one above a basic. Counting a fetch as a basic of the color it finds put the tapped storefronts (Obscura Storefront, Brokers Hideout, Maestros Theater, whose 1 life earns utility) into 411 of 2,690 development decks over basics and cycling lands; decide how one color treats a tapped land whose only extra is a small enters rider first.
- Evasion's rules count no maker of evasive tokens, so Realm of Koh and flying-token spells earn no Evasion job (rechecked: 391 of 488 pack cards that make flying or unblockable tokens, Lingering Souls and Battle Screech among them); needs a theme rules change and a panel.
- `manaSourceKind` ignores `restricted-mana`, so La Forge, Perceptive Engineer (artifact spells only) and Soldevi Machinist (artifact abilities only) lower the land count through `landFormula.credits`. Leaving all 97 restricted sources out of the credit moved 141 of 2,690 development decks and raised curve deviation at 60 (1.06 to 1.25) through creatures-only-green, whose creature-only dorks are full ramp there; the credit needs the restriction read against the deck's spells.
- Roles: removal spells that only cantrip fill `cardAdvantage` (91, Afflict and Annihilate; Scryfall tags a cantrip `pure-draw` too, so dropping `cantrip` from the role alone changes nothing); removal counts bounce alone (195 cards), face-only burn, Pyroblast, and Plummet; `earlyCreature` counts 140 Defender creatures (Wall of Wood); there is no counterspell role above mana value 2.
- Shape templates the theme guide recommended were never applied (Aggro removal 5/7 at 60 and 3/5 at 40, no Aggro finisher minimum, Midrange 100 removal 9 and card advantage 14, Control sweeper minimum 0 at 60); decide with a panel.
- Strong creatures that fill no role score below median and are rarely played: with four copies added to plain-01 to plain-10, mono builds at 60 and 40 of their color played True-Name Nemesis and Rangers of Ithilien in 0 of 20, Skyship Stalker (finisher, evasive threat) in 0 of 20, and Steel Leaf Champion in 7 of 20.
- Cards dead in every reviewed version still enter grow decks, each on a misread (four copies added to plain-01 to plain-10, 100 mono builds at 60 and 40): Technodrome as an early creature in 94 (it cannot attack or block below power 6), Idol of False Gods as removal or a 2-drop in 94 (its only activated ability costs {C}, which basics cannot pay), Aetherflux Reservoir as a 4-drop in 33 (its removal costs 50 life), and Hydroblast and Red Elemental Blast as removal in 20 each (they hit only red or blue). Séance Board stays out.
- Symmetric or self-harming cards are not seen as such: Rites of Flourishing helps the opponent, Day of Black Sun kills your own creatures (still true: bulk-black's 60 best fit, Aggro with 13 one-drops, plays three as 2-drops).
- Decide how the builder treats modal double-faced cards with a land back face, which the pack marks `entersTapped` from the land face.
- Judgment numbers sit in code, not config (a config format change; ask first): `grow.ts` peer group size, rich seed margins, and slack; `commander.ts` fixing lands, cheap mana value range, tier weights, and top-quarter minimum; `scan.ts` `MIN_COLORED_SHARE`, tribe member minimum, top 15 tribes, and the tribal curve profile; `matchers.ts` finisher thresholds and the mana source mana value.
- Dead config (a format change; ask first): `card-needs.json` `vocabulary.builtInSacrifice` is never read.
- `pool.ts` defaults `now` to `new Date()`, the only clock in core; it stamps only the bulk list's `updatedAt`, never the builder. Removing it means passing `now` from the pool edits in `packages/ui` (`usePool`) and `apps/web`, which rely on the default.

## Reader misreads

- Imperious Perfect, Elvish Archdruid, and Crown of Skemfar earn tribe payoff credit with no other card of the type (they supply or count themselves). Making every tribe payoff need other members also takes 866 lords off the off-plan gate's bodies, where a lord that pumps only itself is rightly a plain creature; it needs a payoff count read apart from the bodies reading (no eval deck moved).
- Maskwood Nexus's "Creatures you control are every creature type" is no tribe setup beyond its changeling token maker: it makes every creature in the deck a member, and tallies and supply count cards, not a per-creature share.
- Lands: Theorist's Sanctum counts in mono-blue Graveyard, since Empower Jace reads as needing nothing. Checked: that reading is right (the reminder text creates the Jace token), and its token's surveil counts as Tocasia's Dig Site's {3}: Surveil 1 does; what is open is whether a slow surveil land should be a Graveyard plan land at all.
- Theme rules read a quote granted to an opponent's permanent from your side: Mathas, Fiend Seeker's bounty "each opponent draws a card" counts as a Group hug gift, though one on one it draws for you. Stripping quotes is no fix: the other quote-only Goad and Group hug matches are right (Taunting Sliver's granted goad, Inzerva's emblem).

## Measurement gaps

- Best fit is a plain shape about 90% of the time (Midrange by the tie rule) and no measure tells plain decks apart; a panel should judge whether `picker.themeMargin` and `picker.richnessZ` are right.
- `npm run eval`'s synergyPairs, synergyDensity, and filler are classic deck score measures; replace them with grow measures and add one for decks that miss their own theme floors.
- `corpus:eval` reads the classic deck score (`explanation.score`), so its score and "ref ahead" columns are empty for grow decks.
- `corpus:eval`'s style-mix blockers apply the mechanical rule from before 2026-11-11; align them with the owner rule or label them diagnostics.
- Two panels exist with two rubrics and packet formats (`corpus:panel`, and `review:packets` with `review:collate`); pick one.
- Every eval run writes into the tracked `eval/results` folder (`eval.ts`); write runs that are not baselines elsewhere.
- Nothing warns when `config/theme-bulk.json` and the pinned pack differ; the "shipped baseline" test skips when they do, and always in CI, which runs without the pack (the deploy's gate pulls it).
- Test fixtures (`needs-cards.ts`, `land-cards.ts`, `needs-expected.json`, and the rest) are hand-copied from the 2026-11-03 pack (tag names renamed by hand to the 2026-12-14 pack's) with no documented way to add or refresh them.
- The 708 theme-rule example expectations sit in gitignored `data/review/scratch/tr/`; commit them as a fixture or accept losing them.
- Rerun `npm run needs:report`: the coverage summary predates the card needs changes in 26.0.46 and 26.0.47.
- Re-measure the Analyze search on a 3,000-card five-color list (last: about 1,500 decks in 75 s, before 20-card packets moved to the grow builder).
- Recheck whether the Analyze pane still needs its two-color default now that the picker charges `picker.colorCost` per color.
- Recheck `review:check`'s theme-flag minimums and proxy thresholds against the anchors and the last two panels.
- `review:cards` shows classic matchers and learned notes, not theme rule jobs or card needs.
- Judge agreement was last measured in the builder review (86% to 96%); give a share of packets to second judges on the next panel.

## Later

- Batch balanced mode: several decks of similar strength from one pool.
- Download images for the pool for full offline use.
- Service worker: show a "new version available" prompt instead of waiting for the next load.
- Card detail: rulings fetched from Scryfall on demand.
- Replace on saved decks (a kept deck in place; an accepted one also moves cards between pool and deck).
- Hook tests in a DOM test environment (needs jsdom; ask first): `useBuildFlow` accept and reject, the packet merge.
- Commander: Partner, Background, and similar pairs; colorless commanders (Wastes); a role for answers to artifacts and enchantments; prefer ramp cheaper than the commander; extra copies of a commander whose text allows any number.
- Drain as a theme rules style, with payoffs real drain decks run (the 2026-11-05 learned definition matched 1 or 2 real decks).
- Let card quality compete only within a job (removal against removal) and measure again; the 2026-11-05 recalibrations cost plan recall.
- Prefer spreading copies across more distinct cards when the pool allows.
- The Build screen could say before building that a creature-only pool misses cheap interaction.
- Move the Commander list's checks (`useCommanderList`, `commanderCanBuild`) to a worker if the list stutters.
- Grow build speed: skip the supply copy when a card supplies nothing its credits read.
- Tune `config/display-tags.json` (Blink and -1/-1 match few cards, Artifacts and Graveyard many).
- Split the large files along their marked seams: `grow.ts` (plans, fill, picker, routing), `card-needs.ts` (compile and validate, and the land section beside `lands.ts`), and the Bulk List in web `screens.tsx`.
- Duplicated builder code, moot once the classic builder goes: the deck assembly tails, the color weight formula, and the role-short and tribe refusal notes in `builder.ts` and `grow.ts`; `castModel` and `castShare` repeat one loop in `grow.ts`.
- Pipeline: one loader for the pack, config, settings, and learned data (about nine scripts repeat it); one CLI helper file for `ROOT`, `arg`, `git`, and `median`; one list of the app data folders (now in `cli.ts`, `learn-build.ts`, and `scripts/pull-data-pack.mjs`).
- Config loading lists the files by hand in three places (`packages/ui/src/data/config.ts`, the core config test, `loadConfigDir`), and per-size tables follow two conventions (`PerSize`, `SizeTable`); unify each.
- Move word lists in `card-needs.ts` (`namedResources`, `NO_USE`, `BODY_HARM`) into `card-needs.json` (a format change; ask first).
- Design: decide whether to build the Bulk List grouped by mana value (header bars like "Mana value 2, 7 cards", small thumbnails, a "Group: Mana value" chip).
- Design: ink and fg-1 share a lightness in light mode; split ink into a text and an accent color if it reads flat.
